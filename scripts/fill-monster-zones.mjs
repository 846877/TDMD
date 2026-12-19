// « Vaincre X » sans carte : on ajoute la zone où vit le monstre (sous-zone DofusDB),
// avec une carte au centre de cette zone pour le /travel.
// Usage : node scripts/fill-monster-zones.mjs  (après sync-data)
import { readFileSync, writeFileSync } from "node:fs";

const API = "https://api.dofusdb.fr";
const FILE = new URL("../src/data/quests.json", import.meta.url);
const quests = JSON.parse(readFileSync(FILE, "utf8"));
const RE = /^Vaincre (?:x\d+ )?(?:le |la |les |l')?(.+?)(?: en un seul combat)?(?: sur la carte .*)?$/;

const get = async (path) => {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(API + path);
    if (r.ok) return r.json();
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
  throw new Error("échec " + path);
};
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const qs = (key, ids) => ids.map((v) => `${key}[$in][]=${encodeURIComponent(v)}`).join("&");

const targets = [];
for (const q of quests)
  for (const s of q.steps)
    for (const o of s.objectives) {
      if (o.pos) continue;
      const m = RE.exec(o.text);
      if (m) targets.push({ q, o, name: m[1].trim() });
    }
const names = [...new Set(targets.map((t) => t.name))];
console.log("objectifs", targets.length, "monstres", names.length);

const monsters = new Map();
for (const c of chunks(names, 20)) {
  const r = await get(`/monsters?$limit=50&${qs("name.fr", c)}&$select[]=id&$select[]=name&$select[]=subareas`);
  for (const m of r.data) if (m.subareas?.length && !monsters.has(m.name.fr)) monsters.set(m.name.fr, m.subareas);
}
const subIds = [...new Set([...monsters.values()].flat())];
const subs = new Map();
for (const c of chunks(subIds, 30)) {
  const r = await get(`/subareas?$limit=50&${qs("id", c)}&$select[]=id&$select[]=name&$select[]=mapIds&$select[]=dungeonId`);
  for (const s of r.data) subs.set(s.id, { name: s.name.fr, maps: s.mapIds ?? [], dungeon: s.dungeonId > 0 });
}
const mapIds = [...new Set([...subs.values()].flatMap((s) => s.maps))];
const maps = new Map();
for (const c of chunks(mapIds, 50)) {
  const r = await get(`/map-positions?$limit=50&${qs("id", c)}&$select[]=id&$select[]=posX&$select[]=posY&$select[]=worldMap`);
  for (const m of r.data) maps.set(m.id, m);
}
// Carte représentative : la plus proche du centre de la zone (cartes extérieures d'abord).
const center = new Map();
for (const [id, s] of subs) {
  let pts = s.maps.map((m) => maps.get(m)).filter(Boolean);
  const outdoor = pts.filter((p) => p.worldMap === 1 || p.worldMap === 2);
  if (outdoor.length) pts = outdoor;
  // Les intérieurs sans coordonnées ([0,0]) ne disent rien au joueur.
  pts = pts.filter((p) => p.posX !== 0 || p.posY !== 0 || p.worldMap === 1);
  if (!pts.length) continue;
  const cx = pts.reduce((a, p) => a + p.posX, 0) / pts.length, cy = pts.reduce((a, p) => a + p.posY, 0) / pts.length;
  const best = pts.reduce((a, p) => (Math.hypot(p.posX - cx, p.posY - cy) < Math.hypot(a.posX - cx, a.posY - cy) ? p : a));
  const pos = { x: best.posX, y: best.posY, zone: s.name };
  if (![1, 2, -1].includes(best.worldMap)) pos.w = best.worldMap;
  center.set(id, pos);
}
let n = 0;
for (const t of targets) {
  // Les donjons en dernier recours : le monstre se trouve aussi dehors, en général.
  const ids = monsters.get(t.name) ?? [];
  const open = ids.filter((id) => !subs.get(id)?.dungeon);
  const spots = (open.length ? open : ids).map((id) => center.get(id)).filter(Boolean);
  if (!spots.length) continue;
  // Zone la plus proche des autres étapes de la quête.
  const ref = t.q.start?.pos ?? t.q.steps.flatMap((s) => s.objectives).find((o) => o.pos)?.pos;
  const pick = ref ? spots.reduce((a, p) => (Math.abs(p.x - ref.x) + Math.abs(p.y - ref.y) < Math.abs(a.x - ref.x) + Math.abs(a.y - ref.y) ? p : a)) : spots[0];
  t.o.pos = pick;
  n++;
}
writeFileSync(FILE, JSON.stringify(quests));
console.log("positions ajoutées", n);
