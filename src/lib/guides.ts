import { progressStore } from "./progress";
import { actionsOf, type GameData, type RouteTarget } from "./route";
import type { Achievement, AchievementCategory, Dofus, Quest, QuestCategory, Zaap } from "./types";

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

/** Nombre total d'actions d'une quête (la démarrer + chaque objectif). */
export const questTotal = (data: AllData, id: number) => {
  const q = data.quests.get(id);
  return q ? actionsOf(q).length : 1;
};

/** Le Dofus donné par un succès ou une quête, s'il y en a un (pour afficher son image). */
export function dofusFor(data: AllData, t: RouteTarget) {
  return data.dofus.find((d) => (t.kind === "achievement" ? d.fromAchievements : d.fromQuests).includes(t.id));
}

/** Normalise un texte pour la recherche (sans accents ni majuscules). */
export const normalize = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Coche une quête comme faite. Ses prérequis le sont forcément aussi dans le jeu :
 * on les coche avec elle (décocher ne touche qu'à la quête elle-même).
 */
export function setQuestDone(data: AllData, id: number, done: boolean) {
  if (!done) return progressStore.setQuestFinished(id, false, questTotal(data, id));
  const all = new Set<number>();
  const walk = (q: number) => {
    if (all.has(q) || !data.quests.has(q)) return;
    all.add(q);
    data.quests.get(q)!.needQuests.forEach(walk);
  };
  walk(id);
  progressStore.setQuestsFinished([...all].map((q) => ({ id: q, total: questTotal(data, q) })));
}
