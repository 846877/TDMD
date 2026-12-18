import { useEffect, useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconCopy, IconPin } from "../components/Icons";
import { progressStore } from "../lib/progress";
import type { Guide } from "../lib/types";

export function GuideView({ guide, onBack }: { guide: Guide; onBack?: () => void }) {
  const { step: saved, done } = useSyncExternalStore(progressStore.subscribe, () => progressStore.get(guide.id));
  const [copied, setCopied] = useState(false);
  const last = guide.steps.length - 1;
  const index = Math.min(saved, last);
  const step = guide.steps[index];
  const pct = Math.round(((done ? last + 1 : index) / guide.steps.length) * 100);

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(i, last));
    // Quand on passe la dernière étape d'une quête, on la note comme terminée
    // (utile pour les parcours : elle ne sera plus proposée ailleurs).
    if (next > index) {
      for (let k = index; k < next; k++) {
        const qid = guide.steps[k].questId;
        if (qid !== undefined && !guide.steps.slice(k + 1).some((s) => s.questId === qid)) {
          progressStore.set(`quest:${qid}`, 0, true);
        }
      }
    }
    progressStore.set(guide.id, next, false);
    setCopied(false);
  };
  const finish = () => {
    const qid = step.questId;
    if (qid !== undefined) progressStore.set(`quest:${qid}`, 0, true);
    progressStore.set(guide.id, last, true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "ArrowRight") goTo(index + 1);
      if (e.key === "ArrowLeft") goTo(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const copyTravel = async () => {
    if (!step.pos) return;
    try {
      await navigator.clipboard.writeText(`/travel ${step.pos.x},${step.pos.y}`);
      setCopied(true);
    } catch {
      /* presse-papiers refusé */
    }
  };

  const lines = step.lines ?? [step.text];
  const [questName, stepName] = (step.title ?? "").split(" · ");

  return (
    <div className="guide">
      <header className="guide-head">
        {onBack && (
          <button className="ghost icon" onClick={onBack} aria-label="Retour"><IconBack /></button>
        )}
        <div className="guide-title">
          <h2>{guide.title}</h2>
          {guide.subtitle && <small>{guide.subtitle}</small>}
        </div>
        <div className="ring" style={{ "--p": `${pct}%` } as React.CSSProperties}><span>{pct}%</span></div>
      </header>

      <div className="progress"><div style={{ width: `${pct}%` }} /></div>
      <div className="step-count">
        Étape <b>{index + 1}</b> sur {guide.steps.length}
        {done && <span className="badge ok"><IconCheck size={12} /> Terminé</span>}
      </div>

      <section className="step-card" key={index}>
        {questName && <div className="quest-name">{questName}</div>}
        {stepName && stepName !== questName && <div className="step-name">{stepName}</div>}
        <ul className="actions">
          {lines.map((l, i) => <li key={i}>{l}</li>)}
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
        <button onClick={() => goTo(index - 1)} disabled={index === 0}>Précédent</button>
        {index < last ? (
          <button className="primary" onClick={() => goTo(index + 1)}>Suivant</button>
        ) : (
          <button className="primary" onClick={finish} disabled={done}>Terminer</button>
        )}
      </footer>
    </div>
  );
}
