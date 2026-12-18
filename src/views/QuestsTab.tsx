import { useMemo, useState, useSyncExternalStore } from "react";
import { IconCheck, IconPin, IconPlay, IconSearch } from "../components/Icons";
import { normalize, questTotal, setQuestDone, type AllData } from "../lib/guides";
import { progressStore } from "../lib/progress";
import type { RouteTarget } from "../lib/route";

export function QuestsTab({ data, follow }: { data: AllData; follow: (t: RouteTarget) => void }) {
  const [search, setSearch] = useState("");
  const [maxLevel, setMaxLevel] = useState(200);
  const [category, setCategory] = useState<number | "all">("all");
  const [hideDone, setHideDone] = useState(false);
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const reader = progressStore.reader();

  const filtered = useMemo(() => {
    const s = normalize(search.trim());
    return data.questList.filter(
      (q) =>
        q.level <= maxLevel &&
        (category === "all" || q.category === category) &&
        (!s || normalize(q.name).includes(s)) &&
        (!hideDone || !reader.isQuestFinished(q.id)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, search, maxLevel, category, hideDone, profile.progress]);

  const doneCount = data.questList.filter((q) => reader.isQuestFinished(q.id)).length;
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
      <small className="muted">{filtered.length} quêtes affichées · {doneCount} terminées au total</small>
      <div className="list">
        {filtered.slice(0, 150).map((q) => {
          const total = questTotal(data, q.id);
          const finished = reader.isQuestFinished(q.id);
          const d = Math.min(reader.questDone(q.id), total);
          return (
            <div key={q.id} className={`check-row ${finished ? "is-done" : ""}`}>
              <label className="check-hit" title="Marquer comme faite">
                <input type="checkbox" checked={finished} onChange={(e) => setQuestDone(data, q.id, e.target.checked)} />
                <span className="box"><IconCheck size={12} /></span>
              </label>
              <button className="row-main" onClick={() => follow({ kind: "quest", id: q.id, title: q.name })}>
                <span className="item-body">
                  <strong>{q.name}</strong>
                  <small>
                    Niv. {q.level} · {data.questCategories[q.category]?.name}
                    {q.start?.pos && <> · <IconPin size={11} /> {q.start.pos.x},{q.start.pos.y}</>}
                  </small>
                </span>
                {!finished && d > 0 && <span className="badge gold">{d}/{total}</span>}
                <IconPlay size={16} />
              </button>
            </div>
          );
        })}
        {filtered.length > 150 && <small className="muted center">Affine la recherche pour voir les autres quêtes.</small>}
      </div>
    </div>
  );
}
