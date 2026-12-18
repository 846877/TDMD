import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { loadData, normalize, questToGuide } from "./lib/guides";
import { progressStore } from "./lib/progress";
import type { Guide, Quest, QuestCategory } from "./lib/types";
import "./App.css";

function useProgress(key: string) {
  return useSyncExternalStore(progressStore.subscribe, () => progressStore.get(key));
}

function GuideView({ guide, onBack }: { guide: Guide; onBack: () => void }) {
  const { step: saved, done } = useProgress(guide.id);
  const [copied, setCopied] = useState(false);
  const last = guide.steps.length - 1;
  const index = Math.min(saved, last);
  const step = guide.steps[index];

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(i, last));
    progressStore.set(guide.id, next, done && next === last);
    setCopied(false);
  };
  const finish = () => progressStore.set(guide.id, last, true);

  // Flèches gauche / droite quand la fenêtre a le focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(index + 1);
      if (e.key === "ArrowLeft") goTo(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const copyTravel = async () => {
    if (!step.pos) return;
    await navigator.clipboard.writeText(`/travel ${step.pos.x},${step.pos.y}`);
    setCopied(true);
  };

  return (
    <div className="page">
      <header>
        <button className="link" onClick={onBack}>← Retour</button>
        <h2>{guide.title}</h2>
        {guide.subtitle && <small className="muted">{guide.subtitle}</small>}
        <div className="bar"><div style={{ width: `${((index + 1) / guide.steps.length) * 100}%` }} /></div>
        <small className="muted">Étape {index + 1} / {guide.steps.length}{done && " · Terminé ✓"}</small>
      </header>

      <section className="step">
        {step.title && <div className="quest">{step.title}</div>}
        {step.detail && <p className="muted detail">{step.detail}</p>}
        <p className="objective">{step.text}</p>
        {step.pos ? (
          <div className="where">
            <span>📍 [{step.pos.x}, {step.pos.y}]{step.pos.zone && ` · ${step.pos.zone}`}</span>
            <button onClick={copyTravel}>{copied ? "Copié ✓" : "Copier /travel"}</button>
          </div>
        ) : (
          <small className="muted">Position non fournie par les données du jeu.</small>
        )}
      </section>

      <footer>
        <button onClick={() => goTo(index - 1)} disabled={index === 0}>Précédent</button>
        {index < last ? (
          <button className="primary" onClick={() => goTo(index + 1)}>Suivant</button>
        ) : (
          <button className="primary" onClick={finish} disabled={done}>Terminer</button>
        )}
      </footer>
    </div>
  );
}

function QuestList({ onOpen }: { onOpen: (q: Quest) => void }) {
  const [data, setData] = useState<{ quests: Quest[]; categories: Record<number, QuestCategory> } | null>(null);
  const [search, setSearch] = useState("");
  const [maxLevel, setMaxLevel] = useState(200);
  const [category, setCategory] = useState<number | "all">("all");
  useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());

  useEffect(() => {
    loadData().then(setData);
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const s = normalize(search.trim());
    return data.quests.filter(
      (q) =>
        q.level <= maxLevel &&
        (category === "all" || q.category === category) &&
        (!s || normalize(q.name).includes(s)),
    );
  }, [data, search, maxLevel, category]);

  if (!data) return <main className="page"><p className="muted">Chargement des quêtes…</p></main>;

  const cats = Object.entries(data.categories).sort((a, b) => a[1].order - b[1].order);

  return (
    <main className="page">
      <h1>Quêtes</h1>
      <input placeholder="Rechercher une quête…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="filters">
        <select value={category} onChange={(e) => setCategory(e.target.value === "all" ? "all" : Number(e.target.value))}>
          <option value="all">Toutes les catégories</option>
          {cats.map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}
        </select>
        <label>
          Niv. max
          <input type="number" min={1} max={200} value={maxLevel} onChange={(e) => setMaxLevel(Number(e.target.value) || 200)} />
        </label>
      </div>
      <small className="muted">{filtered.length} quêtes</small>
      <div className="list">
        {filtered.slice(0, 200).map((q) => {
          const p = progressStore.get(`quest:${q.id}`);
          return (
            <button key={q.id} className="card" onClick={() => onOpen(q)}>
              <span className="row">
                <strong>{q.name}</strong>
                <span className="lvl">Niv. {q.level}</span>
              </span>
              <small className="muted">
                {data.categories[q.category]?.name}
                {q.start?.pos && ` · [${q.start.pos.x}, ${q.start.pos.y}]`}
                {p.done ? " · Terminée ✓" : p.step > 0 ? ` · En cours (étape ${p.step + 1})` : ""}
              </small>
            </button>
          );
        })}
        {filtered.length > 200 && <small className="muted">Affine la recherche pour voir les autres quêtes.</small>}
      </div>
    </main>
  );
}

export default function App() {
  const [guide, setGuide] = useState<Guide | null>(null);
  if (guide) return <GuideView guide={guide} onBack={() => setGuide(null)} />;
  return <QuestList onOpen={(q) => setGuide(questToGuide(q))} />;
}
