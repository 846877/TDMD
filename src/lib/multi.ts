// Multi-compte : raccourcis clavier pour changer de perso (et de fenêtre Dofus), options de confort.
// Rien n'est envoyé au jeu : on ne fait que passer sa fenêtre au premier plan, comme un clic sur la barre des tâches.

import { progressStore } from "./progress";
import { BREEDS } from "./route";

export type MultiSettings = {
  /** Raccourci par perso (id du profil → « Alt+Digit1 »). */
  hotkeys: Record<string, string>;
  /** Ordre d'initiative (ids des persos, le premier joue en premier) : ordre de « suivant / précédent ». */
  order?: string[];
  /** Raccourcis « perso suivant » / « perso précédent ». */
  next?: string;
  prev?: string;
  /** Raccourci qui ouvre la roue des persos (au curseur). */
  wheel?: string;
  /** TDMD passe tout seul sur le perso dont la fenêtre Dofus est au premier plan. */
  follow: boolean;
  /** Passer aussi la fenêtre Dofus du perso au premier plan. */
  focusGame: boolean;
  /** Nom à chercher dans le titre de la fenêtre du jeu (par défaut : le nom du perso dans TDMD). */
  windowName: Record<string, string>;
};

const KEY = "tdmd:multi:v1";
const listeners = new Set<() => void>();
let settings: MultiSettings = load();
// Persos en double fusionnés (synchro entre PC) : leurs raccourcis, fenêtres et rang d'initiative suivent.
progressStore.onMerge((remap) => {
  const mv = <T,>(rec: Record<string, T> = {}) => {
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(rec)) { const to = remap[k] ?? k; if (!(to in out) || k === to) out[to] = v; }
    return out;
  };
  const order = (settings.order ?? []).map((id) => remap[id] ?? id).filter((id, i, a) => a.indexOf(id) === i);
  multiStore.set({ hotkeys: mv(settings.hotkeys), windowName: mv(settings.windowName), order });
});
// Le mode équipe a été retiré : on le coupe s'il était resté actif.
if (progressStore.team().on) progressStore.setTeamOn(false);

function load(): MultiSettings {
  const base: MultiSettings = { hotkeys: {}, focusGame: true, windowName: {}, follow: true };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return base;
  }
}

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const multiStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => settings,
  set(patch: Partial<MultiSettings>) {
    settings = { ...settings, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      /* stockage indisponible */
    }
    listeners.forEach((l) => l());
    void applyHotkeys();
  },
};

/** Nom cherché dans le titre de la fenêtre du jeu pour ce perso. */
export const windowNameOf = (pid: string) => {
  const w = settings.windowName[pid]?.trim();
  if (w?.startsWith("__aucune__")) return ""; // fenêtre dissociée à la main
  return w || progressStore.profiles().find((p) => p.id === pid)?.name || "";
};

/** Tri dans l'ordre d'initiative choisi ; les persos pas encore placés suivent, dans l'ordre de création. */
export const byInitiative = (a: { id: string }, b: { id: string }) => {
  const o = settings.order ?? [];
  const x = o.indexOf(a.id), y = o.indexOf(b.id);
  return (x < 0 ? 1e9 : x) - (y < 0 ? 1e9 : y);
};

/** Monte (-1) ou descend (+1) un perso dans l'ordre d'initiative. */
export function moveInOrder(pid: string, dir: -1 | 1) {
  const list = [...progressStore.profiles()].sort(byInitiative).map((p) => p.id);
  const i = list.indexOf(pid), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  multiStore.set({ order: list });
}

export type GameWin = { title: string; exe: string; pseudo: string; breed?: string; id: number };

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** « Crâ », « Xelor »… (titre de la fenêtre) → id de classe. */
export function breedIdFromName(name?: string): number | undefined {
  if (!name) return undefined;
  const n = norm(name);
  return BREEDS.find(([, b]) => norm(b) === n)?.[0];
}

/** La classe affichée dans le titre de la fenêtre du jeu devient celle du perso associé. */
function syncBreeds(wins: GameWin[]) {
  for (const p of progressStore.profiles()) {
    const name = windowNameOf(p.id).toLowerCase();
    if (!name) continue;
    const w = wins.find((x) => x.pseudo && x.pseudo.toLowerCase() === name);
    const id = breedIdFromName(w?.breed);
    if (id && progressStore.breedOf(p.id) !== id) progressStore.setBreedFor(p.id, id);
  }
}

/** Dernière action multi-compte (affichée quelques secondes pour savoir si le raccourci a marché). */
export let lastEvent: { text: string; ok: boolean; at: number } | null = null;
function notify(text: string, ok: boolean) {
  lastEvent = { text, ok, at: Date.now() };
  listeners.forEach((l) => l());
}

/** Passe sur un perso : TDMD affiche sa progression, et sa fenêtre Dofus passe devant si l'option est active. */
export async function switchTo(pid: string, focus = settings.focusGame, quiet = false) {
  progressStore.switchProfile(pid);
  const name = progressStore.profiles().find((p) => p.id === pid)?.name ?? "";
  if (focus && isTauri()) {
    let ok = false;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      ok = await invoke<boolean>("focus_game_window", { name: windowNameOf(pid) });
    } catch {
      ok = false;
    }
    if (!quiet) notify(ok ? `${name} : fenêtre Dofus au premier plan` : `${name} : fenêtre « ${windowNameOf(pid)} » introuvable (Multi-compte → associer)`, ok);
    return ok;
  }
  if (!quiet) notify(`Perso affiché : ${name}`, true);
  return false;
}

/** Passe une fenêtre précise au premier plan (bouton « Tester » de la liste). */
export async function focusWindow(id: number) {
  if (!isTauri()) return false;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<boolean>("focus_game_window_id", { id });
  } catch {
    return false;
  }
}

export function cycleProfile(dir: 1 | -1) {
  const list = [...progressStore.profiles()].sort(byInitiative);
  if (list.length < 2) return;
  const i = list.findIndex((p) => p.id === progressStore.profile().id);
  void switchTo(list[(i + dir + list.length) % list.length].id);
}

/** Fenêtres Dofus ouvertes (pour aider à faire le lien perso ↔ fenêtre). */
export async function listGameWindows(): Promise<GameWin[]> {
  if (!isTauri()) return [];
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const wins = await invoke<GameWin[]>("list_game_windows");
    syncBreeds(wins);
    return wins;
  } catch {
    return [];
  }
}

/** Erreurs d'enregistrement (raccourci déjà pris par une autre appli…). */
export let hotkeyErrors: string[] = [];

/** (Ré)enregistre les raccourcis globaux : ils marchent même quand le jeu a la main.
 *  C'est l'appli (Rust) qui les reçoit et met la fenêtre Dofus devant tout de suite ; TDMD suit ensuite. */
export async function applyHotkeys() {
  if (!isTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await ensureListener();
    const persos = [...progressStore.profiles()].sort(byInitiative).map((p) => ({ pid: p.id, window: windowNameOf(p.id), combo: settings.hotkeys[p.id] ?? "" }));
    const failed = await invoke<string[]>("set_hotkeys", {
      config: { persos, next: settings.next ?? "", prev: settings.prev ?? "", wheel: settings.wheel ?? "", focus: settings.focusGame, follow: settings.follow },
      current: progressStore.profile().id,
    });
    hotkeyErrors = failed.map(prettyCombo);
  } catch (e) {
    hotkeyErrors = [`erreur : ${String(e)}`];
  }
  listeners.forEach((l) => l());
}

let listening = false;
async function ensureListener() {
  if (listening) return;
  listening = true;
  // Détection des classes : on relit les titres des fenêtres de temps en temps (léger : juste les titres).
  void listGameWindows();
  setInterval(() => { if (progressStore.profiles().length > 1) void listGameWindows(); }, 30000);
  const { listen } = await import("@tauri-apps/api/event");
  let last = progressStore.profile().id;
  await listen<{ pid: string; ok: boolean; found?: boolean; focused: boolean; follow?: boolean; skipped?: string[]; rank?: [number, number] | null }>("tdmd-hotkey", (e) => {
    const { pid, ok, found, focused, follow, skipped, rank } = e.payload;
    // Le changement vient de l'appli (Rust connaît déjà le perso) : on ne le lui renvoie pas.
    // Sinon, en appuyant vite, l'ancien perso revenait écraser le nouveau et il fallait réappuyer plusieurs fois.
    last = pid;
    progressStore.switchProfile(pid);
    if (follow) return; // changement de fenêtre à la main : on suit sans message
    const nameOf = (id: string) => progressStore.profiles().find((p) => p.id === id)?.name ?? "?";
    const name = nameOf(pid);
    const pos = rank ? `${rank[0]}/${rank[1]} ` : "";
    const skip = skipped?.length ? ` (sautés, fenêtre pas connectée : ${skipped.map(nameOf).join(", ")})` : "";
    notify(
      (!focused ? `Perso affiché : ${pos}${name}`
        : ok ? `${pos}${name} : fenêtre Dofus au premier plan`
        : found ? `${name} : Windows a refusé de passer la fenêtre devant (clique une fois dans le jeu puis réessaie)`
        : `${name} : fenêtre « ${windowNameOf(pid)} » introuvable`) + skip,
      ok,
    );
  });
  // Le perso affiché change aussi au clic : l'appli doit le savoir pour « suivant / précédent ».
  let count = progressStore.profiles().length;
  progressStore.subscribe(() => {
    const n = progressStore.profiles().length;
    if (n !== count) {
      count = n;
      void applyHotkeys();
    }
    const cur = progressStore.profile().id;
    if (cur === last) return;
    last = cur;
    void import("@tauri-apps/api/core").then(({ invoke }) => invoke("set_current_perso", { pid: cur })).catch(() => {});
  });
}

/**
 * Lettres : Windows reconnaît un raccourci par la lettre écrite sur la touche, pas par son emplacement.
 * Sur un clavier AZERTY, la touche A est à l'emplacement du Q d'un QWERTY (e.code = « KeyQ ») : on enregistre
 * donc la lettre tapée, sinon Alt+A attendait en réalité Alt+Q (et Alt+Z attendait Alt+W).
 */
type LayoutMap = { get(code: string): string | undefined };
let layout: LayoutMap | null = null;
const letterOf = (code: string, typed?: string) => {
  if (!/^Key[A-Z]$/.test(code)) return code;
  for (const c of [typed, layout?.get(code)]) if (c && /^[a-z]$/i.test(c)) return `Key${c.toUpperCase()}`;
  return code;
};
// Raccourcis déjà enregistrés avec l'ancienne méthode : on les convertit une fois, selon le clavier de ce PC.
void (async () => {
  try {
    const kb = (navigator as unknown as { keyboard?: { getLayoutMap(): Promise<LayoutMap> } }).keyboard;
    layout = kb ? await kb.getLayoutMap() : null;
  } catch {
    layout = null;
  }
  if (!layout || localStorage.getItem(KEY + ":letters") === "1") return;
  const fix = (c?: string) => c && c.split("+").map((t) => letterOf(t)).join("+");
  const hotkeys: Record<string, string> = {};
  for (const [k, v] of Object.entries(settings.hotkeys)) hotkeys[k] = fix(v) ?? v;
  localStorage.setItem(KEY + ":letters", "1");
  multiStore.set({ hotkeys, next: fix(settings.next), prev: fix(settings.prev), wheel: fix(settings.wheel) });
})();

/** Touche pressée → raccourci au format du plugin (« Alt+Digit1 »). Renvoie null pour une touche seule non autorisée. */
export function comboFromEvent(e: KeyboardEvent | React.KeyboardEvent): string | null {
  const code = letterOf(e.code, e.key);
  if (!code || /^(Shift|Control|Alt|Meta|OS)(Left|Right)?$/.test(code)) return null;
  const mods = [e.ctrlKey && "Control", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean) as string[];
  // N'importe quelle touche, seule ou avec Ctrl / Alt / Maj.
  return [...mods, code].join("+");
}

/** Bouton de souris pressé → raccourci (molette, boutons latéraux). Le clic gauche et droit restent libres. */
export function comboFromMouse(e: MouseEvent | React.MouseEvent): string | null {
  const mods = [e.ctrlKey && "Control", e.altKey && "Alt", e.shiftKey && "Shift"].filter(Boolean) as string[];
  // Clic gauche / droit : seulement avec Ctrl, Alt ou Maj (sinon plus aucun clic normal ne passerait).
  const btn = e.button === 1 ? "MouseMiddle" : e.button === 3 ? "Mouse4" : e.button === 4 ? "Mouse5"
    : e.button === 0 && mods.length ? "MouseLeft" : e.button === 2 && mods.length ? "MouseRight" : null;
  if (!btn) return null;
  return [...mods, btn].join("+");
}

export function prettyCombo(c?: string) {
  if (!c) return "";
  return c
    .split("+")
    .map((k) => k.replace(/^Control$/, "Ctrl").replace(/^Shift$/, "Maj").replace(/^Digit/, "").replace(/^Key/, "").replace(/^Numpad/, "Pavé ")
      .replace(/^MouseMiddle$/, "Clic molette").replace(/^Mouse4$/, "Souris 4").replace(/^Mouse5$/, "Souris 5")
      .replace(/^MouseLeft$/, "Clic gauche").replace(/^MouseRight$/, "Clic droit"))
    .join(" + ");
}

/** Pendant qu'on enregistre un raccourci, on coupe les raccourcis globaux (sinon Windows avale la touche). */
export async function pauseHotkeys() {
  if (!isTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("pause_hotkeys");
  } catch {
    /* rien à couper */
  }
}

// Au lancement : fusionne les persos déjà en double (créés sur deux PC avant la synchro).
progressStore.dedupeNow();
