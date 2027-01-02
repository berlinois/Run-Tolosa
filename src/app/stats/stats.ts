import type { CoverageContext } from '../streets/coverage.store';
import { districtStats } from '../streets/district-stats';
import { changesBetween, rawUntil, streetShare, totalsOf, type Totals } from '../streets/street-counts';
import { computeStreetCoverage, type StreetCoverage } from '../streets/street-coverage';
import type { StreetIndex } from '../streets/street-index';
import type { Walk } from '../tracking/model';

/**
 * Stats du coin en haut à gauche et du bloc Toulouse (14/12/2026). Tout compte passe par
 * les fonctions racines de streets/street-counts.ts.
 */

export interface StreetGains {
  /** Rues devenues dorées (de rien ou de rose). */
  gold: number;
  /** Rues passées de rien à rose. */
  pink: number;
}

/** Rues gagnées entre deux états de la couverture (changesBetween, la racine commune). */
function gainsBetween(before: Map<number, StreetCoverage>, after: Map<number, StreetCoverage>, index: StreetIndex): StreetGains {
  const { streets } = changesBetween(before, after, index);
  return { gold: streets.ng + streets.pg, pink: streets.np };
}

export const DAY_MS = 86_400_000;
const WEEKDAY = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

export interface WeekDay {
  /** Minuit (heure locale) du jour. */
  start: number;
  letter: string;
  km: number;
  today: boolean;
}

export interface WeekSummary {
  /** Les 7 derniers jours, aujourd'hui compris, du plus ancien au plus récent. */
  days: WeekDay[];
  walks: number;
  km: number;
  gains: StreetGains;
  /** Les 7 jours d'avant, pour comparer. */
  prev: { walks: number; km: number; gains: StreetGains };
}

function midnight(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Début (minuit) du jour situé `n` jours avant celui de `t` (heure locale, changements d'heure compris). */
function dayStart(t: number, n: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d.getTime();
}

/**
 * Les 7 derniers jours glissants (aujourd'hui et les 6 jours d'avant) : km par jour, marches,
 * rues gagnées (couverture d'avant la période contre celle d'aujourd'hui), et les 7 jours d'avant.
 * `walks` : marches finies, sans les faux départs.
 */
export function weekSummary(ctx: CoverageContext, walks: readonly Walk[], now: number): WeekSummary {
  const today = midnight(now);
  const from = dayStart(now, 6), prevFrom = dayStart(now, 13);
  const days: WeekDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const start = dayStart(now, i);
    days.push({ start, letter: WEEKDAY[new Date(start).getDay()], km: 0, today: start === today });
  }
  let n = 0, km = 0, prevN = 0, prevKm = 0;
  for (const w of walks) {
    if (w.startedAt >= from) {
      n++;
      km += w.distanceM / 1000;
      const day = [...days].reverse().find((d) => w.startedAt >= d.start);
      if (day) day.km += w.distanceM / 1000;
    } else if (w.startedAt >= prevFrom) {
      prevN++;
      prevKm += w.distanceM / 1000;
    }
  }
  const atFrom = computeStreetCoverage(rawUntil(ctx.raw, from), ctx.index, ctx.streets);
  const atPrev = computeStreetCoverage(rawUntil(ctx.raw, prevFrom), ctx.index, ctx.streets);
  return {
    days, walks: n, km,
    gains: gainsBetween(atFrom, ctx.byStreet, ctx.index),
    prev: { walks: prevN, km: prevKm, gains: gainsBetween(atPrev, atFrom, ctx.index) },
  };
}

export interface QuartierProgress {
  name: string;
  streets: number;
  gold: number;
  pink: number;
}

/** Avancement d'un petit quartier, en rues. */
export function quartierProgress(name: string, segmentIds: readonly string[], ctx: CoverageContext): QuartierProgress {
  const s = districtStats(name, 'small', segmentIds, ctx);
  return { name, streets: s.streets, gold: s.goldStreets, pink: s.pinkStreets };
}

export interface CitySummary extends Totals {
  quartiers: number;
  quartiersStarted: number;
  /** Le quartier commencé le plus avancé (part de rues parcourues, puis nombre de rues), null si aucun. */
  best: QuartierProgress | null;
}

/** Bilan de Toulouse, en rues, pour le bloc en tête de « Mes marches ». */
export function citySummary(ctx: CoverageContext, quartiers: Record<string, readonly string[]>): CitySummary {
  const out: CitySummary = { ...totalsOf(ctx.byStreet, ctx.index), quartiers: 0, quartiersStarted: 0, best: null };
  for (const [name, ids] of Object.entries(quartiers)) {
    out.quartiers++;
    const p = quartierProgress(name, ids, ctx);
    if (p.gold + p.pink === 0) continue;
    out.quartiersStarted++;
    // À part égale, le quartier qui a le plus de rues.
    const d = out.best ? streetShare(p) - streetShare(out.best) : 1;
    if (d > 0 || (d === 0 && p.streets > out.best!.streets)) out.best = p;
  }
  return out;
}

export type Ring = readonly (readonly number[])[];

function inRing(at: readonly [number, number], ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > at[1] !== yj > at[1] && at[0] < ((xj - xi) * (at[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export interface QuartierShape {
  name: string;
  /** Contours fermés (extérieurs et trous) : un point est dedans s'il est dans un nombre impair d'entre eux. */
  rings: Ring[];
}

/** Le point est-il dans ce quartier ? (dans un nombre impair de ses contours : les trous comptent). */
export function shapeContains(shape: QuartierShape, at: readonly [number, number]): boolean {
  return shape.rings.filter((r) => inRing(at, r)).length % 2 === 1;
}

/** Quartier sous un point (null hors Toulouse). Même test que l'appartenance des tronçons (district-membership.ts). */
export function quartierAt(shapes: readonly QuartierShape[], at: readonly [number, number]): string | null {
  for (const s of shapes) {
    if (shapeContains(s, at)) return s.name;
  }
  return null;
}
