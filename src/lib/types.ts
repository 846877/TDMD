// ---- Données du jeu (produites par scripts/sync-data.mjs) ----

export type Position = { x: number; y: number; zone?: string };

export type Objective = {
  /** Type DofusDB : 1 aller voir, 3 ramener, 6 vaincre, 9 retourner voir… */
  type: number;
  text: string;
  pos?: Position;
};

export type QuestStep = {
  name: string;
  description: string;
  level: number;
  objectives: Objective[];
};

export type Quest = {
  id: number;
  name: string;
  category: number;
  level: number;
  levelMax: number;
  repeatType: number;
  dungeon: boolean;
  event: boolean;
  needQuests: number[];
  needAchievements: number[];
  start?: { npc?: string; pos?: Position };
  steps: QuestStep[];
};

export type QuestCategory = { name: string; order: number };

// ---- Guide : ce qu'affiche le lecteur, une étape à la fois ----

export type GuideStep = {
  text: string;
  /** Titre de l'étape de quête à laquelle appartient cette ligne. */
  title?: string;
  /** Description de l'étape de quête. */
  detail?: string;
  pos?: Position;
};

export type Guide = {
  /** Identifiant stable, ex. "quest:18". Sert de clé de progression (et plus tard de synchro guilde). */
  id: string;
  title: string;
  subtitle?: string;
  steps: GuideStep[];
};
