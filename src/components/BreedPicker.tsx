import { useSyncExternalStore } from "react";
import { progressStore } from "../lib/progress";
import { BREEDS } from "../lib/route";

/** Choix de la classe du personnage (pour suivre sa quête de classe, pas celles des autres). */
export function BreedPicker({ id = "breed" }: { id?: string }) {
  const breed = useSyncExternalStore(progressStore.subscribe, () => progressStore.breed());
  return (
    <select id={id} className="breed-select" value={breed ?? 0} onChange={(e) => progressStore.setBreed(Number(e.target.value))}>
      <option value={0}>Choisir ma classe…</option>
      {BREEDS.map(([b, name]) => (
        <option key={b} value={b}>{name}</option>
      ))}
    </select>
  );
}
