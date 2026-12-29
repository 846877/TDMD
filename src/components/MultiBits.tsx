import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { byInitiative, lastEvent, multiStore, prettyCombo, switchTo } from "../lib/multi";
import { progressStore } from "../lib/progress";
import { BREEDS } from "../lib/route";
import { IconCheck } from "./Icons";

/** Où en est chaque perso de l'équipe sur l'étape affichée. */
export function TeamChips({ status, compact }: { status: { id: string; name: string; done: boolean; skip: boolean }[]; compact?: boolean }) {
  if (!status.length) return null;
  return (
    <div className={`team-chips ${compact ? "compact" : ""}`} title="Mode équipe : « Fait » valide l'étape pour tous les persos en retard">
      {!compact && <span className="team-label">Équipe</span>}
      {status.map((s) => (
        <span key={s.id} className={`team-chip ${s.skip ? "skip" : s.done ? "ok" : "todo"}`}
          title={s.skip ? `${s.name} : pas concerné (autre classe)` : s.done ? `${s.name} : déjà fait` : `${s.name} : à faire`}>
          {s.done && !s.skip ? <IconCheck size={10} /> : <i />}
          {compact ? s.name.slice(0, 3) : s.name}
        </span>
      ))}
    </div>
  );
}

/** Logo de la classe du perso (vide tant que la classe est inconnue). */
export function BreedIcon({ pid, breed, size = 16 }: { pid?: string; breed?: number; size?: number }) {
  const b = breed ?? (pid ? progressStore.breedOf(pid) : undefined);
  const name = BREEDS.find(([id]) => id === b)?.[1];
  if (!b || !name) return <span className="breed-ico none" style={{ width: size, height: size }} title="Classe inconnue" />;
  return <img className="breed-ico" src={`/breeds/${b}.webp`} width={size} height={size} alt={name} title={name} draggable={false} />;
}

/** Bascule entre persos : le perso affiché, et un menu déroulant avec tous les persos (nom complet + classe). */
export function ProfileStrip({ onSettings }: { onSettings: () => void }) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const multi = useSyncExternalStore(multiStore.subscribe, multiStore.get);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", esc); };
  }, [open]);
  const profiles = [...progressStore.profiles()].sort(byInitiative);
  const team = progressStore.team();
  if (profiles.length < 2) return null;
  const i = profiles.findIndex((p) => p.id === profile.id);
  return (
    <div className="pf-bar" ref={ref}>
      <button className="pf-current" onClick={() => setOpen(!open)} aria-expanded={open} title="Changer de perso">
        <BreedIcon pid={profile.id} size={18} />
        <span className="pf-name">{profile.name}</span>
        <small>{i + 1}/{profiles.length}</small>
        <span className="pf-caret">{open ? "▴" : "▾"}</span>
      </button>
      <button className="pf-gear" onClick={() => setOpen(!open)} title="Liste des persos">⚙</button>
      {open && (
        <div className="pf-menu" role="menu">
          {profiles.map((p) => (
            <button key={p.id} role="menuitem" className={`pf-item ${p.id === profile.id ? "on" : ""} ${team.on && team.ids.includes(p.id) ? "in-team" : ""}`}
              onClick={() => { setOpen(false); void switchTo(p.id); }}>
              <BreedIcon pid={p.id} size={20} />
              <span className="pf-name">{p.name}</span>
              {multi.hotkeys[p.id] && <small>{prettyCombo(multi.hotkeys[p.id])}</small>}
            </button>
          ))}
          <button className="pf-item settings" onClick={() => { setOpen(false); onSettings(); }}>⚙ Réglages multi-compte</button>
        </div>
      )}
    </div>
  );
}

/**
 * Noms courts pour le mode mini : on retire le début commun (« Mototo-Tueur », « Mototo-Tueuse » → « Tueur », « Tueuse »).
 */
export function shortNames(names: string[]): string[] {
  if (names.length < 2) return names;
  let pre = names[0];
  for (const n of names) while (pre && !n.toLowerCase().startsWith(pre.toLowerCase())) pre = pre.slice(0, -1);
  // On coupe sur un séparateur pour ne pas couper un mot en deux.
  const cut = Math.max(pre.lastIndexOf("-"), pre.lastIndexOf(" "), pre.lastIndexOf("_"), pre.lastIndexOf("."));
  const k = cut >= 1 ? cut + 1 : 0;
  const out = names.map((n) => n.slice(k).trim());
  return out.every(Boolean) && new Set(out).size === out.length ? out : names;
}

/** Mode mini : tous les persos en petites pastilles, un clic pour passer sur l'un d'eux. */
export function MiniProfiles() {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const multi = useSyncExternalStore(multiStore.subscribe, multiStore.get);
  const profiles = [...progressStore.profiles()].sort(byInitiative);
  if (profiles.length < 2) return null;
  const short = shortNames(profiles.map((p) => p.name));
  const team = progressStore.team();
  return (
    <div className="mini-pf" role="toolbar" aria-label="Changer de perso">
      {profiles.map((p, i) => (
        <button key={p.id} className={`mini-pf-chip ${p.id === profile.id ? "on" : ""} ${team.on && team.ids.includes(p.id) ? "in-team" : ""}`}
          onClick={() => void switchTo(p.id)}
          title={`${p.name}${multi.hotkeys[p.id] ? ` (${prettyCombo(multi.hotkeys[p.id])})` : ""}`}>
          <BreedIcon pid={p.id} size={13} />{short[i]}
        </button>
      ))}
    </div>
  );
}

/** Petit message quelques secondes après un changement de perso (raccourci ou clic). */
export function MultiToast() {
  useSyncExternalStore(multiStore.subscribe, () => lastEvent);
  const [, tick] = useState(0);
  const ev = lastEvent;
  useEffect(() => {
    if (!ev) return;
    const t = setTimeout(() => tick((n) => n + 1), 3200);
    return () => clearTimeout(t);
  }, [ev]);
  if (!ev || Date.now() - ev.at > 3000) return null;
  return <div className={`multi-toast ${ev.ok ? "ok" : "ko"}`} role="status">{ev.text}</div>;
}
