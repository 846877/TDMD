import { useEffect, useSyncExternalStore } from "react";

type Upd = { version: string; downloadAndInstall: (cb?: (e: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void) => Promise<void> };
type State =
  | { s: "idle" } | { s: "checking"; manual: boolean } | { s: "uptodate" } | { s: "available"; upd: Upd }
  | { s: "dl"; upd: Upd; pct: number } | { s: "err"; msg: string; upd?: Upd };

const isTauri = () => "__TAURI_INTERNALS__" in window;
let state: State = { s: "idle" };
let version = "";
const subs = new Set<() => void>();
const set = (s: State) => { state = s; subs.forEach((f) => f()); };
// Les messages « Tu es à jour » / erreur s'effacent après quelques secondes.
const clearLater = () => setTimeout(() => { if (state.s === "uptodate" || (state.s === "err" && !state.upd)) set({ s: "idle" }); }, 5000);
const useUpd = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);

/** Cherche une nouvelle version de TDMD sur GitHub. */
export async function checkForUpdate(manual = false) {
  if (!isTauri()) { if (manual) { set({ s: "err", msg: "Disponible seulement dans l'app installée." }); clearLater(); } return; }
  set({ s: "checking", manual });
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const u = await check();
    set(u ? { s: "available", upd: u as unknown as Upd } : manual ? { s: "uptodate" } : { s: "idle" });
    clearLater();
  } catch (e) {
    set(manual ? { s: "err", msg: "Impossible de vérifier (pas de connexion ?)." } : { s: "idle" });
    clearLater();
    console.warn("TDMD maj :", e);
  }
}

// Mise à jour lancée mais toujours l'ancienne version au redémarrage : l'installeur a été bloqué par Windows
// (le plus souvent Smart App Control, qui refuse les programmes non signés).
const ATTEMPT = "tdmd:update:attempt";
const newer = (a: string, b: string) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};
let blocked: string | null = null;
function checkBlocked(current: string) {
  try {
    const at = JSON.parse(localStorage.getItem(ATTEMPT) ?? "null") as { v: string; t: number } | null;
    if (!at) return;
    if (newer(at.v, current) && Date.now() - at.t < 7 * 86400e3) blocked = at.v;
    else localStorage.removeItem(ATTEMPT);
  } catch { /* rien */ }
}

async function install(upd: Upd) {
  let total = 0, got = 0;
  try { localStorage.setItem(ATTEMPT, JSON.stringify({ v: upd.version, t: Date.now() })); } catch { /* rien */ }
  set({ s: "dl", upd, pct: 0 });
  try {
    await upd.downloadAndInstall((e) => {
      if (e.event === "Started") total = e.data?.contentLength ?? 0;
      else if (e.event === "Progress") { got += e.data?.chunkLength ?? 0; if (total) set({ s: "dl", upd, pct: Math.round((got / total) * 100) }); }
    });
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch { set({ s: "err", msg: "La mise à jour a échoué.", upd }); }
}

/** Bannière en haut : visible seulement quand une nouvelle version est disponible ou en cours d'installation. */
export function UpdateBanner() {
  const st = useUpd();
  useEffect(() => {
    checkForUpdate(false);
    if (!isTauri()) return;
    import("@tauri-apps/api/app").then(({ getVersion }) => getVersion()).then((v) => { checkBlocked(v); set({ ...state }); }).catch(() => {});
  }, []);
  if (blocked && (st.s === "available" || st.s === "idle" || st.s === "uptodate")) {
    return (
      <div className="update-banner blocked">
        <span>
          La mise à jour {blocked} n'a pas pu s'installer : Windows l'a sans doute bloquée (« Smart App Control »).
          Pour la débloquer : Sécurité Windows › Contrôle des applications et du navigateur › Paramètres de Smart App Control › Désactivé, puis « Mettre à jour ».
          Ou installe-la à la main depuis la page des versions.
        </span>
        <span className="ub-actions">
          {st.s === "available" && <button className="small ok" onClick={() => { blocked = null; void install(st.upd); }}>Réessayer</button>}
          <button className="small" onClick={() => { void import("@tauri-apps/plugin-opener").then(({ openUrl }) => openUrl("https://github.com/846877/TDMD/releases/latest")).catch(() => {}); }}>Page des versions</button>
          <button className="small" onClick={() => { blocked = null; try { localStorage.removeItem(ATTEMPT); } catch { /* rien */ } set({ ...state }); }}>OK</button>
        </span>
      </div>
    );
  }
  if (st.s !== "available" && st.s !== "dl" && !(st.s === "err" && st.upd)) return null;
  const upd = st.upd!;
  return (
    <div className="update-banner">
      <span>{st.s === "err" ? st.msg : st.s === "dl" ? `Téléchargement… ${st.pct}%` : `Nouvelle version ${upd.version} disponible`}</span>
      {st.s !== "dl" && <button className="small ok" onClick={() => install(upd)}>{st.s === "err" ? "Réessayer" : "Mettre à jour"}</button>}
    </div>
  );
}

/** Pied de page : numéro de version + bouton « Vérifier les mises à jour ». */
export function VersionBar() {
  const st = useUpd();
  useEffect(() => {
    if (!isTauri()) return;
    import("@tauri-apps/api/app").then(({ getVersion }) => getVersion()).then((v) => { version = v; set({ ...state }); }).catch(() => {});
  }, []);
  const msg = st.s === "checking" && st.manual ? "Vérification…" : st.s === "uptodate" ? "✓ Tu es à jour" : st.s === "err" && !st.upd ? st.msg : null;
  return (
    <div className="version-bar">
      <span>TDMD {version ? `v${version}` : ""}</span>
      {msg ? <span className="msg">{msg}</span> : (
        <button className="link-btn" disabled={st.s === "checking" || st.s === "dl"} onClick={() => checkForUpdate(true)}>Vérifier les mises à jour</button>
      )}
    </div>
  );
}
