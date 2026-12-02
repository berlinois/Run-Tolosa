import type { Feature, FeatureCollection, LineString, MultiPolygon } from 'geojson';
import { coveredParts } from '../streets/matcher';
import { maskShare, parkStatus, unionMask, type RawCoverage } from '../streets/street-coverage';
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
  /** Longueur des allées (voies piétonnes du parc ; pas les rues qui le traversent). */
  pathM: number;
  /** Mètres d'allées faits, TOUTES MARCHES CUMULÉES (contrairement aux rues). */
  doneM: number;
  ratio: number;
  /** Comme une rue : rose dès 30 %, doré dès 80 % (street-coverage.ts). */
  status: StreetStatus | null;
  /** Parc doré : validé en entier. */
  validated: boolean;
}

/** Allées d'un parc : ses voies piétonnes (une vraie rue qui le traverse reste une rue). */
export function parkAllees(park: ParkProps, streets: Streets): string[] {
  return park.segmentIds.filter((id) => {
    const s = streets.byId.get(id);
    return !!s && PATHS.has(s.highway);
  });
}

export function parkProgress(park: ParkProps, raw: RawCoverage, streets: Streets): ParkProgress {
  let doneM = 0, pathM = 0;
  for (const id of parkAllees(park, streets)) {
    const s = streets.byId.get(id)!;
    pathM += s.lengthM;
    doneM += maskShare(unionMask(raw.segments[id])) * s.lengthM;
  }
  const ratio = pathM > 0 ? doneM / pathM : 0;
  const status = pathM > 0 ? parkStatus(ratio) : null;
  return { id: park.id, name: park.name, pathM, doneM, ratio, status, validated: status === 'gold' };
}

/** Allées d'un parc pour la sélection : chaque tronçon en entier (à faire) et ses morceaux faits. */
export function parkPaths(park: ParkProps, raw: RawCoverage, streets: Streets): FeatureCollection<LineString> {
  const features: FeatureCollection<LineString>['features'] = [];
  for (const id of parkAllees(park, streets)) {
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
