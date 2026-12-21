import { useEffect, useState, useSyncExternalStore } from "react";
import { cycleProfile, lastEvent, multiStore, prettyCombo, switchTo } from "../lib/multi";
import { progressStore } from "../lib/progress";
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

/** Bascule rapide entre persos (affichée dès qu'il y en a au moins deux). */
export function ProfileStrip({ onSettings }: { onSettings: () => void }) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const multi = useSyncExternalStore(multiStore.subscribe, multiStore.get);
  const profiles = progressStore.profiles();
  const team = progressStore.team();
  if (profiles.length < 2) return null;
  return (
    <div className="pf-strip" role="toolbar" aria-label="Changer de perso">
      {profiles.map((p) => (
        <button key={p.id} className={`pf-chip ${p.id === profile.id ? "on" : ""} ${team.on && team.ids.includes(p.id) ? "in-team" : ""}`}
          onClick={() => void switchTo(p.id)}
          title={`${p.name}${multi.hotkeys[p.id] ? ` (${prettyCombo(multi.hotkeys[p.id])})` : ""}`}>
          {p.name}
          {multi.hotkeys[p.id] && <small>{prettyCombo(multi.hotkeys[p.id])}</small>}
        </button>
      ))}
      <button className="pf-chip gear" onClick={onSettings} title="Multi-compte : équipe, raccourcis, comparaison">⚙</button>
    </div>
  );
}

/** Mode mini : passe au perso suivant d'un clic (affiche le perso en cours). */
export function MiniProfileBtn() {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  if (progressStore.profiles().length < 2) return null;
  return (
    <button className="mini-icon wide pf-mini" onClick={() => cycleProfile(1)} title={`${profile.name} : clic pour passer au perso suivant`}>
      {profile.name.slice(0, 8)}
    </button>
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
