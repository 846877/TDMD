import { useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconCopy, IconEgg, IconExpand, IconLink, IconNext } from "../components/Icons";
import { TargetIcon } from "../components/TargetIcon";
import type { AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import { BreedPicker } from "../components/BreedPicker";
import { MiniProfileBtn, TeamChips } from "../components/MultiBits";
import { copyTravel, openGuide, useGuide } from "../lib/useGuide";

/**
 * Mode mini : une petite fenêtre à poser dans un coin de l'écran, comme un outil de chasse.
 * Seulement l'essentiel : où aller, quoi faire, copier /travel, valider.
 */
export function MiniView({
  data,
  guideId,
  setGuide,
  onExpand,
  tabs,
}: {
  data: AllData;
  guideId: string | null;
  setGuide: (id: string) => void;
  onExpand: () => void;
  tabs?: React.ReactNode;
}) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const id = guideId && profile.active.some((a) => a.id === guideId) ? guideId : (profile.active[0]?.id ?? null);
  const { active, route, step, validate, back, q, qDone, qTotal, pct, canUndo, teamStatus } = useGuide(data, id);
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
        <MiniProfileBtn />
        <button className="mini-icon" onClick={onExpand} title="Agrandir" aria-label="Agrandir"><IconExpand size={14} /></button>
      </div>
      {tabs}

      {route?.needsBreed && (
        <div className="breed-ask mini-breed">
          <span>Ta classe ?</span>
          <BreedPicker id="mini-breed" />
        </div>
      )}
      {!active ? (
        <div className="mini-empty"><span>Aucun guide en cours. Choisis un Dofus dans l'onglet <IconEgg size={12} /> Dofus ci-dessus.</span></div>
      ) : !step ? (
        <div className="mini-empty"><IconCheck /> Parcours terminé !</div>
      ) : (
        <>
          <div className="mini-quest">
            {q ? (
              <>
                <span>{q.name}</span>
                <small>{qDone}/{qTotal}</small>
                <button className="mini-guide" onClick={() => openGuide(q.name)} title="Guide détaillé (Dofus pour les Noobs)" aria-label="Guide détaillé"><IconLink size={12} /></button>
              </>
            ) : <span>Objectif de succès</span>}
          </div>
          <TeamChips status={teamStatus} compact />
          <ol className="mini-steps">
            {(step.lines ?? [step.text]).map((l, i) => <li key={i}>{l}</li>)}
          </ol>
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
          {route && route.steps.length > 1 && (
            <div className="mini-next">
              <span className="mini-next-label">Ensuite</span>
              {route.steps.slice(1, 6).map((s, i) => (
                <div key={i} className="mini-next-row" title={(s.lines ?? [s.text]).join("\n")}>
                  <span>{(s.lines ?? [s.text]).join(" · ")}</span>
                  {s.pos && <b>{s.pos.w ? s.pos.zone ?? "zone à part" : `[${s.pos.x},${s.pos.y}]`}</b>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
