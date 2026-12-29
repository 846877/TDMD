// Sauvegarde en ligne de la progression : on retrouve tous ses persos sur un autre PC en se connectant
// avec le même compte (onglet Guilde). Une seule sauvegarde par compte, lisible par son seul propriétaire.

import type { Session } from "@supabase/supabase-js";
import { sb } from "./guild";
import { progressStore, type Snapshot } from "./progress";

export type CloudState = {
  status: "off" | "syncing" | "ok" | "no-table" | "error";
  lastAt: string | null;
  error: string | null;
};

let state: CloudState = { status: "off", lastAt: null, error: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<CloudState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

let uid: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let applying = false;
let started = false;
let lastPull = 0;

const linkedKey = () => `tdmd:save:linked:${uid}`;
const DIRTY = "tdmd:save:dirty";
const isMissingTable = (e: { code?: string; message?: string }) =>
  e.code === "42P01" || e.code === "PGRST205" || /saves/.test(e.message ?? "") && /exist|schema cache/i.test(e.message ?? "");

async function push() {
  if (!uid || state.status === "no-table") return;
  set({ status: "syncing" });
  const at = new Date().toISOString();
  const { error } = await sb().from("saves").upsert({ owner: uid, data: progressStore.snapshot(), updated_at: at });
  if (error) {
    return set(isMissingTable(error) ? { status: "no-table", error: null } : { status: "error", error: error.message });
  }
  localStorage.setItem(linkedKey(), at);
  localStorage.removeItem(DIRTY);
  set({ status: "ok", lastAt: at, error: null });
}

/** Récupère la sauvegarde en ligne et la fusionne avec celle du PC si besoin. */
async function pull() {
  if (!uid) return;
  lastPull = Date.now();
  set({ status: "syncing" });
  const { data, error } = await sb().from("saves").select("data, updated_at").eq("owner", uid).maybeSingle();
  if (error) {
    return set(isMissingTable(error) ? { status: "no-table", error: null } : { status: "error", error: error.message });
  }
  if (!data) return push(); // première sauvegarde de ce compte
  const linked = localStorage.getItem(linkedKey());
  const dirty = localStorage.getItem(DIRTY) === "1";
  const remoteNewer = !linked || new Date(data.updated_at) > new Date(linked);
  if (remoteNewer) {
    applying = true;
    try {
      // Premier lien de ce PC avec le compte, ou changements des deux côtés : on fusionne (rien n'est perdu).
      // Sinon l'autre PC a simplement avancé : on reprend sa sauvegarde.
      // Toujours une fusion : un remplacement changerait les identifiants des persos de ce PC
      // (et leurs raccourcis multi-compte).
      progressStore.applySnapshot(data.data as Snapshot, "merge");
    } catch (e) {
      applying = false;
      return set({ status: "error", error: String(e) });
    }
    applying = false;
    localStorage.setItem(linkedKey(), data.updated_at);
    // On renvoie le résultat de la fusion pour que l'autre PC reçoive aussi ce que ce PC avait.
    return push();
  }
  if (dirty) return push();
  set({ status: "ok", lastAt: linked, error: null });
}

export const cloudSave = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => state,

  /** Appelé à chaque connexion / déconnexion du compte. */
  onSession(session: Session | null) {
    const next = session?.user.id ?? null;
    if (next === uid) return;
    uid = next;
    clearTimeout(timer);
    if (!uid) return set({ status: "off", lastAt: null, error: null });
    if (!started) {
      started = true;
      // Chaque changement est envoyé quelques secondes après (regroupés).
      progressStore.subscribe(() => {
        if (applying || !uid) return;
        localStorage.setItem(DIRTY, "1");
        clearTimeout(timer);
        timer = setTimeout(() => void push(), 8000);
      });
      // En revenant sur l'appli, on regarde si l'autre PC a avancé (au plus une fois par minute).
      window.addEventListener("focus", () => {
        if (uid && Date.now() - lastPull > 60_000) void pull();
      });
    }
    void pull();
  },
  syncNow: () => (uid ? pull() : Promise.resolve()),
};
