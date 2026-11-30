import type { Feature, FeatureCollection, LineString, MultiPolygon } from 'geojson';
import { coveredParts } from '../streets/matcher';
import type { RawCoverage } from '../streets/street-coverage';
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

/** Un parc est validé en entier dès que la moitié de la longueur de ses allées est faite. */
export const PARK_DONE_RATIO = 0.5;

export interface ParkProgress {
  id: string;
  name: string;
  pathM: number;
  /** Mètres d'allées faits, TOUTES MARCHES CUMULÉES (contrairement aux rues). */
  doneM: number;
  ratio: number;
  validated: boolean;
}

/** Masque cumulé d'un tronçon : un échantillon est fait si au moins une marche l'a fait. */
function unionMask(walks: Record<string, [number, string]> | undefined): string {
  let out = '';
  for (const [, mask] of Object.values(walks ?? {})) {
    if (!out) { out = mask; continue; }
    let m = '';
    for (let i = 0; i < Math.max(out.length, mask.length); i++) m += out[i] === '1' || mask[i] === '1' ? '1' : '0';
    out = m;
  }
  return out;
}

const doneShare = (mask: string) => (mask.length ? [...mask].filter((c) => c === '1').length / mask.length : 0);

export function parkProgress(park: ParkProps, raw: RawCoverage, streets: Streets): ParkProgress {
  let doneM = 0;
  for (const id of park.segmentIds) {
    const s = streets.byId.get(id);
    if (s) doneM += doneShare(unionMask(raw.segments[id])) * s.lengthM;
  }
  const ratio = park.pathM > 0 ? doneM / park.pathM : 0;
  return { id: park.id, name: park.name, pathM: park.pathM, doneM, ratio, validated: ratio >= PARK_DONE_RATIO - 1e-9 };
}

/** Allées d'un parc pour la sélection : chaque tronçon en entier (à faire) et ses morceaux faits. */
export function parkPaths(park: ParkProps, raw: RawCoverage, streets: Streets): FeatureCollection<LineString> {
  const features: FeatureCollection<LineString>['features'] = [];
  for (const id of park.segmentIds) {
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
