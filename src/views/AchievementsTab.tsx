import { useMemo, useState } from "react";
import { IconSearch, IconTrophy } from "../components/Icons";
import { normalize, type AllData } from "../lib/guides";
import type { RouteTarget } from "../lib/route";

export function AchievementsTab({ data, overview }: { data: AllData; overview: (t: RouteTarget) => void }) {
  const [search, setSearch] = useState("");
  const [root, setRoot] = useState<number | "all">("all");

  // Catégories principales (parent = 0) et rattachement de chaque sous-catégorie.
  const roots = useMemo(
    () =>
      Object.entries(data.achievementCategories)
        .filter(([, c]) => c.parent === 0)
        .sort((a, b) => a[1].order - b[1].order),
    [data],
  );
  const rootOf = (cat: number): number => {
    let c = cat;
    for (let i = 0; i < 5; i++) {
      const p = data.achievementCategories[c]?.parent;
      if (!p) return c;
      c = p;
    }
    return c;
  };

  const filtered = useMemo(() => {
    const s = normalize(search.trim());
    return data.achievementList
      .filter((a) => (root === "all" || rootOf(a.category) === root) && (!s || normalize(a.name).includes(s)))
      .sort((a, b) => a.level - b.level);
  }, [data, search, root]);

  return (
    <div className="tab">
      <label className="search">
        <IconSearch />
        <input placeholder="Rechercher un succès…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <div className="chips">
        <button className={root === "all" ? "chip on" : "chip"} onClick={() => setRoot("all")}>Tous</button>
        {roots.map(([id, c]) => (
          <button key={id} className={root === Number(id) ? "chip on" : "chip"} onClick={() => setRoot(Number(id))}>
            {c.name}
          </button>
        ))}
      </div>
      <small className="muted">{filtered.length} succès</small>
      <div className="list">
        {filtered.slice(0, 150).map((a) => {
          const quests = a.objectives.filter((o) => o.quest || o.achievement).length;
          return (
            <button
              key={a.id}
              className="item"
              onClick={() => overview({ kind: "achievement", id: a.id, title: a.name })}
            >
              <span className="lvl-pill trophy"><IconTrophy size={14} /></span>
              <span className="item-body">
                <strong>{a.name}</strong>
                <small>{a.description}</small>
              </span>
              <span className="pts">
                {a.points}
                <small>pts</small>
                {quests > 0 && <small className="gold">{quests} obj.</small>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
