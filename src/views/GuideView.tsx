import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconCopy, IconList, IconPin } from "../components/Icons";
import { TargetIcon } from "../components/TargetIcon";
import { questTotal, type AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import { buildRoute } from "../lib/route";

/** Le guide pas à pas d'un parcours suivi (onglet "En cours"). */
export function GuideView({
  data,
  guideId,
  onBack,
  onOverview,
}: {
  data: AllData;
  guideId: string;
  onBack: () => void;
  onOverview: () => void;
}) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const active = profile.active.find((a) => a.id === guideId);
  const [copied, setCopied] = useState(false);

  // Recalculé à chaque validation, à partir de l'état réel des quêtes.
  const route = useMemo(
    () => (active ? buildRoute(active.target, data, progressStore.reader(), active.lastPos) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active?.target, data, profile.progress],
  );

  const step = route?.steps[0];
  const reader = progressStore.reader();

  const validate = () => {
    if (!step) return;
    if (step.extraKey) {
      progressStore.advance(guideId, [{ key: step.extraKey, step: 1, done: true }], step.pos);
    } else if (step.questId !== undefined) {
      const total = questTotal(data, step.questId);
      const n = Math.min(reader.questDone(step.questId) + (step.advance ?? 1), total);
      progressStore.advance(guideId, [{ key: `quest:${step.questId}`, step: n, done: n >= total }], step.pos);
    }
    setCopied(false);
  };
  const back = () => {
    progressStore.undo(guideId);
    setCopied(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "ArrowRight" || e.key === "Enter") validate();
      if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!active || !route) return null;

  const pct = route.totalActions ? Math.round((route.doneActions / route.totalActions) * 100) : 0;
  const copyTravel = async () => {
    if (!step?.pos) return;
    try {
      await navigator.clipboard.writeText(`/travel ${step.pos.x},${step.pos.y}`);
      setCopied(true);
    } catch {
      /* presse-papiers refusé */
    }
  };

  // Où en est la quête de l'étape actuelle.
  const q = step?.questId !== undefined ? data.quests.get(step.questId) : undefined;
  const qTotal = q ? questTotal(data, q.id) : 0;
  const qDone = q ? Math.min(reader.questDone(q.id), qTotal) : 0;
  const stepName = step?.title?.split(" · ")[1];

  return (
    <div className="guide">
      <header className="guide-head">
        <button className="ghost icon" onClick={onBack} aria-label="Retour aux guides en cours"><IconBack /></button>
        <TargetIcon data={data} target={active.target} size={34} />
        <div className="guide-title">
          <h2>{active.target.title}</h2>
          <small>{route.questsDone}/{route.quests.length} quêtes terminées</small>
        </div>
        <div className="ring" style={{ "--p": `${pct}%` } as React.CSSProperties}><span>{pct}%</span></div>
      </header>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>

      {!step ? (
        <div className="tab placeholder">
          <IconCheck size={40} />
          <h3>Parcours terminé</h3>
          <p>Tout est fait pour {active.target.title}. Bravo !</p>
        </div>
      ) : (
        <>
          {q && (
            <div className="quest-status">
              <div>
                <span className="label">Quête en cours</span>
                <b>{q.name}</b>
              </div>
              <span className="badge gold">{qDone}/{qTotal}</span>
            </div>
          )}

          <section className="step-card" key={`${step.questId}-${qDone}-${step.extraKey}`}>
            {stepName && <div className="quest-name">{stepName}</div>}
            {step.extraKey && <div className="quest-name">Objectif de succès</div>}
            <ul className="actions">
              {(step.lines ?? [step.text]).map((l, i) => <li key={i}>{l}</li>)}
            </ul>
            {step.detail && <p className="detail">{step.detail}</p>}
          </section>

          {step.pos ? (
            <div className="where">
              <IconPin />
              <div className="coords">
                <b>[{step.pos.x}, {step.pos.y}]</b>
                {step.pos.zone && <small>{step.pos.zone}</small>}
              </div>
              <button className={copied ? "copy done" : "copy"} onClick={copyTravel}>
                {copied ? <><IconCheck /> Copié</> : <><IconCopy /> /travel</>}
              </button>
            </div>
          ) : (
            <div className="where empty">Pas de position précise pour cette étape.</div>
          )}

          <footer className="nav">
            <button onClick={back} disabled={active.undo.length === 0}>Précédent</button>
            <button className="primary" onClick={validate}><IconCheck size={15} /> Fait, suivant</button>
          </footer>

          {route.steps.length > 1 && (
            <div className="upcoming">
              <span className="label">Ensuite</span>
              {route.steps.slice(1, 4).map((s, i) => (
                <div key={i} className="up-row">
                  <span className="up-text">{s.lines?.[0] ?? s.text}</span>
                  {s.pos && <span className="up-pos">[{s.pos.x},{s.pos.y}]</span>}
                </div>
              ))}
              <span className="muted small">Encore {route.steps.length - 1} étapes après celle-ci.</span>
            </div>
          )}
        </>
      )}

      <button className="link-btn" onClick={onOverview}><IconList size={14} /> Vue d'ensemble et quêtes à cocher</button>
    </div>
  );
}
