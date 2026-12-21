import { useMemo, useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconNext } from "../components/Icons";
import { DofusImage } from "../components/TargetIcon";
import type { AllData } from "../lib/guides";
import { comboFromEvent, hotkeyErrors, listGameWindows, multiStore, prettyCombo, switchTo, windowNameOf } from "../lib/multi";
import { progressStore, readerOf } from "../lib/progress";
import { collect, targetProgress, type RouteTarget } from "../lib/route";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Bouton qui enregistre la prochaine combinaison de touches. */
function HotkeyInput({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const [rec, setRec] = useState(false);
  return (
    <span className="hk">
      <button className={`hk-btn ${rec ? "rec" : ""}`} onClick={() => setRec(!rec)}
        onKeyDown={(e) => {
          if (!rec) return;
          e.preventDefault();
          if (e.key === "Escape") return setRec(false);
          if ((e.key === "Backspace" || e.key === "Delete") && !e.ctrlKey && !e.altKey) { onChange(undefined); return setRec(false); }
          const c = comboFromEvent(e);
          if (c) { onChange(c); setRec(false); }
        }}
        onBlur={() => setRec(false)}>
        {rec ? "appuie sur les touches…" : value ? prettyCombo(value) : "aucun"}
      </button>
      {value && !rec && <button className="hk-x" onClick={() => onChange(undefined)} aria-label="Retirer le raccourci">×</button>}
    </span>
  );
}

/** Multi-compte : équipe, raccourcis clavier, fenêtres du jeu et comparaison des persos. */
export function MultiView({ data, onBack, overview }: { data: AllData; onBack: () => void; overview: (t: RouteTarget) => void }) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const multi = useSyncExternalStore(multiStore.subscribe, multiStore.get);
  const profiles = progressStore.profiles();
  const team = progressStore.team();
  const [wins, setWins] = useState<{ title: string; exe: string }[] | null>(null);
  const [tested, setTested] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [newName, setNewName] = useState("");

  // Un Dofus par nom, avec sa cible de guide (comme l'onglet Dofus).
  const dofus = useMemo(() => {
    const seen = new Map<string, { id: number; name: string; target: RouteTarget }>();
    for (const d of data.dofus) {
      const a = d.fromAchievements[0], q = d.fromQuests[0];
      const target: RouteTarget | null = a ? { kind: "achievement", id: a, title: d.name } : q ? { kind: "quest", id: q, title: d.name, withPrereqs: true } : null;
      if (target && !seen.has(d.name)) seen.set(d.name, { id: d.id, name: d.name, target });
    }
    return [...seen.values()];
  }, [data]);
  const sig = profiles.map((p) => `${p.id}:${p.history.length}`).join("|");
  const table = useMemo(
    () => dofus.map((d) => ({ ...d, pct: profiles.map((p) => targetProgress(d.target, data, readerOf(p)).pct) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dofus, data, sig],
  );

  const toggleTeam = (id: string) => {
    const ids = progressStore.team().ids;
    progressStore.setTeam(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  };
  const detail = open ? table.find((d) => d.name === open) : null;
  const detailQuests = useMemo(() => {
    if (!detail) return [];
    const readers = profiles.map(readerOf);
    return [...collect(detail.target, data, progressStore.reader()).quests]
      .map((q) => ({ q, done: readers.map((r) => r.isQuestFinished(q)) }))
      .filter((x) => !x.done.every(Boolean))
      .sort((a, b) => a.done.filter(Boolean).length - b.done.filter(Boolean).length || data.quests.get(a.q)!.level - data.quests.get(b.q)!.level);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.name, data, sig]);

  return (
    <div className="tab multi">
      <header className="ov-head">
        <button className="ghost icon" onClick={onBack} aria-label="Retour"><IconBack /></button>
        <div className="guide-title">
          <h2>Multi-compte</h2>
          <small>{profiles.length} perso{profiles.length > 1 ? "s" : ""} · affiché : {profile.name}</small>
        </div>
      </header>

      {profiles.length < 2 && (
        <form className="own-confirm" onSubmit={(e) => { e.preventDefault(); if (newName.trim()) { progressStore.addProfile(newName); setNewName(""); } }}>
          <span>Ajoute tes autres persos pour utiliser le multi-compte.</span>
          <input placeholder="Nom du perso (comme en jeu)" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} />
          <button className="primary" type="submit">Ajouter</button>
        </form>
      )}

      <h3 className="section">Mode équipe <span>{team.on ? "actif" : "désactivé"}</span></h3>
      <p className="hint">
        Tes persos jouent ensemble : un seul guide pour tous. Le guide attend le perso le moins avancé, et « Fait » valide
        l'étape pour chaque perso en retard (ceux déjà plus loin ne bougent pas). Les quêtes de classe ne comptent que pour
        les persos de la bonne classe. « Précédent » annule pour tout le monde.
      </p>
      <label className="hide-done"><input type="checkbox" checked={team.on} onChange={(e) => progressStore.setTeamOn(e.target.checked)} /> Activer le mode équipe</label>
      <div className="list">
        {profiles.map((p) => (
          <label key={p.id} className={`check-row ${team.ids.includes(p.id) ? "is-on" : ""}`}>
            <input type="checkbox" checked={team.ids.includes(p.id)} onChange={() => toggleTeam(p.id)} />
            <span className="box"><IconCheck size={12} /></span>
            <span className="item-body"><strong>{p.name}</strong><small>{p.progress["breed"]?.step ? "classe choisie" : "classe à choisir (menu du perso)"}</small></span>
          </label>
        ))}
      </div>
      {team.on && team.ids.length < 2 && <p className="hint sub">Coche au moins deux persos.</p>}

      <h3 className="section">Raccourcis clavier <span>{isTauri() ? "partout, même en jeu" : "dans l'appli installée"}</span></h3>
      <p className="hint">
        Un raccourci par perso : TDMD passe sur ce perso et, si tu le veux, met sa fenêtre Dofus au premier plan (comme un clic
        sur la barre des tâches, rien n'est envoyé au jeu). Clique sur le bouton puis appuie sur ta combinaison, par exemple
        Alt + 1 ou F1. Retour arrière pour effacer. Attention : la touche choisie ne sera plus reçue par le jeu.
      </p>
      <label className="hide-done"><input type="checkbox" checked={multi.focusGame} onChange={(e) => multiStore.set({ focusGame: e.target.checked })} /> Mettre aussi la fenêtre Dofus du perso au premier plan</label>
      <div className="list">
        {profiles.map((p) => (
          <div key={p.id} className="hk-row">
            <strong>{p.name}</strong>
            <HotkeyInput value={multi.hotkeys[p.id]} onChange={(v) => {
              const hotkeys = { ...multi.hotkeys };
              if (v) hotkeys[p.id] = v; else delete hotkeys[p.id];
              multiStore.set({ hotkeys });
            }} />
            {multi.focusGame && (
              <>
                <input className="hk-win" placeholder={p.name} title="Nom tel qu'il apparaît dans le titre de la fenêtre du jeu"
                  value={multi.windowName[p.id] ?? ""} onChange={(e) => multiStore.set({ windowName: { ...multi.windowName, [p.id]: e.target.value } })} />
                <button className="ghost hk-test" onClick={async () => setTested({ ...tested, [p.id]: await switchTo(p.id, true) })}>
                  {tested[p.id] === undefined ? "Tester" : tested[p.id] ? "OK" : "introuvable"}
                </button>
              </>
            )}
          </div>
        ))}
        <div className="hk-row">
          <strong>Perso suivant</strong>
          <HotkeyInput value={multi.next} onChange={(v) => multiStore.set({ next: v })} />
        </div>
        <div className="hk-row">
          <strong>Perso précédent</strong>
          <HotkeyInput value={multi.prev} onChange={(v) => multiStore.set({ prev: v })} />
        </div>
      </div>
      {hotkeyErrors.length > 0 && <p className="hint warn">Raccourci déjà pris par une autre appli : {hotkeyErrors.join(", ")}. Choisis-en un autre.</p>}
      {multi.focusGame && (
        <>
          <button className="ghost own-it" onClick={async () => setWins(await listGameWindows())}>Détecter les fenêtres Dofus ouvertes</button>
          {wins && (
            <div className="list">
              {wins.length === 0 && <small className="muted">{isTauri() ? "Aucune fenêtre Dofus trouvée. Lance le jeu puis réessaie." : "Disponible dans l'appli installée."}</small>}
              {wins.map((w) => {
                const owner = profiles.find((p) => w.title.toLowerCase().includes(windowNameOf(p.id).toLowerCase()));
                return (
                  <div key={w.title} className="hk-row">
                    <small>{w.title}</small>
                    <span className={`badge ${owner ? "ok" : "dim"}`}>{owner ? owner.name : "aucun perso"}</span>
                  </div>
                );
              })}
              <p className="hint sub">Le titre de la fenêtre du jeu commence par le pseudo du perso. Si un perso n'est pas reconnu, écris son pseudo dans la case à côté de son raccourci.</p>
            </div>
          )}
        </>
      )}

      {profiles.length > 1 && (
        <>
          <h3 className="section">Comparaison <span>Dofus par Dofus</span></h3>
          <p className="hint">Clique sur un Dofus pour voir les quêtes qu'il reste, et qui doit encore les faire.</p>
          <div className="cmp">
            <div className="cmp-row cmp-head" style={{ "--n": profiles.length } as React.CSSProperties}>
              <span />
              {profiles.map((p) => <span key={p.id} title={p.name}>{p.name}</span>)}
            </div>
            {table.map((d) => (
              <div key={d.name}>
                <button className={`cmp-row ${open === d.name ? "on" : ""}`} style={{ "--n": profiles.length } as React.CSSProperties}
                  onClick={() => setOpen(open === d.name ? null : d.name)}>
                  <span className="cmp-name"><DofusImage id={d.id} name={d.name} size={22} /> {d.name}</span>
                  {d.pct.map((v, i) => <span key={i} className={`cmp-cell ${v >= 100 ? "full" : v > 0 ? "part" : ""}`}>{v >= 100 ? <IconCheck size={12} /> : `${v}%`}</span>)}
                </button>
                {open === d.name && (
                  <div className="cmp-detail">
                    {detailQuests.length === 0 ? <small className="muted">Tous tes persos ont fini ce Dofus.</small> : (
                      <>
                        <small className="muted">{detailQuests.filter((x) => !x.done.some(Boolean)).length} quêtes à faire par tout le monde, {detailQuests.filter((x) => x.done.some(Boolean)).length} déjà faites par une partie des persos.</small>
                        {detailQuests.slice(0, 80).map(({ q, done }) => (
                          <div key={q} className="cmp-row q" style={{ "--n": profiles.length } as React.CSSProperties}>
                            <span className="cmp-name">{data.quests.get(q)?.name} <small>niv. {data.quests.get(q)?.level}</small></span>
                            {done.map((v, i) => <span key={i} className={`cmp-cell ${v ? "full" : ""}`}>{v ? <IconCheck size={11} /> : "·"}</span>)}
                          </div>
                        ))}
                        {detailQuests.length > 80 && <small className="muted">… et {detailQuests.length - 80} autres.</small>}
                      </>
                    )}
                    <button className="ghost own-it" onClick={() => overview(d.target)}>Ouvrir le Dofus <IconNext size={12} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
