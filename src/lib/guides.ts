import { progressStore } from "./progress";
import { actionsOf, needsOf, targetKey, type GameData, type GuidePrereq, type GuideStepRef, type OfficialGuide, type RouteTarget } from "./route";
import type { Achievement, AchievementCategory, Dofus, Position, Quest, QuestCategory, Zaap } from "./types";

export type AllData = GameData & {
  questList: Quest[];
  questCategories: Record<number, QuestCategory>;
  achievementList: Achievement[];
  achievementCategories: Record<number, AchievementCategory>;
  dofus: Dofus[];
};

// Les données sont chargées à la demande pour que la fenêtre s'ouvre instantanément.
let cache: Promise<AllData> | null = null;

const COORD = /\[\s*(-?\d{1,3})\s*,\s*(-?\d{1,3})\s*\]/;
/** Première position « [x,y] » d'un texte. */
export function coordIn(text?: string): Position | undefined {
  const m = text ? COORD.exec(text) : null;
  return m ? { x: Number(m[1]), y: Number(m[2]) } : undefined;
}

/** Positions ajoutées par nous (astuces, positions.json) : elles n'ont pas le monde de la carte. */
const guessed = new WeakSet<Position>();

/**
 * Une case ajoutée dans une quête qui se passe dans un autre monde (Xélorium, dimension…) prend le monde
 * de la position du jeu la plus proche dans la quête, pour ne pas proposer un /travel vers Amakna.
 */
function inheritWorld(q: Quest) {
  const list: Position[] = [];
  if (q.start?.pos) list.push(q.start.pos);
  for (const s of q.steps) for (const o of s.objectives) if (o.pos) list.push(o.pos);
  list.forEach((p, i) => {
    if (!guessed.has(p) || p.w) return;
    let ref: Position | undefined;
    for (let j = i - 1; j >= 0 && !ref; j--) if (!guessed.has(list[j])) ref = list[j];
    for (let j = i + 1; j < list.length && !ref; j++) if (!guessed.has(list[j])) ref = list[j];
    if (ref?.w) { p.w = ref.w; p.zone ??= ref.zone; }
  });
}

function fillPosFromHints(q: Quest) {
  const h = q.hints;
  if (!h || h._one) return;
  if (!q.start?.pos) {
    const p = coordIn(h["0"]);
    if (p) q.start = { ...(q.start ?? {}), pos: guessed.add(p) && p };
  }
  let k = 1; // même numérotation que les actions du guide : 0 = démarrer, puis chaque objectif
  for (const s of q.steps) {
    for (const o of s.objectives) {
      if (!o.pos) {
        const p = coordIn(h[String(k)]);
        if (p) guessed.add((o.pos = p));
      }
      k++;
    }
  }
}

/** [x, y, zone ou précision, monde à part (pas de /travel)] */
type ManualPos = [number, number, string?, number?];
/** Positions relevées à la main (src/data/positions.json) pour les derniers objectifs sans case. */
function fillPosManual(quests: Quest[], manual: Record<string, Record<string, ManualPos>>) {
  for (const q of quests) {
    const m = manual[q.id];
    if (!m) continue;
    let k = 1;
    for (const s of q.steps)
      for (const o of s.objectives) {
        const v = m[String(k++)];
        if (v && !o.pos) guessed.add((o.pos = { x: v[0], y: v[1], ...(v[2] ? { zone: v[2] } : {}), ...(v[3] ? { w: v[3] } : {}) }));
      }
  }
}

const NPC_RE = /^(?:Aller voir|Retourner voir|Reparler à|Parler à|Ramener à|Montrer [^à]+ à|Interroger|Questionner)\s+(.+?)(?:\s*:.*|\s+\(\d+e fois\))?$/;
/**
 * « Aller voir X » sans position : si X a une position connue ailleurs (autre objectif ou donneur de quête),
 * on la reprend. Les PNJ bougent rarement d'une quête à l'autre.
 */
function fillPosFromNpcs(quests: Quest[]) {
  const where = new Map<string, Position>();
  const add = (name: string | undefined, pos: Position | undefined) => {
    const k = name?.trim().toLowerCase();
    if (k && pos && !where.has(k)) where.set(k, pos);
  };
  for (const q of quests) {
    add(q.start?.npc, q.start?.pos);
    for (const s of q.steps) for (const o of s.objectives) if (o.pos) add(NPC_RE.exec(o.text)?.[1], o.pos);
  }
  for (const q of quests) {
    for (const s of q.steps) {
      for (const o of s.objectives) {
        if (o.pos) continue;
        const name = NPC_RE.exec(o.text)?.[1]?.trim().toLowerCase();
        const p = name ? where.get(name) ?? where.get(name.replace(/^(le|la|les|l')\s*/, "")) : undefined;
        if (p) o.pos = p;
      }
    }
  }
}

export function loadData(): Promise<AllData> {
  cache ??= Promise.all([
    import("../data/quests.json"),
    import("../data/quest-categories.json"),
    import("../data/achievements.json"),
    import("../data/achievement-categories.json"),
    import("../data/dofus.json"),
    import("../data/zaaps.json"),
    import("../data/dofus-guides.json"),
    import("../data/hints.json"),
    import("../data/subquests.json"),
    import("../data/positions.json"),
  ]).then(([q, qc, a, ac, d, z, g, h, sq, pz]) => {
    const questList = (q.default as Quest[]).sort((x, y) => x.level - y.level || x.name.localeCompare(y.name));
    const hints = h.default as unknown as Record<string, Record<string, string>>;
    for (const x of questList) if (hints[x.id]) x.hints = hints[x.id];
    // Objectifs sans position dans les données du jeu (ex. « Examiner la stèle… ») : on prend la position
    // écrite dans l'astuce de cet objectif, pour avoir la case /travel et un parcours bien ordonné.
    for (const x of questList) fillPosFromHints(x);
    fillPosFromNpcs(questList);
    fillPosManual(questList, pz.default as unknown as Record<string, Record<string, ManualPos>>);
    for (const x of questList) inheritWorld(x);
    // Valeurs : un id, ou "id:n" pour ne faire que les n premières actions de la sous-quête à cet objectif.
    const subs = sq.default as unknown as Record<string, Record<string, (number | string)[]>>;
    for (const x of questList) {
      const m = subs[x.id];
      if (!m) continue;
      const { _keep, ...rest } = m;
      x.subs = {};
      for (const [k, vals] of Object.entries(rest)) {
        x.subs[k] = vals.map((v) => {
          const [id, n] = String(v).split(":").map(Number);
          if (n) ((x.subsUpto ??= {})[k] ??= {})[id] = n;
          return id;
        });
      }
      if (_keep) x.subsKeep = _keep.map(String);
    }
    const achievementList = a.default as Achievement[];
    const dofus = (d.default as Dofus[]).sort((x, y) => x.level - y.level);
    const targetOf = (x: Dofus): RouteTarget | null =>
      x.fromAchievements[0] ? { kind: "achievement", id: x.fromAchievements[0], title: x.name }
        : x.fromQuests[0] ? { kind: "quest", id: x.fromQuests[0], title: x.name, withPrereqs: true } : null;
    const guides = new Map<string, OfficialGuide>();
    // Entrées du guide en jeu qui ne sont pas des objets (ex. Réunification) : ajoutées comme pseudo-Dofus.
    for (const [id, v] of Object.entries(g.default as Record<string, unknown>)) {
      const e = v as { name?: string; level?: number; target?: { achievement?: number; quest?: number } };
      if (!e?.name || dofus.some((x) => x.id === Number(id))) continue;
      dofus.push({ id: Number(id), name: e.name, level: e.level ?? 200,
        fromAchievements: e.target?.achievement ? [e.target.achievement] : [], fromQuests: e.target?.quest ? [e.target.quest] : [] } as Dofus);
    }
    dofus.sort((x, y) => x.level - y.level);
    // Dofus sans source dans les données : le guide en jeu indique le succès (ou la quête) qui le donne.
    for (const [id, v] of Object.entries(g.default as Record<string, unknown>)) {
      const t = (v as { target?: { achievement?: number; quest?: number } })?.target;
      const dof = dofus.find((x) => x.id === Number(id));
      if (!t || !dof || dof.fromAchievements.length + dof.fromQuests.length > 0) continue;
      if (t.achievement) dof.fromAchievements = [t.achievement];
      else if (t.quest) dof.fromQuests = [t.quest];
    }
    type Raw = { target?: { achievement?: number; quest?: number }; prereqs?: { quest?: number; dofus?: number; achievement?: number }[]; steps?: GuideStepRef[] };
    for (const [id, v] of Object.entries(g.default as unknown as Record<string, Raw>)) {
      const dof = dofus.find((x) => x.id === Number(id));
      const t = dof && targetOf(dof);
      if (!t || typeof v !== "object") continue;
      const list: GuidePrereq[] = [];
      for (const p of v.prereqs ?? []) {
        if (p.quest) list.push({ quest: p.quest });
        else if (p.achievement) {
          const a = achievementList.find((x) => x.id === p.achievement);
          if (a) list.push({ achievement: a.id, target: { kind: "achievement", id: a.id, title: a.name } });
        } else if (p.dofus) {
          const pd = dofus.find((x) => x.id === p.dofus);
          const pt = pd && targetOf(pd);
          if (pt) list.push({ dofus: p.dofus, target: pt });
        }
      }
      guides.set(targetKey(t), { prereqs: list, steps: v.steps ?? [] });
    }
    return {
      guides,
      questList,
      quests: new Map(questList.map((x) => [x.id, x])),
      questCategories: qc.default as Record<number, QuestCategory>,
      achievementList,
      achievements: new Map(achievementList.map((x) => [x.id, x])),
      achievementCategories: ac.default as Record<number, AchievementCategory>,
      dofus,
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
    needsOf(data.quests.get(q)!, progressStore.reader()).forEach(walk);
  };
  walk(id);
  progressStore.setQuestsFinished([...all].map((q) => ({ id: q, total: questTotal(data, q) })));
}
