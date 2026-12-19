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
  undo: { key: string; prev: { step: number; done: boolean }; pos?: Position }[][];
};

export type Profile = {
  id: string;
  name: string;
  progress: Record<string, { step: number; done: boolean }>;
  history: ProgressEvent[];
  active: ActiveGuide[];
};

type Store = { current: string; profiles: Record<string, Profile> };

const NOT_STARTED = Object.freeze({ step: 0, done: false });
const KEY = "guide-dofus:store:v1";

function load(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "") as Store;
    if (s?.profiles && s.current) {
      // Anciennes sauvegardes : on complète les champs ajoutés depuis.
      for (const p of Object.values(s.profiles)) p.active ??= [];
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
    history: [...p.history, { key, step, done, at: new Date().toISOString() }],
  };
}

export const progressStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  profile(): Profile {
    return store.profiles[store.current];
  },
  get(key: string) {
    return this.profile().progress[key] ?? NOT_STARTED;
  },

  /** Lecteur utilisé par le calcul des parcours. */
  reader(): ProgressReader {
    const prog = this.profile().progress;
    return {
      questDone: (id) => prog[`quest:${id}`]?.step ?? 0,
      isQuestFinished: (id) => prog[`quest:${id}`]?.done ?? false,
      isExtraDone: (key) => prog[key]?.done ?? false,
      breed: () => prog["breed"]?.step || undefined,
    };
  },
  /** Classe du personnage (id DofusDB) : sert à choisir sa quête de classe. */
  breed(): number | undefined {
    return this.profile().progress["breed"]?.step || undefined;
  },
  setBreed(id: number) {
    update((p) => withValue(p, "breed", id, id > 0));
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
    update((p) => {
      const g = p.active.find((a) => a.id === guideId);
      const last = g?.undo[0];
      if (!g || !last) return p;
      let next = p;
      for (const u of last) next = withValue(next, u.key, u.prev.step, u.prev.done);
      return {
        ...next,
        active: next.active.map((a) => (a.id === guideId ? { ...a, lastPos: last[0]?.pos, undo: a.undo.slice(1) } : a)),
      };
    });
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
    store = { current: p.id, profiles: { ...store.profiles, [p.id]: p } };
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
    store = { current: store.current === id ? rest[0].id : store.current, profiles };
    update((x) => x);
  },

  isActive(id: string) {
    return this.profile().active.some((a) => a.id === id);
  },
  addActive(id: string, target: RouteTarget) {
    if (this.isActive(id)) return;
    update((p) => ({ ...p, active: [{ id, target, addedAt: new Date().toISOString(), undo: [] }, ...p.active] }));
  },
  removeActive(id: string) {
    update((p) => ({ ...p, active: p.active.filter((a) => a.id !== id) }));
  },
};
