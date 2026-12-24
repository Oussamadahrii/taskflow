import { beforeEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";
import { requireCardAccess } from "@/lib/access";
import { consumeAiQuota } from "@/lib/ai-quota";
import { suggestSubtasks } from "@/lib/ai";
import { createSubtaskCards, suggestCardSubtasks } from "@/app/actions/ai";

const { tx } = vi.hoisted(() => ({
  tx: { card: { count: vi.fn(async () => 3), createManyAndReturn: vi.fn(async () => []) } },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    card: { findUnique: vi.fn() },
    // The transaction simply runs its callback against a fake client.
    $transaction: vi.fn(async (callback) => callback(tx)),
  },
}));
vi.mock("@/lib/access", () => ({ requireCardAccess: vi.fn(async () => ({ user: { id: "u1" } })) }));
vi.mock("@/lib/ai-quota", () => ({ AI_DAILY_LIMIT: 20, consumeAiQuota: vi.fn(async () => true) }));
vi.mock("@/lib/ai", () => ({ suggestSubtasks: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe("suggestCardSubtasks", () => {
  beforeEach(() => {
    prisma.card.findUnique.mockResolvedValue({ title: "Lancer le site", description: null });
  });

  it("requires the right to edit the board", async () => {
    suggestSubtasks.mockResolvedValueOnce(["Choisir l'hébergeur"]);

    expect(await suggestCardSubtasks("c1")).toEqual({ subtasks: ["Choisir l'hébergeur"] });
    expect(requireCardAccess).toHaveBeenCalledWith("c1", { write: true });
  });

  it("does not call Claude once the quota is used up", async () => {
    consumeAiQuota.mockResolvedValueOnce(false);

    const result = await suggestCardSubtasks("c1");

    expect(result.error).toBe("Vous avez atteint la limite de 20 suggestions par 24 heures.");
    expect(suggestSubtasks).not.toHaveBeenCalled();
  });

  it("reports a declined or empty suggestion", async () => {
    suggestSubtasks.mockResolvedValueOnce(null);
    expect((await suggestCardSubtasks("c1")).error).toBe(
      "L'assistant n'a pas pu proposer de sous-tâches pour cette carte.",
    );
  });

  // The SDK is not mocked in this file, so these are its real error classes.
  it.each([
    [new Anthropic.RateLimitError(429, undefined, "rate limited"), "L'assistant est très sollicité, réessayez dans un instant."],
    [new Anthropic.APIConnectionError({ message: "offline" }), "Impossible de joindre l'assistant pour le moment."],
    [new Anthropic.AuthenticationError(401, undefined, "invalid key"), "L'assistant n'a pas pu répondre."],
  ])("turns %s into a message for the user", async (error, message) => {
    // Keeps the expected server log out of the test output.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    suggestSubtasks.mockRejectedValueOnce(error);

    expect(await suggestCardSubtasks("c1")).toEqual({ error: message });
    log.mockRestore();
  });

  it("does not hide bugs that are not API errors", async () => {
    suggestSubtasks.mockRejectedValueOnce(new TypeError("boom"));
    await expect(suggestCardSubtasks("c1")).rejects.toThrow("boom");
  });
});

describe("createSubtaskCards", () => {
  it("appends the chosen titles after the existing cards of the column", async () => {
    prisma.card.findUnique.mockResolvedValueOnce({ columnId: "col1", column: { boardId: "b1" } });

    await createSubtaskCards({ cardId: "c1", titles: ["A", " B "] });

    expect(tx.card.createManyAndReturn).toHaveBeenCalledWith({
      data: [
        { columnId: "col1", title: "A", position: 3 },
        { columnId: "col1", title: "B", position: 4 },
      ],
    });
  });

  it("refuses an empty selection", async () => {
    const result = await createSubtaskCards({ cardId: "c1", titles: [] });

    expect(result.error).toBe("Choisissez au moins une sous-tâche");
    expect(requireCardAccess).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
