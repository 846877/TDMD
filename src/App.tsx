import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { IconEgg, IconHammer, IconPlay, IconScroll, IconTrophy } from "./components/Icons";
import { buildGuide, loadData, targetKey, type AllData, type GuideTarget } from "./lib/guides";
import { progressStore } from "./lib/progress";
import { AchievementsTab } from "./views/AchievementsTab";
import { DofusTab } from "./views/DofusTab";
import { GuideView } from "./views/GuideView";
import { JobsTab } from "./views/JobsTab";
import { QuestsTab } from "./views/QuestsTab";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/nunito";
import "./App.css";

type Tab = "current" | "quests" | "dofus" | "achievements" | "jobs";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "current", label: "En cours", icon: <IconPlay /> },
  { id: "quests", label: "Quêtes", icon: <IconScroll /> },
  { id: "dofus", label: "Dofus", icon: <IconEgg /> },
  { id: "achievements", label: "Succès", icon: <IconTrophy /> },
  { id: "jobs", label: "Métiers", icon: <IconHammer /> },
];

// Le dernier onglet et le guide en cours sont mémorisés entre deux lancements.
const UI_KEY = "guide-dofus:ui:v1";
type Ui = { tab: Tab; current: GuideTarget | null; routeExcludes?: Record<string, number[]> };
function loadUi(): Ui {
  try {
    return { tab: "quests", current: null, ...JSON.parse(localStorage.getItem(UI_KEY) ?? "{}") };
  } catch {
    return { tab: "quests", current: null };
  }
}

export default function App() {
  const [ui, setUi] = useState<Ui>(loadUi);
  const [data, setData] = useState<AllData | null>(null);
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());

  useEffect(() => {
    loadData().then(setData);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(ui));
    } catch {
      /* stockage indisponible */
    }
  }, [ui]);

  // Un parcours exclut les quêtes déjà terminées au moment où on l'ouvre. Cette liste est
  // mémorisée avec le guide, pour que les étapes ne bougent pas pendant qu'on avance.
  const open = (t: GuideTarget) => {
    if (t.kind === "route" && !t.exclude) {
      const done = Object.entries(progressStore.profile().progress)
        .filter(([k, v]) => k.startsWith("quest:") && v.done)
        .map(([k]) => Number(k.slice(6)));
      const key = targetKey(t);
      // Parcours déjà ouvert une fois : on reprend la même liste.
      t = { ...t, exclude: ui.routeExcludes?.[key] ?? done };
      setUi({ tab: "current", current: t, routeExcludes: { ...ui.routeExcludes, [key]: t.exclude! } });
      return;
    }
    setUi({ ...ui, tab: "current", current: t });
  };

  const currentKey = ui.current ? targetKey(ui.current) : null;
  const guide = useMemo(() => {
    if (!data || !ui.current) return null;
    const exclude = new Set(ui.current.kind === "route" ? (ui.current.exclude ?? []) : []);
    return buildGuide(ui.current, data, exclude);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, currentKey]);

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo">&gt;_</span>
          <span>TDMD<span className="cursor">_</span></span>
        </div>
        <span className="profile">{profile.name}</span>
      </header>

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={ui.tab === t.id}
            className={ui.tab === t.id ? "on" : ""}
            onClick={() => setUi({ ...ui, tab: t.id })}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      <main className="content">
        {!data ? (
          <div className="loading"><div className="spinner" />chargement des données du jeu…</div>
        ) : ui.tab === "current" ? (
          guide ? (
            <GuideView guide={guide} />
          ) : (
            <div className="tab placeholder">
              <IconPlay size={40} />
              <h3>Aucun guide en cours</h3>
              <p>Choisis une quête, un Dofus ou un succès : le guide s'ouvrira ici et restera accessible depuis cet onglet.</p>
            </div>
          )
        ) : ui.tab === "quests" ? (
          <QuestsTab data={data} open={open} />
        ) : ui.tab === "dofus" ? (
          <DofusTab data={data} open={open} />
        ) : ui.tab === "achievements" ? (
          <AchievementsTab data={data} open={open} />
        ) : (
          <JobsTab />
        )}
      </main>
    </div>
  );
}
