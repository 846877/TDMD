import { useEffect, useState, useSyncExternalStore } from "react";
import { lastEvent, multiStore, prettyCombo, switchTo } from "../lib/multi";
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
  const profiles = progressStore.profiles();
  if (profiles.length < 2) return null;
  const short = shortNames(profiles.map((p) => p.name));
  const team = progressStore.team();
  return (
    <div className="mini-pf" role="toolbar" aria-label="Changer de perso">
      {profiles.map((p, i) => (
        <button key={p.id} className={`mini-pf-chip ${p.id === profile.id ? "on" : ""} ${team.on && team.ids.includes(p.id) ? "in-team" : ""}`}
          onClick={() => void switchTo(p.id)}
          title={`${p.name}${multi.hotkeys[p.id] ? ` (${prettyCombo(multi.hotkeys[p.id])})` : ""}`}>
          {short[i]}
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
