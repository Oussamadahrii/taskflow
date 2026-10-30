"use client";

import { useState } from "react";
import { createSubtaskCards, suggestCardSubtasks } from "@/app/actions/ai";

export default function CardSubtasks({ cardId, onCreated }) {
  // null: nothing asked yet. An array: suggestions waiting for the user's choice.
  const [suggestions, setSuggestions] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [status, setStatus] = useState("idle"); // idle | suggesting | creating
  const [error, setError] = useState(null);

  async function handleSuggest() {
    setStatus("suggesting");
    setError(null);
    const result = await suggestCardSubtasks(cardId);
    setStatus("idle");
    if (result.error) return setError(result.error);
    setSuggestions(result.subtasks);
    // Everything is ticked by default: unticking is quicker than ticking.
    setSelected(new Set(result.subtasks.map((_, i) => i)));
  }

  function toggle(index) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  async function handleCreate() {
    setStatus("creating");
    const titles = suggestions.filter((_, i) => selected.has(i));
    const result = await createSubtaskCards({ cardId, titles });
    setStatus("idle");
    if (result.error) return setError(result.error);
    onCreated(result.cards);
    setSuggestions(null);
  }

  return (
    <section aria-label="Assistant" className="space-y-3 border-t border-slate-200 pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Assistant</h3>
        {!suggestions && (
          <button
            type="button"
            onClick={handleSuggest}
            disabled={status === "suggesting"}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
          >
            {status === "suggesting" ? "L’assistant réfléchit…" : "Découper en sous-tâches"}
          </button>
        )}
      </div>

      {suggestions && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            Cochez les sous-tâches à ajouter comme cartes dans cette colonne.
          </p>
          <ul className="space-y-1.5">
            {suggestions.map((title, i) => (
              <li key={title}>
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selected.has(i)}
                    onChange={() => toggle(i)}
                    className="mt-0.5 accent-indigo-600"
                  />
                  <span className="break-words">{title}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSuggestions(null)}
              className="rounded-lg px-3 py-1.5 text-sm hover:bg-slate-100"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleCreate}
              disabled={selected.size === 0 || status === "creating"}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {status === "creating"
                ? "Ajout…"
                : `Ajouter ${selected.size} carte${selected.size > 1 ? "s" : ""}`}
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}
