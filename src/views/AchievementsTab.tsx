import { useMemo, useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconNext, IconSearch, IconTrophy } from "../components/Icons";
import { normalize, questTotal, type AllData } from "../lib/guides";
import { progressStore, type Change } from "../lib/progress";
import { collect, targetProgress, type RouteTarget } from "../lib/route";

/** Tout ce qu'il faut cocher pour marquer un succès comme fait (quêtes, objectifs, succès lui-même). */
function doneChanges(data: AllData, a: Achievement, done: boolean): Change[] {
  const c = collect({ kind: "achievement", id: a.id, title: a.name }, data, progressStore.reader());
  const out: Change[] = [{ key: `achdone:${a.id}`, step: done ? 1 : 0, done }];
  for (const e of c.extras) if (done || e.key.startsWith(`ach:${a.id}:`)) out.push({ key: e.key, step: done ? 1 : 0, done });
  // Décocher ne retire que les quêtes demandées directement par ce succès (pas leurs prérequis).
  for (const q of done ? c.quests : c.direct) out.push({ key: `quest:${q}`, step: done ? questTotal(data, q) : 0, done });
  return out;
}
import type { Achievement } from "../lib/types";

/**
 * Regroupe les succès d'une même catégorie par donjon / boss / thème :
 * "Wa Wabbit (Duo)", "Wa Wabbit (Hardi)" et "Château du Wa Wabbit" (« Vaincre le Wa Wabbit… »)
 * vont dans le même groupe.
 */
function groupAchievements(list: Achievement[]) {
  const base = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const bases = new Set(list.filter((a) => /\)\s*$/.test(a.name)).map((a) => base(a.name)));
  const keyOf = (a: Achievement) => {
    if (/\)\s*$/.test(a.name)) return base(a.name);
    if (bases.has(a.name)) return a.name;
    let best = "";
    for (const b of bases) if (b.length > best.length && a.description.includes(b)) best = b;
    return best || a.name;
  };
  const groups = new Map<string, Achievement[]>();
  for (const a of list) {
    const k = keyOf(a);
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  return [...groups.entries()].map(([key, items]) => {
    // Titre : le nom du donjon s'il y en a un (succès sans parenthèse), sinon le boss.
    const dungeon = items.find((a) => !/\)\s*$/.test(a.name) && a.name !== key);
    return { key, title: dungeon ? `${dungeon.name} · ${key}` : key, items, level: Math.min(...items.map((a) => a.level)) };
  }).sort((a, b) => a.level - b.level || a.title.localeCompare(b.title));
}

/** Succès rangés comme dans le jeu : catégorie, puis sous-catégorie, puis succès. */
// Position dans l'arborescence gardée quand on ouvre un succès puis qu'on revient.
const memo = { search: "", path: [] as number[], openGroup: null as string | null };

export function AchievementsTab({ data, overview }: { data: AllData; overview: (t: RouteTarget) => void }) {
  const [search, setSearch] = useState(memo.search);
  const [path, setPath] = useState<number[]>(memo.path); // catégories ouvertes, de la racine à la plus précise
  const [openGroup, setOpenGroup] = useState<string | null>(memo.openGroup);
  const [confirmAll, setConfirmAll] = useState<Achievement[] | null>(null);
  const [lastBulk, setLastBulk] = useState<{ n: number; prev: Change[] } | null>(null);
  memo.search = search;
  memo.path = path;
  memo.openGroup = openGroup;
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());

  // Avancement de chaque succès (100 % = terminé).
  const progress = useMemo(() => {
    const reader = progressStore.reader();
    const m = new Map<number, number>();
    for (const a of data.achievementList) {
      m.set(a.id, targetProgress({ kind: "achievement", id: a.id, title: a.name }, data, reader).pct);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, profile.progress]);

  const children = useMemo(() => {
    const m = new Map<number, number[]>();
    for (const [id, c] of Object.entries(data.achievementCategories)) {
      const list = m.get(c.parent) ?? [];
      list.push(Number(id));
      m.set(c.parent, list);
    }
    for (const list of m.values()) list.sort((a, b) => data.achievementCategories[a].order - data.achievementCategories[b].order);
    return m;
  }, [data]);

  const byCat = useMemo(() => {
    const m = new Map<number, Achievement[]>();
    for (const a of data.achievementList) {
      const list = m.get(a.category) ?? [];
      list.push(a);
      m.set(a.category, list);
    }
    for (const list of m.values()) list.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    return m;
  }, [data]);

  // Succès d'une catégorie, sous-catégories comprises.
  const allIn = (cat: number): Achievement[] => [
    ...(byCat.get(cat) ?? []),
    ...(children.get(cat) ?? []).flatMap(allIn),
  ];
  const count = (cat: number) => {
    const list = allIn(cat);
    return { total: list.length, done: list.filter((a) => progress.get(a.id) === 100).length };
  };

  const s = normalize(search.trim());
  const current = path[path.length - 1] ?? 0;
  const subCats = (children.get(current) ?? []).filter((c) => allIn(c).length > 0);
  const list = s
    ? data.achievementList.filter((a) => normalize(a.name).includes(s)).slice(0, 150)
    : current
      ? (byCat.get(current) ?? [])
      : [];

  const markMany = (list: Achievement[], done: boolean) => {
    const changes = list.flatMap((a) => doneChanges(data, a, done));
    // Une même clé peut revenir (quête commune à deux succès) : on garde la dernière valeur.
    const uniq = [...new Map(changes.map((c) => [c.key, c])).values()];
    setLastBulk({ n: list.length, prev: progressStore.setMany(uniq) });
    setConfirmAll(null);
  };
  const BulkBar = ({ items, label = "Tout cocher" }: { items: Achievement[]; label?: string }) => {
    const todo = items.filter((a) => (progress.get(a.id) ?? 0) < 100);
    if (!todo.length) return null;
    return (
      <button className="ghost own-it small" onClick={() => setConfirmAll(todo)}>
        <IconCheck size={12} /> {label} ({todo.length})
      </button>
    );
  };

  const Row = ({ a }: { a: Achievement }) => {
    const pct = progress.get(a.id) ?? 0;
    return (
      <div className="ach-row">
      <label className="check-hit" title={pct === 100 ? "Décocher" : "Marquer comme fait"}>
        <input type="checkbox" checked={pct === 100} onChange={() => markMany([a], pct < 100)} />
        <span className="box"><IconCheck size={12} /></span>
      </label>
      <button className={`item ${pct === 100 ? "is-done" : ""}`} onClick={() => overview({ kind: "achievement", id: a.id, title: a.name })}>
        <span className="lvl-pill trophy">{pct === 100 ? <IconCheck size={14} /> : <IconTrophy size={14} />}</span>
        <span className="item-body">
          <strong>{a.name}</strong>
          <small>{a.description}</small>
          {pct > 0 && pct < 100 && <span className="mini-bar"><span style={{ width: `${pct}%` }} /></span>}
        </span>
        <span className="pts">{a.points}<small>pts</small></span>
      </button>
      </div>
    );
  };

  const totalDone = [...progress.values()].filter((p) => p === 100).length;
  const cur = current ? count(current) : null;

  return (
    <div className="tab">
      <label className="search">
        <IconSearch />
        <input placeholder="Rechercher un succès…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>

      {!s && cur && (
        <div className="crumb">
          <button className="ghost icon" onClick={() => { setPath(path.slice(0, -1)); setOpenGroup(null); }} aria-label="Retour"><IconBack /></button>
          <div className="guide-title">
            <h2>{data.achievementCategories[current].name}</h2>
            <small>
              {path.length > 1 && `${data.achievementCategories[path[0]].name} › `}
              {cur.done}/{cur.total} succès
            </small>
          </div>
        </div>
      )}
      {!s && !cur && <small className="muted">{totalDone} succès terminés sur {data.achievementList.length}</small>}
      {confirmAll && (
        <div className="own-confirm">
          <span>Marquer {confirmAll.length} succès comme faits (avec leurs quêtes et objectifs) ?</span>
          <button className="primary" onClick={() => markMany(confirmAll, true)}>Oui, tout cocher</button>
          <button className="ghost" onClick={() => setConfirmAll(null)}>Non</button>
        </div>
      )}
      {lastBulk && !confirmAll && (
        <div className="own-confirm done">
          <span><IconCheck size={13} /> {lastBulk.n} succès mis à jour.</span>
          <button className="ghost" onClick={() => { progressStore.setMany(lastBulk.prev); setLastBulk(null); }}>Annuler</button>
        </div>
      )}

      {!s && cur && subCats.length > 0 && <BulkBar items={allIn(current)} label="Tout cocher la catégorie entière" />}
      {!s && subCats.length > 0 && (
        <div className="cat-list">
          {subCats.map((c) => {
            const st = count(c);
            const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
            return (
              <button key={c} className={`cat-row ${pct === 100 ? "is-complete" : ""}`} onClick={() => { setPath([...path, c]); setOpenGroup(null); }}>
                <span className="cat-name">{data.achievementCategories[c].name}</span>
                <span className="cat-count">{st.done}/{st.total}</span>
                <span className="mini-bar"><span style={{ width: `${pct}%` }} /></span>
                <IconNext size={14} />
              </button>
            );
          })}
        </div>
      )}

      {s && list.length > 0 && <div className="list"><BulkBar items={list} />{list.map((a) => <Row key={a.id} a={a} />)}</div>}

      {!s && list.length > 0 && (
        <>
          {subCats.length > 0 && <h3 className="section">Succès de cette catégorie</h3>}
          <BulkBar items={list} />
          <div className="cat-list">
            {groupAchievements(list).map((g) =>
              g.items.length === 1 ? (
                <Row key={g.key} a={g.items[0]} />
              ) : (
                <div key={g.key} className="ach-group">
                  <button className="cat-row" onClick={() => setOpenGroup(openGroup === g.key ? null : g.key)} aria-expanded={openGroup === g.key}>
                    <span className="cat-name">{g.title}</span>
                    <span className="cat-count">{g.items.filter((a) => progress.get(a.id) === 100).length}/{g.items.length}</span>
                    <span className="mini-bar"><span style={{ width: `${Math.round((g.items.filter((a) => progress.get(a.id) === 100).length / g.items.length) * 100)}%` }} /></span>
                    <span className={openGroup === g.key ? "open" : ""}><IconNext size={14} /></span>
                  </button>
                  {openGroup === g.key && <div className="list"><BulkBar items={g.items} />{g.items.map((a) => <Row key={a.id} a={a} />)}</div>}
                </div>
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}
