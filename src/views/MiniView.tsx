import { useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconCopy, IconExpand, IconNext } from "../components/Icons";
import { TargetIcon } from "../components/TargetIcon";
import type { AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import { copyTravel, useGuide } from "../lib/useGuide";

/**
 * Mode mini : une petite fenêtre à poser dans un coin de l'écran, comme un outil de chasse.
 * Seulement l'essentiel : où aller, quoi faire, copier /travel, valider.
 */
export function MiniView({
  data,
  guideId,
  setGuide,
  onExpand,
}: {
  data: AllData;
  guideId: string | null;
  setGuide: (id: string) => void;
  onExpand: () => void;
}) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const id = guideId && profile.active.some((a) => a.id === guideId) ? guideId : (profile.active[0]?.id ?? null);
  const { active, step, validate, back, q, qDone, qTotal, pct, canUndo } = useGuide(data, id);
  const [copied, setCopied] = useState(false);

  // Passer d'un guide en cours à l'autre.
  const cycle = () => {
    const list = profile.active;
    if (list.length < 2 || !id) return;
    const i = list.findIndex((a) => a.id === id);
    setGuide(list[(i + 1) % list.length].id);
  };

  return (
    <div className="mini">
      <div className="mini-head">
        <div className="mini-target" data-tauri-drag-region title="Glisser pour déplacer">
          {active ? (
            <>
              <TargetIcon data={data} target={active.target} size={18} />
              <span>{active.target.title}</span>
              <b>{pct}%</b>
            </>
          ) : (
            <span>&gt;_ TDMD</span>
          )}
        </div>
        {profile.active.length > 1 && (
          <button className="mini-icon wide" onClick={cycle} title="Passer au guide suivant">
            {profile.active.findIndex((a) => a.id === id) + 1}/{profile.active.length}
          </button>
        )}
        <button className="mini-icon" onClick={onExpand} title="Agrandir" aria-label="Agrandir"><IconExpand size={14} /></button>
      </div>

      {!active ? (
        <div className="mini-empty">Aucun guide en cours. <button className="link-btn" onClick={onExpand}>Choisir un Dofus</button></div>
      ) : !step ? (
        <div className="mini-empty"><IconCheck /> Parcours terminé !</div>
      ) : (
        <>
          <div className="mini-quest">
            {q ? <><span>{q.name}</span><small>{qDone}/{qTotal}</small></> : <span>Objectif de succès</span>}
          </div>
          <div className="mini-text" title={(step.lines ?? [step.text]).join("\n")}>
            {(step.lines ?? [step.text]).join(" · ")}
          </div>
          <div className="mini-actions">
            {step.pos?.w ? (
              <span className="mini-pos none" title={`${step.pos.zone ?? "Zone à part"} : pas de /travel`}>{step.pos.zone ?? "zone à part"}</span>
            ) : step.pos ? (
              <button className={copied ? "mini-pos done" : "mini-pos"} onClick={async () => setCopied(await copyTravel(step.pos))}
                title="Copier /travel">
                {copied ? <IconCheck size={13} /> : <IconCopy size={13} />} [{step.pos.x},{step.pos.y}]
              </button>
            ) : (
              <span className="mini-pos none">— pas de position</span>
            )}
            <button className="mini-icon" onClick={() => { back(); setCopied(false); }} disabled={!canUndo} aria-label="Précédent"><IconBack size={14} /></button>
            <button className="mini-ok" onClick={() => { validate(); setCopied(false); }}><IconCheck size={14} /> Fait <IconNext size={12} /></button>
          </div>
        </>
      )}
    </div>
  );
}
