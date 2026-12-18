import { IconHammer } from "../components/Icons";

// Onglet Métiers : prévu à l'étape 7 du cahier des charges.
export function JobsTab() {
  return (
    <div className="tab placeholder">
      <IconHammer size={40} />
      <h3>Métiers</h3>
      <p>
        Bientôt : un plan de montée de 1 à 200 pour chaque métier (quelle recette faire, combien de fois) et la
        liste totale des ressources à réunir.
      </p>
    </div>
  );
}
