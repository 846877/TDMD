import { useMemo, useState } from "react";
import { DofusEgg, dofusColor, IconRoute } from "../components/Icons";
import type { AllData, GuideTarget } from "../lib/guides";
import { collect } from "../lib/route";

export function DofusTab({ data, open }: { data: AllData; open: (t: GuideTarget) => void }) {
  // On garde un seul Dofus par nom (certains existent en double dans les données).
  const list = useMemo(() => {
    const seen = new Map<string, (typeof data.dofus)[number]>();
    for (const d of data.dofus) {
      const prev = seen.get(d.name);
      const has = (x: typeof d) => x.fromAchievements.length + x.fromQuests.length > 0;
      if (!prev || (!has(prev) && has(d))) seen.set(d.name, d);
    }
    return [...seen.values()].map((d) => {
      const a = d.fromAchievements[0];
      const q = d.fromQuests[0];
      const target: GuideTarget | null = a
        ? { kind: "route", target: "achievement", id: a, title: d.name }
        : q
          ? { kind: "route", target: "quest", id: q, title: d.name }
          : null;
      const count = target && target.kind === "route"
        ? collect({ kind: target.target, id: target.id, title: d.name }, data, new Set()).quests.size
        : 0;
      return { ...d, target, count };
    });
  }, [data]);

  return (
    <div className="tab">
      <p className="intro">
        Choisis un Dofus : l'add-on calcule le parcours complet (prérequis compris) dans l'ordre qui
        demande le moins de déplacements.
      </p>
      <div className="dofus-grid">
        {list.map((d) => (
          <button key={d.id} className="dofus" disabled={!d.target} onClick={() => d.target && open(d.target)}>
            <DofusImage id={d.id} name={d.name} />
            <strong>{d.name}</strong>
            <small>Niv. {d.level}</small>
            {d.target ? (
              <span className="badge gold"><IconRoute size={11} /> {d.count > 0 ? `${d.count} quêtes` : "Objectifs"}</span>
            ) : (
              <span className="badge dim">Bientôt</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Image officielle du Dofus (téléchargée par le script de données), œuf dessiné en secours. */
function DofusImage({ id, name }: { id: number; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <DofusEgg color={dofusColor(name)} size={40} />;
  return <img className="dofus-img" src={`./dofus/${id}.png`} alt="" loading="lazy" onError={() => setFailed(true)} />;
}
