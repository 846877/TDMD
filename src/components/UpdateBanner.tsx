import { useEffect, useState } from "react";

type Upd = { version: string; downloadAndInstall: (cb?: (e: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void) => Promise<void> };

/** Vérifie au démarrage s'il existe une nouvelle version de TDMD sur GitHub et propose de l'installer. */
export function UpdateBanner() {
  const [upd, setUpd] = useState<Upd | null>(null);
  const [state, setState] = useState<"idle" | "dl" | "err">("idle");
  const [pct, setPct] = useState(0);
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    import("@tauri-apps/plugin-updater").then(({ check }) => check()).then((u) => u && setUpd(u as unknown as Upd)).catch(() => {});
  }, []);
  if (!upd) return null;
  const install = async () => {
    setState("dl");
    let total = 0, got = 0;
    try {
      await upd.downloadAndInstall((e) => {
        if (e.event === "Started") total = e.data?.contentLength ?? 0;
        else if (e.event === "Progress") { got += e.data?.chunkLength ?? 0; if (total) setPct(Math.round((got / total) * 100)); }
      });
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch { setState("err"); }
  };
  return (
    <div className="update-banner">
      <span>{state === "err" ? "La mise à jour a échoué." : state === "dl" ? `Téléchargement… ${pct}%` : `Nouvelle version ${upd.version} disponible`}</span>
      {state !== "dl" && <button className="small ok" onClick={install}>{state === "err" ? "Réessayer" : "Mettre à jour"}</button>}
    </div>
  );
}
