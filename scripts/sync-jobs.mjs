// Récupère les métiers, leurs ressources récoltables et leurs recettes depuis DofusDB
// puis prépare un plan de montée 1 → 200 par métier (src/data/jobs.json).
// Usage : node scripts/sync-jobs.mjs
import { mkdir, writeFile } from "node:fs/promises";

const API = "https://api.dofusdb.fr";
const PAGE = 50;
const SKIP_IMAGES = process.argv.includes("--no-images");
const OUT = new URL("../src/data/jobs.json", import.meta.url);
const IMG = new URL("../public/jobs/", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path, params = {}) {
  const url = new URL(path, API);
  for (const [k, v] of Object.entries(params)) for (const val of [].concat(v)) url.searchParams.append(k, String(val));
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "guide-dofus-sync" } });
      if (!res.ok) throw new Error(`HTTP ${res.status} sur ${url}`);
      await sleep(80);
      return await res.json();
    } catch (e) {
      if (attempt >= 4) throw e;
      await sleep(1000 * attempt);
    }
  }
}
async function getAll(path, params = {}) {
  const out = [];
  for (let skip = 0; ; skip += PAGE) {
    const page = await get(path, { ...params, $limit: PAGE, $skip: skip });
    out.push(...page.data);
    process.stdout.write(`\r${path} : ${out.length}/${page.total}   `);
    if (skip + PAGE >= page.total) break;
  }
  process.stdout.write("\n");
  return out;
}
const fr = (n) => n?.fr ?? "";

// Les métiers « mage » montent en forgemageant, pas avec des recettes.
const MAGES = new Set([44, 48, 62, 63, 64, 74, 75]);

const jobs = (await get("/jobs", { $limit: 50 })).data.filter((j) => ![1, 75, 78].includes(j.id)); // 75 Parchomage, 78 Bestiologue : métiers de test, pas dans le jeu
const skills = await getAll("/skills", { "$select[]": ["id", "parentJobId", "gatheredRessourceItem", "levelMin", "name"] });
const recipes = await getAll("/recipes");
// Ratio d'XP par type d'objet (le pain rapporte 5 %, un équipement 100 %…).
const typeRatio = new Map();
for (const t of await getAll("/item-types", { "$select[]": ["id", "craftXpRatio"] })) typeRatio.set(t.id, t.craftXpRatio);

// Ressources récoltables (et où les trouver en nombre).
const harvest = new Map(); // itemId -> {job, level}
const resources = [];
const subareaIds = new Set();
for (const s of skills) {
  if (!s.item || s.gatheredRessourceItem <= 0 || !s.parentJobId) continue;
  if (harvest.has(s.item.id)) continue;
  harvest.set(s.item.id, { job: s.parentJobId, level: s.levelMin });
  const spots = [...(s.item.resourcesBySubarea ?? [])].sort((a, b) => b[1] - a[1]).slice(0, 3);
  spots.forEach(([sa]) => subareaIds.add(sa));
  resources.push({ job: s.parentJobId, item: s.item.id, name: fr(s.item.name), level: s.levelMin, icon: s.item.iconId, spots });
}

// Noms des zones.
const subareas = new Map();
const areaIds = new Set();
const saList = [...subareaIds];
for (let i = 0; i < saList.length; i += PAGE) {
  const page = await get("/subareas", { "id[$in][]": saList.slice(i, i + PAGE), $limit: PAGE, "$select[]": ["id", "name", "areaId"] });
  for (const s of page.data) { subareas.set(s.id, s); areaIds.add(s.areaId); }
}
const areas = new Map();
for (const a of (await get("/areas", { "id[$in][]": [...areaIds], $limit: PAGE, "$select[]": ["id", "name"] })).data) areas.set(a.id, fr(a.name));
const zone = (id) => {
  const s = subareas.get(id);
  if (!s) return null;
  const a = areas.get(s.areaId);
  return a && a !== fr(s.name) ? `${fr(s.name)} (${a})` : fr(s.name);
};
for (const r of resources) r.spots = r.spots.map(([sa, n]) => ({ zone: zone(sa), n })).filter((s) => s.zone);

// Recettes : ratio d'XP, ingrédients (récoltables ou non, échangeables ou non).
const itemNames = new Map();
const all = recipes.map((r) => {
  (r.ingredients ?? []).forEach((it) => it && itemNames.set(it.id, fr(it.name)));
  const ings = r.ingredientIds.map((id, i) => ({ id, q: r.quantities[i] }));
  const hard = ings.filter((g) => !harvest.has(g.id)).length;
  const own = r.result?.craftXpRatio ?? -1;
  const type = typeRatio.get(r.resultTypeId) ?? -1;
  const ratio = own > -1 ? own : type > -1 ? type : 100;
  const tradable = (r.ingredients ?? []).every((it) => it && it.exchangeable !== false);
  return { id: r.id, item: r.resultId, job: r.jobId, level: r.resultLevel, name: fr(r.resultName), ings, hard, ratio, tradable,
    qty: ings.reduce((s, g) => s + g.q, 0) };
}).filter((r) => r.name && r.level > 0);

// ---- Moteur d'XP (même formule que l'outil XP Métier de DofusDB) ----
// XP d'un craft = 20 × niveau recette / (1 + écart^1,1 / 10) × ratio / 100 ; rien au-delà de 100 niveaux d'écart.
const xpAt = (l) => 10 * l * (l - 1);
const craftXp = (R, J, ratio) => (J < R || J - R > 100 ? 0 : Math.floor(((20 * R) / (Math.pow(J - R, 1.1) / 10 + 1)) * ratio / 100));
const slots = (J) => (J < 10 ? 2 : J < 20 ? 3 : Math.min(8, 4 + Math.floor((J - 20) / 20)));
/** Nombre de crafts pour aller de `from` à `to` avec une seule recette. */
function crafts(r, from, to) {
  let xp = xpAt(from), lvl = from, n = 0;
  const goal = xpAt(to);
  while (xp < goal) {
    const g = craftXp(r.level, lvl, r.ratio);
    if (g <= 0) return Infinity;
    xp += g; n++;
    while (lvl < 200 && xp >= xpAt(lvl + 1)) lvl++;
  }
  return n;
}

/** Plan « rush » : par palier de 10 niveaux, la recette qui demande le moins de ressources à acheter. */
function rush(jobId) {
  const list = all.filter((r) => r.job === jobId && r.ratio > 0 && r.tradable && r.ings.length > 0);
  const tiers = [];
  for (let from = 1; from < 200; from = from === 1 ? 10 : from + 10) {
    const to = from === 1 ? 10 : Math.min(200, from + 10);
    const ok = list.filter((r) => r.level <= from && r.ings.length <= slots(from));
    if (!ok.length) continue;
    const scored = ok.map((r) => ({ r, n: crafts(r, from, to) })).filter((x) => Number.isFinite(x.n));
    if (!scored.length) continue;
    const fewest = Math.min(...scored.map((x) => x.n));
    // Parmi les recettes à moins de 2,5 fois le meilleur nombre de crafts : le moins d'ingrédients au total
    // (les ressources récoltées comptent moins cher que les drops de monstres).
    const pick = scored
      .filter((x) => x.n <= fewest * 2.5)
      .sort((a, b) => a.n * (a.r.qty + 5 * a.r.hard) - b.n * (b.r.qty + 5 * b.r.hard) || b.r.level - a.r.level)[0];
    tiers.push({ from, to, recipe: pick.r.id, count: pick.n });
  }
  return tiers;
}

const used = new Set();
const out = { jobs: [], recipes: {}, items: {} };
for (const j of jobs) {
  const list = all.filter((r) => r.job === j.id);
  const tiers = MAGES.has(j.id) ? [] : rush(j.id);
  tiers.forEach((t) => used.add(t.recipe));
  out.jobs.push({
    id: j.id,
    name: fr(j.name),
    mage: MAGES.has(j.id),
    rush: tiers,
    recipes: MAGES.has(j.id) ? 0 : list.length,
    resources: resources.filter((r) => r.job === j.id).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)),
  });
}
for (const r of all) if (used.has(r.id)) {
  out.recipes[r.id] = { name: r.name, item: r.item, level: r.level, ratio: r.ratio, ings: r.ings.map((g) => [g.id, g.q]) };
  r.ings.forEach((g) => (out.items[g.id] = { name: itemNames.get(g.id) ?? `#${g.id}`, harvest: harvest.get(g.id)?.job }));
}
out.jobs.sort((a, b) => Number(a.mage) - Number(b.mage) || a.name.localeCompare(b.name));
await writeFile(OUT, JSON.stringify(out));
console.log(`jobs.json : ${out.jobs.length} métiers, ${Object.keys(out.recipes).length} recettes, ${resources.length} ressources`);

// Images des métiers et des ressources.
if (SKIP_IMAGES) process.exit(0);
await mkdir(new URL("res/", IMG), { recursive: true });
for (const j of jobs) {
  const res = await fetch(`${API}/img/jobs/${j.iconId}.png`);
  if (res.ok) await writeFile(new URL(`${j.id}.png`, IMG), Buffer.from(await res.arrayBuffer()));
}
for (const r of resources) {
  const res = await fetch(`${API}/img/items/${r.icon}.png`);
  if (res.ok) await writeFile(new URL(`res/${r.item}.png`, IMG), Buffer.from(await res.arrayBuffer()));
}
console.log("images OK");
