// Moteur d'XP des métiers (même formule que l'outil « XP Métier » de DofusDB).
// Vérifié sur le fichier de la guilde : Chasseur 77 / 198 / 182 crafts par palier, identiques.

/** XP totale pour atteindre un niveau (passer de N à N+1 coûte 20 × N). */
export const xpAt = (lvl: number) => 10 * lvl * (lvl - 1);

/** XP d'un craft : 20 × niveau recette / (1 + écart^1,1 / 10) × ratio / 100. Rien au-delà de 100 niveaux d'écart. */
export function craftXp(recipeLevel: number, jobLevel: number, ratio: number) {
  if (jobLevel < recipeLevel || jobLevel - recipeLevel > 100) return 0;
  return Math.floor(((20 * recipeLevel) / (Math.pow(jobLevel - recipeLevel, 1.1) / 10 + 1)) * ratio / 100);
}

/** Nombre de crafts d'une même recette pour aller du niveau `from` au niveau `to`. */
export function craftsNeeded(recipeLevel: number, ratio: number, from: number, to: number) {
  let xp = xpAt(from);
  let lvl = from;
  let n = 0;
  const goal = xpAt(to);
  while (xp < goal) {
    const g = craftXp(recipeLevel, lvl, ratio);
    if (g <= 0) return Infinity;
    xp += g;
    n++;
    while (lvl < 200 && xp >= xpAt(lvl + 1)) lvl++;
  }
  return n;
}

/** Lien vers l'outil « XP Métier » de DofusDB, pré-rempli (objets à crafter dans l'ordre). */
export function dofusDbLink(job: number, list: [number, number][], startLevel: number) {
  const merged: [number, number][] = [];
  for (const [item, n] of list) {
    const last = merged[merged.length - 1];
    if (last && last[0] === item) last[1] += n;
    else merged.push([item, n]);
  }
  const l = merged.map(([i, n]) => `${i}:${n}`).join(",");
  return `https://dofusdb.fr/fr/tools/jobs-xp?list=${l}&job=${job}&xp=${xpAt(startLevel)}&coef=100`;
}

/** Ouvre un lien dans le navigateur (appli Tauri ou navigateur classique). */
export async function openLink(url: string) {
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}
