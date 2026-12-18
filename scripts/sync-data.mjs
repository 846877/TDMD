// Télécharge les données de Dofus 3 depuis l'API publique de DofusDB
// et produit des fichiers compacts dans src/data/, embarqués dans l'add-on.
//
// Usage : npm run sync-data
//
// On interroge l'API doucement (une requête à la fois, petite pause)
// pour ne pas surcharger le service.

import { mkdir, writeFile } from "node:fs/promises";

const API = "https://api.dofusdb.fr";
const PAGE = 50; // taille de page maximale acceptée par l'API
const OUT = new URL("../src/data/", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path, params = {}) {
  const url = new URL(path, API);
  for (const [k, v] of Object.entries(params)) {
    for (const val of [].concat(v)) url.searchParams.append(k, String(val));
  }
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

/** Récupère toutes les pages d'une collection. */
async function getAll(path, params = {}, label = path) {
  const out = [];
  for (let skip = 0; ; skip += PAGE) {
    const page = await get(path, { ...params, $limit: PAGE, $skip: skip });
    out.push(...page.data);
    process.stdout.write(`\r${label} : ${out.length}/${page.total}   `);
    if (out.length >= page.total || page.data.length === 0) break;
  }
  process.stdout.write("\n");
  return out;
}

/** Récupère des objets par id, par paquets. */
async function getByIds(path, ids, select, label = path) {
  const list = [...new Set(ids)].filter((id) => id !== 0 && id != null);
  const out = [];
  for (let i = 0; i < list.length; i += PAGE) {
    const chunk = list.slice(i, i + PAGE);
    const page = await get(path, {
      "id[$in][]": chunk,
      $limit: PAGE,
      ...(select ? { "$select[]": ["id", ...select] } : {}),
    });
    out.push(...page.data);
    process.stdout.write(`\r${label} : ${out.length}/${list.length}   `);
  }
  process.stdout.write("\n");
  return out;
}

const fr = (t) => (t && (t.fr ?? t.en)) || "";

async function main() {
  await mkdir(OUT, { recursive: true });

  // 1. Catégories de quêtes
  const categories = await getAll("/quest-categories", {}, "Catégories");

  // 2. Quêtes (l'API inclut déjà les étapes et les objectifs)
  const rawQuests = await getAll("/quests", { lang: "fr" }, "Quêtes");

  // 3. On repère tous les PNJ, monstres, objets et cartes cités
  const refs = { npc: [], monster: [], item: [], map: [], subarea: [], area: [], dungeon: [] };
  const mapIds = [];
  for (const q of rawQuests) {
    for (const sp of q.startPosition ?? []) {
      if (sp.mapId) mapIds.push(sp.mapId);
      if (sp.npcId) refs.npc.push(sp.npcId);
    }
    for (const s of q.steps ?? []) {
      for (const o of s.objectives ?? []) {
        if (o.mapId) mapIds.push(o.mapId);
        for (const m of fr(o.text).matchAll(/\{(\w+),(\d+)(?:::[^}]*)?\}/g)) {
          (refs[m[1]] ??= []).push(Number(m[2]));
        }
      }
    }
  }

  const names = {};
  const fetchNames = async (kind, path) => {
    names[kind] = {};
    if (!refs[kind]?.length) return;
    for (const e of await getByIds(path, refs[kind], ["name"], `Noms (${kind})`)) {
      names[kind][e.id] = fr(e.name);
    }
  };
  await fetchNames("npc", "/npcs");
  await fetchNames("monster", "/monsters");
  await fetchNames("item", "/items");
  await fetchNames("subarea", "/subareas");
  await fetchNames("area", "/areas");
  await fetchNames("dungeon", "/dungeons");

  // 4. Coordonnées des cartes
  const maps = {};
  for (const m of await getByIds("/map-positions", mapIds, ["posX", "posY", "subAreaId", "worldMap"], "Cartes")) {
    maps[m.id] = { x: m.posX, y: m.posY, subArea: m.subAreaId, world: m.worldMap };
  }
  const subAreaIds = Object.values(maps).map((m) => m.subArea);
  const subAreas = {};
  for (const s of await getByIds("/subareas", subAreaIds, ["name", "areaId"], "Sous-zones")) {
    subAreas[s.id] = fr(s.name);
  }

  // 5. Remplace {npc,123} par le vrai nom
  const resolve = (text) =>
    text
      .replace(/\{(\w+),(\d+)(?:::[^}]*)?\}/g, (_, kind, id) => names[kind]?.[id] ?? `${kind} ${id}`)
      .replace(/\{([^{}]+)\}/g, "$1");

  const pos = (mapId, coords) => {
    if (coords) return { x: coords.x, y: coords.y };
    const m = maps[mapId];
    return m ? { x: m.x, y: m.y, zone: subAreas[m.subArea] } : undefined;
  };

  // 6. Format compact pour l'add-on
  const quests = rawQuests.map((q) => {
    const start = q.startPosition?.[0];
    return {
      id: q.id,
      name: fr(q.name),
      category: q.categoryId,
      level: q.levelMin,
      levelMax: q.levelMax,
      repeatType: q.repeatType,
      dungeon: q.isDungeonQuest,
      event: q.isEvent,
      needQuests: q.need?.quests ?? [],
      needAchievements: q.need?.achievements ?? [],
      start: start
        ? { npc: names.npc[start.npcId], pos: pos(start.mapId) }
        : undefined,
      steps: (q.steps ?? []).map((s) => ({
        name: fr(s.name),
        description: fr(s.description),
        level: s.optimalLevel,
        objectives: (s.objectives ?? []).map((o) => ({
          type: o.typeId,
          text: resolve(fr(o.text)),
          pos: pos(o.mapId, o.coords),
        })),
      })),
    };
  });

  const cats = Object.fromEntries(categories.map((c) => [c.id, { name: fr(c.name), order: c.order }]));

  await writeFile(new URL("quests.json", OUT), JSON.stringify(quests));
  await writeFile(new URL("quest-categories.json", OUT), JSON.stringify(cats));
  await writeFile(
    new URL("meta.json", OUT),
    JSON.stringify({ source: API, syncedAt: new Date().toISOString(), quests: quests.length }, null, 2),
  );
  console.log(`Terminé : ${quests.length} quêtes écrites dans src/data/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
