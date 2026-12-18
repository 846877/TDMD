import { useMemo, useState, useSyncExternalStore } from "react";
import { IconCheck, IconPin, IconSearch } from "../components/Icons";
import { normalize, type AllData, type GuideTarget } from "../lib/guides";
import { progressStore } from "../lib/progress";

export function QuestsTab({ data, open }: { data: AllData; open: (t: GuideTarget) => void }) {
  const [search, setSearch] = useState("");
  const [maxLevel, setMaxLevel] = useState(200);
  const [category, setCategory] = useState<number | "all">("all");
  const [hideDone, setHideDone] = useState(false);
  useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());

  const filtered = useMemo(() => {
    const s = normalize(search.trim());
    return data.questList.filter(
      (q) =>
        q.level <= maxLevel &&
        (category === "all" || q.category === category) &&
        (!s || normalize(q.name).includes(s)) &&
        (!hideDone || !progressStore.get(`quest:${q.id}`).done),
    );
  }, [data, search, maxLevel, category, hideDone, progressStore.profile()]);

  const cats = Object.entries(data.questCategories).sort((a, b) => a[1].order - b[1].order);

  return (
    <div className="tab">
      <label className="search">
        <IconSearch />
        <input placeholder="Rechercher une quête…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <div className="filters">
        <select value={category} onChange={(e) => setCategory(e.target.value === "all" ? "all" : Number(e.target.value))}>
          <option value="all">Toutes les catégories</option>
          {cats.map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}
        </select>
        <label className="lvl-input">
          Niv. ≤
          <input type="number" min={1} max={200} value={maxLevel} onChange={(e) => setMaxLevel(Number(e.target.value) || 200)} />
        </label>
      </div>
      <label className="toggle">
        <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />
        Masquer les quêtes terminées
      </label>
      <small className="muted">{filtered.length} quêtes</small>
      <div className="list">
        {filtered.slice(0, 150).map((q) => {
          const p = progressStore.get(`quest:${q.id}`);
          return (
            <button key={q.id} className={`item ${p.done ? "is-done" : ""}`} onClick={() => open({ kind: "quest", id: q.id })}>
              <span className="lvl-pill">{q.level}</span>
              <span className="item-body">
                <strong>{q.name}</strong>
                <small>
                  {data.questCategories[q.category]?.name}
                  {q.start?.pos && <> · <IconPin size={11} /> {q.start.pos.x},{q.start.pos.y}</>}
                </small>
              </span>
              {p.done ? <span className="badge ok"><IconCheck size={12} /></span> : p.step > 0 ? <span className="badge">En cours</span> : null}
            </button>
          );
        })}
        {filtered.length > 150 && <small className="muted center">Affine la recherche pour voir les autres quêtes.</small>}
      </div>
    </div>
  );
}
