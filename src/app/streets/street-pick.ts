import { countsOnMap } from './street-counts';
import type { CoverageContext } from './coverage.store';
import { selectStreet, type StreetSelection } from './street-selection';

/**
 * Tap sur la carte (validé le 03/12/2026, sans mode depuis le 14/12/2026) : un tap montre
 * N'IMPORTE QUELLE voie qui compte du référentiel, même jamais parcourue, pour voir où elle
 * commence et où elle finit :
 *  - une rue : sa fiche et son halo, qu'elle soit rose, dorée ou pas encore faite ;
 *  - une allée de parc : son parc (15/12/2026), puisqu'une allée prend la couleur de tout le parc.
 * Une voie qui ne compte pas (trottoir, terrain fermé, petit chemin, tronçon retiré) est ignorée.
 */

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = 80_500; // à la latitude de Toulouse

/** Distance (m) d'un point à une polyligne. */
function distToLine(p: [number, number], line: readonly [number, number][]): number {
  const px = p[0] * M_PER_DEG_LON, py = p[1] * M_PER_DEG_LAT;
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const ax = line[i][0] * M_PER_DEG_LON, ay = line[i][1] * M_PER_DEG_LAT;
    const bx = line[i + 1][0] * M_PER_DEG_LON, by = line[i + 1][1] * M_PER_DEG_LAT;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
  }
  return best;
}

/**
 * Voie qui compte sous le doigt (à moins de `radiusM`), la plus proche : un trottoir ou un
 * chemin qui ne compte pas ne masque jamais la rue voisine. Les tronçons retirés à la main sont
 * des voies qui ne comptent pas dans l'index (CoverageStore) : ignorés eux aussi.
 */
/** Ce que le tap a trouvé : une rue (sa fiche), ou le parc d'une allée (son id). */
export type PickedWay = { street: StreetSelection } | { park: string };

export function pickWay(
  ctx: CoverageContext,
  at: [number, number],
  radiusM: number,
): PickedWay | null {
  const dLon = radiusM / M_PER_DEG_LON, dLat = radiusM / M_PER_DEG_LAT;
  let best: { id: string; d: number } | null = null;
  for (const s of ctx.streets.segments) {
    const [x0, y0, x1, y1] = s.bbox;
    if (at[0] < x0 - dLon || at[0] > x1 + dLon || at[1] < y0 - dLat || at[1] > y1 + dLat) continue;
    const street = ctx.index.streetOf.get(s.id);
    const info = street !== undefined ? ctx.index.streets[street] : undefined;
    if (!info || !countsOnMap(info)) continue;
    const d = distToLine(at, s.coords);
    if (d <= radiusM && (!best || d < best.d)) best = { id: s.id, d };
  }
  if (!best) return null;
  // Une allée est jugée avec tout son parc (15/12/2026) : le tap ouvre le parc, pas l'allée seule.
  const park = ctx.index.streets[ctx.index.streetOf.get(best.id)!].park;
  if (park) return { park };
  const street = selectStreet(best.id, ctx);
  return street ? { street } : null;
}

