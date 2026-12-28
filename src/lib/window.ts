// Gestion de la fenêtre de l'add-on : mode normal et mode mini (coin d'écran).
// Dans l'aperçu web (hors application), ces fonctions ne font rien.

import { availableMonitors, currentMonitor, getCurrentWindow, LogicalPosition, LogicalSize } from "@tauri-apps/api/window";

type Geometry = { x: number; y: number; w: number; h: number };
// v2 : les anciennes versions pouvaient mémoriser la position « réduite » de Windows (-32000),
// ce qui ouvrait la fenêtre hors de l'écran. On repart de zéro.
const KEY = "guide-dofus:window:v2";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const DEFAULT_SIZE = { normal: { w: 360, h: 560 }, mini: { w: 330, h: 380 } };

function saved(): Partial<Record<"normal" | "mini", Geometry>> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** Mémorise la position et la taille actuelles pour ce mode. */
async function remember(mode: "normal" | "mini") {
  const win = getCurrentWindow();
  // Fenêtre réduite dans la barre des tâches : Windows renvoie une position bidon, on ne la garde pas.
  if (await win.isMinimized()) return;
  const scale = await win.scaleFactor();
  const pos = (await win.outerPosition()).toLogical(scale);
  const size = (await win.innerSize()).toLogical(scale);
  if (pos.x < -5000 || pos.y < -5000 || size.width < 150 || size.height < 80) return;
  const all = saved();
  all[mode] = { x: pos.x, y: pos.y, w: size.width, h: size.height };
  localStorage.setItem(KEY, JSON.stringify(all));
}

/** Passe la fenêtre en mode mini (petite, sans bordure) ou normal. */
export async function applyWindowMode(mode: "normal" | "mini", from?: "normal" | "mini") {
  if (!isTauri()) return;
  const win = getCurrentWindow();
  if (from && from !== mode) await remember(from);

  let g = saved()[mode];
  if (g && !(await onScreen(g))) g = undefined;
  const size = g ? { w: g.w, h: g.h } : { ...DEFAULT_SIZE[mode] };
  // Le grand mode revient toujours au moins à sa taille par défaut.
  if (mode === "normal") {
    size.w = Math.max(size.w, DEFAULT_SIZE.normal.w);
    size.h = Math.max(size.h, DEFAULT_SIZE.normal.h);
  }
  await win.setDecorations(mode === "normal");
  await win.setSize(new LogicalSize(size.w, size.h));

  if (g) {
    await win.setPosition(new LogicalPosition(g.x, g.y));
  } else if (mode === "normal") {
    await win.center();
  } else {
    // Première fois : en haut à droite de l'écran, sous la barre d'outils du jeu.
    const m = await currentMonitor();
    if (m) {
      const scr = m.size.toLogical(m.scaleFactor);
      const origin = m.position.toLogical(m.scaleFactor);
      await win.setPosition(new LogicalPosition(origin.x + scr.width - size.w - 16, origin.y + 110));
    }
  }
}

/** Vrai si au moins un coin utile de la fenêtre est sur un des écrans branchés. */
async function onScreen(g: Geometry) {
  try {
    const mons = await availableMonitors();
    if (!mons.length) return true;
    return mons.some((m) => {
      const o = m.position.toLogical(m.scaleFactor), sz = m.size.toLogical(m.scaleFactor);
      return g.x + 60 > o.x && g.x < o.x + sz.width - 60 && g.y >= o.y - 10 && g.y < o.y + sz.height - 40;
    });
  } catch {
    return true;
  }
}

/** À appeler avant de quitter un mode, et régulièrement, pour garder la position. */
export async function rememberWindow(mode: "normal" | "mini") {
  if (isTauri()) await remember(mode).catch(() => {});
}

/** Démarre un déplacement de la fenêtre (mode mini sans barre de titre). */
export function startDrag() {
  if (isTauri()) getCurrentWindow().startDragging().catch(() => {});
}
