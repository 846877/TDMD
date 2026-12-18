import { useMemo, useSyncExternalStore } from "react";
import { IconCheck } from "../components/Icons";
import { DofusImage } from "../components/TargetIcon";
import type { AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import { targetProgress, type RouteTarget } from "../lib/route";

export function DofusTab({ data, overview }: { data: AllData; overview: (t: RouteTarget) => void }) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());

  // On garde un seul Dofus par nom (certains existent en double dans les données).
  const dofus = useMemo(() => {
    const seen = new Map<string, (typeof data.dofus)[number]>();
    for (const d of data.dofus) {
      const prev = seen.get(d.name);
      const has = (x: typeof d) => x.fromAchievements.length + x.fromQuests.length > 0;
      if (!prev || (!has(prev) && has(d))) seen.set(d.name, d);
    }
    return [...seen.values()];
  }, [data]);

  const list = useMemo(() => {
    const reader = progressStore.reader();
    return dofus.map((d) => {
      const a = d.fromAchievements[0];
      const q = d.fromQuests[0];
      const target: RouteTarget | null = a
        ? { kind: "achievement", id: a, title: d.name }
        : q
          ? { kind: "quest", id: q, title: d.name, withPrereqs: true }
          : null;
      return { ...d, target, prog: target ? targetProgress(target, data, reader) : null };
    });
  }, [dofus, data, profile.progress]);

  const owned = list.filter((d) => d.prog && d.prog.pct >= 100).length;

  return (
    <div className="tab">
      <p className="intro">
        Clique sur un Dofus pour voir toutes ses quêtes, cocher celles déjà faites et lancer le guide optimisé.
      </p>
      <small className="muted">{owned} Dofus terminés sur {list.filter((d) => d.target).length} disponibles</small>
      <div className="dofus-grid">
        {list.map((d) => (
          <button key={d.id} className={`dofus ${d.prog?.pct === 100 ? "is-complete" : ""}`} disabled={!d.target}
            onClick={() => d.target && overview(d.target)}>
            {d.prog?.pct === 100 && <span className="corner"><IconCheck size={12} /></span>}
            <DofusImage id={d.id} name={d.name} />
            <strong>{d.name}</strong>
            {d.prog ? (
              <>
                <span className="mini-bar"><span style={{ width: `${d.prog.pct}%` }} /></span>
                <small>{d.prog.quests > 0 ? `${d.prog.questsDone}/${d.prog.quests} quêtes` : `Objectifs · ${d.prog.pct}%`}</small>
              </>
            ) : (
              <span className="badge dim">Bientôt</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
