// Mode guilde : comptes, rôles, classement et synchronisation de la progression.
// Toutes les vérifications de droits sont faites par la base (RLS) : l'appli ne fait qu'afficher.

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { GUILD_KEY, GUILD_URL } from "./guildConfig";
import type { AllData } from "./guides";
import type { Profile } from "./progress";
import { targetProgress, type ProgressReader, type RouteTarget } from "./route";

export type Role = "pending" | "member" | "admin" | "removed";
export type Member = { id: string; pseudo: string; role: Role; created_at: string; last_seen: string; founder: boolean; guild_rank?: string | null };
export type Character = {
  id: string;
  owner: string;
  name: string;
  quests_done: number;
  dofus_done: number[];
  achievements_done: number;
  updated_at: string;
};

export const guildConfigured = !!(GUILD_URL && GUILD_KEY);

let client: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  client ??= createClient(GUILD_URL, GUILD_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "tdmd:guild-auth" },
  });
  return client;
}

/** Traduit les erreurs du serveur en messages compréhensibles. */
export function frError(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  if (/Invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
  if (/already registered|already exists/i.test(m)) return "Un compte existe déjà avec cet e-mail.";
  if (/Password should be at least/i.test(m)) return "Le mot de passe doit faire au moins 8 caractères.";
  if (/Email not confirmed/i.test(m)) return "E-mail pas encore confirmé (l'admin doit désactiver la confirmation d'e-mail dans Supabase).";
  if (/rate limit/i.test(m)) return "Trop de tentatives, réessaie dans quelques minutes.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Serveur injoignable. Vérifie ta connexion internet.";
  if (/invalid.*email|email.*invalid/i.test(m)) return "Adresse e-mail invalide.";
  return m;
}

export async function signUp(pseudo: string, email: string, password: string) {
  const p = pseudo.trim();
  if (p.length < 2 || p.length > 24) throw new Error("Le pseudo doit faire entre 2 et 24 caractères.");
  const { data: free, error: e1 } = await sb().rpc("pseudo_available", { p });
  if (e1) throw e1;
  if (!free) throw new Error("Ce pseudo est déjà pris.");
  const { data, error } = await sb().auth.signUp({ email: email.trim(), password, options: { data: { pseudo: p } } });
  if (error) throw error;
  if (!data.session) {
    // Confirmation d'e-mail activée côté Supabase : on tente de se connecter directement.
    const r = await sb().auth.signInWithPassword({ email: email.trim(), password });
    if (r.error) throw r.error;
  }
}

export async function signIn(email: string, password: string) {
  const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

export async function signOut() {
  await sb().auth.signOut();
}

export async function getSession(): Promise<Session | null> {
  const { data } = await sb().auth.getSession();
  return data.session;
}

export async function myMember(userId: string): Promise<Member | null> {
  const { data, error } = await sb().from("members").select("*").eq("id", userId).maybeSingle();
  if (error) throw error;
  sb().rpc("touch").then(() => {});
  return data as Member | null;
}

export async function listMembers(): Promise<Member[]> {
  const { data, error } = await sb().from("members").select("*").order("created_at");
  if (error) throw error;
  return data as Member[];
}

export async function listCharacters(): Promise<Character[]> {
  const { data, error } = await sb().from("characters").select("*");
  if (error) throw error;
  return data as Character[];
}

export async function setRole(target: string, role: Role) {
  const { error } = await sb().rpc("set_member_role", { target, new_role: role });
  if (error) throw error;
}

export async function deleteMember(target: string) {
  const { error } = await sb().rpc("delete_member", { target });
  if (error) throw error;
}

export async function deleteCharacter(id: string) {
  const { error } = await sb().from("characters").delete().eq("id", id);
  if (error) throw error;
}

// ---------- Résumé de progression envoyé au classement ----------

/** Cible de parcours d'un Dofus (même logique que l'onglet Dofus). */
export function dofusTarget(d: AllData["dofus"][number]): RouteTarget | null {
  const a = d.fromAchievements[0];
  const q = d.fromQuests[0];
  return a ? { kind: "achievement", id: a, title: d.name } : q ? { kind: "quest", id: q, title: d.name, withPrereqs: true } : null;
}

function readerOf(p: Profile): ProgressReader {
  const prog = p.progress;
  return {
    questDone: (id) => prog[`quest:${id}`]?.step ?? 0,
    isQuestFinished: (id) => prog[`quest:${id}`]?.done ?? false,
    isExtraDone: (key) => prog[key]?.done ?? false,
    breed: () => prog["breed"]?.step || undefined,
  };
}

export function summarize(p: Profile, data: AllData) {
  const reader = readerOf(p);
  const quests_done = Object.entries(p.progress).filter(([k, v]) => k.startsWith("quest:") && v.done).length;
  const seen = new Set<string>();
  const dofus_done: number[] = [];
  for (const d of data.dofus) {
    const t = dofusTarget(d);
    if (!t || seen.has(d.name)) continue;
    if (targetProgress(t, data, reader).pct >= 100) {
      seen.add(d.name);
      dofus_done.push(d.id);
    }
  }
  let achievements_done = 0;
  for (const a of data.achievementList) {
    if (targetProgress({ kind: "achievement", id: a.id, title: a.name }, data, reader).pct >= 100) achievements_done++;
  }
  return { quests_done, dofus_done, achievements_done };
}

export async function pushCharacter(owner: string, p: Profile, data: AllData) {
  const row = { id: p.id, owner, name: p.name.slice(0, 40) || "Personnage", ...summarize(p, data), updated_at: new Date().toISOString() };
  const { error } = await sb().from("characters").upsert(row);
  if (error) throw error;
  return row;
}

/** Score du classement : Dofus d'abord, puis succès, puis quêtes. */
export const score = (c: Pick<Character, "dofus_done" | "achievements_done" | "quests_done">) =>
  c.dofus_done.length * 1_000_000 + c.achievements_done * 1_000 + c.quests_done;

/** Admin : définit le rang en jeu d'un membre (vide pour l'effacer). */
export async function setGuildRank(target: string, rank: string) {
  const { error } = await sb().rpc("set_guild_rank", { target, new_rank: rank });
  if (error) throw new Error(frError(error.message));
}
