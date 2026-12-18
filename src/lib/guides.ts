import { buildRoute, mergeSteps, type GameData } from "./route";
import type {
  Achievement,
  AchievementCategory,
  Dofus,
  Guide,
  Quest,
  QuestCategory,
  Zaap,
} from "./types";

export type AllData = GameData & {
  questList: Quest[];
  questCategories: Record<number, QuestCategory>;
  achievementList: Achievement[];
  achievementCategories: Record<number, AchievementCategory>;
  dofus: Dofus[];
};

// Les données sont chargées à la demande pour que la fenêtre s'ouvre instantanément.
let cache: Promise<AllData> | null = null;

export function loadData(): Promise<AllData> {
  cache ??= Promise.all([
    import("../data/quests.json"),
    import("../data/quest-categories.json"),
    import("../data/achievements.json"),
    import("../data/achievement-categories.json"),
    import("../data/dofus.json"),
    import("../data/zaaps.json"),
  ]).then(([q, qc, a, ac, d, z]) => {
    const questList = (q.default as Quest[]).sort((x, y) => x.level - y.level || x.name.localeCompare(y.name));
    const achievementList = a.default as Achievement[];
    return {
      questList,
      quests: new Map(questList.map((x) => [x.id, x])),
      questCategories: qc.default as Record<number, QuestCategory>,
      achievementList,
      achievements: new Map(achievementList.map((x) => [x.id, x])),
      achievementCategories: ac.default as Record<number, AchievementCategory>,
      dofus: (d.default as Dofus[]).sort((x, y) => x.level - y.level),
      zaaps: z.default as Zaap[],
    };
  });
  return cache;
}

/** Ce que le lecteur affiche : une quête seule, ou un parcours optimisé. */
export type GuideTarget =
  | { kind: "quest"; id: number }
  | {
      kind: "route";
      target: "achievement" | "quest";
      id: number;
      title: string;
      /** Quêtes déjà terminées à l'ouverture du parcours, qu'on saute. */
      exclude?: number[];
    };

export function targetKey(t: GuideTarget) {
  return t.kind === "quest" ? `quest:${t.id}` : `route:${t.target}:${t.id}`;
}

export function buildGuide(t: GuideTarget, data: AllData, doneQuests: Set<number>): Guide | null {
  if (t.kind === "route") {
    return buildRoute({ kind: t.target, id: t.id, title: t.title }, data, doneQuests);
  }
  const q = data.quests.get(t.id);
  return q ? questToGuide(q) : null;
}

/** Transforme une quête en guide pas à pas : une étape par objectif. */
export function questToGuide(q: Quest): Guide {
  const steps: Guide["steps"] = [];
  if (q.start) {
    steps.push({
      title: "Démarrer la quête",
      text: q.start.npc ? `Parler à ${q.start.npc} pour lancer la quête.` : "Lancer la quête.",
      pos: q.start.pos,
      questId: q.id,
    });
  }
  for (const s of q.steps) {
    for (const o of s.objectives) {
      steps.push({ title: s.name, detail: s.description, text: o.text, pos: o.pos, questId: q.id });
    }
  }
  return { id: `quest:${q.id}`, title: q.name, subtitle: `Quête niveau ${q.level}`, steps: mergeSteps(steps) };
}

/** Normalise un texte pour la recherche (sans accents ni majuscules). */
export const normalize = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
