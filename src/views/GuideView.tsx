import { useEffect, useState } from "react";
import { IconBack, IconCheck, IconCopy, IconLink, IconList, IconPin } from "../components/Icons";
import { TargetIcon } from "../components/TargetIcon";
import type { AllData } from "../lib/guides";
import { BreedPicker } from "../components/BreedPicker";
import { copyTravel, openGuide, useGuide } from "../lib/useGuide";
import { TeamChips } from "../components/MultiBits";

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
  const { active, route, step, validate: doValidate, back: doBack, q, qTotal, qDone, pct, canUndo, teamStatus } = useGuide(data, guideId);
  const [copied, setCopied] = useState(false);
  const validate = () => {
    doValidate();
    setCopied(false);
  };
  const back = () => {
    doBack();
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

  const copy = async () => setCopied(await copyTravel(step?.pos));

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
      {route.needsBreed && (
        <div className="breed-ask">
          <span>Ce parcours passe par une quête de classe : choisis ta classe pour n'avoir que la tienne.</span>
          <BreedPicker id="guide-breed" />
        </div>
      )}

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

          <TeamChips status={teamStatus} />
          <section className="step-card" key={`${step.questId}-${qDone}-${step.extraKey}`}>
            {stepName && <div className="quest-name">{stepName}</div>}
            {step.extraKey && <div className="quest-name">Objectif de succès</div>}
            <ul className="actions">
              {(step.lines ?? [step.text]).map((l, i) => <li key={i}>{l}</li>)}
            </ul>
            {step.goal && <p className="step-goal">Objectif dans le jeu : {step.goal}</p>}
            {step.detail && <p className="detail">{step.detail}</p>}
            {q && (
              <button className="guide-link" onClick={() => openGuide(q.name)}>
                <IconLink size={13} /> Guide détaillé de « {q.name} » (Dofus pour les Noobs)
              </button>
            )}
          </section>

          {step.pos ? (
            <div className="where">
              <IconPin />
              <div className="coords">
                <b>[{step.pos.x}, {step.pos.y}]</b>
                {step.pos.zone && <small>{step.pos.zone}</small>}
              </div>
              {step.pos.w ? (
                <span className="no-travel" title="Cette zone est un monde à part : la commande /travel n'y mène pas.">zone à part<br />pas de /travel</span>
              ) : (
                <button className={copied ? "copy done" : "copy"} onClick={copy}>
                  {copied ? <><IconCheck /> Copié</> : <><IconCopy /> /travel</>}
                </button>
              )}
            </div>
          ) : (
            <div className="where empty">Pas de position précise pour cette étape.</div>
          )}

          <footer className="nav">
            <button onClick={back} disabled={!canUndo}>Précédent</button>
            <button className="primary" onClick={validate}><IconCheck size={15} /> Fait, suivant</button>
          </footer>

          {route.steps.length > 1 && (
            <div className="upcoming">
              <span className="label">Ensuite</span>
              {route.steps.slice(1, 4).map((s, i) => (
                <div key={i} className="up-row">
                  <span className="up-text" title={(s.lines ?? [s.text]).join("\n")}>{(s.lines ?? [s.text]).join(" · ")}</span>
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
