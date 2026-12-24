import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { AI_DAILY_LIMIT, consumeAiQuota } from "@/lib/ai-quota";

vi.mock("@/lib/prisma", () => ({
  prisma: { aiRequest: { count: vi.fn(), create: vi.fn() } },
}));

const now = new Date("2026-01-10T12:00:00Z");

beforeEach(() => vi.clearAllMocks());

describe("consumeAiQuota", () => {
  it("counts the calls of the last 24 hours only", async () => {
    prisma.aiRequest.count.mockResolvedValueOnce(0);
    await consumeAiQuota("u1", now);

    expect(prisma.aiRequest.count).toHaveBeenCalledWith({
      where: { userId: "u1", createdAt: { gte: new Date("2026-01-09T12:00:00Z") } },
    });
  });

  it("records the call while under the limit", async () => {
    prisma.aiRequest.count.mockResolvedValueOnce(AI_DAILY_LIMIT - 1);

    expect(await consumeAiQuota("u1", now)).toBe(true);
    expect(prisma.aiRequest.create).toHaveBeenCalledWith({ data: { userId: "u1" } });
  });

  it("refuses once the limit is reached, without recording", async () => {
    prisma.aiRequest.count.mockResolvedValueOnce(AI_DAILY_LIMIT);

    expect(await consumeAiQuota("u1", now)).toBe(false);
    expect(prisma.aiRequest.create).not.toHaveBeenCalled();
  });
});
