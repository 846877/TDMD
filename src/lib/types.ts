// ---- Données du jeu (produites par scripts/sync-data.mjs) ----

/** w : monde à part (temple, dimension, instance…) où /travel ne mène pas. */
export type Position = { x: number; y: number; zone?: string; w?: number };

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
  /** Prérequis « l'une ou l'autre » ; breed = classe du personnage quand le choix en dépend. */
  needOneOf?: { q: number; breed?: number }[][];
  needAchievements: number[];
  rewards: RewardItem[];
  start?: { npc?: string; pos?: Position };
  steps: QuestStep[];
  /** Astuces par action : 0 = lancer la quête, puis un par objectif dans l'ordre. */
  hints?: Record<string, string>;
  /** Quêtes à faire pendant un objectif (clé = numéro d'action), intégrées étape par étape. */
  subs?: Record<string, number[]>;
  /** Actions dont l'objectif reste à valider après les sous-quêtes. */
  subsKeep?: string[];
  /** Sous-quête faite seulement en partie à cet objectif : clé → id → nombre d'actions à faire. */
  subsUpto?: Record<string, Record<number, number>>;
};

export type QuestCategory = { name: string; order: number };

export type RewardItem = { id: number; name: string; qty: number; type?: number };

export type Achievement = {
  id: number;
  name: string;
  description: string;
  category: number;
  level: number;
  points: number;
  /** Chaque objectif est une quête à finir, un sous-succès, ou autre chose (nom seul). */
  objectives: { name: string; quest?: number; achievement?: number }[];
  rewards: RewardItem[];
};

export type AchievementCategory = { name: string; parent: number; order: number };

export type Dofus = {
  id: number;
  name: string;
  level: number;
  fromQuests: number[];
  fromAchievements: number[];
};

export type Zaap = { x: number; y: number; world: number; zone?: string };

// ---- Guide : ce qu'affiche le lecteur, une étape à la fois ----

export type GuideStep = {
  text: string;
  /** Plusieurs actions au même endroit (sinon seulement `text`). */
  lines?: string[];
  /** Titre de l'étape de quête à laquelle appartient cette ligne. */
  title?: string;
  /** Description de l'étape de quête. */
  detail?: string;
  /** Objectif tel que le jeu l'écrit, quand la consigne vient d'une astuce (src/data/hints.json). */
  goal?: string;
  pos?: Position;
  /** Quête concernée (dans un parcours qui mélange plusieurs quêtes). */
  questId?: number;
  /** Nombre d'actions de la quête validées en passant cette étape. */
  advance?: number;
  /** Quêtes « parentes » qui avancent aussi d'une action quand on valide cette étape. */
  alsoQuests?: number[];
  /** Objectif de succès (hors quête) validé en passant cette étape. */
  extraKey?: string;
};

export type Guide = {
  /** Identifiant stable, ex. "quest:18". Sert de clé de progression (et plus tard de synchro guilde). */
  id: string;
  title: string;
  subtitle?: string;
  steps: GuideStep[];
};
