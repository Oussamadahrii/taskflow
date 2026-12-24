"use server";

import Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCardAccess } from "@/lib/access";
import { AI_DAILY_LIMIT, consumeAiQuota } from "@/lib/ai-quota";
import { suggestSubtasks } from "@/lib/ai";
import { createSubtasksSchema } from "@/lib/validations";

// Suggestions only: nothing is written until the user picks titles and calls
// createSubtaskCards.
export async function suggestCardSubtasks(cardId) {
  // Same right as creating cards, since that is what the suggestions are for.
  const { user } = await requireCardAccess(cardId, { write: true });
  const card = await prisma.card.findUnique({
    where: { id: cardId },
    select: { title: true, description: true },
  });

  if (!(await consumeAiQuota(user.id))) {
    return { error: `Vous avez atteint la limite de ${AI_DAILY_LIMIT} suggestions par 24 heures.` };
  }

  try {
    const subtasks = await suggestSubtasks(card);
    if (!subtasks) return { error: "L'assistant n'a pas pu proposer de sous-tâches pour cette carte." };
    return { subtasks };
  } catch (error) {
    // Most specific first: APIConnectionError is itself an APIError.
    if (error instanceof Anthropic.RateLimitError) {
      return { error: "L'assistant est très sollicité, réessayez dans un instant." };
    }
    if (error instanceof Anthropic.APIConnectionError) {
      return { error: "Impossible de joindre l'assistant pour le moment." };
    }
    if (error instanceof Anthropic.APIError) {
      // Logged on the server (e.g. a wrong ANTHROPIC_API_KEY), never sent to the browser.
      console.error("Claude API error", error.status, error.message);
      return { error: "L'assistant n'a pas pu répondre." };
    }
    throw error;
  }
}

export async function createSubtaskCards(input) {
  const parsed = createSubtasksSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { cardId, titles } = parsed.data;

  await requireCardAccess(cardId, { write: true });
  const { columnId, column } = await prisma.card.findUnique({
    where: { id: cardId },
    select: { columnId: true, column: { select: { boardId: true } } },
  });

  // Counting and inserting in one transaction keeps the new positions contiguous.
  const cards = await prisma.$transaction(async (tx) => {
    const count = await tx.card.count({ where: { columnId } });
    return tx.card.createManyAndReturn({
      data: titles.map((title, i) => ({ columnId, title, position: count + i })),
    });
  });

  revalidatePath(`/boards/${column.boardId}`);
  return { cards };
}
