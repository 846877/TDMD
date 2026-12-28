import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { UpdateBanner, VersionBar } from "./components/UpdateBanner";
import { IconEgg, IconExpand, IconGuild, IconHammer, IconMinimize, IconPlay, IconScroll, IconTrophy } from "./components/Icons";
import { GuildTab } from "./views/GuildTab";
import { guildStore } from "./lib/guildStore";
import { loadData, type AllData } from "./lib/guides";
import { progressStore } from "./lib/progress";
import { routeId, type RouteTarget } from "./lib/route";
import { AchievementsTab } from "./views/AchievementsTab";
import { ActiveList } from "./views/ActiveList";
import { DofusTab } from "./views/DofusTab";
import { GuideView } from "./views/GuideView";
import { JobsTab } from "./views/JobsTab";
import { MiniView } from "./views/MiniView";
import { ProfileMenu } from "./components/ProfileMenu";
import { applyWindowMode, rememberWindow } from "./lib/window";
import { OverviewView } from "./views/OverviewView";
import { QuestsTab } from "./views/QuestsTab";
import { QuestDetail } from "./views/QuestDetail";
import { OcreView } from "./views/OcreView";
import { MultiView } from "./views/MultiView";
import { MiniProfiles, MultiToast, ProfileStrip } from "./components/MultiBits";
import { applyHotkeys } from "./lib/multi";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/nunito";
import "./App.css";

type Tab = "current" | "quests" | "dofus" | "achievements" | "jobs" | "guild";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "current", label: "En cours", icon: <IconPlay /> },
  { id: "dofus", label: "Dofus", icon: <IconEgg /> },
  { id: "quests", label: "Quêtes", icon: <IconScroll /> },
  { id: "achievements", label: "Succès", icon: <IconTrophy /> },
  { id: "jobs", label: "Métiers", icon: <IconHammer /> },
  { id: "guild", label: "Guilde", icon: <IconGuild /> },
];

// Écran affiché, mémorisé entre deux lancements : on revient exactement où on était.
type Ui = {
  tab: Tab;
  /** Guide ouvert dans l'onglet "En cours". */
  guide: string | null;
  /** Vue d'ensemble ouverte par-dessus l'onglet courant. */
  overview: RouteTarget | null;
  /** Vues d'ensemble ouvertes avant celle affichée (bouton retour). */
  ovBack?: RouteTarget[];
  /** Suivi des âmes du Dofus Ocre ouvert (onglet Dofus). */
  ocre?: boolean;
  /** Écran multi-compte (équipe, raccourcis, comparaison). */
  multi?: boolean;
  /** Fiches de quêtes ouvertes (la dernière est affichée). */
  quests?: number[];
  /** Mode mini : petite fenêtre dans un coin de l'écran. */
  mini?: boolean;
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
  // Revient en haut de la page quand on change d'écran.
  const contentRef = useRef<HTMLElement>(null);
  // Position de défilement des vues d'ensemble quittées, pour y revenir au même endroit.
  const ovScroll = useRef<number[]>([]);
  const restoreScroll = useRef<number | null>(null);
  const qScroll = useRef<number[]>([]);
  useEffect(() => {
    const y = restoreScroll.current ?? 0;
    restoreScroll.current = null;
    contentRef.current?.scrollTo(0, 0);
    if (y) requestAnimationFrame(() => contentRef.current?.scrollTo(0, y));
  }, [ui.tab, ui.guide, ui.overview, ui.ocre, ui.quests?.length]);
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());

  useEffect(() => {
    void applyHotkeys();
    loadData().then((d) => {
      setData(d);
      guildStore.start(d);
    });
  }, []);

  // Mode mini : on applique la taille et la position de la fenêtre au démarrage et à chaque bascule.
  const mode: "normal" | "mini" = ui.mini ? "mini" : "normal";
  useEffect(() => {
    document.documentElement.classList.toggle("is-mini", !!ui.mini);
  }, [ui.mini]);
  // Mode courant lu au moment de mémoriser (sinon la taille du mode mini était enregistrée comme celle du grand mode).
  const modeRef = useRef<"normal" | "mini">(mode);
  modeRef.current = mode;
  useEffect(() => {
    applyWindowMode(mode).catch(() => {});
    // Garde la position de la fenêtre à jour (si on la déplace) et à la fermeture.
    const t = setInterval(() => rememberWindow(modeRef.current), 5000);
    const save = () => rememberWindow(modeRef.current);
    window.addEventListener("beforeunload", save);
    return () => {
      clearInterval(t);
      window.removeEventListener("beforeunload", save);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggleMini = async () => {
    const next = ui.mini ? "normal" : "mini";
    modeRef.current = next; // plus de mémorisation sous l'ancien mode pendant la bascule
    await applyWindowMode(next, mode).catch(() => {});
    setUi({ ...ui, mini: !ui.mini, overview: null, tab: ui.mini ? ui.tab : "current" });
  };
  useEffect(() => {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(ui));
    } catch {
      /* stockage indisponible */
    }
  }, [ui]);

  const openGuide = (id: string) => setUi({ ...ui, tab: "current", guide: id, overview: null, quests: [] });
  const follow = (t: RouteTarget) => {
    const id = routeId(t);
    progressStore.addActive(id, t);
    openGuide(id);
  };
  const showOverview = (t: RouteTarget) => {
    // On retiendra où on était dans la liste (succès, Dofus…) pour y revenir au même endroit.
    ovScroll.current = [contentRef.current?.scrollTop ?? 0];
    setUi({ ...ui, overview: t, ovBack: [] });
  };
  const activeCount = profile.active.length;
  const guideExists = ui.guide && profile.active.some((a) => a.id === ui.guide);

  let content: React.ReactNode;
  const questStack = ui.quests ?? [];
  const openQuest = (id: number) => {
    qScroll.current = [...qScroll.current.slice(0, questStack.length), contentRef.current?.scrollTop ?? 0];
    setUi({ ...ui, quests: [...questStack, id] });
  };
  if (!data) {
    content = <div className="loading"><div className="spinner" />chargement des données du jeu…</div>;
  } else if (questStack.length) {
    content = (
      <QuestDetail
        data={data}
        questId={questStack[questStack.length - 1]}
        onBack={() => {
          restoreScroll.current = qScroll.current[questStack.length - 1] ?? null;
          qScroll.current = qScroll.current.slice(0, questStack.length - 1);
          setUi({ ...ui, quests: questStack.slice(0, -1) });
        }}
        openQuest={openQuest}
        follow={follow}
      />
    );
  } else if (ui.overview) {
    content = (
      <OverviewView data={data} target={ui.overview}
        onBack={() => {
          // Revient à la vue d'ensemble précédente (ex. : Dorigami après « Mais où sont les Dofus ? »).
          const back = ui.ovBack ?? [];
          restoreScroll.current = ovScroll.current.pop() ?? null;
          setUi({ ...ui, overview: back[back.length - 1] ?? null, ovBack: back.slice(0, -1) });
        }}
        onFollow={openGuide}
        openQuest={openQuest} openTarget={(t) => {
          ovScroll.current = [...ovScroll.current.slice(0, (ui.ovBack ?? []).length + 1), contentRef.current?.scrollTop ?? 0];
          setUi({ ...ui, overview: t, ovBack: [...(ui.ovBack ?? []), ui.overview!] });
        }} />
    );
  } else if (ui.multi) {
    content = <MultiView data={data} onBack={() => setUi({ ...ui, multi: false })} overview={(t) => setUi({ ...ui, overview: t, ovBack: [] })} />;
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
  } else if (ui.tab === "dofus" && ui.ocre) {
    content = <OcreView data={data} onBack={() => setUi({ ...ui, ocre: false })} openQuest={openQuest} follow={follow} />;
  } else if (ui.tab === "dofus") {
    content = <DofusTab data={data} overview={showOverview} openOcre={() => setUi({ ...ui, ocre: true })} />;
  } else if (ui.tab === "quests") {
    content = <QuestsTab data={data} openQuest={openQuest} />;
  } else if (ui.tab === "achievements") {
    content = <AchievementsTab data={data} overview={showOverview} />;
  } else if (ui.tab === "guild") {
    content = <GuildTab data={data} />;
  } else {
    content = <JobsTab />;
  }

  const goTab = (id: Tab) =>
    setUi({ ...ui, tab: id, guide: id === "current" && ui.tab === "current" ? null : ui.guide, overview: null, ovBack: [], ocre: false, multi: false, quests: [] });
  const openMulti = () => setUi({ ...ui, multi: true, overview: null, ovBack: [], quests: [] });
  const onTab = ui.tab;
  const tabOn = (id: Tab) => onTab === id && !ui.overview && !ui.multi && !questStack.length;

  if (ui.mini) {
    // Mode mini : tout le menu en petit. « En cours » garde l'affichage guide compact.
    const tabs = (
      <nav className="mini-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tabOn(t.id)} className={tabOn(t.id) ? "on" : ""} title={t.label}
            onClick={() => (t.id === "current" ? setUi({ ...ui, tab: "current", overview: null, ovBack: [], ocre: false, multi: false, quests: [] }) : goTab(t.id))}>
            {t.icon}
            {t.id === "current" && activeCount > 0 && <span className="count">{activeCount}</span>}
          </button>
        ))}
      </nav>
    );
    if (!data) return <div className="mini"><div className="mini-empty">chargement…</div></div>;
    if (tabOn("current")) {
      return <><MiniView data={data} guideId={ui.guide} setGuide={(id) => setUi({ ...ui, guide: id })} onExpand={toggleMini} tabs={tabs} /><MultiToast /></>;
    }
    return (
      <div className="mini mini-full">
        <div className="mini-head">
          <div className="mini-target" data-tauri-drag-region title="Glisser pour déplacer">
            <span>&gt;_ TDMD · {ui.multi ? "Multi-compte" : TABS.find((t) => t.id === ui.tab)?.label}</span>
          </div>
          <button className="mini-icon" onClick={toggleMini} title="Agrandir" aria-label="Agrandir"><IconExpand size={14} /></button>
        </div>
        {tabs}
        <MiniProfiles />
        <main className="content mini-content" ref={contentRef}>
          <ErrorBoundary onReset={() => setUi({ ...ui, tab: "current", guide: null, overview: null, quests: [] })}>{content}</ErrorBoundary>
        </main>
        <MultiToast />
      </div>
    );
  }

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo"><img src="./dofus/26066.png" alt="" /></span>
          <span>TDMD<span className="cursor">_</span></span>
        </div>
        <div className="top-right">
          <ProfileMenu onMulti={openMulti} />
          <button className="mini-icon" onClick={toggleMini} title="Mode mini (coin d'écran)" aria-label="Mode mini"><IconMinimize size={14} /></button>
        </div>
      </header>
      <UpdateBanner />

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tabOn(t.id)}
            className={tabOn(t.id) ? "on" : ""}
            onClick={() => goTab(t.id)}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.id === "current" && activeCount > 0 && <span className="count">{activeCount}</span>}
          </button>
        ))}
      </nav>
      <ProfileStrip onSettings={openMulti} />

      <main className="content" ref={contentRef}>
        <ErrorBoundary onReset={() => setUi({ tab: "current", guide: null, overview: null, quests: [] })}>{content}</ErrorBoundary>
      </main>
      <MultiToast />
      <VersionBar />
    </div>
  );
}
