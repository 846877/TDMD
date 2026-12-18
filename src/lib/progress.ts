// Stockage de la progression.
//
// Toute la progression passe par ce module, pour pouvoir brancher plus tard
// une synchronisation (mode guilde) sans toucher au reste de l'add-on :
// - un profil par personnage ;
// - des clés stables ("quest:18", plus tard "achievement:3", "job:24") ;
// - un historique daté de chaque changement (événements à synchroniser).

export type ProgressEvent = {
  key: string;
  /** Étape atteinte dans le guide (index). */
  step: number;
  /** Guide terminé. */
  done: boolean;
  at: string; // date ISO
};

export type Profile = {
  id: string;
  name: string;
  /** État courant par clé. */
  progress: Record<string, { step: number; done: boolean }>;
  /** Historique complet, dans l'ordre. */
  history: ProgressEvent[];
};

type Store = { current: string; profiles: Record<string, Profile> };

const NOT_STARTED = Object.freeze({ step: 0, done: false });
const KEY = "guide-dofus:store:v1";

function load(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "");
    if (s?.profiles && s.current) return s;
  } catch {
    /* premier lancement */
  }
  const p: Profile = { id: crypto.randomUUID(), name: "Mon personnage", progress: {}, history: [] };
  return { current: p.id, profiles: { [p.id]: p } };
}

let store = load();
const listeners = new Set<() => void>();

function commit() {
  localStorage.setItem(KEY, JSON.stringify(store));
  listeners.forEach((l) => l());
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
  set(key: string, step: number, done: boolean) {
    const p = this.profile();
    const prev = p.progress[key] ?? NOT_STARTED;
    if (prev.step === step && prev.done === done) return;
    // Nouveaux objets à chaque changement : React détecte ainsi la mise à jour.
    const next: Profile = {
      ...p,
      progress: { ...p.progress, [key]: { step, done } },
      history: [...p.history, { key, step, done, at: new Date().toISOString() }],
    };
    store = { ...store, profiles: { ...store.profiles, [p.id]: next } };
    commit();
  },
};
