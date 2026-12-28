import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { IconBack, IconCheck, IconNext } from "../components/Icons";
import { DofusImage } from "../components/TargetIcon";
import type { AllData } from "../lib/guides";
import { breedIdFromName } from "../lib/multi";
import { BreedIcon } from "../components/MultiBits";
import { BREEDS } from "../lib/route";
import { applyHotkeys, comboFromEvent, comboFromMouse, focusWindow, pauseHotkeys, hotkeyErrors, listGameWindows, multiStore, prettyCombo, switchTo, windowNameOf, type GameWin } from "../lib/multi";
import { progressStore, readerOf } from "../lib/progress";
import { collect, targetProgress, type RouteTarget } from "../lib/route";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Bouton qui enregistre la prochaine touche ou le prochain bouton de souris (molette, boutons latéraux). */
function HotkeyInput({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const [rec, setRecState] = useState(false);
  const setRec = (on: boolean) => {
    setRecState(on);
    void (on ? pauseHotkeys() : applyHotkeys());
  };
  // Pendant l'enregistrement, on écoute toute la fenêtre (le bouton n'a pas toujours le focus clavier).
  useEffect(() => {
    if (!rec) return;
    const key = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRec(false);
      const c = comboFromEvent(e);
      if (c) { onChange(c); setRec(false); }
    };
    const mouse = (e: MouseEvent) => {
      const c = comboFromMouse(e);
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      onChange(c);
      // On ne réactive les raccourcis qu'une fois le bouton relâché : sinon le relâchement serait
      // intercepté et la fenêtre garderait la souris (plus rien de cliquable dans Windows).
      let done = false;
      const finish = () => { if (done) return; done = true; window.removeEventListener("mouseup", finish, true); setRec(false); };
      window.addEventListener("mouseup", finish, true);
      setTimeout(finish, 1500);
    };
    const block = (e: MouseEvent) => { if (e.button === 1 || e.button === 3 || e.button === 4) e.preventDefault(); };
    window.addEventListener("keydown", key, true);
    window.addEventListener("mousedown", mouse, true);
    window.addEventListener("mouseup", block, true);
    window.addEventListener("auxclick", block, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("mousedown", mouse, true);
      window.removeEventListener("mouseup", block, true);
      window.removeEventListener("auxclick", block, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec]);
  return (
    <span className="hk">
      <button className={`hk-btn ${rec ? "rec" : ""}`} onClick={() => setRec(!rec)}>
        {rec ? "touche ou bouton…" : value ? prettyCombo(value) : "aucun"}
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
  const [wins, setWins] = useState<GameWin[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const scan = async () => { setScanning(true); setWins(await listGameWindows()); setScanning(false); };
  // Détection à l'ouverture, puis toutes les 5 s tant que l'écran est ouvert (fenêtres lancées ou fermées).
  useEffect(() => {
    void scan();
    const t = setInterval(() => void listGameWindows().then(setWins), 5000);
    return () => clearInterval(t);
  }, []);
  /** Perso associé à une fenêtre (son pseudo correspond au nom cherché du perso). */
  const ownerOf = (w: GameWin) => !w.pseudo ? undefined : profiles.find((p) => windowNameOf(p.id).toLowerCase() === w.pseudo.toLowerCase());
  const assign = (w: GameWin, pid: string) => {
    const windowName = { ...multiStore.get().windowName };
    for (const p of profiles) if (windowNameOf(p.id).toLowerCase() === w.pseudo.toLowerCase()) windowName[p.id] = `__aucune__${p.id}`;
    if (pid) windowName[pid] = w.pseudo;
    multiStore.set({ windowName });
  };
  const createFrom = (w: GameWin) => {
    const cur = progressStore.profile().id;
    progressStore.addProfile(w.pseudo);
    const pid = progressStore.profile().id;
    multiStore.set({ windowName: { ...multiStore.get().windowName, [pid]: w.pseudo } });
    const breed = breedIdFromName(w.breed);
    if (breed) progressStore.setBreedFor(pid, breed);
    progressStore.switchProfile(cur);
  };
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
  const sig = profiles.map((p) => `${p.id}:${p.rev ?? p.history.length}`).join("|");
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
            <BreedIcon pid={p.id} size={22} />
            <span className="item-body"><strong>{p.name}</strong><small>{p.progress["breed"]?.step ? BREEDS.find(([b]) => b === p.progress["breed"].step)?.[1] ?? "classe choisie" : "classe détectée à l'ouverture de sa fenêtre (ou menu du perso)"}</small></span>
          </label>
        ))}
      </div>
      {team.on && team.ids.length < 2 && <p className="hint sub">Coche au moins deux persos.</p>}

      <h3 className="section">Raccourcis clavier <span>{isTauri() ? "partout, même en jeu" : "dans l'appli installée"}</span></h3>
      <p className="hint">
        Un raccourci par perso : TDMD passe sur ce perso et, si tu le veux, met sa fenêtre Dofus au premier plan (comme un clic
        sur la barre des tâches, rien n'est envoyé au jeu). Clique sur le bouton puis appuie sur la touche de ton choix, seule
        ou avec Ctrl / Alt / Maj, ou sur un bouton de souris (clic molette, boutons latéraux 4 et 5). Échap pour annuler,
        × pour effacer. Attention : la touche choisie ne sera plus reçue par le
        jeu, évite donc une touche dont tu te sers en combat.
      </p>
      <label className="hide-done"><input type="checkbox" checked={multi.focusGame} onChange={(e) => multiStore.set({ focusGame: e.target.checked })} /> Mettre aussi la fenêtre Dofus du perso au premier plan</label>
      <label className="hide-done"><input type="checkbox" checked={multi.follow} onChange={(e) => multiStore.set({ follow: e.target.checked })} /> Suivre la fenêtre active : quand tu changes de fenêtre Dofus à la main, TDMD passe sur le bon perso</label>
      <div className="list">
        {profiles.map((p) => (
          <div key={p.id} className="hk-row">
            <strong className="hk-name"><BreedIcon pid={p.id} size={16} /> {p.name}</strong>
            <HotkeyInput value={multi.hotkeys[p.id]} onChange={(v) => {
              const hotkeys = { ...multi.hotkeys };
              if (v) hotkeys[p.id] = v; else delete hotkeys[p.id];
              multiStore.set({ hotkeys });
            }} />
            {multi.focusGame && (() => {
              const w = wins?.find((x) => !!x.pseudo && x.pseudo.toLowerCase() === windowNameOf(p.id).toLowerCase());
              return (
                <>
                  <span className={`badge ${w ? "ok" : "dim"}`} title={w ? w.title : "Aucune fenêtre associée : associe-la dans la liste ci-dessous"}>
                    {w ? "fenêtre trouvée" : "pas de fenêtre"}
                  </span>
                  <button className="ghost hk-test" onClick={async () => setTested({ ...tested, [p.id]: await switchTo(p.id, true) })}>
                    {tested[p.id] === undefined ? "Tester" : tested[p.id] ? "OK" : "raté"}
                  </button>
                </>
              );
            })()}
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
        <div className="hk-row">
          <strong>Roue des persos</strong>
          <HotkeyInput value={multi.wheel} onChange={(v) => multiStore.set({ wheel: v })} />
          <small>ouvre une roue sous la souris : clique sur le perso voulu</small>
        </div>
      </div>
      {hotkeyErrors.length > 0 && <p className="hint warn">Raccourci déjà pris par une autre appli : {hotkeyErrors.join(", ")}. Choisis-en un autre.</p>}
      <h3 className="section">Fenêtres Dofus ouvertes <span>{wins ? wins.length : "…"}</span></h3>
      <p className="hint">
        TDMD liste les fenêtres de Windows qui appartiennent au jeu (programme Dofus) et lit leur titre, qui commence par le
        pseudo du perso (« Pseudo - Classe - version »). Il ne lit rien d'autre et n'envoie rien au jeu. Choisis à quel perso
        correspond chaque fenêtre, ou crée le perso directement depuis la fenêtre.
      </p>
      <div className="list">
        {!isTauri() && <small className="muted">Disponible dans l'appli installée sur Windows.</small>}
        {isTauri() && wins?.length === 0 && <small className="muted">Aucune fenêtre Dofus trouvée. Lance tes comptes (connectés sur un perso) puis clique sur Actualiser.</small>}
        {wins?.map((w) => {
          const owner = ownerOf(w);
          const exists = profiles.some((p) => p.name.toLowerCase() === w.pseudo.toLowerCase());
          return (
            <div key={w.id} className="hk-row win-row">
              <span className="item-body">
                <strong className="hk-name"><BreedIcon breed={breedIdFromName(w.breed)} size={16} /> {w.pseudo || "Perso pas encore connecté"}</strong>
                <small title={w.exe}>{w.title}</small>
              </span>
              <select value={owner?.id ?? ""} disabled={!w.pseudo} title={w.pseudo ? "" : "Connecte un perso dans cette fenêtre, puis Actualiser"} onChange={(e) => assign(w, e.target.value)} aria-label="Perso associé">
                <option value="">— associer à un perso —</option>
                {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {!owner && !exists && w.pseudo && <button className="ghost hk-test" onClick={() => createFrom(w)}>Créer « {w.pseudo} »</button>}
              <button className="ghost hk-test" onClick={() => void focusWindow(w.id)}>Tester</button>
            </div>
          );
        })}
        <button className="ghost own-it" onClick={() => void scan()} disabled={scanning}>{scanning ? "Recherche…" : "Actualiser la liste"}</button>
      </div>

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
