// Gestion de la fenêtre de l'add-on : mode normal et mode mini (coin d'écran).
// Dans l'aperçu web (hors application), ces fonctions ne font rien.

import { getCurrentWindow, LogicalPosition, LogicalSize, currentMonitor } from "@tauri-apps/api/window";

type Geometry = { x: number; y: number; w: number; h: number };
const KEY = "guide-dofus:window:v1";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const DEFAULT_SIZE = { normal: { w: 360, h: 560 }, mini: { w: 300, h: 178 } };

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
  const scale = await win.scaleFactor();
  const pos = (await win.outerPosition()).toLogical(scale);
  const size = (await win.innerSize()).toLogical(scale);
  const all = saved();
  all[mode] = { x: pos.x, y: pos.y, w: size.width, h: size.height };
  localStorage.setItem(KEY, JSON.stringify(all));
}

/** Passe la fenêtre en mode mini (petite, sans bordure) ou normal. */
export async function applyWindowMode(mode: "normal" | "mini", from?: "normal" | "mini") {
  if (!isTauri()) return;
  const win = getCurrentWindow();
  if (from && from !== mode) await remember(from);

  const g = saved()[mode];
  const size = g ? { w: g.w, h: g.h } : DEFAULT_SIZE[mode];
  await win.setDecorations(mode === "normal");
  await win.setSize(new LogicalSize(size.w, size.h));

  if (g) {
    await win.setPosition(new LogicalPosition(g.x, g.y));
  } else if (mode === "mini") {
    // Première fois : en haut à droite de l'écran, sous la barre d'outils du jeu.
    const m = await currentMonitor();
    if (m) {
      const scr = m.size.toLogical(m.scaleFactor);
      const origin = m.position.toLogical(m.scaleFactor);
      await win.setPosition(new LogicalPosition(origin.x + scr.width - size.w - 16, origin.y + 110));
    }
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
