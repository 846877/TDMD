import { useEffect, useState, useSyncExternalStore } from "react";
import { IconEgg, IconHammer, IconPlay, IconScroll, IconTrophy } from "./components/Icons";
import { loadData, type AllData } from "./lib/guides";
import { progressStore } from "./lib/progress";
import { routeId, type RouteTarget } from "./lib/route";
import { AchievementsTab } from "./views/AchievementsTab";
import { ActiveList } from "./views/ActiveList";
import { DofusTab } from "./views/DofusTab";
import { GuideView } from "./views/GuideView";
import { JobsTab } from "./views/JobsTab";
import { OverviewView } from "./views/OverviewView";
import { QuestsTab } from "./views/QuestsTab";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/nunito";
import "./App.css";

type Tab = "current" | "quests" | "dofus" | "achievements" | "jobs";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "current", label: "En cours", icon: <IconPlay /> },
  { id: "dofus", label: "Dofus", icon: <IconEgg /> },
  { id: "quests", label: "Quêtes", icon: <IconScroll /> },
  { id: "achievements", label: "Succès", icon: <IconTrophy /> },
  { id: "jobs", label: "Métiers", icon: <IconHammer /> },
];

// Écran affiché, mémorisé entre deux lancements : on revient exactement où on était.
type Ui = {
  tab: Tab;
  /** Guide ouvert dans l'onglet "En cours". */
  guide: string | null;
  /** Vue d'ensemble ouverte par-dessus l'onglet courant. */
  overview: RouteTarget | null;
};
const UI_KEY = "guide-dofus:ui:v2";
function loadUi(): Ui {
  const base: Ui = { tab: "current", guide: null, overview: null };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(UI_KEY) ?? "{}") };
  } catch {
    return base;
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

  const openGuide = (id: string) => setUi({ tab: "current", guide: id, overview: null });
  const follow = (t: RouteTarget) => {
    const id = routeId(t);
    progressStore.addActive(id, t);
    openGuide(id);
  };
  const showOverview = (t: RouteTarget) => setUi({ ...ui, overview: t });
  const activeCount = profile.active.length;
  const guideExists = ui.guide && profile.active.some((a) => a.id === ui.guide);

  let content: React.ReactNode;
  if (!data) {
    content = <div className="loading"><div className="spinner" />chargement des données du jeu…</div>;
  } else if (ui.overview) {
    content = (
      <OverviewView data={data} target={ui.overview} onBack={() => setUi({ ...ui, overview: null })} onFollow={openGuide} />
    );
  } else if (ui.tab === "current") {
    content = guideExists ? (
      <GuideView
        data={data}
        guideId={ui.guide!}
        onBack={() => setUi({ ...ui, guide: null })}
        onOverview={() => {
          const a = profile.active.find((x) => x.id === ui.guide);
          if (a) showOverview(a.target);
        }}
      />
    ) : (
      <ActiveList
        data={data}
        open={openGuide}
        overview={(id) => {
          const a = profile.active.find((x) => x.id === id);
          if (a) showOverview(a.target);
        }}
      />
    );
  } else if (ui.tab === "dofus") {
    content = <DofusTab data={data} overview={showOverview} />;
  } else if (ui.tab === "quests") {
    content = <QuestsTab data={data} follow={follow} />;
  } else if (ui.tab === "achievements") {
    content = <AchievementsTab data={data} overview={showOverview} />;
  } else {
    content = <JobsTab />;
  }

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
            aria-selected={ui.tab === t.id && !ui.overview}
            className={ui.tab === t.id && !ui.overview ? "on" : ""}
            onClick={() => setUi({ tab: t.id, guide: t.id === "current" && ui.tab === "current" ? null : ui.guide, overview: null })}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.id === "current" && activeCount > 0 && <span className="count">{activeCount}</span>}
          </button>
        ))}
      </nav>

      <main className="content">{content}</main>
    </div>
  );
}
