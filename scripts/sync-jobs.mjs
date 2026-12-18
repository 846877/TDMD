// Récupère les métiers, leurs ressources récoltables et leurs recettes depuis DofusDB
// puis prépare un plan de montée 1 → 200 par métier (src/data/jobs.json).
// Usage : node scripts/sync-jobs.mjs
import { mkdir, writeFile } from "node:fs/promises";

const API = "https://api.dofusdb.fr";
const PAGE = 50;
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

const jobs = (await get("/jobs", { $limit: 50 })).data.filter((j) => j.id !== 1);
const skills = await getAll("/skills", { "$select[]": ["id", "parentJobId", "gatheredRessourceItem", "levelMin", "name"] });
const recipes = await getAll("/recipes", {
  "$select[]": ["id", "resultId", "resultLevel", "resultTypeId", "ingredientIds", "quantities", "jobId", "resultName"],
});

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

// Recettes : on note les ingrédients récoltables (plus faciles à réunir que les drops de monstres).
const itemNames = new Map();
const all = recipes.map((r) => {
  (r.ingredients ?? []).forEach((it) => it && itemNames.set(it.id, fr(it.name)));
  const ings = r.ingredientIds.map((id, i) => ({ id, q: r.quantities[i] }));
  const hard = ings.filter((g) => !harvest.has(g.id)).length;
  return { id: r.id, job: r.jobId, level: r.resultLevel, name: fr(r.resultName), ings, hard, qty: ings.reduce((s, g) => s + g.q, 0) };
}).filter((r) => r.name && r.level > 0);

/** Pour chaque palier de 10 niveaux : les 3 recettes les plus simples du niveau le plus haut accessible. */
function plan(jobId) {
  const list = all.filter((r) => r.job === jobId);
  const tiers = [];
  for (let from = 1; from < 200; from = from === 1 ? 10 : from + 10) {
    const usable = list.filter((r) => r.level <= from);
    if (!usable.length) continue;
    const best = Math.max(...usable.map((r) => r.level));
    // Recettes de niveau proche du meilleur (à 5 niveaux près) : on prend les plus simples.
    const near = usable.filter((r) => r.level >= best - 5)
      .sort((a, b) => a.hard - b.hard || a.qty - b.qty || a.ings.length - b.ings.length || b.level - a.level)
      .slice(0, 3);
    tiers.push({ from, to: from === 1 ? 10 : Math.min(200, from + 10), recipes: near.map((r) => r.id) });
  }
  return { tiers, count: list.length };
}

const used = new Set();
const out = { jobs: [], recipes: {}, items: {} };
for (const j of jobs) {
  const p = MAGES.has(j.id) ? { tiers: [], count: 0 } : plan(j.id);
  p.tiers.forEach((t) => t.recipes.forEach((id) => used.add(id)));
  out.jobs.push({
    id: j.id,
    name: fr(j.name),
    mage: MAGES.has(j.id),
    tiers: p.tiers,
    recipes: p.count,
    resources: resources.filter((r) => r.job === j.id).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)),
  });
}
for (const r of all) if (used.has(r.id)) {
  out.recipes[r.id] = { name: r.name, level: r.level, ings: r.ings.map((g) => [g.id, g.q]) };
  r.ings.forEach((g) => (out.items[g.id] = { name: itemNames.get(g.id) ?? `#${g.id}`, harvest: harvest.get(g.id)?.job }));
}
out.jobs.sort((a, b) => Number(a.mage) - Number(b.mage) || a.name.localeCompare(b.name));
await writeFile(OUT, JSON.stringify(out));
console.log(`jobs.json : ${out.jobs.length} métiers, ${Object.keys(out.recipes).length} recettes, ${resources.length} ressources`);

// Images des métiers et des ressources.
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
