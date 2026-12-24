import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSubtasksPrompt, cleanSubtasks, suggestSubtasks } from "@/lib/ai";

// vi.hoisted: the mock factory below is hoisted above imports, so the fake
// parse function must be created before it too.
const { parse } = vi.hoisted(() => ({ parse: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { parse } };
  },
}));

beforeEach(() => vi.clearAllMocks());

describe("cleanSubtasks", () => {
  it("trims titles and drops blank ones", () => {
    expect(cleanSubtasks(["  Écrire le plan ", "   ", "Relire"])).toEqual(["Écrire le plan", "Relire"]);
  });

  it("drops duplicates regardless of case", () => {
    expect(cleanSubtasks(["Relire", "relire", "RELIRE"])).toEqual(["Relire"]);
  });

  it("caps the length of a title and the number of subtasks", () => {
    const result = cleanSubtasks(Array.from({ length: 12 }, (_, i) => `${i} ${"x".repeat(200)}`));
    expect(result).toHaveLength(8);
    expect(result[0]).toHaveLength(120);
  });
});

describe("buildSubtasksPrompt", () => {
  it("wraps the card in tags and marks a missing description", () => {
    const prompt = buildSubtasksPrompt({ title: "Lancer le site", description: null });
    expect(prompt).toContain("<title>Lancer le site</title>");
    expect(prompt).toContain("<description>(none)</description>");
  });
});

describe("suggestSubtasks", () => {
  const card = { title: "Lancer le site", description: "" };

  it("asks Claude with structured output and the default fallbacks", async () => {
    parse.mockResolvedValueOnce({ stop_reason: "end_turn", parsed_output: { subtasks: [" Choisir l'hébergeur "] } });

    expect(await suggestSubtasks(card)).toEqual(["Choisir l'hébergeur"]);
    expect(parse.mock.calls[0][0]).toMatchObject({
      model: "claude-opus-5-5",
      fallbacks: "default",
      betas: ["server-side-fallback-2026-07-01"],
      output_config: { effort: "low" },
    });
  });

  it("returns null when Claude declines", async () => {
    parse.mockResolvedValueOnce({ stop_reason: "refusal", parsed_output: null });
    expect(await suggestSubtasks(card)).toBeNull();
  });

  it("returns null when nothing usable is left after cleaning", async () => {
    parse.mockResolvedValueOnce({ stop_reason: "end_turn", parsed_output: { subtasks: ["  ", ""] } });
    expect(await suggestSubtasks(card)).toBeNull();
  });
});
