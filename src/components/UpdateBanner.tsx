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

async function install(upd: Upd) {
  let total = 0, got = 0;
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
  useEffect(() => { checkForUpdate(false); }, []);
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
