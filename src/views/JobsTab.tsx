import { useEffect, useState, useSyncExternalStore } from "react";
import { IconBack, IconCart, IconCheck, IconCopy, IconHammer, IconPin, IconSun } from "../components/Icons";
import { normalize } from "../lib/guides";
import { craftXp, craftsNeeded, xpAt } from "../lib/jobxp";
import { progressStore } from "../lib/progress";

type Resource = { job: number; item: number; name: string; level: number; spots: { zone: string; n: number }[] };
type Job = { id: number; name: string; mage: boolean; recipes: number; rush: { from: number; to: number; recipe: number; count: number }[]; resources: Resource[] };
type JobsData = {
  jobs: Job[];
  recipes: Record<string, { name: string; item: number; level: number; ratio: number; ings: [number, number][] }>;
  items: Record<string, { name: string; harvest?: number }>;
};

type GuideRow = { tier: string; res?: string; max?: string; avg?: string; xp?: number; craft?: string; total?: string; steps?: string; xpsteps?: string; palier?: string };
type Guide = {
  sheet: string;
  modes: { farm: GuideRow[]; achat?: GuideRow[] };
  almanax: [string, string][];
  pack: { link: string | null; groups: { cat: string; items: string[] }[] };
};

let cache: JobsData | null = null;
let guides: Record<string, Guide> = {};
const load = () =>
  Promise.all([import("../data/jobs.json"), import("../data/jobs-guide.json")]).then(([m, g]) => {
    guides = g.default as unknown as Record<string, Guide>;
    return (cache = m.default as unknown as JobsData);
  });


export function JobsTab() {
  const [data, setData] = useState<JobsData | null>(cache);
  const [open, setOpen] = useState<number | null>(null);
  useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  useEffect(() => {
    if (!data) load().then(setData);
  }, [data]);

  if (!data) return <div className="tab placeholder"><IconHammer size={40} /><p>Chargement des métiers…</p></div>;
  const job = data.jobs.find((j) => j.id === open);
  if (job) return <JobView data={data} job={job} onBack={() => setOpen(null)} />;

  const groups: [string, Job[]][] = [
    ["Récolte", data.jobs.filter((j) => j.resources.length > 0)],
    ["Artisanat", data.jobs.filter((j) => !j.mage && j.resources.length === 0 && j.rush.length > 0)],
    ["Forgemagie et autres", data.jobs.filter((j) => j.mage || (j.resources.length === 0 && j.rush.length === 0))],
  ];
  const at200 = data.jobs.filter((j) => progressStore.jobLevel(j.id) >= 200).length;

  return (
    <div className="tab jobs">
      <p className="intro">
        Choisis un métier, indique ton niveau actuel : TDMD te dit quoi récolter ou fabriquer pour monter jusqu'au 200.
      </p>
      <p className="hint">{at200} métier{at200 > 1 ? "s" : ""} niveau 200 sur {data.jobs.length}</p>
      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title} className="job-group">
          <h3 className="section">{title} <span>{list.length}</span></h3>
          <div className="dofus-grid">
            {list.map((j) => {
              const lvl = progressStore.jobLevel(j.id);
              return (
                <button key={j.id} className={`dofus job ${lvl >= 200 ? "is-done" : ""}`} onClick={() => setOpen(j.id)}>
                  <img className="job-img" src={`./jobs/${j.id}.png`} alt="" />
                  <strong>{j.name}</strong>
                  <div className="mini-bar"><div style={{ width: `${(lvl / 200) * 100}%` }} /></div>
                  <small>niv. {lvl}{guides[j.id] ? " · guide" : ""}</small>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

const fmtN = (n: number) => n.toLocaleString("fr-FR");
/** « Paysan Lvl 20 » → 20 (le palier 0 du fichier = niveau 1). */
const tierLevel = (t: string) => Math.max(1, Number(/Lvl\s*(\d+)/.exec(t)?.[1] ?? 1));
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dayLabel = (md: string) => { const [m, d] = md.split("-").map(Number); return `${d} ${MONTHS[m - 1]}`; };

/** « 2 843x Ortie » → { need: 2843, name: "Ortie" }. */
function parseRes(line: string) {
  const m = /^\s*-?\s*([\d\s\u00a0\u202f]+?)\s*x\s*(.+?)\s*$/i.exec(line);
  if (!m) return null;
  const need = Number(m[1].replace(/\D/g, ""));
  return need > 0 ? { need, name: m[2] } : null;
}

// Banque de ressources : quantité possédée, partagée entre tous les métiers.
const bankKey = (name: string) => `bank:${normalize(name).trim()}`;
const bankQty = (name: string) => progressStore.profile().progress[bankKey(name)]?.step ?? 0;
const setBank = (name: string, qty: number) => {
  const q = Math.max(0, Math.round(qty) || 0);
  progressStore.setMany([{ key: bankKey(name), step: q, done: q > 0 }]);
};

/** Une ressource à réunir : case « je l'ai », quantité en banque et ce qu'il reste à trouver. */
function BankRow({ name, need, harvest }: { name: string; need: number; harvest?: boolean }) {
  const have = bankQty(name);
  const [draft, setDraft] = useState(String(have || ""));
  useEffect(() => setDraft(String(have || "")), [have]);
  const ok = have >= need;
  const commit = (v: string) => setBank(name, Number(v.replace(/\D/g, "")));
  return (
    <div className={`bank-row ${ok ? "is-done" : ""}`}>
      <label className="check-hit" title={ok ? "Décocher" : "J'ai déjà tout"}>
        <input type="checkbox" checked={ok} onChange={() => setBank(name, ok ? 0 : need)} />
        <span className="box"><IconCheck size={12} /></span>
      </label>
      <span className={`bank-name ${harvest ? "harvest" : ""}`}>{fmtN(need)}× {name}</span>
      <input type="number" min={0} placeholder="j'ai" title="Quantité que tu as déjà" value={draft}
        onChange={(e) => setDraft(e.target.value)} onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === "Enter") commit(e.currentTarget.value); }} />
      <span className="bank-left">{ok ? "ok" : `reste ${fmtN(need - have)}`}</span>
    </div>
  );
}

/** Ressources d'un palier : chaque ligne « 1635x Sauge » se coche. */
function ResLines({ text, prefix }: { text?: string; prefix: string }) {
  if (!text) return null;
  return (
    <span className="res-lines">
      {String(text).split("\n").map((line, i) => {
        if (!line.trim()) return null;
        const r = parseRes(line);
        if (!r) return <div key={i} className="res-text">{line}</div>;
        const k = `${prefix}:${i}`;
        const ok = progressStore.reader().isExtraDone(k);
        return (
          <label key={i} className={`res-line ${ok ? "is-done" : ""}`}>
            <input type="checkbox" checked={ok} onChange={() => progressStore.setExtraDone(k, !ok)} />
            <span className="box"><IconCheck size={11} /></span>
            <span className="txt">{fmtN(r.need)}× {r.name}</span>
          </label>
        );
      })}
    </span>
  );
}

function Lines({ text }: { text?: string | number }) {
  if (text === undefined || text === "") return null;
  return <span className="pre">{String(text)}</span>;
}

function JobView({ data, job, onBack }: { data: JobsData; job: Job; onBack: () => void }) {
  const lvl = progressStore.jobLevel(job.id);
  const guide = guides[job.id];
  const [draft, setDraft] = useState(String(lvl));
  const [mode, setMode] = useState<"farm" | "achat">("farm");
  const [showPast, setShowPast] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setDraft(String(lvl)), [lvl]);
  const set = (n: number) => progressStore.setJobLevel(job.id, n);
  const left = Math.max(0, xpAt(200) - xpAt(lvl));
  const pct = Math.round((xpAt(lvl) / xpAt(200)) * 100);
  const jobName = (id?: number) => data.jobs.find((j) => j.id === id)?.name;
  const unlocked = job.resources.filter((r) => r.level <= lvl);
  const bestRes = unlocked[unlocked.length - 1];

  // Plan rush calculé depuis le niveau actuel (le palier en cours est recalculé au plus juste).
  const rush = job.rush
    .filter((t) => t.to > lvl)
    .map((t) => {
      const r = data.recipes[t.recipe];
      const from = Math.max(t.from, lvl);
      const count = from === t.from ? t.count : craftsNeeded(r.level, r.ratio, from, t.to);
      return { ...t, from, count, r, xp: craftXp(r.level, from, r.ratio) };
    });
  const shopping = new Map<number, number>();
  for (const t of rush) for (const [id, q] of t.r.ings) shopping.set(id, (shopping.get(id) ?? 0) + q * t.count);
  const shopList = [...shopping.entries()].sort((a, b) => b[1] - a[1]);
  const copyList = async () => {
    const txt = `Rush ${job.name} ${lvl} → 200 (TDMD)\n` + shopList
      .map(([id, n]) => ({ name: data.items[id]?.name ?? `#${id}`, left: n - bankQty(data.items[id]?.name ?? `#${id}`) }))
      .filter((x) => x.left > 0)
      .map((x) => `- ${fmtN(x.left)}x ${x.name}`).join("\n");
    try { await navigator.clipboard.writeText(txt); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* presse-papiers indisponible */ }
  };

  // Guide du fichier de la guilde.
  const rows = guide ? (mode === "achat" && guide.modes.achat ? guide.modes.achat : guide.modes.farm) : [];
  const rowsWithRange = rows.map((r, i) => ({ ...r, from: tierLevel(r.tier), to: i + 1 < rows.length ? tierLevel(rows[i + 1].tier) : 200 }));
  const shownRows = rowsWithRange.filter((r) => showPast || r.to > lvl || lvl >= 200);
  const today = new Date();
  const md = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const alma = guide?.almanax ?? [];
  const todayBonus = alma.filter(([d]) => d === md);
  const upcoming = [...alma.filter(([d]) => d > md), ...alma.filter(([d]) => d < md)].slice(0, 6);

  return (
    <div className="tab overview job-view">
      <header className="ov-head">
        <button className="ghost icon" onClick={onBack} aria-label="Retour"><IconBack /></button>
        <img className="job-img big" src={`./jobs/${job.id}.png`} alt="" />
        <div className="guide-title">
          <h2>{job.name}</h2>
          <small>{lvl >= 200 ? "Maître artisan !" : `${fmtN(left)} XP avant le niveau 200`}</small>
        </div>
        <div className="ring" style={{ "--p": `${pct}%` } as React.CSSProperties}><span>{lvl}</span></div>
      </header>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>

      <div className="job-level">
        <span>Mon niveau</span>
        <button className="ghost" onClick={() => set(1)} title="Niveau 1">Min</button>
        <input
          type="number" min={1} max={200} value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => { set(Number(e.currentTarget.value)); setDraft(String(progressStore.jobLevel(job.id))); }}
          onKeyDown={(e) => { if (e.key === "Enter") { set(Number(e.currentTarget.value)); setDraft(String(progressStore.jobLevel(job.id))); } }}
        />
        <button className="ghost" onClick={() => set(200)} title="Niveau 200">Max</button>
      </div>
      <input
        className="job-slider" type="range" min={1} max={200} value={Number(draft) || 1}
        style={{ "--p": `${(((Number(draft) || 1) - 1) / 199) * 100}%` } as React.CSSProperties}
        aria-label="Niveau du métier"
        onChange={(e) => setDraft(e.target.value)}
        onPointerUp={(e) => set(Number(e.currentTarget.value))}
        onKeyUp={(e) => set(Number(e.currentTarget.value))}
        onBlur={(e) => set(Number(e.currentTarget.value))}
      />

      {job.mage && (
        <p className="job-note">
          Les métiers de forgemagie ne montent pas avec des recettes : ils gagnent de l'XP en forgemageant des objets
          (ajout de runes). Plus l'objet est de haut niveau, plus tu gagnes d'XP.
        </p>
      )}
      {!job.mage && !guide && job.rush.length === 0 && job.resources.length === 0 && (
        <p className="job-note">Ce métier n'a pas de recette ni de ressource à récolter dans les données du jeu.</p>
      )}

      {guide && alma.length > 0 && (
        <div className={`job-alma ${todayBonus.length ? "is-today" : ""}`}>
          <IconSun size={18} />
          <span className="item-body">
            <strong>{todayBonus.length ? `Almanax du jour : ${todayBonus[0][1]}` : "Almanax du jour : pas de bonus pour ce métier"}</strong>
            {upcoming[0] && <small>Prochain bonus le {dayLabel(upcoming[0][0])} : {upcoming[0][1]}</small>}
          </span>
        </div>
      )}

      {bestRes && lvl < 200 && (!guide || mode === "farm") && (
        <div className="job-now">
          <img src={`./jobs/res/${bestRes.item}.png`} alt="" />
          <span className="item-body">
            <strong>À récolter maintenant : {bestRes.name}</strong>
            <small>la ressource la plus haute que tu peux récolter (niv. {bestRes.level}){bestRes.spots[0] ? ` · beaucoup à ${bestRes.spots[0].zone}` : ""}</small>
          </span>
        </div>
      )}

      {guide && (
        <>
          <h3 className="section">Guide de la guilde <span>{guide.modes.achat ? "2 façons de monter" : "plan complet"}</span></h3>
          {guide.modes.achat && (
            <div className="seg">
              <button className={mode === "farm" ? "on" : ""} onClick={() => setMode("farm")}>Je farm mes ressources</button>
              <button className={mode === "achat" ? "on" : ""} onClick={() => setMode("achat")}>J'achète et je crafte (rush)</button>
            </div>
          )}
          <p className="hint">
            {mode === "achat"
              ? "Achète toutes les ressources d'un coup et enchaîne les crafts. La liste de courses complète est en dessous."
              : "Suis les étapes dans l'ordre. Fie-toi toujours à l'XP indiquée, pas au nombre de ressources (il varie à chaque récolte)."}
          </p>
          {lvl > 1 && rowsWithRange.some((r) => r.to <= lvl) && (
            <label className="hide-done">
              <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} /> Afficher les paliers déjà passés
            </label>
          )}
          <div className="list">
            {shownRows.map((r) => {
              const now = lvl >= r.from && lvl < r.to;
              return (
                <div key={r.tier} className={`job-tier ${now ? "is-now" : ""} ${r.to <= lvl ? "is-past" : ""}`}>
                  <div className="job-tier-head">
                    <strong>Niv. {r.from} → {r.to}</strong>
                    {now && <span className="badge gold">tu es ici</span>}
                    {r.to <= lvl && <span className="badge ok">fait</span>}
                    {r.xp !== undefined && <span className="badge dim">{r.xp} XP / récolte</span>}
                  </div>
                  {r.craft && <div className="job-kv"><em>Crafts</em><Lines text={r.craft} /></div>}
                  {r.total && <div className="job-kv"><em>Ressources</em><ResLines text={r.total} prefix={`jobres:${job.id}:${mode}:${r.tier}`} /></div>}
                  {mode === "farm" && r.steps && <div className="job-kv steps"><em>Étapes</em><Lines text={r.steps} /></div>}
                  {mode === "farm" && r.xpsteps && <div className="job-kv"><em>Repères XP</em><Lines text={r.xpsteps} /></div>}
                </div>
              );
            })}
          </div>
          {(mode === "achat" || !guide.modes.achat) && guide.pack.groups.length > 0 && (
            <>
              <h3 className="section"><IconCart size={14} /> Pack complet 1 → 200 <span>à réunir</span></h3>
              <p className="hint">Coche ce que tu as déjà, ou note combien tu en as : TDMD calcule ce qu'il te reste à trouver. Ta banque est partagée entre tous les métiers.</p>
              {guide.pack.groups.map((g) => (
                <div key={g.cat} className="list bank-list">
                  <strong className="bank-cat">{g.cat}</strong>
                  {g.items.map((it) => {
                    const r = parseRes(it);
                    return r ? <BankRow key={it} name={r.name} need={r.need} /> : <div key={it} className="res-text">{it}</div>;
                  })}
                </div>
              ))}
            </>
          )}
          {upcoming.length > 0 && (
            <>
              <h3 className="section"><IconSun size={14} /> Bonus Almanax à venir <span>{job.name}</span></h3>
              <div className="list">
                {upcoming.map(([d, t]) => (
                  <div key={d + t} className="check-row job-alma-row">
                    <span className="badge gold">{dayLabel(d)}</span>
                    <span className="item-body"><small>{t}</small></span>
                  </div>
                ))}
              </div>
              <p className="hint sub">Dates reprises du fichier de la guilde (calendrier de l'Almanax).</p>
            </>
          )}
        </>
      )}

      {!guide && rush.length > 0 && (
        <>
          <h3 className="section">Rush {lvl} → 200 <span>{fmtN(rush.reduce((s, t) => s + t.count, 0))} crafts</span></h3>
          <p className="hint">
            Pour ceux qui achètent tout d'un coup : à chaque palier, la recette qui demande le moins de ressources pour
            monter. Nombre de crafts calculé avec la formule d'XP du jeu, depuis ton niveau actuel.
          </p>
          <div className="list">
            {rush.map((t, i) => (
              <div key={t.from} className={`job-tier ${i === 0 ? "is-now" : ""}`}>
                <div className="job-tier-head">
                  <strong>Niv. {t.from} → {t.to}</strong>
                  {i === 0 && <span className="badge gold">tu es ici</span>}
                  <span className="badge dim">{t.xp} XP / craft</span>
                </div>
                <div className="job-recipe">
                  <span className="job-recipe-name">{fmtN(t.count)}× {t.r.name} <small>niv. {t.r.level}</small></span>
                  <span className="job-ings">
                    {t.r.ings.map(([id, q]) => {
                      const it = data.items[id];
                      const by = jobName(it?.harvest);
                      return (
                        <span key={id} className={`ing ${by ? "harvest" : ""}`} title={by ? `Récolté par : ${by}` : "Drop de monstre ou objet fabriqué"}>
                          {fmtN(q * t.count)}× {it?.name ?? `#${id}`}
                        </span>
                      );
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <h3 className="section"><IconCart size={14} /> Liste de courses <span>{shopList.length} ressources</span></h3>
          <button className="ghost own-it" onClick={copyList}><IconCopy size={13} /> {copied ? "Liste copiée !" : "Copier la liste"}</button>
          <p className="hint">Coche ce que tu as déjà, ou note combien tu en as : la liste copiée ne garde que ce qui manque.</p>
          <div className="list bank-list">
            {shopList.map(([id, n]) => (
              <BankRow key={id} name={data.items[id]?.name ?? `#${id}`} need={n} harvest={!!data.items[id]?.harvest} />
            ))}
          </div>
          <p className="hint sub"><span className="ing harvest">vert</span> = ressource récoltable par un métier, le reste vient des monstres ou d'un autre craft.</p>
        </>
      )}

      {job.resources.length > 0 && (!guide || mode === "farm") && (
        <>
          <h3 className="section">Ressources <span>{unlocked.length}/{job.resources.length} débloquées</span></h3>
          <div className="list">
            {job.resources.map((r) => (
              <div key={r.item} className={`check-row job-res ${r.level > lvl ? "is-locked" : ""}`}>
                <img src={`./jobs/res/${r.item}.png`} alt="" />
                <span className="item-body">
                  <strong>{r.name} <small>niv. {r.level}</small></strong>
                  {r.spots.length > 0 && (
                    <small className="job-spots">
                      <IconPin size={11} /> {r.spots.map((s) => `${s.zone} (${s.n})`).join(" · ")}
                    </small>
                  )}
                </span>
                {r.level > lvl && <span className="badge dim">verrouillé</span>}
              </div>
            ))}
          </div>
          <p className="hint sub">Entre parenthèses : nombre de ressources dans la zone (les meilleurs coins d'abord).</p>
        </>
      )}
    </div>
  );
}
