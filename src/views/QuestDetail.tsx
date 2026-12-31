import { useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconCopy, IconPin, IconPlay } from "../components/Icons";
import { questTotal, setQuestDone, type AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import type { RouteTarget } from "../lib/route";
import { copyTravel } from "../lib/useGuide";
import type { Position } from "../lib/types";

/** Fiche détaillée d'une quête : début, étapes, objectifs avec positions, prérequis, récompenses. */
export function QuestDetail({
  data,
  questId,
  onBack,
  openQuest,
  follow,
}: {
  data: AllData;
  questId: number;
  onBack: () => void;
  openQuest: (id: number) => void;
  follow: (t: RouteTarget) => void;
}) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const [copied, setCopied] = useState<string | null>(null);
  const q = data.quests.get(questId);
  if (!q) {
    return (
      <div className="tab placeholder">
        <h3>Quête introuvable</h3>
        <button className="cta" onClick={onBack}>Retour</button>
      </div>
    );
  }

  const total = questTotal(data, q.id);
  const prog = profile.progress[`quest:${q.id}`];
  const finished = prog?.done ?? false;
  const doneActions = finished ? total : Math.min(prog?.step ?? 0, total);
  const prereqs = q.needQuests.filter((id) => data.quests.has(id));
  const cat = data.questCategories[q.category]?.name;

  const Travel = ({ pos, k }: { pos?: Position; k: string }) =>
    pos?.w ? (
      <span className="pos-chip off" title="Zone à part : la commande /travel n'y mène pas.">[{pos.x},{pos.y}] · {pos.zone ?? "zone à part"}</span>
    ) : pos ? (
      <button className={copied === k ? "pos-chip done" : "pos-chip"} title="Copier /travel"
        onClick={async () => (await copyTravel(pos)) && setCopied(k)}>
        {copied === k ? <IconCheck size={11} /> : <IconCopy size={11} />} [{pos.x},{pos.y}]
      </button>
    ) : null;

  // Numéro d'action de chaque objectif (0 = démarrer la quête), pour savoir ce qui est déjà fait.
  let n = 0;
  let hk = 1;

  return (
    <div className="tab detail-page">
      <div className="crumb">
        <button className="ghost icon" onClick={onBack} aria-label="Retour"><IconBack /></button>
        <div className="guide-title">
          <h2>{q.name}</h2>
          <small>Niv. {q.level}{cat && ` · ${cat}`}{q.dungeon && " · donjon"}{q.repeatType !== 0 && " · répétable"}</small>
        </div>
      </div>

      <div className="detail-actions">
        <label className={`check-row ${finished ? "is-done" : ""}`}>
          <input type="checkbox" checked={finished} onChange={(e) => setQuestDone(data, q.id, e.target.checked)} />
          <span className="box"><IconCheck size={12} /></span>
          <span className="item-body"><strong>{finished ? "Quête terminée" : "Marquer comme terminée"}</strong>
            <small>{doneActions}/{total} actions faites</small></span>
        </label>
        <button className="cta" onClick={() => follow({ kind: "quest", id: q.id, title: q.name })}><IconPlay /> Suivre cette quête</button>
        {prereqs.length > 0 && (
          <button className="link-btn" onClick={() => follow({ kind: "quest", id: q.id, title: `${q.name} (avec prérequis)`, withPrereqs: true })}>
            Suivre avec tous ses prérequis
          </button>
        )}
      </div>

      {prereqs.length > 0 && (
        <>
          <h3 className="section prereq">Prérequis <span>{prereqs.length}</span></h3>
          <div className="list">
            {prereqs.map((id) => {
              const p = data.quests.get(id)!;
              const ok = profile.progress[`quest:${id}`]?.done;
              return (
                <button key={id} className={`item ${ok ? "is-done" : ""}`} onClick={() => openQuest(id)}>
                  <span className="lvl-pill">{ok ? <IconCheck size={14} /> : p.level}</span>
                  <span className="item-body"><strong>{p.name}</strong><small>{ok ? "Faite" : "À faire avant"}</small></span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <h3 className="section">Déroulé</h3>
      {/* hk : numéro de l'astuce de chaque objectif (0 = démarrer la quête, puis un par objectif). */}
      <ol className="timeline">
        <li className={doneActions > n++ ? "done" : ""}>
          <div className="tl-title">Démarrer la quête</div>
          <div className="tl-obj">
            <span>{q.start?.npc ? `Parler à ${q.start.npc}` : "Lancer la quête"}</span>
            <Travel pos={q.start?.pos} k="start" />
          </div>
          {q.start?.pos?.zone && <small className="muted">{q.start.pos.zone}</small>}
        </li>
        {q.steps.map((s, i) => (
          <li key={i}>
            <div className="tl-title">Étape {i + 1} · {s.name}</div>
            {s.description && <p className="tl-desc">{s.description}</p>}
            {s.objectives.map((o, j) => {
              const done = doneActions > n++;
              const hint = q.hints && !q.hints._one ? q.hints[String(hk++)] : undefined;
              return (
                <div key={j} className={`tl-obj ${done ? "done" : ""}`}>
                  <span>{done && <IconCheck size={11} />} {o.text}</span>
                  <Travel pos={o.pos} k={`${i}-${j}`} />
                  {hint && <small className="tl-hint">{hint}</small>}
                </div>
              );
            })}
          </li>
        ))}
      </ol>

      {q.rewards.length > 0 && (
        <>
          <h3 className="section">Récompenses</h3>
          <div className="rewards">
            {q.rewards.map((r) => (
              <span key={r.id} className="reward">{r.qty > 1 && <b>{r.qty}×</b>} {r.name}</span>
            ))}
          </div>
        </>
      )}
      <small className="muted"><IconPin size={11} /> Clique sur une position pour copier la commande /travel.</small>
    </div>
  );
}
