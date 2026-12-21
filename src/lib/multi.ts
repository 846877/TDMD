// Multi-compte : raccourcis clavier pour changer de perso (et de fenêtre Dofus), options de confort.
// Rien n'est envoyé au jeu : on ne fait que passer sa fenêtre au premier plan, comme un clic sur la barre des tâches.

import { progressStore } from "./progress";

export type MultiSettings = {
  /** Raccourci par perso (id du profil → « Alt+Digit1 »). */
  hotkeys: Record<string, string>;
  /** Raccourcis « perso suivant » / « perso précédent ». */
  next?: string;
  prev?: string;
  /** Passer aussi la fenêtre Dofus du perso au premier plan. */
  focusGame: boolean;
  /** Nom à chercher dans le titre de la fenêtre du jeu (par défaut : le nom du perso dans TDMD). */
  windowName: Record<string, string>;
};

const KEY = "tdmd:multi:v1";
const listeners = new Set<() => void>();
let settings: MultiSettings = load();

function load(): MultiSettings {
  const base: MultiSettings = { hotkeys: {}, focusGame: true, windowName: {} };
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
export const windowNameOf = (pid: string) =>
  settings.windowName[pid]?.trim() || progressStore.profiles().find((p) => p.id === pid)?.name || "";

export type GameWin = { title: string; exe: string; pseudo: string; id: number };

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
  const list = progressStore.profiles();
  if (list.length < 2) return;
  const i = list.findIndex((p) => p.id === progressStore.profile().id);
  void switchTo(list[(i + dir + list.length) % list.length].id);
}

/** Fenêtres Dofus ouvertes (pour aider à faire le lien perso ↔ fenêtre). */
export async function listGameWindows(): Promise<GameWin[]> {
  if (!isTauri()) return [];
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke("list_game_windows");
  } catch {
    return [];
  }
}

/** Erreurs d'enregistrement (raccourci déjà pris par une autre appli…). */
export let hotkeyErrors: string[] = [];

/** (Ré)enregistre les raccourcis globaux : ils marchent même quand le jeu a la main. */
export async function applyHotkeys() {
  if (!isTauri()) return;
  try {
    const gs = await import("@tauri-apps/plugin-global-shortcut");
    await gs.unregisterAll();
    const errors: string[] = [];
    const reg = async (combo: string | undefined, run: () => void) => {
      if (!combo) return;
      try {
        await gs.register(combo, (e) => {
          if (e.state === "Pressed") run();
        });
      } catch {
        errors.push(prettyCombo(combo));
      }
    };
    const ids = new Set(progressStore.profiles().map((p) => p.id));
    for (const [pid, combo] of Object.entries(settings.hotkeys)) if (ids.has(pid)) await reg(combo, () => void switchTo(pid));
    await reg(settings.next, () => cycleProfile(1));
    await reg(settings.prev, () => cycleProfile(-1));
    hotkeyErrors = errors;
  } catch {
    hotkeyErrors = [];
  }
  listeners.forEach((l) => l());
}

/** Touche pressée → raccourci au format du plugin (« Alt+Digit1 »). Renvoie null pour une touche seule non autorisée. */
export function comboFromEvent(e: KeyboardEvent | React.KeyboardEvent): string | null {
  const code = e.code;
  if (!code || /^(Shift|Control|Alt|Meta|OS)(Left|Right)?$/.test(code)) return null;
  const mods = [e.ctrlKey && "Control", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean) as string[];
  // Une lettre ou un chiffre seul gênerait la frappe dans le jeu : on exige un modificateur, sauf pour F1…F24 et le pavé numérique.
  if (!mods.length && !/^(F\d{1,2}|Numpad\w+)$/.test(code)) return null;
  return [...mods, code].join("+");
}

export function prettyCombo(c?: string) {
  if (!c) return "";
  return c
    .split("+")
    .map((k) => k.replace(/^Control$/, "Ctrl").replace(/^Digit/, "").replace(/^Key/, "").replace(/^Numpad/, "Pavé "))
    .join(" + ");
}

/** Pendant qu'on enregistre un raccourci, on coupe les raccourcis globaux (sinon Windows avale la touche). */
export async function pauseHotkeys() {
  if (!isTauri()) return;
  try {
    const gs = await import("@tauri-apps/plugin-global-shortcut");
    await gs.unregisterAll();
  } catch {
    /* rien à couper */
  }
}
