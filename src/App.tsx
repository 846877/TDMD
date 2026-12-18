import { useEffect, useState } from "react";
import { guides, loadProgress, saveProgress } from "./lib/guides";
import type { Guide } from "./lib/types";
import "./App.css";

// Transforme **texte** en gras, sans injecter de HTML.
function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

function GuideView({ guide, onBack }: { guide: Guide; onBack: () => void }) {
  const [progress, setProgress] = useState(loadProgress);
  const [copied, setCopied] = useState(false);
  const index = Math.min(progress[guide.id] ?? 0, guide.steps.length - 1);
  const step = guide.steps[index];

  const goTo = (i: number) => {
    const next = { ...progress, [guide.id]: Math.max(0, Math.min(i, guide.steps.length - 1)) };
    setProgress(next);
    saveProgress(next);
    setCopied(false);
  };

  // Raccourcis clavier quand la fenêtre a le focus : flèches gauche / droite.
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
    <div className="guide">
      <header>
        <button className="link" onClick={onBack}>← Guides</button>
        <h2>{guide.title}</h2>
        <div className="bar"><div style={{ width: `${((index + 1) / guide.steps.length) * 100}%` }} /></div>
        <small>Étape {index + 1} / {guide.steps.length}</small>
      </header>

      <section className="step">
        {step.quest && <div className="quest">{step.quest}</div>}
        <p><RichText text={step.text} /></p>
        {step.pos && (
          <button onClick={copyTravel}>
            {copied ? "Copié ✓" : `Copier /travel ${step.pos.x},${step.pos.y}`}
          </button>
        )}
      </section>

      <footer>
        <button onClick={() => goTo(index - 1)} disabled={index === 0}>Précédent</button>
        <button onClick={() => goTo(index + 1)} disabled={index === guide.steps.length - 1}>Suivant</button>
      </footer>
    </div>
  );
}

export default function App() {
  const [current, setCurrent] = useState<Guide | null>(null);
  const progress = loadProgress();

  if (current) return <GuideView guide={current} onBack={() => setCurrent(null)} />;

  return (
    <main>
      <h1>Mes guides</h1>
      {guides.map((g) => (
        <button key={g.id} className="card" onClick={() => setCurrent(g)}>
          <strong>{g.title}</strong>
          {g.level !== undefined && <span className="lvl">Niv. {g.level}</span>}
          {g.description && <small>{g.description}</small>}
          <small>Étape {(progress[g.id] ?? 0) + 1} / {g.steps.length}</small>
        </button>
      ))}
    </main>
  );
}
