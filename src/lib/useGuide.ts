import { useMemo, useSyncExternalStore } from "react";
import { questTotal, type AllData } from "./guides";
import { progressStore, readerOf, type Change, type Profile } from "./progress";
import { buildRoute, type ProgressReader } from "./route";

/** Quêtes de classe (id de quête → classe), pour ne pas les appliquer à un perso d'une autre classe. */
const classCache = new WeakMap<AllData, Map<number, number>>();
function classQuests(data: AllData) {
  let m = classCache.get(data);
  if (!m) {
    m = new Map();
    for (const q of data.questList) for (const g of q.needOneOf ?? []) for (const a of g) if (a.breed != null) m.set(a.q, a.breed);
    classCache.set(data, m);
  }
  return m;
}

/**
 * Mode équipe : la progression « commune » est celle du perso le moins avancé, pour que le guide
 * attende tout le monde. Une quête de classe ne compte que pour les persos de cette classe.
 */
function teamReader(members: Profile[], data: AllData): ProgressReader {
  const readers = members.map(readerOf);
  const cls = classQuests(data);
  const who = (q: number) => {
    const b = cls.get(q);
    if (b == null) return readers;
    const same = readers.filter((r) => r.breed?.() === b);
    return same.length ? same : readers.slice(0, 1);
  };
  return {
    questDone: (q) => Math.min(...who(q).map((r) => r.questDone(q))),
    isQuestFinished: (q) => who(q).every((r) => r.isQuestFinished(q)),
    isExtraDone: (k) => readers.every((r) => r.isExtraDone(k)),
    breed: () => readers[0].breed?.(),
  };
}

/** Tout ce qu'il faut pour faire avancer un guide suivi (vue normale et mode mini). */
export function useGuide(data: AllData, guideId: string | null) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const active = profile.active.find((a) => a.id === guideId);
  const team = progressStore.teamMembers();
  const teamSig = team.map((p) => `${p.id}:${p.rev ?? p.history.length}`).join("|");
  const reader = team.length ? teamReader(team, data) : progressStore.reader();

  // Recalculé à chaque validation, à partir de l'état réel des quêtes.
  const route = useMemo(
    () => (active ? buildRoute(active.target, data, reader, active.lastPos) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active?.target, data, profile.progress, teamSig],
  );
  const step = route?.steps[0];

  /** Où en est chaque perso de l'équipe sur l'étape affichée (déjà fait ou pas). */
  const teamStatus = team.map((p) => {
    const r = readerOf(p);
    let done = false;
    if (step?.extraKey) done = r.isExtraDone(step.extraKey);
    else if (step?.questId !== undefined) {
      const b = classQuests(data).get(step.questId);
      if (b != null && r.breed?.() !== b) return { id: p.id, name: p.name, done: true, skip: true };
      done = r.isQuestFinished(step.questId) || r.questDone(step.questId) > reader.questDone(step.questId);
    }
    return { id: p.id, name: p.name, done, skip: false };
  });

  const validate = () => {
    if (!step || !guideId) return;
    if (team.length) {
      // Chaque perso en retard avance jusqu'au même point ; ceux déjà plus loin ne bougent pas.
      const cls = classQuests(data);
      const per = team.map((p) => {
        const r = readerOf(p);
        const changes: Change[] = [];
        const bump = (qid: number, n: number) => {
          const b = cls.get(qid);
          if (b != null && r.breed?.() !== b) return;
          const total = questTotal(data, qid);
          if (r.isQuestFinished(qid) || r.questDone(qid) >= n) return;
          changes.push({ key: `quest:${qid}`, step: Math.min(n, total), done: n >= total });
        };
        if (step.extraKey) {
          if (!r.isExtraDone(step.extraKey)) changes.push({ key: step.extraKey, step: 1, done: true });
        } else if (step.questId !== undefined) {
          bump(step.questId, Math.min(reader.questDone(step.questId) + (step.advance ?? 1), questTotal(data, step.questId)));
          for (const pq of step.alsoQuests ?? []) bump(pq, Math.min(reader.questDone(pq) + 1, questTotal(data, pq)));
        }
        return { pid: p.id, changes };
      });
      progressStore.advanceTeam(guideId, per, step.pos);
      return;
    }
    if (step.extraKey) {
      progressStore.advance(guideId, [{ key: step.extraKey, step: 1, done: true }], step.pos);
    } else if (step.questId !== undefined) {
      const total = questTotal(data, step.questId);
      const n = Math.min(reader.questDone(step.questId) + (step.advance ?? 1), total);
      const changes = [{ key: `quest:${step.questId}`, step: n, done: n >= total }];
      // Dernière étape d'une quête faite pendant une autre : la quête « parente » avance aussi.
      for (const pq of step.alsoQuests ?? []) {
        const pt = questTotal(data, pq);
        const pn = Math.min(reader.questDone(pq) + 1, pt);
        changes.push({ key: `quest:${pq}`, step: pn, done: pn >= pt });
      }
      progressStore.advance(guideId, changes, step.pos);
    }
  };
  const back = () => guideId && progressStore.undo(guideId);

  const q = step?.questId !== undefined ? data.quests.get(step.questId) : undefined;
  const qTotal = q ? questTotal(data, q.id) : 0;
  const qDone = q ? Math.min(reader.questDone(q.id), qTotal) : 0;
  const pct = route?.totalActions ? Math.round((route.doneActions / route.totalActions) * 100) : 0;

  return { active, route, step, validate, back, q, qTotal, qDone, pct, canUndo: (active?.undo.length ?? 0) > 0, teamStatus };
}

/** Copie la commande /travel dans le presse-papiers. */
export async function copyTravel(pos?: { x: number; y: number }) {
  if (!pos) return false;
  try {
    await navigator.clipboard.writeText(`/travel ${pos.x},${pos.y}`);
    return true;
  } catch {
    return false;
  }
}

/** Guide détaillé d'une quête sur Dofus pour les Noobs (recherche par nom). */
export function questGuideUrl(name: string) {
  return `https://www.dofuspourlesnoobs.com/apps/search?q=${encodeURIComponent(name)}`;
}
export async function openGuide(name: string) {
  const url = questGuideUrl(name);
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}
