import { useMemo, useSyncExternalStore } from "react";
import { questTotal, type AllData } from "./guides";
import { progressStore } from "./progress";
import { buildRoute } from "./route";

/** Tout ce qu'il faut pour faire avancer un guide suivi (vue normale et mode mini). */
export function useGuide(data: AllData, guideId: string | null) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const active = profile.active.find((a) => a.id === guideId);

  // Recalculé à chaque validation, à partir de l'état réel des quêtes.
  const route = useMemo(
    () => (active ? buildRoute(active.target, data, progressStore.reader(), active.lastPos) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active?.target, data, profile.progress],
  );
  const step = route?.steps[0];
  const reader = progressStore.reader();

  const validate = () => {
    if (!step || !guideId) return;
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

  return { active, route, step, validate, back, q, qTotal, qDone, pct, canUndo: (active?.undo.length ?? 0) > 0 };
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
