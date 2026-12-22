// Calcul des parcours optimisés.
//
// La progression est enregistrée PAR QUÊTE (nombre d'actions faites), pas par guide.
// Un parcours n'est donc jamais "figé" : il est recalculé à partir de l'état des quêtes.
// Conséquences : on peut suivre plusieurs Dofus en même temps, cocher une quête à la main,
// fermer l'application… tout reste cohérent.
//
// 1. On rassemble tout ce qu'il faut pour un objectif (un Dofus, un succès, une quête) :
//    les quêtes demandées, les sous-succès, et récursivement les quêtes prérequises.
// 2. On ordonne les actions restantes en "entrelaçant" les quêtes comme un joueur
//    efficace : à chaque instant on choisit, parmi les actions possibles (action suivante
//    d'une quête en cours, ou démarrage d'une quête dont les prérequis sont faits), celle
//    qui coûte le moins de déplacement depuis la position actuelle, zaaps compris.

import type { Achievement, GuideStep, Position, Quest, Zaap } from "./types";

/** Prérequis exacts d'un objectif, repris du guide officiel en jeu. */
export type GuidePrereq = { quest: number } | { dofus?: number; achievement?: number; target: RouteTarget };

/** Étape officielle (guide en jeu) : un succès entier ou une quête seule. */
export type GuideStepRef = { achievement: number } | { quest: number };
export type OfficialGuide = { prereqs: GuidePrereq[]; steps: GuideStepRef[] };

export type GameData = {
  quests: Map<number, Quest>;
  achievements: Map<number, Achievement>;
  zaaps: Zaap[];
  /** Prérequis officiels, par cible ("achievement:5162", "quest:2051"). */
  guides?: Map<string, OfficialGuide>;
};

export const targetKey = (t: Pick<RouteTarget, "kind" | "id">) => `${t.kind}:${t.id}`;

export type RouteTarget = {
  kind: "achievement" | "quest";
  id: number;
  title: string;
  /** Pour une quête seule : inclure ou non ses prérequis. */
  withPrereqs?: boolean;
};

/** État d'avancement, lu dans le stockage. */
export type ProgressReader = {
  /** Nombre d'actions faites dans la quête (début compris). */
  questDone(id: number): number;
  isQuestFinished(id: number): boolean;
  isExtraDone(key: string): boolean;
  /** Classe du personnage (id DofusDB), si le joueur l'a choisie. */
  breed?(): number | undefined;
};

/** Les classes du jeu (id DofusDB). */
export const BREEDS: [number, string][] = [
  [1, "Féca"], [2, "Osamodas"], [3, "Enutrof"], [4, "Sram"], [5, "Xélor"], [6, "Ecaflip"], [7, "Eniripsa"],
  [8, "Iop"], [9, "Crâ"], [10, "Sadida"], [11, "Sacrieur"], [12, "Pandawa"], [13, "Roublard"], [14, "Zobal"],
  [15, "Steamer"], [16, "Eliotrope"], [17, "Huppermage"], [18, "Ouginak"], [20, "Forgelance"], [21, "Bellaphone"],
];

/**
 * Prérequis effectifs d'une quête. Pour un choix « l'une ou l'autre » : celle déjà commencée,
 * sinon celle de la classe du personnage, sinon la première. Sans classe choisie, un choix
 * par classe n'impose rien (le guide demande alors la classe).
 */
export function needsOf(q: Quest, progress?: ProgressReader): number[] {
  if (!q.needOneOf) return q.needQuests;
  const out = [...q.needQuests];
  for (const g of q.needOneOf) {
    const started = progress && g.find((a) => progress.isQuestFinished(a.q) || progress.questDone(a.q) > 0);
    if (started) out.push(started.q);
    else if (g.some((a) => a.breed != null)) {
      const b = progress?.breed?.();
      const mine = b ? g.find((a) => a.breed === b) : undefined;
      if (mine) out.push(mine.q);
    } else out.push(g[0].q);
  }
  return out;
}
/** Vrai si la quête attend un choix de classe que le joueur n'a pas encore fait. */
const breedMissing = (q: Quest, progress?: ProgressReader) =>
  !!q.needOneOf?.some((g) => g.some((a) => a.breed != null)) && !progress?.breed?.() &&
  !q.needOneOf.some((g) => g.some((a) => progress?.isQuestFinished(a.q) || (progress?.questDone(a.q) ?? 0) > 0));

export type Extra = { key: string; text: string };

export type Route = {
  id: string;
  title: string;
  /** Étapes restantes, la première est l'étape actuelle. */
  steps: GuideStep[];
  /** Toutes les quêtes du parcours : terminées d'abord, puis dans l'ordre du parcours. */
  quests: number[];
  /** Quêtes demandées directement par l'objectif ; les autres sont des prérequis. */
  direct: Set<number>;
  /** Quêtes venant des prérequis officiels (guide en jeu), à faire avant tout le reste. */
  official: Set<number>;
  /** Succès parcourus pour l'objectif (servent à regrouper les quêtes par étape). */
  achs: Set<number>;
  extras: Extra[];
  /** Le parcours passe par une quête de classe : il faut choisir la classe du personnage. */
  needsBreed?: boolean;
  totalActions: number;
  doneActions: number;
  questsDone: number;
};

/** Nombre max de quêtes menées en parallèle (au-delà, ça devient illisible). */
const MAX_ACTIVE = 4;
/** Coût d'un trajet en zaap (ouvrir l'interface, charger la carte), en "cases". */
const ZAAP_COST = 4;

const dist = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function travelCost(from: Position | undefined, to: Position | undefined, zaaps: Zaap[]) {
  if (!from || !to) return 0;
  // Changer de monde (temple, dimension…) : coût fixe, les zaaps ne servent pas.
  if ((from.w ?? 0) !== (to.w ?? 0)) return 15;
  const walk = dist(from, to);
  let viaZaap = Infinity;
  for (const z of zaaps) viaZaap = Math.min(viaZaap, ZAAP_COST + dist(z, to));
  return Math.min(walk, viaZaap);
}

type QAction = { text: string; pos?: Position; title: string; detail?: string; goal?: string; sub?: number[]; upto?: Record<number, number>; keep?: boolean };

/** Avec une astuce, c'est elle la consigne ; l'objectif du jeu reste affiché en petit. */
const withHint = (a: QAction, hint?: string, keepGoal = true): QAction =>
  hint ? { ...a, text: hint, goal: keepGoal ? a.text : undefined } : a;

/**
 * Comment lancer la quête. Quand le jeu ne donne ni PNJ ni carte de départ (≈ 220 quêtes),
 * on part du premier objectif : c'est là que la quête se déclenche. Si un objectif dit
 * « Retourner voir X », X est le donneur de quête ; sinon elle part d'une affiche ou d'un objet.
 */
function startAction(q: Quest): { text: string; pos?: Position; detail?: string } {
  if (q.start?.npc) return { text: `Parler à ${q.start.npc} pour lancer la quête.`, pos: q.start.pos };
  const objs = q.steps.flatMap((s) => s.objectives);
  const first = objs.find((o) => o.pos) ?? objs[0];
  const pos = q.start?.pos ?? first?.pos;
  const giver = objs.map((o) => /^Retourner voir (.+)$/.exec(o.text)?.[1]).find(Boolean);
  const where = pos ? `Aller en [${pos.x},${pos.y}]${pos.zone ? ` (${pos.zone})` : ""}` : "Aller sur place";
  const text = giver
    ? `${where} et parler à ${giver} pour lancer la quête (si rien ne se passe, cherche une affiche ou un objet à cliquer).`
    : `${where} : pas de PNJ, la quête se lance en cliquant sur un élément sur place (affiche, panneau, objet…).`;
  return { text, pos, detail: q.steps[0]?.description };
}

/** Les actions d'une quête, dans l'ordre : la démarrer, puis chaque objectif. */
export function questActions(q: Quest): QAction[] {
  const out: QAction[] = [withHint({ title: q.name, ...startAction(q) }, q.hints?.["0"], false)];
  // Objectifs au choix (ex. un PNJ par classe) : une seule action décrite dans hints._one.
  if (q.hints?._one) {
    out.push(withHint({ title: q.name, detail: q.steps[0]?.description, text: q.hints._one }, q.hints["1"]));
    return out;
  }
  let prev: { text: string; pos?: Position; n: number } | undefined;
  for (const s of q.steps) {
    for (const o of s.objectives) {
      // Même objectif plusieurs fois de suite (étapes du jeu) : on numérote pour ne pas croire à un bug.
      const n = prev?.text === o.text ? prev.n + 1 : 1;
      const moved = n > 1 && !!o.pos && !!prev?.pos && (o.pos.x !== prev.pos.x || o.pos.y !== prev.pos.y);
      const text = n > 1 ? `${o.text} (${n}e fois${moved ? ", autre endroit" : ""})` : o.text;
      prev = { text: o.text, pos: o.pos, n };
      out.push(withHint({
        title: s.name === q.name ? q.name : `${q.name} · ${s.name}`,
        detail: s.description,
        text,
        pos: o.pos,
      }, q.hints?.[String(out.length)]));
    }
  }
  // Objectifs « fais la quête X » : les étapes de X sont intégrées à cet endroit du parcours.
  for (const [k, ids] of Object.entries(q.subs ?? {})) {
    const a = out[Number(k)];
    if (a) out[Number(k)] = { ...a, sub: ids, upto: q.subsUpto?.[k], keep: q.subsKeep?.includes(k) };
  }
  return out;
}

const actionsCache = new WeakMap<Quest, QAction[]>();
export function actionsOf(q: Quest) {
  let a = actionsCache.get(q);
  if (!a) actionsCache.set(q, (a = questActions(q)));
  return a;
}

/** Toutes les quêtes nécessaires à la cible, prérequis compris. */
export function collect(target: RouteTarget, data: GameData, progress?: ProgressReader) {
  const quests = new Set<number>();
  /** Quêtes demandées directement par l'objectif (les autres sont des prérequis). */
  const direct = new Set<number>();
  const extras: Extra[] = [];
  const seenAch = new Set<number>();
  let needsBreed = false;

  const addQuest = (id: number, prereqs = true, isDirect = false) => {
    if (isDirect) direct.add(id);
    if (quests.has(id) || !data.quests.has(id)) return;
    quests.add(id);
    const q = data.quests.get(id)!;
    // Quêtes à faire pendant un objectif de celle-ci : elles font partie du parcours.
    for (const ids of Object.values(q.subs ?? {})) for (const s of ids) addQuest(s);
    if (!prereqs) return;
    if (breedMissing(q, progress)) needsBreed = true;
    for (const p of needsOf(q, progress)) addQuest(p);
  };
  const addAch = (id: number) => {
    if (seenAch.has(id)) return;
    seenAch.add(id);
    const a = data.achievements.get(id);
    if (!a) return;
    let n = 0;
    a.objectives.forEach((o, i) => {
      if (o.quest) addQuest(o.quest, true, true);
      else if (o.achievement) addAch(o.achievement);
      else if (o.name) extras.push({ key: `ach:${id}:${i}`, text: o.name === a.name ? o.name : `${a.name} : ${o.name}` });
      else return;
      n++;
    });
    // Succès sans objectif détaillé : une seule case « succès fait ».
    if (n === 0) extras.push({ key: `achdone:${id}`, text: a.name });
  };

  const guide = data.guides?.get(targetKey(target));
  // Prérequis officiels d'abord : leurs quêtes leur appartiennent, même si l'objectif les demande aussi.
  for (const p of guide?.prereqs ?? []) {
    if ("quest" in p) addQuest(p.quest);
    else if (p.target.kind === "quest") addQuest(p.target.id);
    else addAch(p.target.id);
  }
  const official = new Set(quests);
  const officialAchs = new Set(seenAch);

  if (target.kind === "quest") addQuest(target.id, target.withPrereqs ?? false, true);
  else addAch(target.id);
  // Étapes officielles : chaque succès d'étape est fait en entier, comme dans le guide du jeu.
  for (const st of guide?.steps ?? []) {
    if ("achievement" in st) addAch(st.achievement);
    else addQuest(st.quest, true, true);
  }
  const achs = new Set([...seenAch].filter((a) => !officialAchs.has(a)));
  return { quests, extras, direct, official, achs, needsBreed };
}

export function routeId(t: RouteTarget) {
  return t.kind === "quest" && !t.withPrereqs ? `quest:${t.id}` : `route:${t.kind}:${t.id}`;
}

export function buildRoute(target: RouteTarget, data: GameData, progress: ProgressReader, startPos?: Position): Route {
  const { quests: needed, extras, direct, official, achs, needsBreed } = collect(target, data, progress);
  const total = (id: number) => actionsOf(data.quests.get(id)!).length;

  // Avancement de chaque quête (nombre d'actions faites).
  const doneCount = new Map<number, number>();
  const finishedAtStart = new Set<number>();
  let totalActions = 0;
  let doneActions = 0;
  for (const id of needed) {
    const n = total(id);
    const d = progress.isQuestFinished(id) ? n : Math.min(progress.questDone(id), n);
    doneCount.set(id, d);
    totalActions += n;
    doneActions += d;
    if (d >= n) finishedAtStart.add(id);
  }
  for (const e of extras) {
    totalActions++;
    if (progress.isExtraDone(e.key)) doneActions++;
  }

  // Sous-quêtes : faites quand leur quête « parente » arrive à l'objectif qui les demande.
  const subParent = new Map<number, number>();
  for (const id of needed) {
    const q = data.quests.get(id)!;
    for (const [k, ids] of Object.entries(q.subs ?? {})) {
      for (const s of ids) {
        if (!needed.has(s)) continue;
        subParent.set(s, id);
        // Objectif déjà validé : ses sous-quêtes sont forcément faites.
        const ds = doneCount.get(s)!;
        const lim = Math.min(q.subsUpto?.[k]?.[s] ?? total(s), total(s));
        if (doneCount.get(id)! > Number(k) && ds < lim) {
          doneActions += lim - ds;
          doneCount.set(s, lim);
          if (lim >= total(s)) finishedAtStart.add(s);
        }
      }
    }
  }
  /** Sous-quête encore à faire pour cet objectif (en entier, ou jusqu'à « upto » actions). */
  const subLeft = (a: QAction, s: number) =>
    needed.has(s) && doneCount.get(s)! < Math.min(a.upto?.[s] ?? total(s), total(s));

  const finished = (id: number) => !needed.has(id) || progress.isQuestFinished(id) || doneCount.get(id)! >= total(id);

  let officialLeft = -1;
  const officialDone = () => {
    if (officialLeft !== 0) officialLeft = [...official].filter((q) => doneCount.get(q)! < total(q)).length;
    return officialLeft === 0;
  };

  const raw: GuideStep[] = [];
  const order: number[] = [];
  let pos = startPos;
  let lastQuest = -1;

  /** Action suivante d'une quête, en descendant dans ses sous-quêtes en cours ; chain = quêtes parentes. */
  const pick = (id: number, depth = 0): { id: number; a: QAction; chain: number[] } | null => {
    const a = actionsOf(data.quests.get(id)!)[doneCount.get(id)!];
    const left = depth < 4 ? (a.sub ?? []).filter((s) => subLeft(a, s)) : [];
    if (!left.length) return { id, a, chain: [] };
    // Sous-quête dont les autres prérequis ne sont pas faits : on attend (ils passent avant dans le parcours).
    const s = left.find((x) => doneCount.get(x)! > 0 || needsOf(data.quests.get(x)!, progress).every((p) => p === id || finished(p)));
    if (s === undefined) return null;
    const r = pick(s, depth + 1);
    return r && { ...r, chain: [...r.chain, id] };
  };

  for (let guard = 0; guard < 30000; guard++) {
    const offOk = officialDone();
    let active = 0;
    for (const [id, d] of doneCount) if (d > 0 && d < total(id)) active++;

    let best: { id: number; a: QAction; chain: number[] } | null = null;
    let bestScore = Infinity;
    for (const [id, d] of doneCount) {
      const q = data.quests.get(id)!;
      const acts = actionsOf(q);
      if (d >= acts.length) continue;
      // Sous-quête : elle passe par sa quête parente tant que celle-ci n'est pas finie.
      const par = subParent.get(id);
      if (par !== undefined && !finished(par)) continue;
      if (d === 0 && (active >= MAX_ACTIVE || !needsOf(q, progress).every(finished) || breedMissing(q, progress))) continue;
      // Les prérequis officiels passent avant les étapes de l'objectif.
      if (d === 0 && !official.has(id) && !offOk) continue;
      const pk = pick(id);
      if (!pk) continue;
      const a = pk.a;
      // Le moins de déplacement possible ; à égalité, on continue la même quête,
      // on finit avant de commencer autre chose, puis on préfère les bas niveaux.
      const score =
        travelCost(pos, a.pos, data.zaaps) + (id === lastQuest ? -0.5 : 0) + q.level * 0.01 + (d === 0 ? 0.3 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = pk.chain.length ? pk : { id, a, chain: [] };
      }
    }
    if (!best) break;

    doneCount.set(best.id, doneCount.get(best.id)! + 1);
    // Sous-quête terminée : l'objectif de la quête parente est validé avec elle (sauf s'il demande autre chose).
    const also: number[] = [];
    let child = best.id;
    for (const p of best.chain) {
      const pa = actionsOf(data.quests.get(p)!)[doneCount.get(p)!];
      if (!pa || pa.keep || !pa.sub?.includes(child) || pa.sub.some((s) => subLeft(pa, s))) break;
      doneCount.set(p, doneCount.get(p)! + 1);
      also.push(p);
      child = p;
    }
    const top = best.chain[best.chain.length - 1];
    for (const id of [...best.chain].reverse()) if (!order.includes(id)) order.push(id);
    if (!order.includes(best.id)) order.push(best.id);
    if (best.a.pos) pos = best.a.pos;
    lastQuest = top ?? best.id;
    const title = top !== undefined ? `${data.quests.get(top)!.name} → ${best.a.title}` : best.a.title;
    raw.push({
      title, detail: best.a.detail, goal: best.a.goal, text: best.a.text, pos: best.a.pos, questId: best.id, advance: 1,
      ...(also.length ? { alsoQuests: also } : {}),
    });
  }

  // Quêtes jamais démarrables (prérequis introuvables dans les données) : à la fin de la liste.
  for (const [id, d] of doneCount) if (d < total(id) && !order.includes(id)) order.push(id);
  for (const e of extras) {
    if (!progress.isExtraDone(e.key)) raw.push({ title: "Objectif de succès", text: e.text, extraKey: e.key });
  }

  const doneFirst = [...finishedAtStart].sort((a, b) => data.quests.get(a)!.level - data.quests.get(b)!.level);
  return {
    id: routeId(target),
    title: target.title,
    // Une action par étape : la suivante n'apparaît qu'une fois celle-ci validée.
    steps: raw,
    quests: [...doneFirst, ...order],
    direct,
    official,
    achs,
    extras,
    needsBreed,
    totalActions,
    doneActions,
    questsDone: finishedAtStart.size,
  };
}

/** Regroupe les actions successives d'une même quête au même endroit en un seul écran. */
export function mergeSteps(steps: GuideStep[]): GuideStep[] {
  const merged: GuideStep[] = [];
  for (const st of steps) {
    const prev = merged[merged.length - 1];
    if (
      prev && st.questId !== undefined && prev.questId === st.questId && prev.pos && st.pos &&
      prev.pos.x === st.pos.x && prev.pos.y === st.pos.y && prev.pos.w === st.pos.w
    ) {
      const lines = prev.lines ?? [prev.text];
      if (!lines.includes(st.text)) lines.push(st.text);
      prev.lines = lines;
      prev.title = st.title;
      prev.detail = st.detail ?? prev.detail;
      prev.advance = (prev.advance ?? 1) + (st.advance ?? 1);
      if (st.alsoQuests) prev.alsoQuests = [...(prev.alsoQuests ?? []), ...st.alsoQuests];
    } else merged.push({ ...st });
  }
  return merged;
}

/** Avancement d'une cible sans calculer l'ordre du parcours (rapide, pour les listes). */
export function targetProgress(target: RouteTarget, data: GameData, progress: ProgressReader) {
  const { quests, extras } = collect(target, data, progress);
  let total = 0;
  let done = 0;
  let questsDone = 0;
  // Sous-quêtes dont l'objectif parent est déjà validé : comptées comme faites (comme dans buildRoute).
  const passed = new Set<number>();
  for (const id of quests) {
    const q = data.quests.get(id)!;
    const dp = progress.isQuestFinished(id) ? Infinity : progress.questDone(id);
    for (const [k, ids] of Object.entries(q.subs ?? {})) if (dp > Number(k)) ids.forEach((s) => { if (!q.subsUpto?.[k]?.[s]) passed.add(s); });
  }
  for (const id of quests) {
    const n = actionsOf(data.quests.get(id)!).length;
    const d = progress.isQuestFinished(id) || passed.has(id) ? n : Math.min(progress.questDone(id), n);
    total += n;
    done += d;
    if (d >= n) questsDone++;
  }
  for (const e of extras) {
    total++;
    if (progress.isExtraDone(e.key)) done++;
  }
  return { quests: quests.size, questsDone, pct: total ? Math.round((done / total) * 100) : 0 };
}
