import type { Feature, FeatureCollection, MultiLineString, MultiPolygon, Polygon } from 'geojson';
import { shapeContains, type QuartierShape } from '../stats/stats';
import type { Streets } from './streets';

/**
 * Appartenance des tronçons aux quartiers : RÈGLE UNIQUE (validée le 02/01/2027).
 * Un tronçon appartient au quartier dont le contour AFFICHÉ contient son milieu (sommet central, ou
 * milieu des deux sommets centraux). Même test que « le quartier sous mes pieds » (`quartierAt`).
 * Petits et grands quartiers, stats, filtres Faites / À faire, mini-barres, médaille, récap, coin des
 * stats : tout passe par ici. Calculé dans l'appli à partir des contours et des rues : rien de
 * précalculé qui puisse se désynchroniser quand l'un ou l'autre est régénéré.
 */
export interface DistrictMembership {
  /** Quartier → ses tronçons. */
  ids: Record<string, string[]>;
  /** Tronçon → son quartier (absent : hors de tout quartier). */
  of: Map<string, string>;
}

/** Milieu d'un tronçon : sommet central, ou milieu des deux sommets centraux. */
export function segmentMidpoint(coords: readonly (readonly [number, number])[]): [number, number] {
  const n = coords.length, m = Math.floor(n / 2);
  if (n % 2) return [coords[m][0], coords[m][1]];
  return [(coords[m - 1][0] + coords[m][0]) / 2, (coords[m - 1][1] + coords[m][1]) / 2];
}

export function districtMembership(streets: Streets, shapes: readonly QuartierShape[]): DistrictMembership {
  const boxes = shapes.map((s) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of s.rings) for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { s, box: [x0, y0, x1, y1] as const };
  });
  const ids: Record<string, string[]> = {};
  const of = new Map<string, string>();
  for (const s of shapes) ids[s.name] ??= [];
  for (const seg of streets.segments) {
    if (!seg.coords.length) continue;
    const at = segmentMidpoint(seg.coords);
    const hit = boxes.find(({ s, box }) => at[0] >= box[0] && at[0] <= box[2] && at[1] >= box[1] && at[1] <= box[3] && shapeContains(s, at));
    if (!hit) continue;
    ids[hit.s.name].push(seg.id);
    of.set(seg.id, hit.s.name);
  }
  return { ids, of };
}

/** Petits quartiers (petits-quartiers.geojson : un MultiLineString de contours par quartier). */
export function smallShapes(fc: FeatureCollection<MultiLineString> | null): QuartierShape[] {
  return (fc?.features ?? []).map((f) => ({ name: String(f.properties?.['name'] ?? ''), rings: f.geometry.coordinates }));
}

/** Grands quartiers (grands-quartiers.geojson : Polygon ou MultiPolygon). */
export function bigShapes(fc: FeatureCollection<Polygon | MultiPolygon> | null): QuartierShape[] {
  return (fc?.features ?? []).map((f: Feature<Polygon | MultiPolygon>) => ({
    name: String(f.properties?.['name'] ?? ''),
    rings: f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat(),
  }));
}
