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
    let page;
    try {
      page = await get(path, { ...params, $limit: PAGE, $skip: skip });
    } catch {
      // Une page en erreur : on la reprend élément par élément et on saute ceux qui plantent.
      page = { data: [], total: Infinity };
      for (let i = skip; i < skip + PAGE; i++) {
        try {
          const one = await get(path, { ...params, $limit: 1, $skip: i });
          page.total = one.total;
          page.data.push(...one.data);
          if (i + 1 >= one.total) break;
        } catch {
          console.warn(`\n${label} : élément n°${i} illisible côté DofusDB, ignoré`);
        }
      }
    }
    out.push(...page.data);
    process.stdout.write(`\r${label} : ${out.length}/${page.total}   `);
    if (skip + PAGE >= page.total) break;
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

/** Découpe une expression au niveau 0 des parenthèses. */
function splitTop(expr, sep) {
  const parts = [];
  let depth = 0, cur = "";
  for (const ch of expr) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === sep && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
  }
  parts.push(cur);
  return parts.map((x) => x.trim()).filter(Boolean);
}
const unwrap = (e) => {
  while (e.startsWith("(") && e.endsWith(")")) {
    let depth = 0, wraps = true;
    for (let i = 0; i < e.length - 1; i++) {
      if (e[i] === "(") depth++;
      if (e[i] === ")") depth--;
      if (depth === 0) { wraps = false; break; }
    }
    if (!wraps) break;
    e = e.slice(1, -1).trim();
  }
  return e;
};

/**
 * Quêtes exigées par un critère de départ.
 * all : toutes obligatoires (Qf=123). oneOf : groupes « l'une ou l'autre » (|),
 * avec la classe (PG=8) quand l'alternative dépend de la classe du personnage.
 */
export function needsInCriterion(c) {
  const all = [], oneOf = [];
  if (!c) return { all, oneOf };
  const alt = (e) => {
    // Qa = quête en cours : on la garde comme prérequis (elle doit au moins être lancée).
    const q = /Q[fa]=(\d+)/.exec(e);
    if (!q) return null;
    const pg = /PG=(\d+)/.exec(e);
    return pg ? { q: Number(q[1]), breed: Number(pg[1]) } : { q: Number(q[1]) };
  };
  const group = (e) => {
    // Les alternatives sans quête (objet possédé…) sont ignorées : on suit le chemin par les quêtes.
    const alts = splitTop(unwrap(e), "|").map(alt).filter(Boolean);
    if (!alts.length) return;
    if (new Set(alts.map((a) => a.q)).size === 1) all.push(alts[0].q);
    else oneOf.push(alts);
  };
  const top = unwrap(c);
  if (splitTop(top, "|").length > 1) group(top);
  else
    for (const part of splitTop(top, "&")) {
      if (part.includes("|")) group(part);
      else for (const m of part.matchAll(/Q[fa]=(\d+)/g)) all.push(Number(m[1]));
    }
  return { all, oneOf };
}

/**
 * « Aller voir X » sans carte : si X n'apparaît qu'à un seul endroit dans les autres quêtes,
 * on reprend cette position (le joueur sait au moins où aller).
 */
export function fillNpcPositions(quests) {
  const re = /^(?:Aller voir|Retourner voir|Ramener à|Montrer à|Parler à) ([^:]+?)(?: :.*)?$/;
  const known = new Map();
  const note = (name, p) => {
    if (!p) return;
    const m = known.get(name) ?? new Map();
    m.set(`${p.x},${p.y},${p.w ?? ""}`, p);
    known.set(name, m);
  };
  for (const q of quests) {
    if (q.start?.npc) note(q.start.npc, q.start.pos);
    for (const s of q.steps) for (const o of s.objectives) { const m = re.exec(o.text); if (m) note(m[1].trim(), o.pos); }
  }
  let n = 0;
  for (const q of quests)
    for (const s of q.steps)
      for (const o of s.objectives) {
        if (o.pos) continue;
        const m = re.exec(o.text);
        const spots = m && known.get(m[1].trim());
        if (spots?.size === 1) { o.pos = [...spots.values()][0]; n++; }
      }
  return n;
}

/** Objets donnés en récompense : [{ id, name, qty }]. */
function rewardItems(rewards) {
  const out = new Map();
  for (const r of rewards) {
    const ids = r.itemsReward ?? [];
    ids.forEach((entry, i) => {
      const id = Array.isArray(entry) ? entry[0] : entry;
      const qty = Array.isArray(entry) ? entry[1] : (r.itemsQuantityReward?.[i] ?? 1);
      const item = (r.items ?? []).find((it) => it.id === id);
      out.set(id, { id, name: fr(item?.name) || `Objet ${id}`, qty, type: item?.typeId });
    });
  }
  return [...out.values()];
}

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
    const m = maps[mapId];
    if (coords) {
      const c = { x: coords.x, y: coords.y };
      if (m && m.world != null && ![1, 2, -1].includes(m.world)) c.w = m.world;
      return c;
    }
    // w : monde à part (temple, dimension, instance…) où /travel ne mène pas. Absent = Monde des Douze, Incarnam ou intérieur.
    if (!m) return undefined;
    const p = { x: m.x, y: m.y, zone: subAreas[m.subArea] };
    if (m.world != null && ![1, 2, -1].includes(m.world)) p.w = m.world;
    return p;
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
      // Le critère fait foi : need.quests mélange les obligatoires et les alternatives.
      needQuests: q.startCriterion ? [...new Set(needsInCriterion(q.startCriterion).all)] : q.need?.quests ?? [],
      ...(needsInCriterion(q.startCriterion).oneOf.length ? { needOneOf: needsInCriterion(q.startCriterion).oneOf } : {}),
      needAchievements: q.need?.achievements ?? [],
      start: start
        ? { npc: names.npc[start.npcId], pos: pos(start.mapId) }
        : undefined,
      rewards: rewardItems((q.steps ?? []).flatMap((s) => s.rewards ?? [])),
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


  // 7. Succès et leurs objectifs (Qf=quête terminée, OA=succès obtenu)
  const achCats = await getAll("/achievement-categories", {}, "Catégories de succès");
  const rawAch = await getAll("/achievements", {}, "Succès");
  const rawAchObj = await getAll("/achievement-objectives", {}, "Objectifs de succès");
  const objById = new Map(rawAchObj.map((o) => [o.id, o]));
  const achievements = rawAch.map((a) => ({
    id: a.id,
    name: fr(a.name),
    description: fr(a.description).replace(/\[(\w+),(\d+)\]/g, "$1 $2"),
    category: a.categoryId,
    level: a.level,
    points: a.points,
    objectives: (a.objectiveIds ?? []).map((id) => {
      const o = objById.get(id);
      const crit = o?.criterion ?? "";
      const quest = /^\(?Qf=(\d+)\)?$/.exec(crit);
      const sub = /^\(?OA=(\d+)\)?$/.exec(crit);
      return {
        name: fr(o?.name),
        ...(quest ? { quest: Number(quest[1]) } : {}),
        ...(sub ? { achievement: Number(sub[1]) } : {}),
      };
    }),
    rewards: rewardItems(a.rewards ?? []),
  }));
  const achCategories = Object.fromEntries(
    achCats.map((c) => [c.id, { name: fr(c.name), parent: c.parentId, order: c.order }]),
  );

  // 8. Dofus : qui les donne (quête ou succès)
  const dofusItems = await getAll("/items", { typeId: 23, "$select[]": ["id", "name", "level", "iconId"] }, "Dofus");
  // Images des Dofus, enregistrées dans public/dofus/ pour fonctionner hors ligne.
  const IMG = new URL("../public/dofus/", import.meta.url);
  await mkdir(IMG, { recursive: true });
  for (const d of dofusItems) {
    const res = await fetch(`${API}/img/items/${d.iconId}.png`);
    if (res.ok) await writeFile(new URL(`${d.id}.png`, IMG), Buffer.from(await res.arrayBuffer()));
    else console.warn(`Image du ${fr(d.name)} introuvable`);
  }
  const dofus = dofusItems.map((d) => ({
    id: d.id,
    name: fr(d.name),
    level: d.level,
    fromQuests: quests.filter((q) => q.rewards.some((r) => r.id === d.id)).map((q) => q.id),
    fromAchievements: achievements.filter((a) => a.rewards.some((r) => r.id === d.id)).map((a) => a.id),
  }));
  await writeFile(new URL("achievements.json", OUT), JSON.stringify(achievements));
  await writeFile(new URL("achievement-categories.json", OUT), JSON.stringify(achCategories));
  await writeFile(new URL("dofus.json", OUT), JSON.stringify(dofus, null, 1));

  // 9. Zaaps (indices de la carte du monde, catégorie 9, nom "Zaap")
  const hints = await getAll("/hints", { categoryId: 9 }, "Zaaps");
  const zaaps = hints
    .filter((h) => /zaap/i.test(fr(h.name)) && !/zaapi/i.test(fr(h.name)))
    .map((h) => ({ x: h.x, y: h.y, world: h.worldMapId, zone: subAreas[h.subareaId] }));
  await writeFile(new URL("zaaps.json", OUT), JSON.stringify(zaaps));
  console.log(`Positions de PNJ retrouvées : ${fillNpcPositions(quests)}`);
  await writeFile(new URL("quests.json", OUT), JSON.stringify(quests));
  await writeFile(new URL("quest-categories.json", OUT), JSON.stringify(cats));
  await writeFile(
    new URL("meta.json", OUT),
    JSON.stringify(
      { source: API, syncedAt: new Date().toISOString(), quests: quests.length, achievements: achievements.length },
      null,
      2,
    ),
  );
  console.log(`Terminé : ${quests.length} quêtes écrites dans src/data/`);
}

if (process.argv[1]?.endsWith("sync-data.mjs")) main().catch((e) => {
  console.error(e);
  process.exit(1);
});
