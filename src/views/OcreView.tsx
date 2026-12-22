import { useMemo, useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconCopy, IconNext, IconPin, IconPlay, IconSearch } from "../components/Icons";
import { DofusImage } from "../components/TargetIcon";
import { normalize, questTotal, setQuestDone, type AllData } from "../lib/guides";
import type { RouteTarget } from "../lib/route";
import { progressStore } from "../lib/progress";
import ocre from "../data/ocre.json";

export type OcreMob = { id: number; name: string; lvl: number[]; gfx: number; zones: string[]; boss?: number; of?: string };
type OcreData = { quest: number; npc: string; pos: { x: number; y: number; zone?: string }; steps: OcreMob[][] };
const DATA = ocre as OcreData;
export const OCRE_ID = 7754;
export const OCRE_TOTAL = DATA.steps.reduce((n, s) => n + s.length, 0);
/** Quêtes liées à l'Ocre (série d'Otomaï, depuis la 2.63), dans l'ordre. */
const SERIES = [1781, 2442, 2443, 2444, 2445, 2446, 2447, 2448];

const key = (m: OcreMob) => `ocre:${m.id}`;
/** Nombre d'âmes déjà rendues à l'assistante d'Otomaï. */
export function ocreDone(isDone: (k: string) => boolean) {
  return DATA.steps.reduce((n, s) => n + s.filter((m) => isDone(key(m))).length, 0);
}

function MobImg({ gfx }: { gfx: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="mob-img empty" />;
  return <img className="mob-img" src={`./monsters/${gfx}.webp`} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

/** Suivi des âmes de la quête « L'éternelle moisson » (Dofus Ocre), à la manière de Metamob. */
export function OcreView({ data, onBack, openQuest, follow }: {
  data: AllData;
  onBack: () => void;
  openQuest: (id: number) => void;
  follow: (t: RouteTarget) => void;
}) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const reader = progressStore.reader();
  const isDone = (m: OcreMob) => reader.isExtraDone(key(m));
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<"all" | "boss" | "archi">("all");
  const [hideDone, setHideDone] = useState(false);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState(false);
  const [lastBulk, setLastBulk] = useState<{ step: number; prev: { key: string; step: number; done: boolean }[] } | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const markAll = () => {
    const prev = progressStore.setMany([
      ...DATA.steps.flat().map((m) => ({ key: key(m), step: 1, done: true })),
      { key: `quest:${DATA.quest}`, step: questTotal(data, DATA.quest), done: true },
    ]);
    setLastBulk({ step: -1, prev });
    setConfirmAll(false);
  };

  const done = useMemo(() => ocreDone((k) => reader.isExtraDone(k)), [profile.progress]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = Math.round((done / OCRE_TOTAL) * 100);
  const s = normalize(search.trim());
  const match = (m: OcreMob) =>
    (kind === "all" || (kind === "boss" ? !!m.boss : !m.boss)) &&
    (!hideDone || !isDone(m)) &&
    (!s || normalize(m.name).includes(s) || normalize(m.of ?? "").includes(s) || m.zones.some((z) => normalize(z).includes(s)));
  // Première étape pas encore finie : ouverte d'office.
  const current = DATA.steps.findIndex((st) => st.some((m) => !isDone(m)));

  const missing = DATA.steps.flatMap((st, i) => st.filter((m) => !isDone(m)).map((m) => ({ m, i })));
  const copyMissing = async () => {
    const txt = `Âmes manquantes pour le Dofus Ocre (${missing.length}/${OCRE_TOTAL}) - TDMD\n` +
      missing.map(({ m, i }) => `Étape ${i + 1} : ${m.name}${m.of ? ` (archi ${m.of})` : ""}`).join("\n");
    try { await navigator.clipboard.writeText(txt); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* presse-papiers indisponible */ }
  };
  const setStep = (i: number, value: boolean) => {
    const prev = progressStore.setMany(DATA.steps[i].map((m) => ({ key: key(m), step: value ? 1 : 0, done: value })));
    setLastBulk({ step: i, prev });
  };

  return (
    <div className="tab overview ocre">
      <header className="ov-head">
        <button className="ghost icon" onClick={onBack} aria-label="Retour"><IconBack /></button>
        <DofusImage id={OCRE_ID} name="Dofus Ocre" size={48} />
        <div className="guide-title">
          <h2>Dofus Ocre</h2>
          <small>L'éternelle moisson · {done}/{OCRE_TOTAL} âmes rendues</small>
        </div>
        <div className="ring" style={{ "--p": `${pct}%` } as React.CSSProperties}><span>{pct}%</span></div>
      </header>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>

      {done < OCRE_TOTAL && !confirmAll && (
        <button className="ghost own-it" onClick={() => setConfirmAll(true)}><IconCheck size={13} /> J'ai déjà ce Dofus</button>
      )}
      {confirmAll && (
        <div className="own-confirm">
          <span>Tout cocher d'un coup ({OCRE_TOTAL} âmes et la quête L'éternelle moisson) ?</span>
          <button className="primary" onClick={markAll}>Oui, tout cocher</button>
          <button className="ghost" onClick={() => setConfirmAll(false)}>Non</button>
        </div>
      )}
      <p className="hint">
        Quête donnée par {DATA.npc} au Village de la Canopée [{DATA.pos.x},{DATA.pos.y}] (île d'Otomaï). Capture l'âme de chaque
        boss et archimonstre avec une pierre d'âme, puis rapporte-la à son assistante. Les âmes se rendent étape par étape :
        tu ne vois la liste suivante qu'une fois l'étape en cours finie. Coche au fur et à mesure.
      </p>

      <label className="search">
        <IconSearch />
        <input placeholder="Chercher un monstre, un archi ou une zone…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <div className="seg">
        <button className={kind === "all" ? "on" : ""} onClick={() => setKind("all")}>Tout</button>
        <button className={kind === "boss" ? "on" : ""} onClick={() => setKind("boss")}>Boss (51)</button>
        <button className={kind === "archi" ? "on" : ""} onClick={() => setKind("archi")}>Archimonstres (286)</button>
      </div>
      <div className="filters">
        <label className="hide-done"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Masquer les âmes rendues</label>
        <button className="ghost own-it" onClick={copyMissing}><IconCopy size={13} /> {copied ? "Liste copiée !" : `Copier les manquants (${missing.length})`}</button>
      </div>
      {lastBulk && (
        <div className="own-confirm done">
          <span><IconCheck size={13} /> {lastBulk.step < 0 ? "Dofus Ocre marqué comme fait." : `Étape ${lastBulk.step + 1} mise à jour.`}</span>
          <button className="ghost" onClick={() => { progressStore.setMany(lastBulk.prev); setLastBulk(null); }}>Annuler</button>
        </div>
      )}

      {DATA.steps.map((st, i) => {
        const n = st.filter(isDone).length;
        const complete = n === st.length;
        const shown = st.filter(match);
        if (!shown.length) return null;
        const isOpen = !!s || kind !== "all" || (open.has(i) ? i !== current : i === current);
        return (
          <div key={i} className={`step-group ${complete ? "is-complete" : ""}`}>
            <button className="step-head" onClick={() => setOpen((o) => { const x = new Set(o); if (x.has(i)) x.delete(i); else x.add(i); return x; })}>
              <span className="step-check">{complete ? <IconCheck size={13} /> : null}</span>
              <span className="item-body">
                <strong>Étape {i + 1}{i < 3 ? " · boss" : ""}</strong>
                <small>{n}/{st.length} âmes{i === current ? " · étape en cours" : ""}</small>
              </span>
              <IconNext size={14} />
            </button>
            {isOpen && (
              <div className="list">
                {!complete && <button className="ghost own-it small" onClick={() => setStep(i, true)}><IconCheck size={12} /> Tout cocher pour cette étape</button>}
                {complete && <button className="ghost own-it small" onClick={() => setStep(i, false)}>Tout décocher</button>}
                {shown.map((m) => {
                  const ok = isDone(m);
                  return (
                    <label key={m.id} className={`check-row mob-row ${ok ? "is-done" : ""}`}>
                      <input type="checkbox" checked={ok} onChange={() => progressStore.setExtraDone(key(m), !ok)} />
                      <span className="box"><IconCheck size={12} /></span>
                      <MobImg gfx={m.gfx} />
                      <span className="item-body">
                        <strong>{m.name}</strong>
                        <small>
                          {m.boss ? "Boss" : `Archi de ${m.of ?? "?"}`} · niv. {m.lvl[0] === m.lvl[1] ? m.lvl[0] : `${m.lvl[0]}–${m.lvl[1]}`}
                        </small>
                        {m.zones.length > 0 && <small className="job-spots"><IconPin size={11} /> {m.zones.join(" · ")}</small>}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      <p className="hint sub">Dernière étape : rapporter à Otomaï l'âme du Kralamoure pour recevoir le Dofus Ocre.</p>

      <h3 className="section">Quêtes liées à l'Ocre <span>{SERIES.filter((q) => reader.isQuestFinished(q)).length}/{SERIES.length}</span></h3>
      <p className="hint">
        Série d'Otomaï ajoutée en 2.63 : elle ne sert pas à obtenir l'Ocre, mais « La raison du plus fort » débloque les potions
        d'Otomaï et les archiklones. La suite se débloque une fois L'éternelle moisson terminée.
      </p>
      <button className="cta" onClick={() => follow({ kind: "quest", id: SERIES[SERIES.length - 1], title: "Série du Dofus Ocre", withPrereqs: true })}>
        <IconPlay /> Suivre la série dans le guide
      </button>
      <div className="list">
        {SERIES.map((qid) => {
          const q = data.quests.get(qid);
          if (!q) return null;
          const total = questTotal(data, qid);
          const fin = reader.isQuestFinished(qid);
          const d = Math.min(reader.questDone(qid), total);
          return (
            <div key={qid} className={`check-row ${fin ? "is-done" : ""}`}>
              <label className="check-hit" title="Marquer comme faite">
                <input type="checkbox" checked={fin} onChange={(e) => setQuestDone(data, qid, e.target.checked)} />
                <span className="box"><IconCheck size={12} /></span>
              </label>
              <button className="row-open" onClick={() => openQuest(qid)} title="Voir le détail de la quête">
                <span className="item-body">
                  <strong>{q.name}</strong>
                  <small>Niv. {q.level}{q.start?.npc ? ` · ${q.start.npc}` : ""}{q.start?.pos && <> · <IconPin size={11} /> {q.start.pos.x},{q.start.pos.y}</>}</small>
                </span>
                {!fin && d > 0 && <span className="badge gold">{d}/{total}</span>}
                <IconNext size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
