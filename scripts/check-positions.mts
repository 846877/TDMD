// Contrôle : chaque étape des routes Dofus qui demande de se déplacer doit avoir une position.
// Lancement : npm run check:positions   (échoue si une étape non vérifiée n'a pas de case)
// Les étapes sans déplacement (lire, fabriquer, vaincre…) sont ignorées. Celles qu'on a vérifiées
// et qui ne peuvent pas avoir de case (instance, rêve, dimension, temple de classe…) sont listées
// dans scripts/positions-reviewed.json. Pour en corriger une : src/data/positions.json.
import fs from "node:fs";
import { loadData, questTotal } from "../src/lib/guides";
import { buildRoute } from "../src/lib/route";
import { dofusTarget } from "../src/lib/guild";

const NO_TRAVEL = /^(Lire|Fabriquer|Utiliser|Quitter|Progresser|Survivre|Tenter|Sacrifier|Continuer|Suivre l'échange|Assister|Passer le|En apprendre|Équiper|Ouvrir|Vaincre|Tuer|Récupérer|Purifier|Obtenir|Apprendre|Créer|Réussir|Terminer|Atteindre|Gagner|Capturer|Accomplir|Collecter|Récolter|Jouer|Observer|Attendre|Écouter|Regarder|Boire|Manger|Consommer|Donner|Offrir|Remettre|Combiner|Assembler|Feuilleter|Consulter)/i;
const COORD = /\[\s*-?\d+\s*,\s*-?\d+\s*\]/;
const reviewedFile = new URL("./positions-reviewed.json", import.meta.url);
const reviewed = new Set<string>(fs.existsSync(reviewedFile) ? JSON.parse(fs.readFileSync(reviewedFile, "utf8")) : []);

const data: any = await loadData();
const missing = new Map<string, Set<string>>();
let steps = 0;
for (const d of data.dofus) {
  const t = dofusTarget(d);
  if (!t) continue;
  const st = new Map<number, number>();
  const reader: any = {
    breed: () => 8,
    questDone: (id: number) => st.get(id) ?? 0,
    isQuestFinished: (id: number) => (st.get(id) ?? 0) >= questTotal(data, id),
    isExtraDone: () => true,
  };
  for (let n = 0; n < 8000; n++) {
    const s: any = buildRoute(t, data, reader).steps[0];
    if (!s || s.questId === undefined) break;
    steps++;
    const goal = String(s.goal ?? s.text ?? "");
    if (!s.pos && !COORD.test(`${s.text ?? ""} ${goal}`) && !NO_TRAVEL.test(goal)) {
      const key = `${s.questId}|${goal}`;
      (missing.get(key) ?? missing.set(key, new Set()).get(key)!).add(d.name);
    }
    st.set(s.questId, (st.get(s.questId) ?? 0) + (s.advance ?? 1));
    for (const p of s.alsoQuests ?? []) st.set(p, (st.get(p) ?? 0) + 1);
  }
}

if (process.argv.includes("--write")) {
  fs.writeFileSync(reviewedFile, JSON.stringify([...missing.keys()].sort(), null, 1) + "\n");
  console.log(`${missing.size} étapes notées comme vérifiées.`);
  process.exit(0);
}
const fresh = [...missing].filter(([k]) => !reviewed.has(k));
console.log(`${steps} étapes parcourues, ${missing.size} sans case (dont ${missing.size - fresh.length} vérifiées).`);
if (fresh.length) {
  console.error(`\n${fresh.length} étape(s) qui demandent un déplacement n'ont pas de position :`);
  for (const [k, ds] of fresh) {
    const [q, goal] = k.split("|");
    console.error(`  quête ${q} « ${data.quests.get(Number(q))?.name} » : ${goal}  (${[...ds].join(", ")})`);
  }
  console.error("\nAjoute la case dans src/data/positions.json, ou si l'étape n'en a pas (instance, rêve…) relance avec --write.");
  process.exit(1);
}
