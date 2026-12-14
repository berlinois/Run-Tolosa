import type { Feature, FeatureCollection, LineString, MultiPolygon } from 'geojson';
import { coveredParts } from '../streets/matcher';
import { unionMask, type RawCoverage, type StreetCoverage } from '../streets/street-coverage';
import type { StreetIndex } from '../streets/street-index';
import type { StreetStatus } from '../streets/matcher';
import { PATHS } from '../streets/side-paths';
import type { Streets } from '../streets/streets';

/** parcs.geojson (scripts/extract-parks.mjs). */
export interface ParkProps {
  id: string;
  name: string;
  areaM2: number;
  /** Longueur des allées (tronçons du référentiel dont le milieu est dans le parc). */
  pathM: number;
  segmentIds: string[];
}
export type ParkFeature = Feature<MultiPolygon, ParkProps>;

export interface ParkProgress {
  id: string;
  name: string;
  /** Longueur des allées (voies piétonnes du parc ; pas les rues qui le traversent, ni les tronçons retirés). */
  pathM: number;
  /** Mètres d'allées faits, TOUTES MARCHES CUMULÉES (contrairement aux rues). */
  doneM: number;
  ratio: number;
  /** Comme une rue : rose dès 30 %, doré dès 80 % (street-coverage.ts). */
  status: StreetStatus | null;
  /** Parc doré : validé en entier. */
  validated: boolean;
  /** Marches passées sur au moins une allée du parc. */
  passages: number;
  lastAt: number | null;
  /** Tronçons des allées (ceux de l'index : sans les tronçons retirés). */
  segmentIds: readonly string[];
}

/** Allées d'un parc : ses voies piétonnes (une vraie rue qui le traverse reste une rue). */
export function parkAllees(park: ParkProps, streets: Streets): string[] {
  return park.segmentIds.filter((id) => {
    const s = streets.byId.get(id);
    return !!s && PATHS.has(s.highway);
  });
}

/**
 * Avancement de chaque parc, LU dans la couverture (`computeStreetCoverage`, entrée « parc » de
 * l'index) : la fiche, les étiquettes et la couleur sur la carte ont une seule source (15/12/2026).
 */
export function parksProgress(index: StreetIndex, byStreet: ReadonlyMap<number, StreetCoverage>): Map<string, ParkProgress> {
  const out = new Map<string, ParkProgress>();
  index.streets.forEach((info, i) => {
    if (!info.park || info.lengthM <= 0) return;
    const cov = byStreet.get(i);
    const doneM = cov?.bestM ?? 0, status = cov?.status ?? null;
    out.set(info.park, {
      id: info.park, name: info.name, pathM: info.lengthM, doneM, ratio: doneM / info.lengthM, status,
      validated: status === 'gold', passages: cov?.passages ?? 0, lastAt: cov?.lastAt ?? null, segmentIds: info.segmentIds,
    });
  });
  return out;
}

/** Allées d'un parc pour la sélection : chaque tronçon en entier (à faire) et ses morceaux faits. */
export function parkPaths(segmentIds: readonly string[], raw: RawCoverage, streets: Streets): FeatureCollection<LineString> {
  const features: FeatureCollection<LineString>['features'] = [];
  for (const id of segmentIds) {
    const s = streets.byId.get(id);
    if (!s) continue;
    features.push({ type: 'Feature', properties: { done: false }, geometry: { type: 'LineString', coordinates: s.coords } });
    const mask = unionMask(raw.segments[id]);
    if (mask.includes('1')) {
      for (const part of coveredParts(s.coords, mask)) {
        features.push({ type: 'Feature', properties: { done: true }, geometry: { type: 'LineString', coordinates: part } });
      }
    }
  }
  return { type: 'FeatureCollection', features };
}
