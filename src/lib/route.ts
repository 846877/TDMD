// Calcul des parcours optimisés.
//
// 1. On rassemble tout ce qu'il faut pour un objectif (un Dofus, un succès, une quête) :
//    les quêtes demandées, les sous-succès, et récursivement les quêtes prérequises.
// 2. On ordonne ensuite les actions en "entrelaçant" les quêtes comme un joueur
//    efficace : à chaque instant on choisit, parmi les actions possibles (objectif d'une
//    quête en cours, ou démarrage d'une quête dont les prérequis sont faits), celle qui
//    coûte le moins de déplacement depuis la position actuelle, zaaps compris.

import type { Achievement, Guide, GuideStep, Position, Quest, Zaap } from "./types";

export type GameData = {
  quests: Map<number, Quest>;
  achievements: Map<number, Achievement>;
  zaaps: Zaap[];
};

export type RouteTarget = { kind: "achievement" | "quest"; id: number; title: string };

export type Route = Guide & {
  questCount: number;
  /** Cases parcourues estimées (marche + zaaps). */
  travel: number;
  /** Objectifs de succès sans quête associée (ex. vaincre un boss), à faire à côté. */
  extra: string[];
};

/** Nombre max de quêtes menées en parallèle (au-delà, ça devient illisible). */
const MAX_ACTIVE = 4;
/** Coût d'un trajet en zaap (ouvrir l'interface, charger la carte), en "cases". */
const ZAAP_COST = 4;

const dist = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function travelCost(from: Position | undefined, to: Position | undefined, zaaps: Zaap[]) {
  if (!from || !to) return 0;
  const walk = dist(from, to);
  let viaZaap = Infinity;
  for (const z of zaaps) viaZaap = Math.min(viaZaap, ZAAP_COST + dist(z, to));
  return Math.min(walk, viaZaap);
}

/** Toutes les quêtes nécessaires à la cible, prérequis compris. */
export function collect(target: RouteTarget, data: GameData, done: Set<number>) {
  const quests = new Set<number>();
  const extra: string[] = [];
  const seenAch = new Set<number>();

  const addQuest = (id: number) => {
    if (quests.has(id) || done.has(id) || !data.quests.has(id)) return;
    quests.add(id);
    for (const p of data.quests.get(id)!.needQuests) addQuest(p);
  };
  const addAch = (id: number) => {
    if (seenAch.has(id)) return;
    seenAch.add(id);
    const a = data.achievements.get(id);
    if (!a) return;
    for (const o of a.objectives) {
      if (o.quest) addQuest(o.quest);
      else if (o.achievement) addAch(o.achievement);
      else if (o.name) extra.push(`${a.name} : ${o.name}`);
    }
  };

  if (target.kind === "quest") addQuest(target.id);
  else addAch(target.id);
  return { quests, extra };
}

type Action = { quest: Quest; kind: "start" | "objective"; obj?: number; pos?: Position; text: string };

export function buildRoute(
  target: RouteTarget,
  data: GameData,
  done: Set<number>,
  startPos?: Position,
): Route {
  const { quests: needed, extra } = collect(target, data, done);

  // État de chaque quête : non démarrée, ou étape en cours + objectifs faits.
  const state = new Map<number, { step: number; doneObj: Set<number> } | "todo" | "done">();
  for (const id of needed) state.set(id, "todo");

  const finished = (id: number) => done.has(id) || state.get(id) === "done" || !needed.has(id);
  const active = () => [...state.entries()].filter(([, s]) => typeof s === "object").length;

  const steps: GuideStep[] = [];
  let pos = startPos;
  let travel = 0;
  let lastQuest = -1;

  for (let guard = 0; guard < 20000; guard++) {
    const candidates: Action[] = [];
    for (const [id, s] of state) {
      const q = data.quests.get(id)!;
      if (s === "done") continue;
      if (s === "todo") {
        if (active() >= MAX_ACTIVE) continue;
        if (!q.needQuests.every(finished)) continue;
        candidates.push({ quest: q, kind: "start", pos: q.start?.pos, text: q.start?.npc ? `Parler à ${q.start.npc} pour lancer la quête.` : "Lancer la quête." });
        continue;
      }
      const step = q.steps[s.step];
      step?.objectives.forEach((o, i) => {
        if (!s.doneObj.has(i)) candidates.push({ quest: q, kind: "objective", obj: i, pos: o.pos, text: o.text });
      });
    }
    if (candidates.length === 0) break;

    // Le moins de déplacement possible ; à égalité, on continue la même quête,
    // puis on préfère les quêtes de plus bas niveau.
    let best = candidates[0];
    let bestScore = Infinity;
    for (const c of candidates) {
      const score =
        travelCost(pos, c.pos, data.zaaps) +
        (c.quest.id === lastQuest ? -0.5 : 0) +
        c.quest.level * 0.01 +
        (c.kind === "start" ? 0.3 : 0); // finir avant de commencer autre chose
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }

    const q = best.quest;
    const s = state.get(q.id)!;
    let title = q.name;
    let detail: string | undefined;
    if (best.kind === "start") {
      state.set(q.id, { step: 0, doneObj: new Set() });
      if (q.steps.length === 0) state.set(q.id, "done");
    } else if (typeof s === "object") {
      const step = q.steps[s.step];
      title = `${q.name} · ${step.name}`;
      detail = step.description;
      s.doneObj.add(best.obj!);
      if (s.doneObj.size >= step.objectives.length) {
        s.step++;
        s.doneObj = new Set();
        if (s.step >= q.steps.length) state.set(q.id, "done");
      }
    }
    travel += travelCost(pos, best.pos, data.zaaps);
    if (best.pos) pos = best.pos;
    lastQuest = q.id;
    steps.push({ title, detail, text: best.text, pos: best.pos, questId: q.id });
  }

  // Quêtes jamais démarrables (prérequis introuvables dans les données) : on le signale.
  for (const [id, s] of state) {
    if (s === "todo") extra.push(`Quête « ${data.quests.get(id)!.name} » : prérequis non trouvés dans les données.`);
  }
  for (const e of extra) steps.push({ title: "À faire en plus", text: e });

  const merged = mergeSteps(steps);

  return {
    id: `route:${target.kind}:${target.id}`,
    title: target.title,
    subtitle: `${needed.size} quêtes · ${merged.length} étapes`,
    steps: merged,
    questCount: needed.size,
    travel,
    extra,
  };
}

/** Regroupe les actions successives d'une même quête au même endroit en un seul écran. */
export function mergeSteps(steps: GuideStep[]): GuideStep[] {
  const merged: GuideStep[] = [];
  for (const st of steps) {
    const prev = merged[merged.length - 1];
    if (
      prev && st.questId !== undefined && prev.questId === st.questId && prev.pos && st.pos &&
      prev.pos.x === st.pos.x && prev.pos.y === st.pos.y
    ) {
      const lines = prev.lines ?? [prev.text];
      if (!lines.includes(st.text)) lines.push(st.text);
      prev.lines = lines;
      prev.title = st.title;
      prev.detail = st.detail ?? prev.detail;
    } else merged.push({ ...st });
  }
  return merged;
}
