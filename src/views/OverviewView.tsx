import { useMemo, useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconNext, IconPin, IconPlay } from "../components/Icons";
import { TargetIcon } from "../components/TargetIcon";
import { dofusFor, questTotal, setQuestDone, type AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import { buildRoute, routeId, type RouteTarget } from "../lib/route";

/** Vue d'ensemble d'un Dofus, d'un succès ou d'une quête : tout ce qu'il faut faire, à cocher. */
export function OverviewView({
  data,
  target,
  onBack,
  onFollow,
  openQuest,
}: {
  data: AllData;
  target: RouteTarget;
  onBack: () => void;
  onFollow: (id: string) => void;
  openQuest: (id: number) => void;
}) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const [showDone, setShowDone] = useState(false);
  const route = useMemo(() => buildRoute(target, data, progressStore.reader()), [target, data, profile.progress]);
  const id = routeId(target);
  const active = profile.active.some((a) => a.id === id);
  const pct = route.totalActions ? Math.round((route.doneActions / route.totalActions) * 100) : 0;
  const reader = progressStore.reader();

  const todo = route.quests.filter((q) => !reader.isQuestFinished(q) && reader.questDone(q) < questTotal(data, q));
  const done = route.quests.filter((q) => !todo.includes(q));
  const prereqTodo = todo.filter((q) => !route.direct.has(q));
  const mainTodo = todo.filter((q) => route.direct.has(q));
  const kindLabel = dofusFor(data, target) ? "Dofus" : target.kind === "achievement" ? "succès" : "parcours";
  const extrasTodo = route.extras.filter((e) => !reader.isExtraDone(e.key));
  const extrasDone = route.extras.filter((e) => reader.isExtraDone(e.key));

  const follow = () => {
    progressStore.addActive(id, target);
    onFollow(id);
  };

  const QuestRow = ({ qid }: { qid: number }) => {
    const q = data.quests.get(qid)!;
    const total = questTotal(data, qid);
    const d = reader.isQuestFinished(qid) ? total : Math.min(reader.questDone(qid), total);
    const finished = d >= total;
    return (
      <div className={`check-row ${finished ? "is-done" : ""}`}>
        <label className="check-hit" title="Marquer comme faite">
          <input type="checkbox" checked={finished} onChange={(e) => setQuestDone(data, qid, e.target.checked)} />
          <span className="box"><IconCheck size={12} /></span>
        </label>
        <button className="row-open" onClick={() => openQuest(qid)} title="Voir le détail de la quête">
          <span className="item-body">
            <strong>{q.name}</strong>
            <small>
              Niv. {q.level}
              {q.start?.pos && <> · <IconPin size={11} /> {q.start.pos.x},{q.start.pos.y}</>}
              {q.start?.pos?.zone && ` · ${q.start.pos.zone}`}
            </small>
          </span>
          {!route.direct.has(qid) && finished && <span className="badge dim">prérequis</span>}
          {!finished && d > 0 && <span className="badge gold">{d}/{total}</span>}
          <IconNext size={14} />
        </button>
      </div>
    );
  };

  return (
    <div className="tab overview">
      <header className="ov-head">
        <button className="ghost icon" onClick={onBack} aria-label="Retour"><IconBack /></button>
        <TargetIcon data={data} target={target} size={48} />
        <div className="guide-title">
          <h2>{target.title}</h2>
          <small>
            {route.questsDone}/{route.quests.length} quêtes
            {route.extras.length > 0 && ` · ${extrasDone.length}/${route.extras.length} objectifs`}
          </small>
        </div>
        <div className="ring" style={{ "--p": `${pct}%` } as React.CSSProperties}><span>{pct}%</span></div>
      </header>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>

      <button className="cta" onClick={follow}>
        <IconPlay /> {active ? "Reprendre le guide" : pct > 0 ? "Continuer ce guide" : "Commencer le guide"}
      </button>
      <p className="hint">Coche ce que tu as déjà fait dans le jeu : le guide le sautera automatiquement.</p>

      {prereqTodo.length > 0 && (
        <>
          <h3 className="section prereq">Prérequis, à faire avant <span>{prereqTodo.length}</span></h3>
          <p className="hint">Ces quêtes débloquent celles du {kindLabel}. Le guide les fait en premier.</p>
          <div className="list">{prereqTodo.map((q) => <QuestRow key={q} qid={q} />)}</div>
        </>
      )}

      <h3 className="section">Quêtes du {kindLabel} <span>{mainTodo.length + extrasTodo.length}</span></h3>
      <div className="list">
        {mainTodo.map((q) => <QuestRow key={q} qid={q} />)}
        {extrasTodo.map((e) => (
          <label key={e.key} className="check-row">
            <input type="checkbox" checked={false} onChange={() => progressStore.setExtraDone(e.key, true)} />
            <span className="box"><IconCheck size={12} /></span>
            <span className="item-body"><strong>{e.text}</strong><small>Objectif de succès</small></span>
          </label>
        ))}
        {mainTodo.length + extrasTodo.length === 0 && <p className="hint">Tout est fait. Bravo !</p>}
      </div>

      {done.length + extrasDone.length > 0 && (
        <>
          <button className="section toggle-section" onClick={() => setShowDone(!showDone)}>
            {showDone ? "▾" : "▸"} Terminé <span>{done.length + extrasDone.length}</span>
          </button>
          {showDone && (
            <div className="list">
              {done.map((q) => <QuestRow key={q} qid={q} />)}
              {extrasDone.map((e) => (
                <label key={e.key} className="check-row is-done">
                  <input type="checkbox" checked onChange={() => progressStore.setExtraDone(e.key, false)} />
                  <span className="box"><IconCheck size={12} /></span>
                  <span className="item-body"><strong>{e.text}</strong><small>Objectif de succès</small></span>
                </label>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
