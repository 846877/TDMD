import { useEffect, useState, useSyncExternalStore } from "react";
import { progressStore } from "../lib/progress";

const invoke = async (cmd: string, args?: Record<string, unknown>) => {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke(cmd, args);
  } catch {
    /* hors appli */
  }
};

/** Roue des persos (fenêtre transparente ouverte sous la souris par un raccourci). */
export function Wheel() {
  useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const [, setOpenAt] = useState(0);
  useEffect(() => {
    let off: (() => void) | undefined;
    // À chaque ouverture : on relit les persos (ajoutés ou renommés dans la fenêtre principale).
    void import("@tauri-apps/api/event").then(({ listen }) =>
      Promise.all([
        listen("tdmd-wheel-open", () => { progressStore.reload(); setOpenAt(Date.now()); }),
        // Bouton relâché : on prend la tête sous le curseur. Ailleurs, la roue se ferme
        // (sauf après un simple clic rapide : elle reste ouverte pour choisir au clic).
        listen<{ x: number; y: number; held: number }>("tdmd-wheel-release", (e) => {
          const { x, y, held } = e.payload;
          const item = document.elementFromPoint(x, y)?.closest<HTMLElement>(".wheel-item");
          if (item?.dataset.pid) void invoke("wheel_pick", { pid: item.dataset.pid });
          else if (held > 350) void invoke("wheel_close");
        }),
      ]).then((us) => (off = () => us.forEach((u) => u())))).catch(() => {
      /* hors de l'appli installée */
    });
    const esc = (e: KeyboardEvent) => e.key === "Escape" && void invoke("wheel_close");
    const blur = () => void invoke("wheel_close");
    window.addEventListener("keydown", esc);
    window.addEventListener("blur", blur);
    return () => {
      off?.();
      window.removeEventListener("keydown", esc);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const profiles = progressStore.profiles();
  const cur = progressStore.profile().id;
  const n = profiles.length;
  const R = n <= 4 ? 92 : 104;
  return (
    <div className="wheel" onMouseDown={(e) => e.target === e.currentTarget && void invoke("wheel_close")}>
      <div className="wheel-ring" />
      <button className="wheel-center" onClick={() => void invoke("wheel_close")} title="Fermer">×</button>
      {profiles.map((p, i) => {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        return (
          <button key={p.id} data-pid={p.id} className={`wheel-item ${p.id === cur ? "on" : ""}`}
            style={{ left: `calc(50% + ${Math.cos(a) * R}px)`, top: `calc(50% + ${Math.sin(a) * R}px)` }}
            onClick={() => void invoke("wheel_pick", { pid: p.id })}>
            {p.progress["breed"]?.step
              ? <b className="has-ico"><img src={`/breeds/${p.progress["breed"].step}.webp`} alt="" width={30} height={30} draggable={false} /></b>
              : <b>{p.name.slice(0, 2).toUpperCase()}</b>}
            <span>{p.name}</span>
          </button>
        );
      })}
    </div>
  );
}
