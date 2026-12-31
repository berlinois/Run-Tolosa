import type { FeatureCollection, LineString } from 'geojson';
import type { CoverageContext } from './coverage.store';
import { isRoadWay, isStreet } from './street-counts';
import { statusFor } from './matcher';

export type DistrictKind = 'small' | 'big';
/** Rues mises en valeur dans un quartier sélectionné. */
export type DistrictFilter = 'all' | 'done' | 'todo';

/** Stats d'un quartier (petit ou grand), à partir de ses tronçons et du statut de leurs rues. */
export interface DistrictStats {
  name: string;
  kind: DistrictKind;
  totalM: number;
  /** Mètres des tronçons dont la rue est dorée. */
  goldM: number;
  /** Mètres parcourus (meilleure marche de chaque rue colorée). */
  doneM: number;
  /** Rues (dans le quartier) : total, dorées, roses. */
  streets: number;
  goldStreets: number;
  pinkStreets: number;
  segments: { gold: number; pink: number; none: number };
  /** Marches différentes passées dans le quartier. */
  walks: number;
  lastAt: number | null;
  /**
   * Quartier fini (toutes ses rues dorées, 31/12/2026) : date de la marche qui a doré la dernière
   * (pour chaque rue, la première marche qui l'a dorée à elle seule). null tant qu'il en manque.
   */
  finishedAt: number | null;
}

/** Quartier fini : toutes ses rues dorées (même règle que « 100 % des N rues » de sa fiche). */
export function districtFinished(s: Pick<DistrictStats, 'streets' | 'goldStreets'>): boolean {
  return s.streets > 0 && s.goldStreets === s.streets;
}

export function districtStats(name: string, kind: DistrictKind, segmentIds: readonly string[], ctx: CoverageContext): DistrictStats {
  const stats: DistrictStats = {
    name, kind, totalM: 0, goldM: 0, doneM: 0, streets: 0, goldStreets: 0, pinkStreets: 0,
    segments: { gold: 0, pink: 0, none: 0 }, walks: 0, lastAt: null, finishedAt: null,
  };
  let goldAt = 0;
  const streetsSeen = new Set<number>();
  const walks = new Set<string>();
  for (const id of segmentIds) {
    const s = ctx.streets.byId.get(id);
    const street = ctx.index.streetOf.get(id);
    // Petit chemin retiré, allée de parc (pas dans le % des quartiers) : pas compté.
    if (!s || street === undefined || !isRoadWay(ctx.index.streets[street])) continue;
    const cov = ctx.byStreet.get(street);
    const status = cov?.status ?? null;
    stats.totalM += s.lengthM;
    if (status && cov) {
      stats.doneM += (ctx.raw.segments[id]?.[cov.bestWalkId]?.[0] ?? 0) * s.lengthM;
      if (status === 'gold') { stats.goldM += s.lengthM; stats.segments.gold++; } else stats.segments.pink++;
      for (const w of Object.keys(ctx.raw.segments[id] ?? {})) walks.add(w);
      if (cov.lastAt) stats.lastAt = Math.max(stats.lastAt ?? 0, cov.lastAt);
    } else {
      stats.segments.none++;
    }
    if (isStreet(ctx.index.streets[street]) && !streetsSeen.has(street)) {
      streetsSeen.add(street);
      if (status === 'gold') {
        stats.goldStreets++;
        // Première marche qui a dorée la rue à elle seule (le statut vient de la meilleure marche).
        const info = ctx.index.streets[street];
        let first = Infinity;
        for (const [w, m] of cov?.perWalkM ?? []) {
          if (statusFor(m, info.lengthM) === 'gold') first = Math.min(first, ctx.raw.walkDates[w] ?? Infinity);
        }
        if (first !== Infinity) goldAt = Math.max(goldAt, first);
      } else if (status === 'pink') stats.pinkStreets++;
    }
  }
  stats.streets = streetsSeen.size;
  stats.walks = walks.size;
  if (districtFinished(stats) && goldAt > 0) stats.finishedAt = goldAt;
  return stats;
}

/** Tronçons du quartier dont la rue n'est ni dorée ni rose (« À faire »). */
/** À partir de cette part parcourue (doré + rose), « À faire » montre aussi les rues roses à finir (07/12/2026). */
export const TODO_WITH_PINK_SHARE = 0.6;

/**
 * Tronçons « à faire » du quartier : ceux dont la rue n'est ni dorée ni rose (`status` none) et,
 * avec `withPink`, ceux des rues roses et des allées des parcs roses, encore à finir (`status` pink).
 */
export function districtTodoLines(segmentIds: readonly string[], ctx: CoverageContext, withPink = false): FeatureCollection<LineString> {
  const features: FeatureCollection<LineString>['features'] = [];
  for (const id of segmentIds) {
    const s = ctx.streets.byId.get(id);
    const street = ctx.index.streetOf.get(id);
    if (!s || street === undefined) continue;
    const info = ctx.index.streets[street];
    const st = ctx.byStreet.get(street)?.status ?? null;
    if (st === 'gold' || (st === 'pink' && !withPink)) continue;
    // Allées de parc : seulement celles d'un parc rose (à finir), avec `withPink`.
    if (info.park ? st !== 'pink' : !isRoadWay(info)) continue;
    features.push({ type: 'Feature', properties: { id, status: st ?? 'none' }, geometry: { type: 'LineString', coordinates: s.coords } });
  }
  return { type: 'FeatureCollection', features };
}

/** Tronçons des rues dorées du quartier, et allées de ses parcs dorés. */
export function districtGoldIds(segmentIds: readonly string[], ctx: CoverageContext): string[] {
  return segmentIds.filter((id) => {
    const street = ctx.index.streetOf.get(id);
    return street !== undefined && ctx.byStreet.get(street)?.status === 'gold';
  });
}
