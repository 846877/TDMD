import type { Guide, Quest, QuestCategory } from "./types";

// Les données sont chargées à la demande pour que la fenêtre s'ouvre instantanément.
let cache: Promise<{ quests: Quest[]; categories: Record<number, QuestCategory> }> | null = null;

export function loadData() {
  cache ??= Promise.all([import("../data/quests.json"), import("../data/quest-categories.json")]).then(
    ([q, c]) => ({
      quests: (q.default as Quest[]).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)),
      categories: c.default as Record<number, QuestCategory>,
    }),
  );
  return cache;
}

/** Transforme une quête en guide pas à pas : une étape par objectif. */
export function questToGuide(q: Quest): Guide {
  const steps: Guide["steps"] = [];
  if (q.start) {
    steps.push({
      title: "Démarrer la quête",
      text: q.start.npc ? `Parler à ${q.start.npc} pour lancer la quête.` : "Lancer la quête.",
      pos: q.start.pos,
    });
  }
  for (const s of q.steps) {
    for (const o of s.objectives) {
      steps.push({ title: s.name, detail: s.description, text: o.text, pos: o.pos });
    }
  }
  return { id: `quest:${q.id}`, title: q.name, subtitle: `Niveau ${q.level}`, steps };
}

/** Normalise un texte pour la recherche (sans accents ni majuscules). */
export const normalize = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
