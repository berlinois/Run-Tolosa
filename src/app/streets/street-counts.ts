import type { RawCoverage, StreetCoverage } from './street-coverage';
import type { StreetIndex } from './street-index';
import type { StreetStatus } from './matcher';

/**
 * Fonctions racines des compteurs (14/12/2026) : toute l'appli compte les voies, les rues,
 * les parcs et les changements de statut par ici, et nulle part ailleurs.
 */

type StreetInfo = StreetIndex['streets'][number];

/** Voie qui compte sur la carte : colorée, touchable, suivie par le Focus (rue, chemin d'au moins 50 m, allée de parc). */
export function countsOnMap(info: StreetInfo): boolean {
  return !info.minor || !!info.park;
}

/** Voie de la ville, hors allées de parc (nommée ou non) : ses mètres comptent dans les km. */
export function isRoadWay(info: StreetInfo): boolean {
  return !info.minor && !info.park;
}

/** Une « rue » des compteurs : voie de la ville qui porte un nom. Les chemins sans nom comptent en km, pas en rues. */
export function isStreet(info: StreetInfo): boolean {
  return isRoadWay(info) && !!info.name;
}

/** Changement de statut d'une rue ou d'un parc : rien → rose, rien → doré, rose → doré. */
export type StatusChange = 'np' | 'ng' | 'pg';

export function statusChange(was: StreetStatus | null, now: StreetStatus | null): StatusChange | null {
  if (!was && now === 'pink') return 'np';
  if (!was && now === 'gold') return 'ng';
  if (was === 'pink' && now === 'gold') return 'pg';
  return null;
}

export type ChangeCounts = Record<StatusChange, number>;

export interface Changes {
  /** Rues (isStreet) qui ont changé de statut. */
  streets: ChangeCounts;
  /** Parcs qui ont changé de statut. */
  parks: ChangeCounts;
}

/** Rues et parcs qui changent de statut entre deux états de la couverture. */
export function changesBetween(before: Map<number, StreetCoverage>, after: Map<number, StreetCoverage>, index: StreetIndex): Changes {
  const out: Changes = { streets: { np: 0, ng: 0, pg: 0 }, parks: { np: 0, ng: 0, pg: 0 } };
  for (const [street, cov] of after) {
    const info = index.streets[street];
    const kind = statusChange(before.get(street)?.status ?? null, cov.status);
    if (!kind) continue;
    if (info.park) out.parks[kind]++;
    else if (isStreet(info)) out.streets[kind]++;
  }
  return out;
}

export interface Totals {
  streets: number;
  gold: number;
  pink: number;
  parks: number;
  parksDone: number;
}

/** Rues et parcs de Toulouse, et leur statut. */
export function totalsOf(byStreet: Map<number, StreetCoverage>, index: StreetIndex): Totals {
  const out: Totals = { streets: 0, gold: 0, pink: 0, parks: 0, parksDone: 0 };
  index.streets.forEach((info, i) => {
    const status = byStreet.get(i)?.status ?? null;
    if (info.park) {
      out.parks++;
      if (status) out.parksDone++;
    } else if (isStreet(info)) {
      out.streets++;
      if (status === 'gold') out.gold++;
      else if (status === 'pink') out.pink++;
    }
  });
  return out;
}

/** Part des rues parcourues (dorées + roses), de 0 à 1. */
export function streetShare(t: { streets: number; gold: number; pink: number }): number {
  return t.streets > 0 ? (t.gold + t.pink) / t.streets : 0;
}

/** Rues pas encore parcourues (ni dorées ni roses). */
export function streetsLeft(t: { streets: number; gold: number; pink: number }): number {
  return Math.max(0, t.streets - t.gold - t.pink);
}

/** Couverture brute réduite aux marches finies avant `until` (exclu). */
export function rawUntil(raw: RawCoverage, until: number): RawCoverage {
  const keep = new Set(Object.keys(raw.walkDates).filter((id) => raw.walkDates[id] < until));
  const walkDates: RawCoverage['walkDates'] = {};
  for (const id of keep) walkDates[id] = raw.walkDates[id];
  const segments: RawCoverage['segments'] = {};
  for (const [seg, walks] of Object.entries(raw.segments)) {
    const kept = Object.entries(walks).filter(([id]) => keep.has(id));
    if (kept.length) segments[seg] = Object.fromEntries(kept);
  }
  return { walkDates, segments };
}

