// État de connexion à la guilde, partagé par toute l'appli.
import type { Session } from "@supabase/supabase-js";
import { frError, guildConfigured, myMember, pushCharacter, sb, type Member } from "./guild";
import type { AllData } from "./guides";
import { progressStore } from "./progress";
import { cloudSave } from "./cloudSave";

export type GuildState = {
  status: "off" | "loading" | "out" | "in";
  session: Session | null;
  me: Member | null;
  syncing: boolean;
  lastSync: string | null;
  error: string | null;
};

const SYNC_KEY = "tdmd:guild-last-sync";
let state: GuildState = {
  status: guildConfigured ? "loading" : "off",
  session: null,
  me: null,
  syncing: false,
  lastSync: localStorage.getItem(SYNC_KEY),
  error: null,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<GuildState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

let data: AllData | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let started = false;

async function loadMe(session: Session | null) {
  // Sauvegarde en ligne : dès qu'on est connecté (même en attente de validation).
  cloudSave.onSession(session);
  if (!session) return set({ status: "out", session: null, me: null });
  try {
    const me = await myMember(session.user.id);
    set({ status: "in", session, me, error: null });
    if (me && (me.role === "member" || me.role === "admin")) guildStore.syncSoon(0);
  } catch (e) {
    set({ status: "in", session, me: null, error: frError(e) });
  }
}

export const guildStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => state,

  /** Démarre la session (au lancement) et la synchro automatique de la progression. */
  start(d: AllData) {
    data = d;
    if (started || !guildConfigured) return;
    started = true;
    sb().auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT") void loadMe(session);
      else if (session) set({ session });
    });
    // Chaque changement de progression (ou de personnage) est envoyé au classement quelques secondes après.
    progressStore.subscribe(() => guildStore.syncSoon());
    // En attente de validation : on revérifie régulièrement. Dès que l'admin valide, le perso part au classement
    // sans avoir à relancer l'appli.
    const recheck = () => {
      const r = state.me?.role;
      if (state.session && (!state.me || r === "pending")) void loadMe(state.session);
    };
    setInterval(recheck, 20000);
    window.addEventListener("focus", recheck);
  },

  refresh: () => loadMe(state.session),

  syncSoon(delay = 4000) {
    const r = state.me?.role;
    if (!data || !state.session || (r !== "member" && r !== "admin")) return;
    clearTimeout(timer);
    timer = setTimeout(() => void guildStore.syncNow(), delay);
  },

  async syncNow() {
    if (!data || !state.session) return;
    set({ syncing: true });
    try {
      await pushCharacter(state.session.user.id, progressStore.profile(), data);
      // Mode équipe : les autres persos de l'équipe avancent aussi, on les envoie avec.
      for (const p of progressStore.teamMembers().slice(1)) await pushCharacter(state.session.user.id, p, data);
      const at = new Date().toISOString();
      localStorage.setItem(SYNC_KEY, at);
      set({ syncing: false, lastSync: at, error: null });
    } catch (e) {
      set({ syncing: false, error: frError(e) });
    }
  },
};
