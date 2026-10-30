import { prisma } from "@/lib/prisma";

export const AI_DAILY_LIMIT = 20;
const WINDOW_MS = 24 * 60 * 60 * 1000;

// Sliding 24-hour window rather than a calendar day: no time zone to pick,
// and no burst of 2 x 20 calls around midnight.
// The call is recorded before Claude is reached, so failed calls count too:
// otherwise a request built to fail could be repeated for free.
export async function consumeAiQuota(userId, now = new Date()) {
  const since = new Date(now.getTime() - WINDOW_MS);
  const used = await prisma.aiRequest.count({ where: { userId, createdAt: { gte: since } } });
  if (used >= AI_DAILY_LIMIT) return false;

  await prisma.aiRequest.create({ data: { userId } });
  return true;
}
