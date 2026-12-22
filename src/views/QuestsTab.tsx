import { useMemo, useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconNext, IconPin, IconSearch } from "../components/Icons";
import { normalize, questTotal, setQuestDone, type AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import type { Quest } from "../lib/types";

// Grandes familles de catégories, pour s'y retrouver d'un coup d'œil.
const GROUPS: { name: string; match: (cat: string) => boolean }[] = [
  {
    name: "Histoire et quêtes principales",
    match: (c) => /tutoriel|mondiales|temple|krosmoz|eliocalypse|justiciers|la source|fratrie/i.test(c),
  },
  { name: "Alignement", match: (c) => /alignement/i.test(c) },
  { name: "Dimensions divines", match: (c) => /ecaflipus|enutrosor|osavora|srambad|x[ée]lorium/i.test(c) },
  { name: "Répétables et événements", match: (c) => /almanax|avis de recherche|événements|temporis/i.test(c) },
  { name: "Zones du monde", match: () => true },
];

// Catégorie et filtres gardés quand on ouvre une quête puis qu'on revient.
const memo = { search: "", category: null as number | null, maxLevel: 200, hideDone: false };

export function QuestsTab({ data, openQuest }: { data: AllData; openQuest: (id: number) => void }) {
  const [search, setSearch] = useState(memo.search);
  const [category, setCategory] = useState<number | null>(memo.category);
  const [maxLevel, setMaxLevel] = useState(memo.maxLevel);
  const [hideDone, setHideDone] = useState(memo.hideDone);
  Object.assign(memo, { search, category, maxLevel, hideDone });
  const [confirmAll, setConfirmAll] = useState(false);
  const [lastBulk, setLastBulk] = useState<{ n: number; prev: { key: string; step: number; done: boolean }[] } | null>(null);
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const reader = progressStore.reader();

  // Avancement par catégorie.
  const stats = useMemo(() => {
    const m = new Map<number, { total: number; done: number }>();
    for (const q of data.questList) {
      const s = m.get(q.category) ?? { total: 0, done: 0 };
      s.total++;
      if (reader.isQuestFinished(q.id)) s.done++;
      m.set(q.category, s);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, profile.progress]);

  const groups = useMemo(() => {
    const cats = Object.entries(data.questCategories)
      .map(([id, c]) => ({ id: Number(id), ...c }))
      .filter((c) => stats.has(c.id))
      .sort((a, b) => a.order - b.order);
    const used = new Set<number>();
    return GROUPS.map((g) => {
      const list = cats.filter((c) => !used.has(c.id) && g.match(c.name));
      list.forEach((c) => used.add(c.id));
      if (g.name === "Zones du monde") list.sort((a, b) => a.name.localeCompare(b.name));
      return { name: g.name, cats: list };
    }).filter((g) => g.cats.length);
  }, [data, stats]);

  const s = normalize(search.trim());
  const quests = useMemo(() => {
    if (!s && category === null) return [];
    return data.questList.filter(
      (q) =>
        (category === null || q.category === category) &&
        (!s || normalize(q.name).includes(s)) &&
        q.level <= maxLevel &&
        (!hideDone || !reader.isQuestFinished(q.id)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, s, category, maxLevel, hideDone, profile.progress]);

  // « Tout cocher » : marque d'un coup les quêtes affichées (catégorie + filtres en cours).
  const todo = quests.filter((q) => !reader.isQuestFinished(q.id));
  const markAll = () => {
    const prev = progressStore.setMany(todo.map((q) => ({ key: `quest:${q.id}`, step: questTotal(data, q.id), done: true })));
    setLastBulk({ n: todo.length, prev });
    setConfirmAll(false);
  };

  const totalDone = [...stats.values()].reduce((n, x) => n + x.done, 0);

  const Row = ({ q }: { q: Quest }) => {
    const total = questTotal(data, q.id);
    const finished = reader.isQuestFinished(q.id);
    const d = Math.min(reader.questDone(q.id), total);
    return (
      <div className={`check-row ${finished ? "is-done" : ""}`}>
        <label className="check-hit" title="Marquer comme faite">
          <input type="checkbox" checked={finished} onChange={(e) => setQuestDone(data, q.id, e.target.checked)} />
          <span className="box"><IconCheck size={12} /></span>
        </label>
        <button className="row-main" onClick={() => openQuest(q.id)} title="Voir le détail de la quête">
          <span className="item-body">
            <strong>{q.name}</strong>
            <small>
              Niv. {q.level}
              {category === null && ` · ${data.questCategories[q.category]?.name}`}
              {q.start?.pos && <> · <IconPin size={11} /> {q.start.pos.x},{q.start.pos.y}</>}
            </small>
          </span>
          {!finished && d > 0 && <span className="badge gold">{d}/{total}</span>}
          <IconNext size={14} />
        </button>
      </div>
    );
  };

  const cat = category !== null ? data.questCategories[category] : null;
  const catStats = category !== null ? stats.get(category) : null;

  return (
    <div className="tab">
      <label className="search">
        <IconSearch />
        <input placeholder="Rechercher une quête…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>

      {!s && category === null ? (
        <>
          <small className="muted">{totalDone} quêtes terminées sur {data.questList.length}</small>
          {groups.map((g) => (
            <section key={g.name} className="group">
              <h3 className="section">{g.name}</h3>
              <div className="cat-list">
                {g.cats.map((c) => {
                  const st = stats.get(c.id)!;
                  const pct = Math.round((st.done / st.total) * 100);
                  return (
                    <button key={c.id} className={`cat-row ${pct === 100 ? "is-complete" : ""}`} onClick={() => { setCategory(c.id); setConfirmAll(false); setLastBulk(null); }}>
                      <span className="cat-name">{c.name}</span>
                      <span className="cat-count">{st.done}/{st.total}</span>
                      <span className="mini-bar"><span style={{ width: `${pct}%` }} /></span>
                      <IconNext size={14} />
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      ) : (
        <>
          {cat && !s && (
            <div className="crumb">
              <button className="ghost icon" onClick={() => setCategory(null)} aria-label="Toutes les catégories"><IconBack /></button>
              <div className="guide-title">
                <h2>{cat.name}</h2>
                <small>{catStats?.done}/{catStats?.total} quêtes terminées</small>
              </div>
            </div>
          )}
          <div className="filters">
            <label className="toggle">
              <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />
              Masquer les terminées
            </label>
            <label className="lvl-input">
              Niv. ≤
              <input type="number" min={1} max={200} value={maxLevel} onChange={(e) => setMaxLevel(Number(e.target.value) || 200)} />
            </label>
          </div>
          {todo.length > 0 && !confirmAll && (
            <button className="ghost own-it" onClick={() => setConfirmAll(true)}>
              <IconCheck size={13} /> Tout cocher{s || maxLevel < 200 ? " (quêtes affichées)" : ""}
            </button>
          )}
          {confirmAll && (
            <div className="own-confirm">
              <span>Marquer {todo.length} quête{todo.length > 1 ? "s" : ""} comme faite{todo.length > 1 ? "s" : ""} ?</span>
              <button className="primary" onClick={markAll}>Oui, tout cocher</button>
              <button className="ghost" onClick={() => setConfirmAll(false)}>Non</button>
            </div>
          )}
          {lastBulk && (
            <div className="own-confirm done">
              <span><IconCheck size={13} /> {lastBulk.n} quête{lastBulk.n > 1 ? "s" : ""} cochée{lastBulk.n > 1 ? "s" : ""}.</span>
              <button className="ghost" onClick={() => { progressStore.setMany(lastBulk.prev); setLastBulk(null); }}>Annuler</button>
            </div>
          )}
          <small className="muted">{quests.length} quêtes · clique sur une quête pour voir son détail, coche celles déjà faites</small>
          <div className="list">
            {quests.slice(0, 200).map((q) => <Row key={q.id} q={q} />)}
            {quests.length > 200 && <small className="muted center">Affine la recherche pour voir les autres quêtes.</small>}
          </div>
        </>
      )}
    </div>
  );
}
