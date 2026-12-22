import { useMemo, useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconNext, IconPin, IconPlay, IconTrophy } from "../components/Icons";
import { TargetIcon } from "../components/TargetIcon";
import { dofusFor, questTotal, setQuestDone, type AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import { buildRoute, collect, routeId, targetKey, targetProgress, type RouteTarget } from "../lib/route";
import { DofusImage } from "../components/TargetIcon";

/** Vue d'ensemble d'un Dofus, d'un succès ou d'une quête : tout ce qu'il faut faire, à cocher. */
export function OverviewView({
  data,
  target,
  onBack,
  onFollow,
  openQuest,
  openTarget,
}: {
  data: AllData;
  target: RouteTarget;
  onBack: () => void;
  onFollow: (id: string) => void;
  openQuest: (id: number) => void;
  openTarget: (t: RouteTarget) => void;
}) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const route = useMemo(() => buildRoute(target, data, progressStore.reader()), [target, data, profile.progress]);
  const id = routeId(target);
  const active = profile.active.some((a) => a.id === id);
  const pct = route.totalActions ? Math.round((route.doneActions / route.totalActions) * 100) : 0;
  const reader = progressStore.reader();

  const isDone = (q: number) => reader.isQuestFinished(q) || reader.questDone(q) >= questTotal(data, q);
  const kindLabel = dofusFor(data, target) ? "Dofus" : target.kind === "achievement" ? "succès" : "parcours";
  // Objectifs des succès de l'objectif lui-même (ceux d'un Dofus prérequis sont comptés dans sa carte).
  // (Les succès « à faire en entier » d'une étape ont déjà leur propre case dans la liste des étapes.)
  const ownExtras = route.extras.filter((e) => route.achs.has(Number(e.key.split(":")[1])) &&
    !(e.key.startsWith("achdone:") && Number(e.key.split(":")[1]) !== target.id));
  const extrasTodo = ownExtras.filter((e) => !reader.isExtraDone(e.key));
  const extrasDone = ownExtras.filter((e) => reader.isExtraDone(e.key));
  const guide = data.guides?.get(targetKey(target));
  const officialList = guide?.prereqs.length ? guide.prereqs : undefined;

  // Regroupe les quêtes comme le guide du jeu : prérequis, puis une étape par succès.
  const layout = useMemo(() => {
    const inRoute = new Set(route.quests);
    // Quêtes apportées par un Dofus prérequis : affichées sous forme d'une seule ligne.
    const dofusQuests = new Set<number>();
    for (const p of officialList ?? []) {
      if ("target" in p) for (const q of collect(p.target, data).quests) if (route.official.has(q)) dofusQuests.add(q);
    }
    // Chaque quête prérequise officielle, avec les quêtes qu'il faut faire avant elle.
    const official = (officialList ?? []).flatMap((p) => {
      if (!("quest" in p)) return [];
      const before = route.quests.filter((q) => q !== p.quest && route.official.has(q) && !dofusQuests.has(q) &&
        collect({ kind: "quest", id: p.quest, title: "", withPrereqs: true }, data).quests.has(q));
      return [{ id: p.quest, before }];
    });
    const rest = route.quests.filter((q) => !route.official.has(q));
    const qa = new Map<number, number[]>();
    for (const a of data.achievementList) for (const o of a.objectives) if (o.quest && inRoute.has(o.quest)) qa.set(o.quest, [...(qa.get(o.quest) ?? []), a.id]);
    const size = (a: number) => data.achievements.get(a)!.objectives.filter((o) => o.quest && inRoute.has(o.quest)).length;
    type Step = { key: string; title: string; kind: "succès" | "quête"; quests: number[] };
    const loose: number[] = [];
    let steps: Step[];
    if (guide?.steps.length) {
      // Ordre et contenu exacts du guide en jeu.
      const taken = new Set<number>();
      steps = guide.steps.map((st) => {
        if ("quest" in st) {
          taken.add(st.quest);
          return { key: `q${st.quest}`, title: data.quests.get(st.quest)?.name ?? `Quête ${st.quest}`, kind: "quête" as const, quests: [st.quest] };
        }
        const a = data.achievements.get(st.achievement)!;
        const qs = a.objectives.map((o) => o.quest).filter((q): q is number => !!q && inRoute.has(q) && !taken.has(q));
        qs.forEach((q) => taken.add(q));
        return { key: `a${a.id}`, title: a.name, kind: "succès" as const, quests: qs };
      });
      // Le reste de l'objectif (parties non visibles sur les captures du jeu) : regroupé par succès, à la suite.
      const extra = new Map<number, number[]>();
      for (const q of rest) {
        if (taken.has(q)) continue;
        const pick = (qa.get(q) ?? []).find((a) => route.achs.has(a));
        if (pick === undefined) loose.push(q);
        else extra.set(pick, [...(extra.get(pick) ?? []), q]);
      }
      for (const [a, qs] of extra) steps.push({ key: `a${a}`, title: data.achievements.get(a)!.name, kind: "succès", quests: qs });
    } else {
      const groups = new Map<number, number[]>();
      for (const q of rest) {
        const c = qa.get(q) ?? [];
        const pick = c.find((a) => route.achs.has(a)) ?? [...c].sort((x, y) => size(y) - size(x) || x - y)[0];
        if (pick === undefined) loose.push(q);
        else groups.set(pick, [...(groups.get(pick) ?? []), q]);
      }
      const minLvl = (qs: number[]) => Math.min(...qs.map((q) => data.quests.get(q)!.level));
      steps = [...groups.entries()]
        .map(([a, qs]) => ({ key: `a${a}`, title: data.achievements.get(a)!.name, kind: "succès" as const, quests: qs, id: a }))
        .sort((x, y) => minLvl(x.quests) - minLvl(y.quests) || (x.id === target.id ? 1 : y.id === target.id ? -1 : x.id - y.id));
    }
    return { official, loose, steps };
  }, [route, data, officialList, target.id]);

  const [hideDone, setHideDone] = useState(false);
  const [openPre, setOpenPre] = useState<Set<number>>(new Set());
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);
  const [lastBulk, setLastBulk] = useState<{ key: string; step: number; done: boolean }[] | null>(null);
  const visible = (qs: number[]) => (hideDone ? qs.filter((q) => !isDone(q)) : qs);
  const sortTodoFirst = (qs: number[]) => [...qs].sort((a, b) => Number(isDone(a)) - Number(isDone(b)));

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

  // Succès sans quête cochés à la main (combat, donjon…).
  const manualKeys = layout.steps.filter((st) => st.kind === "succès" && st.quests.length === 0).map((st) => `achdone:${st.key.slice(1)}`);
  const markAll = () => {
    const changes = [
      ...route.quests.map((q) => ({ key: `quest:${q}`, step: questTotal(data, q), done: true })),
      ...route.extras.map((e) => ({ key: e.key, step: 1, done: true })),
      ...manualKeys.map((k) => ({ key: k, step: 1, done: true })),
      ...(target.kind === "achievement" ? [{ key: `achdone:${target.id}`, step: 1, done: true }] : []),
    ];
    setLastBulk(progressStore.setMany(changes));
    setConfirmAll(false);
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
            {ownExtras.length > 0 && ` · ${extrasDone.length}/${ownExtras.length} objectifs`}
          </small>
        </div>
        <div className="ring" style={{ "--p": `${pct}%` } as React.CSSProperties}><span>{pct}%</span></div>
      </header>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>

      <button className="cta" onClick={follow}>
        <IconPlay /> {active ? "Reprendre le guide" : pct > 0 ? "Continuer ce guide" : "Commencer le guide"}
      </button>
      {pct < 100 && !confirmAll && (
        <button className="ghost own-it" onClick={() => setConfirmAll(true)}>
          <IconCheck size={13} /> {dofusFor(data, target) ? "J'ai déjà ce Dofus" : `J'ai déjà fini ce ${kindLabel}`}
        </button>
      )}
      {confirmAll && (
        <div className="own-confirm">
          <span>Tout cocher d'un coup ({route.quests.length} quêtes{manualKeys.length + route.extras.length ? `, ${manualKeys.length + route.extras.length} objectifs` : ""}) ?</span>
          <button className="primary" onClick={markAll}>Oui, tout cocher</button>
          <button className="ghost" onClick={() => setConfirmAll(false)}>Non</button>
        </div>
      )}
      {lastBulk && (
        <div className="own-confirm done">
          <span><IconCheck size={13} /> {target.title} marqué comme fait.</span>
          <button className="ghost" onClick={() => { progressStore.setMany(lastBulk); setLastBulk(null); }}>Annuler</button>
        </div>
      )}
      <p className="hint">Coche ce que tu as déjà fait dans le jeu : le guide le sautera automatiquement.</p>

      <label className="hide-done">
        <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Masquer les quêtes faites
      </label>

      {(officialList?.length || layout.loose.length > 0) && (
        <>
          <h3 className="section prereq">Prérequis <span>{officialList ? "guide officiel" : layout.loose.filter((q) => !isDone(q)).length}</span></h3>
          <p className="hint">À faire avant les étapes du {kindLabel}. Le guide les fait en premier.</p>
          <div className="list">
            {officialList?.map((p) => {
              if (!("target" in p)) return null;
              const prog = targetProgress(p.target, data, reader);
              return (
                <button key={targetKey(p.target)} className={`check-row dofus-prereq ${prog.pct >= 100 ? "is-done" : ""}`} onClick={() => openTarget(p.target)}>
                  {p.dofus ? <DofusImage id={p.dofus} name={p.target.title} /> : <span className="ach-ico"><IconTrophy size={18} /></span>}
                  <span className="item-body">
                    <strong>{p.dofus ? `Obtenir le ${p.target.title}` : p.target.title}</strong>
                    <small>{prog.questsDone}/{prog.quests} quêtes · {prog.pct}%</small>
                  </span>
                  <IconNext size={14} />
                </button>
              );
            })}
            {layout.official.map(({ id: q, before }) => {
              if (hideDone && isDone(q)) return null;
              const left = before.filter((b) => !isDone(b));
              const isOpen = openPre.has(q);
              return (
                <div key={q} className="pre-quest">
                  <QuestRow qid={q} />
                  {left.length > 0 && !isDone(q) && (
                    <button className="pre-more" onClick={() => setOpenPre((o) => { const x = new Set(o); if (x.has(q)) x.delete(q); else x.add(q); return x; })}>
                      {isOpen ? "▾" : "▸"} {left.length} quête{left.length > 1 ? "s" : ""} à faire avant
                    </button>
                  )}
                  {isOpen && left.length > 0 && !isDone(q) && <div className="list nested">{left.map((b) => <QuestRow key={b} qid={b} />)}</div>}
                </div>
              );
            })}
            {officialList && layout.loose.length > 0 && <p className="hint sub">Aussi nécessaires pour débloquer les étapes :</p>}
            {visible(sortTodoFirst(layout.loose)).map((q) => <QuestRow key={q} qid={q} />)}
          </div>
        </>
      )}

      <h3 className="section">Étapes <span>{layout.steps.length + (ownExtras.length ? 1 : 0)}</span></h3>
      {layout.steps.map(({ key, title, kind, quests }) => {
        const n = quests.filter(isDone).length;
        const complete = n === quests.length;
        if (kind === "succès" && quests.length === 0) {
          // Succès sans quête (combat, donjon…) : on le coche à la main.
          const k = `achdone:${key.slice(1)}`;
          const ok = reader.isExtraDone(k);
          if (hideDone && ok) return null;
          return (
            <label key={key} className={`check-row step-solo ${ok ? "is-done" : ""}`}>
              <input type="checkbox" checked={ok} onChange={() => {
                // Coche (ou décoche) le succès et tous ses objectifs d'un coup.
                const id = Number(key.slice(1));
                const keys = [k, ...route.extras.filter((e) => e.key.startsWith(`ach:${id}:`)).map((e) => e.key)];
                progressStore.setMany(keys.map((x) => ({ key: x, step: ok ? 0 : 1, done: !ok })));
              }} />
              <span className="box"><IconCheck size={12} /></span>
              <span className="item-body"><strong>{title}</strong><small>succès à réaliser en jeu (combat ou donjon)</small></span>
            </label>
          );
        }
        if (kind === "quête") {
          if (hideDone && complete) return null;
          return <div key={key} className="step-group single"><QuestRow qid={quests[0]} /></div>;
        }
        const open = !closed.has(key) && !(hideDone && complete);
        return (
          <div key={key} className={`step-group ${complete ? "is-complete" : ""}`}>
            <button className="step-head" onClick={() => setClosed((c) => { const x = new Set(c); if (x.has(key)) x.delete(key); else x.add(key); return x; })}>
              <span className="step-check">{complete ? <IconCheck size={13} /> : null}</span>
              <span className="item-body"><strong>{title}</strong><small>succès · {n}/{quests.length} quêtes</small></span>
              <IconNext size={14} />
            </button>
            {open && <div className="list">{visible(sortTodoFirst(quests)).map((q) => <QuestRow key={q} qid={q} />)}</div>}
          </div>
        );
      })}
      {ownExtras.length > 0 && (
        <div className="step-group">
          <div className="step-head"><span className="item-body"><strong>Objectifs du succès</strong><small>{extrasDone.length}/{ownExtras.length}</small></span></div>
          <div className="list">
            {[...extrasTodo, ...(hideDone ? [] : extrasDone)].map((e) => {
              const ok = reader.isExtraDone(e.key);
              return (
                <label key={e.key} className={`check-row ${ok ? "is-done" : ""}`}>
                  <input type="checkbox" checked={ok} onChange={() => progressStore.setExtraDone(e.key, !ok)} />
                  <span className="box"><IconCheck size={12} /></span>
                  <span className="item-body"><strong>{e.text}</strong><small>Objectif de succès</small></span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
