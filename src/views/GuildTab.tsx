import { cloudSave } from "../lib/cloudSave";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { IconCheck, IconGuild, IconRefresh, IconX } from "../components/Icons";
import { DofusImage } from "../components/TargetIcon";
import { progressStore } from "../lib/progress";
import {
  deleteCharacter,
  setGuildRank,
  deleteMember, frError, guildConfigured, listCharacters, listMembers, score, setRole, signIn, signOut, signUp,
  type Character, type Member, type Role,
} from "../lib/guild";
import { GUILD_NAME } from "../lib/guildConfig";
import { guildStore } from "../lib/guildStore";
import type { AllData } from "../lib/guides";

const ROLE_LABEL: Record<Role, string> = { pending: "en attente", member: "membre", admin: "admin", removed: "retiré" };

function ago(iso: string | null) {
  if (!iso) return "jamais";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  return `il y a ${Math.floor(s / 86400)} j`;
}

export function GuildTab({ data }: { data: AllData }) {
  const g = useSyncExternalStore(guildStore.subscribe, guildStore.get);

  if (!guildConfigured) {
    return (
      <div className="tab placeholder">
        <IconGuild size={40} />
        <h3>Guilde {GUILD_NAME}</h3>
        <p>Le serveur de la guilde n'est pas encore branché. Ça arrive dans la prochaine version.</p>
      </div>
    );
  }
  if (g.status === "loading") return <div className="loading"><div className="spinner" />connexion à la guilde…</div>;
  if (g.status === "out" || !g.session) return <AuthForm />;

  const me = g.me;
  if (!me) {
    return (
      <div className="tab guild">
        <GuildHead pseudo="?" role={null} />
        <p className="g-alert">{g.error ?? "Compte introuvable sur le serveur."}</p>
        <div className="g-actions">
          <button className="ghost" onClick={() => guildStore.refresh()}><IconRefresh size={14} /> Réessayer</button>
          <button className="ghost" onClick={() => signOut()}>Se déconnecter</button>
        </div>
      </div>
    );
  }
  if (me.role === "pending" || me.role === "removed") {
    return (
      <div className="tab guild">
        <GuildHead pseudo={me.pseudo} role={me.role} />
        <div className={`g-wait ${me.role}`}>
          <IconGuild size={34} />
          {me.role === "pending" ? (
            <>
              <strong>Demande envoyée</strong>
              <p>Ton compte <b>{me.pseudo}</b> attend la validation du chef de guilde. Une fois accepté, tu verras le classement et la progression des membres.</p>
            </>
          ) : (
            <>
              <strong>Accès retiré</strong>
              <p>Ton accès à la guilde {GUILD_NAME} a été retiré par un admin. Ta progression perso reste intacte dans l'appli.</p>
            </>
          )}
        </div>
        <CloudLine admin={false} />
        <div className="g-actions">
          <button className="ghost" onClick={() => guildStore.refresh()}><IconRefresh size={14} /> Vérifier</button>
          <button className="ghost" onClick={() => signOut()}>Se déconnecter</button>
        </div>
      </div>
    );
  }
  return <GuildHome data={data} me={me} />;
}

/** État de la sauvegarde en ligne (progression retrouvée sur un autre PC). */
function CloudLine({ admin }: { admin: boolean }) {
  const c = useSyncExternalStore(cloudSave.subscribe, cloudSave.get);
  if (c.status === "off") return null;
  const when = c.lastAt ? new Date(c.lastAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "";
  return (
    <p className={`g-cloud ${c.status}`}>
      {c.status === "syncing" && "Sauvegarde en ligne : synchronisation…"}
      {c.status === "ok" && `Sauvegarde en ligne ✓ ${when} : connecte-toi avec ce compte sur un autre PC pour y retrouver tes persos.`}
      {c.status === "no-table" && (admin
        ? "Sauvegarde en ligne pas encore activée : lance le fichier supabase/sauvegarde.sql dans Supabase (SQL Editor)."
        : "Sauvegarde en ligne pas encore activée par le chef de guilde.")}
      {c.status === "error" && `Sauvegarde en ligne : erreur (${c.error}).`}
    </p>
  );
}

function GuildHead({ pseudo, role }: { pseudo: string; role: Role | null }) {
  return (
    <div className="g-head">
      <IconGuild size={22} />
      <div>
        <strong>{GUILD_NAME}</strong>
        <small>connecté : {pseudo}{role && <span className={`role ${role}`}>{ROLE_LABEL[role]}</span>}</small>
      </div>
    </div>
  );
}

function AuthForm() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [pseudo, setPseudo] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (mode === "up") await signUp(pseudo, email, password);
      else await signIn(email, password);
    } catch (x) {
      setErr(frError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tab guild">
      <div className="g-hero">
        <IconGuild size={36} />
        <strong>Guilde {GUILD_NAME}</strong>
        <p>Classement, progression des membres et entraide. Réservé aux membres validés par le chef de guilde.</p>
        <p>Une fois connecté, ta progression est aussi sauvegardée en ligne : tu la retrouves sur tous tes PC avec le même compte.</p>
      </div>
      <div className="seg">
        <button className={mode === "in" ? "on" : ""} onClick={() => setMode("in")}>Se connecter</button>
        <button className={mode === "up" ? "on" : ""} onClick={() => setMode("up")}>Créer un compte</button>
      </div>
      <form className="g-form" onSubmit={submit}>
        {mode === "up" && (
          <label>
            <span className="label">Pseudo (visible par la guilde)</span>
            <input value={pseudo} onChange={(e) => setPseudo(e.target.value)} minLength={2} maxLength={24} required autoComplete="nickname" />
          </label>
        )}
        <label>
          <span className="label">E-mail</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>
          <span className="label">Mot de passe</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required
            autoComplete={mode === "up" ? "new-password" : "current-password"} />
        </label>
        {err && <p className="g-alert">{err}</p>}
        <button className="cta" disabled={busy}>{busy ? "…" : mode === "up" ? "Envoyer ma demande" : "Connexion"}</button>
        <small className="muted">
          {mode === "up"
            ? "Ton compte sera en attente jusqu'à ce que le chef de guilde l'accepte. L'e-mail sert seulement à te connecter : il n'est montré à personne."
            : "Pas encore de compte ? Clique sur « Créer un compte »."}
        </small>
      </form>
    </div>
  );
}

function GuildHome({ data, me }: { data: AllData; me: Member }) {
  const g = useSyncExternalStore(guildStore.subscribe, guildStore.get);
  const isAdmin = me.role === "admin";
  const [view, setView] = useState<"rank" | "admin">("rank");
  const [members, setMembers] = useState<Member[]>([]);
  const [chars, setChars] = useState<Character[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [delChar, setDelChar] = useState<string | null>(null);
  const localIds = new Set(progressStore.profiles().map((p) => p.id));
  const reload = async () => {
    setLoading(true);
    try {
      const [m, c] = await Promise.all([listMembers(), listCharacters()]);
      setMembers(m);
      setChars(c);
      setErr(null);
    } catch (e) {
      setErr(frError(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void reload();
  }, [g.lastSync]);

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const ranking = useMemo(
    () => chars.filter((c) => { const r = byId.get(c.owner)?.role; return r === "member" || r === "admin"; })
      .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name)),
    [chars, byId],
  );
  const dofusById = useMemo(() => new Map(data.dofus.map((d) => [d.id, d])), [data]);
  const pending = members.filter((m) => m.role === "pending");

  return (
    <div className="tab guild">
      <GuildHead pseudo={me.pseudo} role={me.role} />
      <div className="g-sync">
        <span>{g.syncing ? "synchronisation…" : `sync ✓ ${ago(g.lastSync)}`}</span>
        <button className="ghost small" onClick={() => { void guildStore.syncNow(); void cloudSave.syncNow(); }} disabled={g.syncing}><IconRefresh size={13} /> Synchroniser</button>
        <button className="ghost small" onClick={() => signOut()}>Déconnexion</button>
      </div>
      <CloudLine admin={isAdmin} />
      {(g.error || err) && <p className="g-alert">{g.error ?? err}</p>}

      {isAdmin && (
        <div className="seg">
          <button className={view === "rank" ? "on" : ""} onClick={() => setView("rank")}>Classement</button>
          <button className={view === "admin" ? "on" : ""} onClick={() => setView("admin")}>
            Administration{pending.length > 0 && <span className="count">{pending.length}</span>}
          </button>
        </div>
      )}

      {view === "rank" || !isAdmin ? (
        <>
          <h4 className="section">Classement <span>{ranking.length} perso{ranking.length > 1 ? "s" : ""}</span></h4>
          {loading && !ranking.length && <small className="muted">chargement…</small>}
          {!loading && !ranking.length && <small className="muted">Personne n'a encore envoyé sa progression.</small>}
          <ol className="g-rank">
            {ranking.map((c, i) => (
              <li key={c.id} className={c.owner === me.id ? "is-me" : ""}>
                <button className="g-rank-row" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
                  <span className={`pos p${i + 1}`}>{i + 1}</span>
                  <span className="who">
                    <strong>{c.name}{c.owner === me.id && !localIds.has(c.id) && <span className="role">ancien</span>}</strong>
                    <small>{byId.get(c.owner)?.pseudo}{byId.get(c.owner)?.guild_rank ? ` (${byId.get(c.owner)?.guild_rank})` : ""} · {ago(c.updated_at)}</small>
                  </span>
                  <span className="stats">
                    <b>{c.dofus_done.length}</b><small>Dofus</small>
                    <b>{c.achievements_done}</b><small>succès</small>
                    <b>{c.quests_done}</b><small>quêtes</small>
                  </span>
                </button>
                {open === c.id && (c.owner === me.id || isAdmin) && (
                  <div className="g-char-actions">
                    {c.owner === me.id && !localIds.has(c.id) && <small className="muted">Ce perso n'existe plus sur ce PC.</small>}
                    {delChar === c.id ? (
                      <>
                        <span className="warn">Retirer ce perso du classement ?</span>
                        <button className="danger small" onClick={async () => {
                          try { await deleteCharacter(c.id); setDelChar(null); setOpen(null); await reload(); }
                          catch (e) { setErr(frError((e as Error).message)); }
                        }}>Oui</button>
                        <button className="ghost small" onClick={() => setDelChar(null)}>Non</button>
                      </>
                    ) : (
                      <button className="ghost small" onClick={() => setDelChar(c.id)}>Retirer du classement</button>
                    )}
                  </div>
                )}
                {open === c.id && (
                  <div className="g-dofus">
                    {c.dofus_done.length ? (
                      c.dofus_done.map((id) => {
                        const d = dofusById.get(id);
                        return d ? <span key={id} title={d.name}><DofusImage id={d.id} name={d.name} /></span> : null;
                      })
                    ) : (
                      <small className="muted">Aucun Dofus terminé pour l'instant.</small>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <AdminPanel me={me} members={members} chars={chars} reload={reload} />
      )}
    </div>
  );
}

function AdminPanel({ me, members, chars, reload }: { me: Member; members: Member[]; chars: Character[]; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: "remove" | "delete" } | null>(null);
  const [rankEdit, setRankEdit] = useState<{ id: string; value: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const act = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    setErr(null);
    try {
      await fn();
      setConfirm(null);
      await reload();
    } catch (e) {
      setErr(frError(e));
    } finally {
      setBusy(null);
    }
  };
  const groups: { role: Role; title: string }[] = [
    { role: "pending", title: "Demandes en attente" },
    { role: "admin", title: "Admins" },
    { role: "member", title: "Membres" },
    { role: "removed", title: "Retirés" },
  ];
  const charCount = (id: string) => chars.filter((c) => c.owner === id).length;

  return (
    <div className="g-admin">
      <p className="intro">Tous les comptes de la guilde. Un joueur retiré perd immédiatement l'accès au classement et à la liste des membres, même s'il garde l'appli.</p>
      {err && <p className="g-alert">{err}</p>}
      {groups.map(({ role, title }) => {
        const list = members.filter((m) => m.role === role);
        if (!list.length) return null;
        return (
          <section key={role}>
            <h4 className={`section ${role === "pending" ? "prereq" : ""}`}>{title} <span>{list.length}</span></h4>
            {list.map((m) => {
              const self = m.id === me.id;
              const locked = self || m.founder;
              const c = confirm?.id === m.id ? confirm.action : null;
              return (
                <div key={m.id} className={`g-member ${role}`}>
                  <div className="who">
                    <strong>{m.pseudo}{m.guild_rank && <span className="role rank">{m.guild_rank}</span>}{m.founder && <span className="role admin">créateur de l'app</span>}{self && <span className="role">toi</span>}</strong>
                    <small>inscrit {ago(m.created_at)} · vu {ago(m.last_seen)} · {charCount(m.id)} perso</small>
                  </div>
                  {rankEdit?.id === m.id ? (
                    <form className="g-btns" onSubmit={(e) => { e.preventDefault(); act(m.id, () => setGuildRank(m.id, rankEdit.value)); setRankEdit(null); }}>
                      <input className="rank-input" value={rankEdit.value} maxLength={30} autoFocus placeholder="Rang en jeu"
                        onChange={(e) => setRankEdit({ id: m.id, value: e.target.value })} />
                      <button className="ok small" type="submit">OK</button>
                      <button className="ghost small" type="button" onClick={() => setRankEdit(null)}>Annuler</button>
                    </form>
                  ) : role !== "pending" && role !== "removed" && (
                    <div className="g-btns">
                      <button className="ghost small" onClick={() => setRankEdit({ id: m.id, value: m.guild_rank ?? "" })}>Rang</button>
                    </div>
                  )}
                  {!locked && !rankEdit && (
                    <div className="g-btns">
                      {c ? (
                        <>
                          <span className="warn">{c === "remove" ? "Retirer de la guilde ?" : "Supprimer le compte ?"}</span>
                          <button className="danger small" disabled={busy === m.id}
                            onClick={() => act(m.id, () => (c === "remove" ? setRole(m.id, "removed") : deleteMember(m.id)))}>Oui</button>
                          <button className="ghost small" onClick={() => setConfirm(null)}>Non</button>
                        </>
                      ) : role === "pending" ? (
                        <>
                          <button className="ok small" disabled={busy === m.id} onClick={() => act(m.id, () => setRole(m.id, "member"))}><IconCheck size={13} /> Accepter</button>
                          <button className="ghost small" onClick={() => setConfirm({ id: m.id, action: "delete" })}><IconX size={13} /> Refuser</button>
                        </>
                      ) : role === "removed" ? (
                        <>
                          <button className="ghost small" disabled={busy === m.id} onClick={() => act(m.id, () => setRole(m.id, "member"))}>Réintégrer</button>
                          <button className="ghost small" onClick={() => setConfirm({ id: m.id, action: "delete" })}>Supprimer</button>
                        </>
                      ) : (
                        <>
                          <button className="ghost small" disabled={busy === m.id}
                            onClick={() => act(m.id, () => setRole(m.id, role === "admin" ? "member" : "admin"))}>
                            {role === "admin" ? "Retirer admin" : "Nommer admin"}
                          </button>
                          <button className="danger small" onClick={() => setConfirm({ id: m.id, action: "remove" })}>Retirer</button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
