// Format d'un guide. Un guide = une liste d'étapes à suivre dans l'ordre.
export type Position = { x: number; y: number };

export type Step = {
  /** Texte de l'étape (on peut utiliser **gras**). */
  text: string;
  /** Position sur la carte : affiche un bouton pour copier la commande /travel. */
  pos?: Position;
  /** Nom de la quête concernée, pour l'afficher en petit. */
  quest?: string;
};

export type Guide = {
  id: string;
  title: string;
  description?: string;
  /** Niveau conseillé. */
  level?: number;
  steps: Step[];
};
