// Stockage de la progression (sauvegardé sur le PC, conservé entre deux lancements).
//
// Toute la progression passe par ce module, pour pouvoir brancher plus tard
// une synchronisation (mode guilde) sans toucher au reste de l'add-on :
// - un profil par personnage ;
// - des clés stables : "quest:18" (actions faites dans la quête), "ach:1101:2" (objectif de succès) ;
// - un historique daté de chaque changement (événements à synchroniser).

import type { Position } from "./types";
import type { ProgressReader, RouteTarget } from "./route";

export type ProgressEvent = {
  key: string;
  /** Nombre d'actions faites (quête) ou 0/1 (objectif). */
  step: number;
  done: boolean;
  at: string; // date ISO
};

/** Un guide suivi dans l'onglet "En cours". */
export type ActiveGuide = {
  id: string;
  target: RouteTarget;
  addedAt: string;
  /** Dernière position connue, pour reprendre le parcours au bon endroit. */
  lastPos?: Position;
  /** Pour le bouton "Précédent" : ce qu'il faut annuler, du plus récent au plus ancien. */
  undo: { key: string; prev: { step: number; done: boolean }; pos?: Position; /** Perso concerné (mode équipe). */ pid?: string }[][];
};

export type Profile = {
  id: string;
  name: string;
  progress: Record<string, { step: number; done: boolean }>;
  history: ProgressEvent[];
  active: ActiveGuide[];
  /** Compteur de changements (sert à savoir qu'un perso a bougé sans tout comparer). */
  rev?: number;
};

type Store = {
  current: string;
  profiles: Record<string, Profile>;
  /** Mode équipe (multi-compte) : persos joués ensemble, qui avancent en même temps dans les guides. */
  team?: string[];
  teamOn?: boolean;
};
export type Change = { key: string; step: number; done: boolean };
export type Snapshot = {
  app: "TDMD";
  v: 1;
  at: string;
  current: string;
  team?: string[];
  teamOn?: boolean;
  profiles: Record<string, { id: string; name: string; progress: Profile["progress"]; active: ActiveGuide[] }>;
};

const NOT_STARTED = Object.freeze({ step: 0, done: false });
const KEY = "guide-dofus:store:v1";

function load(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "") as Store;
    if (s?.profiles && s.current) {
      // Anciennes sauvegardes : on complète les champs ajoutés depuis.
      for (const p of Object.values(s.profiles)) {
        p.active ??= [];
        p.history = (p.history ?? []).slice(-300);
      }
      return s;
    }
  } catch {
    /* premier lancement */
  }
  const p: Profile = { id: crypto.randomUUID(), name: "Mon personnage", progress: {}, history: [], active: [] };
  return { current: p.id, profiles: { [p.id]: p } };
}

let store = load();
const listeners = new Set<() => void>();

/** Persos fusionnés (doublons de nom) : ancien id → id gardé. Le multi-compte y reporte ses réglages. */
const mergeListeners = new Set<(remap: Record<string, string>) => void>();

/**
 * Même perso en double (même nom, majuscules mises à part : créé sur chaque PC avant la synchro).
 * On le fusionne en un seul. L'id gardé est choisi de la même façon sur tous les PC (le plus petit),
 * pour que les PC tombent d'accord sans se renvoyer les doublons.
 */
function dedupe(next: Store): { store: Store; remap: Record<string, string> } {
  const groups = new Map<string, Profile[]>();
  for (const p of Object.values(next.profiles)) {
    const k = p.name.trim().toLowerCase();
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const remap: Record<string, string> = {};
  const profiles = { ...next.profiles };
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => (a.id < b.id ? -1 : 1));
    // On garde le nom du perso le plus avancé (celui que le joueur utilise vraiment).
    const best = [...g].sort((a, b) => Object.keys(b.progress).length - Object.keys(a.progress).length)[0];
    let keep: Profile = { ...g[0], name: best.name };
    for (const o of g.slice(1)) {
      const progress = { ...keep.progress };
      for (const [k, v] of Object.entries(o.progress)) {
        const l = progress[k];
        if (!l || (v.done && !l.done) || (v.done === l.done && v.step > l.step)) progress[k] = v;
      }
      const active = [...keep.active, ...o.active.filter((a) => !keep.active.some((x) => x.id === a.id))];
      keep = { ...keep, progress, active, history: [...keep.history, ...o.history].slice(-300), rev: (keep.rev ?? 0) + (o.rev ?? 0) + 1 };
      delete profiles[o.id];
      remap[o.id] = keep.id;
    }
    profiles[keep.id] = keep;
  }
  if (!Object.keys(remap).length) return { store: next, remap };
  const current = remap[next.current] ?? next.current;
  const team = next.team?.map((id) => remap[id] ?? id).filter((id, i, a) => a.indexOf(id) === i);
  return { store: { ...next, profiles, current, team }, remap };
}

function commit(next: Store) {
  const d = dedupe(next);
  next = d.store;
  store = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* stockage indisponible */
  }
  if (Object.keys(d.remap).length) mergeListeners.forEach((l) => l(d.remap));
  listeners.forEach((l) => l());
}

export function readerOf(p: Profile): ProgressReader {
  const prog = p.progress;
  return {
    questDone: (id) => prog[`quest:${id}`]?.step ?? 0,
    isQuestFinished: (id) => prog[`quest:${id}`]?.done ?? false,
    // Un succès coché « fait » en entier valide aussi chacun de ses objectifs.
    isExtraDone: (key) => (prog[key]?.done ?? false) || (key.startsWith("ach:") && (prog[`achdone:${key.split(":")[1]}`]?.done ?? false)),
    breed: () => prog["breed"]?.step || undefined,
  };
}

function update(fn: (p: Profile) => Profile) {
  const p = store.profiles[store.current];
  const next = fn(p);
  store = { ...store, profiles: { ...store.profiles, [p.id]: next } };
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* stockage indisponible */
  }
  listeners.forEach((l) => l());
}

function withValue(p: Profile, key: string, step: number, done: boolean): Profile {
  const prev = p.progress[key] ?? NOT_STARTED;
  if (prev.step === step && prev.done === done) return p;
  return {
    ...p,
    progress: { ...p.progress, [key]: { step, done } },
    // Historique limité aux derniers changements : sinon la sauvegarde grossit sans fin et l'appli ralentit.
    history: [...p.history.slice(-299), { key, step, done, at: new Date().toISOString() }],
    rev: (p.rev ?? 0) + 1,
  };
}

export const progressStore = {
  /** Prévenu quand des persos en double sont fusionnés (ancien id → id gardé). */
  onMerge(l: (remap: Record<string, string>) => void) {
    mergeListeners.add(l);
    return () => mergeListeners.delete(l);
  },
  /** Fusionne les persos en double déjà présents (au lancement). */
  dedupeNow() {
    commit(store);
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  profile(): Profile {
    return store.profiles[store.current];
  },
  /** Sauvegarde complète (tous les persos), sans l'historique : pour l'export et la sauvegarde en ligne. */
  snapshot(): Snapshot {
    const profiles: Snapshot["profiles"] = {};
    for (const p of Object.values(store.profiles)) {
      profiles[p.id] = { id: p.id, name: p.name, progress: p.progress, active: p.active.map((a) => ({ ...a, undo: [] })) };
    }
    return { app: "TDMD", v: 1, at: new Date().toISOString(), current: store.current, team: store.team, teamOn: store.teamOn, profiles };
  },
  /**
   * Charge une sauvegarde. « replace » : elle remplace tout. « merge » : on garde le meilleur des deux
   * (une quête faite d'un côté est faite), les persos des deux côtés sont conservés.
   */
  applySnapshot(snap: Snapshot, mode: "merge" | "replace") {
    if (!snap || typeof snap !== "object" || !snap.profiles || !Object.keys(snap.profiles).length) throw new Error("Sauvegarde vide ou illisible");
    const profiles: Record<string, Profile> = {};
    const fromSnap = (r: Snapshot["profiles"][string]): Profile => ({
      id: r.id, name: String(r.name ?? "Personnage").slice(0, 40), progress: r.progress ?? {}, history: [], active: (r.active ?? []).map((a) => ({ ...a, undo: [] })),
    });
    if (mode === "replace") {
      for (const r of Object.values(snap.profiles)) {
        const local = store.profiles[r.id];
        profiles[r.id] = { ...fromSnap(r), history: local?.history ?? [], rev: (local?.rev ?? 0) + 1 };
      }
    } else {
      for (const p of Object.values(store.profiles)) profiles[p.id] = p;
      const byName = (n: string) => Object.values(profiles).find((p) => p.name.trim().toLowerCase() === String(n ?? "").trim().toLowerCase());
      for (const r of Object.values(snap.profiles)) {
        // Même perso créé séparément sur chaque PC (identifiants différents) : on le reconnaît à son nom.
        const local = profiles[r.id] ?? (snap.profiles[byName(r.name)?.id ?? ""] ? undefined : byName(r.name));
        if (!local) { profiles[r.id] = fromSnap(r); continue; }
        const progress = { ...local.progress };
        for (const [k, v] of Object.entries(r.progress ?? {})) {
          const l = progress[k];
          if (!l || (v.done && !l.done) || (v.done === l.done && v.step > l.step)) progress[k] = v;
        }
        const active = [...local.active, ...(r.active ?? []).filter((a) => !local.active.some((x) => x.id === a.id)).map((a) => ({ ...a, undo: [] }))];
        profiles[local.id] = { ...local, progress, active, rev: (local.rev ?? 0) + 1 };
      }
      // Le perso vide créé au premier lancement sur ce PC n'a plus de raison d'être.
      for (const p of Object.values(profiles)) {
        if (!snap.profiles[p.id] && !Object.keys(p.progress).length && !p.active.length && Object.keys(profiles).length > 1) delete profiles[p.id];
      }
    }
    const current = profiles[store.current] ? store.current : profiles[snap.current] ? snap.current : Object.keys(profiles)[0];
    commit({ ...store, current, profiles, team: snap.team ?? store.team, teamOn: snap.teamOn ?? store.teamOn });
  },

  /** Relit la sauvegarde (fenêtre secondaire, ex. la roue des persos). */
  reload() {
    store = load();
    listeners.forEach((l) => l());
  },
  get(key: string) {
    return this.profile().progress[key] ?? NOT_STARTED;
  },

  /** Lecteur utilisé par le calcul des parcours. */
  reader(): ProgressReader {
    return readerOf(this.profile());
  },

  // ---- Mode équipe (multi-compte) ----
  team(): { ids: string[]; on: boolean } {
    return { ids: (store.team ?? []).filter((id) => store.profiles[id]), on: !!store.teamOn };
  },
  setTeam(ids: string[]) {
    commit({ ...store, team: ids.filter((id) => store.profiles[id]) });
  },
  setTeamOn(on: boolean) {
    commit({ ...store, teamOn: on });
  },
  /** Persos de l'équipe si le mode équipe est actif pour le perso affiché (sinon vide). */
  teamMembers(): Profile[] {
    const { ids, on } = this.team();
    if (!on || ids.length < 2 || !ids.includes(store.current)) return [];
    return [store.profiles[store.current], ...ids.filter((id) => id !== store.current).map((id) => store.profiles[id])];
  },
  /**
   * Valide une étape pour toute l'équipe : chaque perso reçoit ses propres changements.
   * L'annulation (bouton Précédent) est gardée dans le guide du perso affiché et remet tout le monde en place.
   */
  advanceTeam(guideId: string, perProfile: { pid: string; changes: Change[] }[], pos?: Position) {
    const cur = store.profiles[store.current];
    const g = cur.active.find((a) => a.id === guideId);
    const undo = perProfile.flatMap(({ pid, changes }) =>
      changes.map((c) => ({ key: c.key, prev: store.profiles[pid]?.progress[c.key] ?? NOT_STARTED, pos: g?.lastPos, pid })));
    const profiles = { ...store.profiles };
    for (const { pid, changes } of perProfile) {
      let p = profiles[pid];
      if (!p) continue;
      for (const c of changes) p = withValue(p, c.key, c.step, c.done);
      profiles[pid] = p;
    }
    const me = profiles[store.current];
    profiles[store.current] = {
      ...me,
      active: me.active.map((a) => (a.id === guideId ? { ...a, lastPos: pos ?? a.lastPos, undo: [undo, ...a.undo].slice(0, 100) } : a)),
    };
    commit({ ...store, profiles });
  },
  /** Classe du personnage (id DofusDB) : sert à choisir sa quête de classe. */
  breed(): number | undefined {
    return this.profile().progress["breed"]?.step || undefined;
  },
  setBreed(id: number) {
    update((p) => withValue(p, "breed", id, id > 0));
  },
  /** Classe d'un perso précis (détectée dans le titre de sa fenêtre de jeu). */
  breedOf(pid: string): number | undefined {
    return store.profiles[pid]?.progress["breed"]?.step || undefined;
  },
  setBreedFor(pid: string, id: number) {
    const p = store.profiles[pid];
    if (!p) return;
    const next = withValue(p, "breed", id, id > 0);
    if (next === p) return;
    store = { ...store, profiles: { ...store.profiles, [pid]: next } };
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
    } catch {
      /* stockage indisponible */
    }
    listeners.forEach((l) => l());
  },

  /** Coche ou décoche une quête entière (vue d'ensemble, liste des quêtes). */
  setQuestFinished(id: number, finished: boolean, total: number) {
    update((p) => withValue(p, `quest:${id}`, finished ? total : 0, finished));
  },
  setQuestsFinished(list: { id: number; total: number }[]) {
    update((p) => list.reduce((acc, q) => (acc.progress[`quest:${q.id}`]?.done ? acc : withValue(acc, `quest:${q.id}`, q.total, true)), p));
  },
  setExtraDone(key: string, done: boolean) {
    update((p) => withValue(p, key, done ? 1 : 0, done));
  },
  /** Niveau d'un métier (saisi par le joueur). */
  jobLevel(id: number) {
    return this.profile().progress[`job:${id}`]?.step ?? 1;
  },
  setJobLevel(id: number, level: number) {
    const l = Math.max(1, Math.min(200, Math.round(level) || 1));
    update((p) => withValue(p, `job:${id}`, l, l >= 200));
  },
  /** Applique plusieurs changements d'un coup et renvoie les valeurs d'avant (pour annuler). */
  setMany(changes: { key: string; step: number; done: boolean }[]) {
    const before = this.profile().progress;
    const prev = changes.map((c) => ({ key: c.key, ...(before[c.key] ?? NOT_STARTED) }));
    update((p) => changes.reduce((acc, c) => withValue(acc, c.key, c.step, c.done), p));
    return prev;
  },

  /** Valide une étape de guide : avance les quêtes concernées et mémorise de quoi annuler. */
  advance(guideId: string, changes: { key: string; step: number; done: boolean }[], pos?: Position) {
    update((p) => {
      const g = p.active.find((a) => a.id === guideId);
      const undo = changes.map((c) => ({ key: c.key, prev: p.progress[c.key] ?? NOT_STARTED, pos: g?.lastPos }));
      let next = p;
      for (const c of changes) next = withValue(next, c.key, c.step, c.done);
      return {
        ...next,
        active: next.active.map((a) =>
          a.id === guideId ? { ...a, lastPos: pos ?? a.lastPos, undo: [undo, ...a.undo].slice(0, 100) } : a,
        ),
      };
    });
  },
  /** Annule la dernière étape validée dans ce guide. */
  undo(guideId: string) {
    const cur = store.profiles[store.current];
    const g = cur.active.find((a) => a.id === guideId);
    const last = g?.undo[0];
    if (!g || !last) return;
    const profiles = { ...store.profiles };
    for (const u of last) {
      const pid = u.pid ?? store.current;
      if (profiles[pid]) profiles[pid] = withValue(profiles[pid], u.key, u.prev.step, u.prev.done);
    }
    const me = profiles[store.current];
    profiles[store.current] = {
      ...me,
      active: me.active.map((a) => (a.id === guideId ? { ...a, lastPos: last[0]?.pos, undo: a.undo.slice(1) } : a)),
    };
    commit({ ...store, profiles });
  },

  // ---- Personnages ----
  profiles(): Profile[] {
    return Object.values(store.profiles);
  },
  renameProfile(name: string) {
    const n = name.trim().slice(0, 40);
    if (n) update((p) => ({ ...p, name: n }));
  },
  addProfile(name: string) {
    const p: Profile = { id: crypto.randomUUID(), name: name.trim().slice(0, 40) || "Nouveau personnage", progress: {}, history: [], active: [] };
    store = { ...store, current: p.id, profiles: { ...store.profiles, [p.id]: p } };
    update((x) => x);
  },
  switchProfile(id: string) {
    if (!store.profiles[id]) return;
    store = { ...store, current: id };
    update((x) => x);
  },
  deleteProfile(id: string) {
    const rest = Object.values(store.profiles).filter((p) => p.id !== id);
    if (rest.length === 0) return;
    const profiles = Object.fromEntries(rest.map((p) => [p.id, p]));
    store = { ...store, current: store.current === id ? rest[0].id : store.current, profiles, team: (store.team ?? []).filter((t) => t !== id) };
    update((x) => x);
  },

  isActive(id: string) {
    return this.profile().active.some((a) => a.id === id);
  },
  addActive(id: string, target: RouteTarget) {
    // Mode équipe : le guide est suivi par tous les persos de l'équipe.
    const team = this.teamMembers();
    if (team.length) {
      const profiles = { ...store.profiles };
      for (const m of team) {
        if (m.active.some((a) => a.id === id)) continue;
        profiles[m.id] = { ...m, active: [{ id, target, addedAt: new Date().toISOString(), undo: [] }, ...m.active] };
      }
      return commit({ ...store, profiles });
    }
    if (this.isActive(id)) return;
    update((p) => ({ ...p, active: [{ id, target, addedAt: new Date().toISOString(), undo: [] }, ...p.active] }));
  },
  removeActive(id: string) {
    update((p) => ({ ...p, active: p.active.filter((a) => a.id !== id) }));
  },
};
