import type { FeatureCollection, LineString } from 'geojson';
import { PINK_MIN_METERS, PINK_MIN_RATIO, coveredParts, type StreetStatus } from '../streets/matcher';
import { computeStreetCoverage, type RawCoverage, type StreetCoverage } from '../streets/street-coverage';
import type { StreetIndex } from '../streets/street-index';
import { mergeLines } from '../streets/street-selection';
import type { Streets } from '../streets/streets';

type LngLat = [number, number];

/** Changement de couleur d'une rue : rien → rose, rose → doré, rien → doré. */
export type PopKind = 'np' | 'pg' | 'ng';

export interface ReplayPop {
  name: string;
  /** Changement de couleur, ou null pour une rue déjà de cette couleur, reparcourue (elle s'épaissit seulement). */
  kind: PopKind | null;
  /** Couleur finale de la rue. */
  status: StreetStatus;
  /** Tracé de la rue entière (tronçons recollés), [lon, lat]. */
  lines: LngLat[][];
  /** Moment où la rue s'allume : position le long de la trace, de 0 (départ) à 1 (arrivée). */
  at: number;
}

export interface ReplayPlan {
  walkId: string;
  trace: LngLat[];
  /** Rues colorées AVANT la marche (état de départ de l'animation). */
  before: FeatureCollection<LineString>;
  /** Rues colorées parcourues par la marche (gagnées ou reparcourues), dans l'ordre de la marche. */
  pops: ReplayPop[];
  counts: Record<PopKind, number>;
}

export interface ReplayInputs {
  streets: Streets;
  index: StreetIndex;
  raw: RawCoverage;
}

/** Tronçons des rues roses ou dorées, colorés selon le statut de leur rue. */
export function coveredLinesOf(byStreet: Map<number, StreetCoverage>, index: StreetIndex, streets: Streets): FeatureCollection<LineString> {
  const features: FeatureCollection<LineString>['features'] = [];
  for (const cov of byStreet.values()) {
    if (!cov.status) continue;
    for (const id of index.streets[cov.street].segmentIds) {
      const s = streets.byId.get(id);
      if (s) features.push({ type: 'Feature', properties: { id, status: cov.status }, geometry: { type: 'LineString', coordinates: s.coords } });
    }
  }
  return { type: 'FeatureCollection', features };
}

/** Couverture limitée aux marches retenues. */
function restrict(raw: RawCoverage, keep: (walkId: string) => boolean): RawCoverage {
  const segments: RawCoverage['segments'] = {};
  for (const [segId, walks] of Object.entries(raw.segments)) {
    const kept = Object.entries(walks).filter(([w]) => keep(w));
    if (kept.length) segments[segId] = Object.fromEntries(kept);
  }
  return { walkDates: raw.walkDates, segments };
}

const M_PER_DEG_LAT = 110_574;
/** Distance maximale entre la rue et la trace pour dire « on y est ». */
const NEAR_M = 20;
/** La rue s'allume quand on en a fait cette part (ordre de passage des morceaux parcourus). */
const DONE_SHARE = 0.8;

/**
 * Une rue déjà colorée compte comme reparcourue (et s'épaissit) si la marche y fait un
 * « passage », même règle que partout ailleurs : au moins 30 % de la rue ou au moins 300 m.
 */
export function walkedEnough(walkedM: number, lengthM: number): boolean {
  return walkedM > 0 && (walkedM / lengthM >= PINK_MIN_RATIO - 1e-9 || walkedM >= PINK_MIN_METERS);
}

/**
 * Prépare le « Revivre la marche » : état des rues avant la marche, et rues qui
 * changent de couleur grâce à elle, avec le moment de la marche où elles s'allument.
 * Avant / après se décident sur les marches antérieures (dates), pour pouvoir
 * revivre aussi une ancienne marche.
 */
export function buildReplayPlan(walkId: string, trace: LngLat[], ctx: ReplayInputs): ReplayPlan {
  const { streets, index, raw } = ctx;
  const date = raw.walkDates[walkId] ?? Infinity;
  const isBefore = (w: string) => w !== walkId && (raw.walkDates[w] ?? Infinity) < date;
  const beforeCov = computeStreetCoverage(restrict(raw, isBefore), index, streets);
  const afterCov = computeStreetCoverage(restrict(raw, (w) => w === walkId || isBefore(w)), index, streets);

  const lat0 = trace[0]?.[1] ?? 43.6;
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const xy = (p: LngLat): [number, number] => [p[0] * kx, p[1] * M_PER_DEG_LAT];
  const T = trace.map(xy);
  /** Premier moment (0 à 1) où la trace passe à moins de NEAR_M du point, ou null. */
  const firstNear = (p: LngLat): number | null => {
    const [x, y] = xy(p);
    for (let i = 0; i < T.length; i++) {
      const a = T[i], b = T[i + 1] ?? a;
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
      if (Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) <= NEAR_M) return T.length > 1 ? Math.min(1, (i + t) / (T.length - 1)) : 0;
    }
    return null;
  };

  const counts: Record<PopKind, number> = { np: 0, pg: 0, ng: 0 };
  const pops: ReplayPop[] = [];
  for (const [street, cov] of afterCov) {
    const was = beforeCov.get(street)?.status ?? null;
    if (!cov.status) continue;
    const kind: PopKind | null = !was && cov.status === 'pink' ? 'np' : !was && cov.status === 'gold' ? 'ng' : was === 'pink' && cov.status === 'gold' ? 'pg' : null;
    const info = index.streets[street];
    if (kind) counts[kind]++;
    else if (!walkedEnough(cov.perWalkM.get(walkId) ?? 0, info.lengthM)) continue; // simplement croisée
    const segs = info.segmentIds.map((id) => streets.byId.get(id)).filter((s) => !!s);
    // Moment : quand on a parcouru l'essentiel des morceaux de la rue faits pendant cette marche.
    const times: number[] = [];
    for (const s of segs) {
      const mask = raw.segments[s.id]?.[walkId]?.[1];
      if (!mask) continue;
      for (const part of coveredParts(s.coords, mask)) for (const p of part) {
        const t = firstNear(p);
        if (t !== null) times.push(t);
      }
    }
    times.sort((a, b) => a - b);
    const at = times.length ? times[Math.min(times.length - 1, Math.floor(times.length * DONE_SHARE))] : 1;
    pops.push({ name: info.name, kind, status: cov.status, lines: mergeLines(segs.map((s) => s.coords)), at });
  }
  pops.sort((a, b) => a.at - b.at);
  return { walkId, trace, before: coveredLinesOf(beforeCov, index, streets), pops, counts };
}

/** Durées de l'animation (secondes), et instant où chaque rue s'allume. */
export interface ReplayTimeline {
  /** Début du parcours de la comète (après le cadrage). */
  start: number;
  /** Durée du parcours de la comète. */
  travel: number;
  /** Instant de chaque pop, dans l'ordre de `plan.pops`. */
  popAt: number[];
  /** Fin de l'animation (le tableau final reste affiché un moment). */
  end: number;
}

export const POP_S = 0.55;
/** Épaisseur des rues gagnées une fois posées (et sur la carte après l'animation). */
export const HIGHLIGHT_SCALE = 1.4;

/** Rues gagnées par la marche, à garder en valeur sur la carte après l'animation. */
export function highlightLines(plan: ReplayPlan): FeatureCollection<LineString> {
  return {
    type: 'FeatureCollection',
    features: plan.pops.flatMap((p) =>
      p.lines.map((coordinates) => ({ type: 'Feature' as const, properties: { status: p.status }, geometry: { type: 'LineString' as const, coordinates } })),
    ),
  };
}
const MIN_GAP_S = 0.14;
const MAX_TRAVEL_S = 8;

export function replayTimeline(plan: ReplayPlan): ReplayTimeline {
  const n = plan.pops.filter((p) => p.kind).length;
  const start = 0.4;
  const travel = Math.min(MAX_TRAVEL_S, Math.max(3, n * 0.45));
  // Écart minimal entre deux pops, réduit s'il y a beaucoup de rues : une rafale
  // de rues au même endroit s'étale sur 2 s au plus (la durée reste bornée).
  const gap = Math.min(MIN_GAP_S, n > 0 ? 2 / n : MIN_GAP_S);
  const popAt: number[] = [];
  let last = -Infinity;
  for (const p of plan.pops) {
    if (!p.kind) {
      popAt.push(start + p.at * travel); // rue reparcourue : pas de pop, pas d'écart imposé
      continue;
    }
    last = Math.max(start + p.at * travel, last + gap);
    popAt.push(last);
  }
  const end = Math.max(start + travel, (popAt.at(-1) ?? 0) + POP_S) + 1.4;
  return { start, travel, popAt, end };
}
