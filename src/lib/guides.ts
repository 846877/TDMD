import type { Guide } from "./types";

// Charge automatiquement tous les fichiers .json du dossier src/guides.
// Pour ajouter un guide : dépose un nouveau fichier .json dans ce dossier.
const files = import.meta.glob<Guide>("../guides/*.json", { eager: true, import: "default" });

export const guides: Guide[] = Object.values(files).sort((a, b) => (a.level ?? 0) - (b.level ?? 0));

// Progression sauvegardée en local (étape en cours par guide).
const KEY = "guide-dofus:progress";

export function loadProgress(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function saveProgress(p: Record<string, number>) {
  localStorage.setItem(KEY, JSON.stringify(p));
}
