import { deleteCharacter } from "../lib/guild";
import { guildStore } from "../lib/guildStore";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { progressStore } from "../lib/progress";
import { BreedPicker } from "./BreedPicker";
import { IconCheck, IconX } from "./Icons";

/** Menu des personnages : renommer, en ajouter, changer de personnage. */
export function ProfileMenu({ onMulti }: { onMulti?: () => void }) {
  const profile = useSyncExternalStore(progressStore.subscribe, () => progressStore.profile());
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(profile.name);
  const [newName, setNewName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setName(profile.name), [profile.id, profile.name]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const exportSave = () => {
    const blob = new Blob([JSON.stringify(progressStore.snapshot())], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `TDMD-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setSaveMsg({ ok: true, text: "Fichier enregistré (dossier Téléchargements). Importe-le sur l'autre PC." });
  };
  const importSave = async (f: File) => {
    try {
      const snap = JSON.parse(await f.text());
      if (snap?.app !== "TDMD") throw new Error("ce n'est pas une sauvegarde TDMD");
      // Fusion : rien n'est perdu, une quête faite d'un côté ou de l'autre reste faite.
      progressStore.applySnapshot(snap, "merge");
      setSaveMsg({ ok: true, text: `Sauvegarde importée : ${Object.keys(snap.profiles).length} perso(s).` });
    } catch (e) {
      setSaveMsg({ ok: false, text: `Import impossible : ${e instanceof Error ? e.message : String(e)}` });
    }
  };
  const profiles = progressStore.profiles();
  const count = (id: string) =>
    Object.entries(profiles.find((p) => p.id === id)?.progress ?? {}).filter(([k, v]) => k.startsWith("quest:") && v.done).length;

  return (
    <div className="profile-wrap" ref={ref}>
      <button className="profile" onClick={() => setOpen(!open)} aria-expanded={open} title="Changer ou renommer le personnage">
        {profile.name} ▾
      </button>
      {open && (
        <div className="profile-menu">
          <span className="label">Nom du personnage</span>
          <form className="pm-row" onSubmit={(e) => { e.preventDefault(); progressStore.renameProfile(name); }}>
            <input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            <button type="submit" className="mini-icon" aria-label="Enregistrer le nom"><IconCheck size={14} /></button>
          </form>

          <span className="label">Classe</span>
          <BreedPicker id="profile-breed" />

          <span className="label">Mes personnages</span>
          <div className="pm-list">
            {profiles.map((p) => (
              <div key={p.id} className={`pm-item ${p.id === profile.id ? "on" : ""}`}>
                <button className="pm-pick" onClick={() => { progressStore.switchProfile(p.id); setOpen(false); }}>
                  <span>{p.name}</span>
                  <small>{count(p.id)} quêtes</small>
                </button>
                {profiles.length > 1 && (
                  confirmDelete === p.id ? (
                    <button className="pm-del sure" onClick={() => { progressStore.deleteProfile(p.id); setConfirmDelete(null); if (guildStore.get().status === "in") deleteCharacter(p.id).catch(() => {}); }}>Supprimer ?</button>
                  ) : (
                    <button className="mini-icon" aria-label={`Supprimer ${p.name}`} onClick={() => setConfirmDelete(p.id)}><IconX size={12} /></button>
                  )
                )}
              </div>
            ))}
          </div>

          <form className="pm-row" onSubmit={(e) => { e.preventDefault(); progressStore.addProfile(newName); setNewName(""); setOpen(false); }}>
            <input id="profile-new" placeholder="Nouveau personnage…" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} />
            <button type="submit" className="mini-icon" aria-label="Ajouter le personnage">+</button>
          </form>
          <small className="muted">Chaque personnage a sa propre progression.</small>
          {onMulti && <button className="ghost own-it" onClick={() => { setOpen(false); onMulti(); }}>⚙ Multi-compte : équipe, raccourcis, comparaison</button>}
          <span className="label">Sauvegarde (changer de PC)</span>
          <div className="pm-row pm-save">
            <button className="ghost" onClick={exportSave} title="Enregistre un fichier avec tous tes persos et leur progression">Exporter</button>
            <label className="ghost pm-import" title="Charge un fichier exporté depuis un autre PC">
              Importer
              <input type="file" accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importSave(f); }} />
            </label>
          </div>
          {saveMsg && <small className={saveMsg.ok ? "pm-ok" : "pm-ko"}>{saveMsg.text}</small>}
          <small className="muted">Le plus simple : connecte-toi dans l'onglet Guilde, ta progression suit ton compte sur tous tes PC.</small>
        </div>
      )}
    </div>
  );
}
