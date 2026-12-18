import { useMemo, useSyncExternalStore } from "react";
import { IconPin, IconPlay, IconX } from "../components/Icons";
import { TargetIcon } from "../components/TargetIcon";
import type { AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import { buildRoute } from "../lib/route";

/** Onglet "En cours" : tous les guides suivis, avec leur avancement. */
export function ActiveList({
  data,
  open,
  overview,
}: {
  data: AllData;
  open: (id: string) => void;
  overview: (id: string) => void;
}) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const routes = useMemo(
    () => profile.active.map((a) => ({ a, r: buildRoute(a.target, data, progressStore.reader(), a.lastPos) })),
    [profile, data],
  );

  if (routes.length === 0) {
    return (
      <div className="tab placeholder">
        <IconPlay size={40} />
        <h3>Aucun guide en cours</h3>
        <p>Ouvre un Dofus, un succès ou une quête, puis « Commencer le guide ». Tu peux en suivre plusieurs à la fois : ils restent ici, même après avoir fermé l'add-on.</p>
      </div>
    );
  }

  return (
    <div className="tab">
      <small className="muted">{routes.length} guide{routes.length > 1 ? "s" : ""} en cours</small>
      {routes.map(({ a, r }) => {
        const pct = r.totalActions ? Math.round((r.doneActions / r.totalActions) * 100) : 0;
        const next = r.steps[0];
        return (
          <div key={a.id} className="active-card">
            <div className="active-top">
              <TargetIcon data={data} target={a.target} size={40} />
              <div className="guide-title">
                <h2>{a.target.title}</h2>
                <small>{r.questsDone}/{r.quests.length} quêtes · {pct}%</small>
              </div>
              <button className="ghost icon" aria-label="Retirer des guides en cours" title="Retirer (la progression est gardée)"
                onClick={() => progressStore.removeActive(a.id)}><IconX /></button>
            </div>
            <div className="progress"><div style={{ width: `${pct}%` }} /></div>
            {next ? (
              <div className="active-next">
                <span className="label">Prochaine étape</span>
                <span className="next-text">{next.lines?.[0] ?? next.text}</span>
                {next.pos && <span className="next-pos"><IconPin size={11} /> [{next.pos.x}, {next.pos.y}]</span>}
              </div>
            ) : (
              <div className="active-next"><span className="next-text">Terminé ✓</span></div>
            )}
            <div className="active-actions">
              <button onClick={() => overview(a.id)}>Vue d'ensemble</button>
              <button className="primary" onClick={() => open(a.id)} disabled={!next}><IconPlay size={14} /> Continuer</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
