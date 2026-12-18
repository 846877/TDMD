import { useEffect, useState, useSyncExternalStore } from "react";
import { IconBack, IconHammer, IconPin } from "../components/Icons";
import { progressStore } from "../lib/progress";

type Resource = { job: number; item: number; name: string; level: number; spots: { zone: string; n: number }[] };
type Job = { id: number; name: string; mage: boolean; recipes: number; tiers: { from: number; to: number; recipes: number[] }[]; resources: Resource[] };
type JobsData = {
  jobs: Job[];
  recipes: Record<string, { name: string; level: number; ings: [number, number][] }>;
  items: Record<string, { name: string; harvest?: number }>;
};

let cache: JobsData | null = null;
const load = () => import("../data/jobs.json").then((m) => (cache = m.default as unknown as JobsData));

/** XP totale pour atteindre un niveau de métier (20 × N XP pour passer du niveau N au suivant). */
const xpAt = (lvl: number) => 10 * lvl * (lvl - 1);
const fmt = (n: number) => n.toLocaleString("fr-FR");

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
    ["Artisanat", data.jobs.filter((j) => !j.mage && j.resources.length === 0 && j.tiers.length > 0)],
    ["Forgemagie et autres", data.jobs.filter((j) => j.mage || (j.resources.length === 0 && j.tiers.length === 0))],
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
                  <small>niv. {lvl}</small>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function JobView({ data, job, onBack }: { data: JobsData; job: Job; onBack: () => void }) {
  const lvl = progressStore.jobLevel(job.id);
  const [draft, setDraft] = useState(String(lvl));
  const [showPast, setShowPast] = useState(false);
  useEffect(() => setDraft(String(lvl)), [lvl]);
  const set = (n: number) => progressStore.setJobLevel(job.id, n);
  const left = Math.max(0, xpAt(200) - xpAt(lvl));
  const pct = Math.round((xpAt(lvl) / xpAt(200)) * 100);
  const jobName = (id?: number) => data.jobs.find((j) => j.id === id)?.name;

  const current = job.tiers.findIndex((t) => lvl >= t.from && lvl < t.to);
  const tiers = job.tiers.map((t, i) => ({ ...t, i })).filter((t) => showPast || t.to > lvl || lvl >= 200);
  const unlocked = job.resources.filter((r) => r.level <= lvl);
  const bestRes = unlocked[unlocked.length - 1];

  return (
    <div className="tab overview job-view">
      <header className="ov-head">
        <button className="ghost icon" onClick={onBack} aria-label="Retour"><IconBack /></button>
        <img className="job-img big" src={`./jobs/${job.id}.png`} alt="" />
        <div className="guide-title">
          <h2>{job.name}</h2>
          <small>{lvl >= 200 ? "Maître artisan !" : `${fmt(left)} XP avant le niveau 200`}</small>
        </div>
        <div className="ring" style={{ "--p": `${pct}%` } as React.CSSProperties}><span>{lvl}</span></div>
      </header>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>

      <div className="job-level">
        <span>Mon niveau</span>
        <button className="ghost" onClick={() => set(lvl - 10)}>-10</button>
        <button className="ghost" onClick={() => set(lvl - 1)}>-1</button>
        <input
          type="number" min={1} max={200} value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => set(Number(draft))}
          onKeyDown={(e) => e.key === "Enter" && set(Number(draft))}
        />
        <button className="ghost" onClick={() => set(lvl + 1)}>+1</button>
        <button className="ghost" onClick={() => set(lvl + 10)}>+10</button>
      </div>

      {job.mage && (
        <p className="job-note">
          Les métiers de forgemagie ne montent pas avec des recettes : ils gagnent de l'XP en forgemageant des objets
          (ajout de runes). Plus l'objet est de haut niveau, plus tu gagnes d'XP.
        </p>
      )}
      {!job.mage && job.tiers.length === 0 && job.resources.length === 0 && (
        <p className="job-note">Ce métier n'a pas de recette ni de ressource à récolter dans les données du jeu.</p>
      )}

      {bestRes && lvl < 200 && (
        <div className="job-now">
          <img src={`./jobs/res/${bestRes.item}.png`} alt="" />
          <span className="item-body">
            <strong>À récolter maintenant : {bestRes.name}</strong>
            <small>la ressource la plus haute que tu peux récolter (niv. {bestRes.level}){bestRes.spots[0] ? ` · beaucoup à ${bestRes.spots[0].zone}` : ""}</small>
          </span>
        </div>
      )}

      {job.tiers.length > 0 && (
        <>
          <h3 className="section">Plan de montée <span>{job.recipes} recettes</span></h3>
          <p className="hint">
            Une recette de ton niveau fait gagner environ un niveau. En dessous, elle rapporte de moins en moins
            (plus rien au-delà de 100 niveaux d'écart). Voici les recettes les plus simples à chaque palier.
          </p>
          {lvl > 1 && current !== 0 && (
            <label className="hide-done">
              <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} /> Afficher les paliers déjà passés
            </label>
          )}
          <div className="list">
            {tiers.map((t) => (
              <div key={t.from} className={`job-tier ${t.i === current ? "is-now" : ""} ${t.to <= lvl ? "is-past" : ""}`}>
                <div className="job-tier-head">
                  <strong>Niv. {t.from} → {t.to}</strong>
                  {t.i === current && <span className="badge gold">tu es ici</span>}
                  {t.to <= lvl && <span className="badge ok">fait</span>}
                </div>
                {t.recipes.map((rid, k) => {
                  const r = data.recipes[rid];
                  return (
                    <div key={rid} className="job-recipe">
                      <span className="job-recipe-name">{k === 0 ? "★ " : ""}{r.name} <small>niv. {r.level}</small></span>
                      <span className="job-ings">
                        {r.ings.map(([id, q]) => {
                          const it = data.items[id];
                          const by = jobName(it?.harvest);
                          return (
                            <span key={id} className={`ing ${by ? "harvest" : ""}`} title={by ? `Récolté par : ${by}` : "Drop de monstre ou objet fabriqué"}>
                              {q}× {it?.name ?? `#${id}`}
                            </span>
                          );
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="hint sub"><span className="ing harvest">vert</span> = ressource récoltable par un métier · ★ = la plus simple du palier</p>
        </>
      )}

      {job.resources.length > 0 && (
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
