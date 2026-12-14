/** Récapitulatif d'une marche, figé une fois calculé (recaps.json). */
export interface WalkRecap {
  walkId: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  distanceM: number;
  /** Pas (podomètre) et dénivelé (baromètre), si le téléphone les a mesurés. */
  steps?: number;
  ascentM?: number;
  descentM?: number;
  /** Version du calcul du dénivelé (voir tracking/elevation.ts) ; absent = ancien calcul faux. */
  elevationV?: number;
  /** Rues passées de rien → rose, rien → doré, rose → doré. */
  noneToPink: number;
  noneToGold: number;
  pinkToGold: number;
  /**
   * Parcs passés de rien → rose (np), rose → doré (pg), rien → doré (ng), comptés à part des rues.
   * Absent sur les récaps d'avant l'exception des parcs (02/12/2026).
   */
  parks?: ParkChanges;
  /** Petits quartiers traversés, et ceux où tu n'étais jamais passé. */
  quartiers: string[];
  newQuartiers: string[];
  /** Part des rues de Toulouse parcourues avant / après la marche (0 à 1). */
  toulouseBefore: number;
  toulouseAfter: number;
  /**
   * Règle des compteurs (recap-builder.ts, COUNT_VERSION) ; absent = ancienne règle (toutes les
   * voies, Toulouse en mètres) : ces compteurs sont recalculés à l'ouverture de Mes marches.
   */
  countV?: number;
  /** Empreinte des tronçons retirés au moment du calcul des compteurs (removedKey) ; si elle change, ils sont recalculés. */
  removedKey?: string;
  /** Trace simplifiée [lon, lat][] pour le dessin du bandeau et le recadrage. */
  trace: [number, number][];
  record: FunFact | null;
  fun: FunFact;
  /** Déjà affiché à l'écran. */
  shown: boolean;
}

export interface ParkChanges {
  np: number;
  pg: number;
  ng: number;
}

export type FunFamily = 'equivalence' | 'defi' | 'record' | 'cumul' | 'rues';

export interface FunFact {
  id: string;
  family: FunFamily;
  icon: string;
  text: string;
}
