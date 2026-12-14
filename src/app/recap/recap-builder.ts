import type { TrackPoint, Walk } from '../tracking/model';
import { ELEVATION_VERSION, elevationFromPressure } from '../tracking/elevation';
import { changesBetween, isStreet, statusChange, streetShare, totalsOf } from '../streets/street-counts';
import { computeStreetCoverage, type RawCoverage, type StreetCoverage } from '../streets/street-coverage';
import type { StreetIndex } from '../streets/street-index';
import type { Streets } from '../streets/streets';
import { pickFunFact, pickRecord, type FunContext } from './fun-facts';
import type { WalkRecap } from './recap.model';

export interface RecapInputs {
  walk: Walk;
  points: readonly TrackPoint[];
  before: RawCoverage;
  after: RawCoverage;
  streets: Streets;
  index: StreetIndex;
  /** Tronçon → petit quartier. */
  quartierOf: Map<string, string>;
  /** Toutes les marches terminées (pour les cumuls et les records). */
  walks: readonly Walk[];
  /** Récaps déjà calculés, du plus ancien au plus récent. */
  history: readonly WalkRecap[];
  /** Empreinte des tronçons retirés pris en compte par `index` (removedKey). */
  removedKey: string;
}

/** Version de la règle des compteurs : 2 = en rues (street-counts.ts), 14/12/2026. */
export const COUNT_VERSION = 2;

export type RecapCounts = Pick<WalkRecap, 'noneToPink' | 'noneToGold' | 'pinkToGold' | 'parks' | 'toulouseBefore' | 'toulouseAfter' | 'countV' | 'removedKey'>;

/**
 * Compteurs d'un récap : rues et parcs qui changent de statut, part de Toulouse avant / après
 * (en rues). Seule source de ces chiffres, pour un nouveau récap comme pour recalculer un ancien.
 */
export function recapCounts(before: Map<number, StreetCoverage>, after: Map<number, StreetCoverage>, index: StreetIndex, removedKey: string): RecapCounts {
  const { streets: ch, parks } = changesBetween(before, after, index);
  return {
    noneToPink: ch.np, noneToGold: ch.ng, pinkToGold: ch.pg, parks,
    toulouseBefore: streetShare(totalsOf(before, index)),
    toulouseAfter: streetShare(totalsOf(after, index)),
    countV: COUNT_VERSION,
    removedKey,
  };
}

/** Trace allégée (≤ 160 points précis) pour le dessin du récap. */
function simplify(points: readonly TrackPoint[]): [number, number][] {
  const good = points.filter((p) => p.acc <= 25);
  const step = Math.max(1, Math.ceil(good.length / 160));
  const out = good.filter((_, i) => i % step === 0).map((p) => [p.lon, p.lat] as [number, number]);
  const last = good.at(-1);
  if (last && out.at(-1) !== undefined && (out.at(-1)![0] !== last.lon || out.at(-1)![1] !== last.lat)) out.push([last.lon, last.lat]);
  return out;
}

/** Dénivelé recalculé depuis la pression brute des points (le cumul du service Android est faux). */
function elevation(points: readonly TrackPoint[]): Pick<WalkRecap, 'ascentM' | 'descentM' | 'elevationV'> {
  const e = elevationFromPressure(points);
  return e ? { ...e, elevationV: ELEVATION_VERSION } : {};
}

export function buildRecap(i: RecapInputs): WalkRecap {
  const { walk, streets, index } = i;
  const before = computeStreetCoverage(i.before, index, streets);
  const after = computeStreetCoverage(i.after, index, streets);

  const counts = recapCounts(before, after, index, i.removedKey);
  const { noneToPink, noneToGold, pinkToGold } = counts;
  const goldTotal = totalsOf(after, index).gold;
  const newGoldLengths: { name: string; lengthM: number }[] = [];
  for (const [street, cov] of after) {
    const info = index.streets[street];
    const kind = statusChange(before.get(street)?.status ?? null, cov.status);
    if ((kind === 'ng' || kind === 'pg') && isStreet(info)) newGoldLengths.push({ name: info.name, lengthM: info.lengthM });
  }

  // Rues et quartiers touchés par cette marche (au moins 30 % d'un tronçon : on ignore les rues seulement croisées).
  const streetNames = new Set<string>();
  const quartierHits = new Map<string, number>();
  for (const [segId, walks] of Object.entries(i.after.segments)) {
    const r = walks[walk.id]?.[0];
    if (r === undefined || r < 0.3) continue;
    const st = index.streetOf.get(segId);
    if (st !== undefined && isStreet(index.streets[st])) streetNames.add(index.streets[st].name);
    const q = i.quartierOf.get(segId);
    if (q) quartierHits.set(q, (quartierHits.get(q) ?? 0) + 1);
  }
  const quartiersBefore = new Set<string>();
  for (const segId of Object.keys(i.before.segments)) {
    const q = i.quartierOf.get(segId);
    if (q) quartiersBefore.add(q);
  }
  const quartiers = [...quartierHits].sort((a, b) => b[1] - a[1]).map(([q]) => q);
  const newQuartiers = quartiers.filter((q) => !quartiersBefore.has(q));

  // Rues restant à valider dans le quartier principal du jour.
  let mainQuartier: FunContext['mainQuartier'] = null;
  if (quartiers[0]) {
    const inQuartier = new Set<number>();
    for (const s of streets.segments) {
      if (i.quartierOf.get(s.id) !== quartiers[0]) continue;
      const st = index.streetOf.get(s.id);
      if (st !== undefined && isStreet(index.streets[st])) inQuartier.add(st);
    }
    let remaining = 0;
    for (const st of inQuartier) if (after.get(st)?.status !== 'gold') remaining++;
    mainQuartier = { name: quartiers[0], remaining };
  }

  const { toulouseAfter } = counts;

  const endedAt = walk.endedAt ?? walk.startedAt;
  const durationMs = endedAt - walk.startedAt;
  const finished = i.walks.filter((w) => w.status !== 'recording' && w.startedAt <= walk.startedAt);
  const recapOf = new Map(i.history.map((r) => [r.walkId, r]));
  const previous = finished
    .filter((w) => w.id !== walk.id)
    .map((w) => {
      const r = recapOf.get(w.id);
      return {
        distanceM: w.distanceM,
        startedAt: w.startedAt,
        goldGained: r ? r.noneToGold + r.pinkToGold : 0,
        streetsGained: r ? r.noneToPink + r.noneToGold + r.pinkToGold : 0,
      };
    });

  const fc: FunContext = {
    walkId: walk.id,
    startedAt: walk.startedAt,
    durationMs,
    distanceM: walk.distanceM,
    steps: walk.steps,
    streetNames: [...streetNames],
    newGoldLengths,
    toulouseAfter,
    goldStreetsTotal: goldTotal,
    mainQuartier,
    totalDistanceM: finished.reduce((s, w) => s + w.distanceM, 0),
    totalDurationMs: finished.reduce((s, w) => s + ((w.endedAt ?? w.startedAt) - w.startedAt), 0),
    walkCount: finished.length,
    previous,
    goldGained: noneToGold + pinkToGold,
    streetsGained: noneToPink + noneToGold + pinkToGold,
  };

  return {
    walkId: walk.id,
    startedAt: walk.startedAt,
    endedAt,
    durationMs,
    distanceM: walk.distanceM,
    ...(walk.steps !== undefined ? { steps: walk.steps } : {}),
    ...elevation(i.points),
    ...counts,
    quartiers,
    newQuartiers,
    trace: simplify(i.points),
    record: pickRecord(fc),
    fun: pickFunFact(fc, i.history),
    shown: false,
  };
}
