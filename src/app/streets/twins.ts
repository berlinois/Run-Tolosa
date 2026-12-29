import { samplesOf, type Sample, type SideMap } from './side-paths';
import type { StreetSegment, Streets } from './streets';

/**
 * Chaussées jumelles (validé le 29/12/2026) : un grand axe à chaussées séparées (une par sens,
 * dessinées par OSM comme deux voies parallèles du même nom, ex. boulevard Lazare Carnot) se
 * marche par un seul trottoir, comme une rue ordinaire. Chaque échantillon d'une chaussée renvoie
 * à l'échantillon le plus proche de sa jumelle : le marcher compte pour les deux (fillGaps), et
 * ces chaussées ont une tolérance GPS élargie (TWIN_MATCH_RADIUS_M, trottoirs larges).
 *
 * Règle : deux voies OSM différentes, même nom, grands axes (primary, secondary, tertiary),
 * parallèles à TWIN_ANGLE_DEG près, écartées de TWIN_MIN_M à TWIN_MAX_M sur le côté ; un tronçon
 * est jumeau si au moins TWIN_MIN_SHARE de ses échantillons ont une jumelle. Réservée aux grands
 * axes : une petite rue en L ou en U, dont un bout revient parallèle, n'est pas une chaussée double.
 */
export const TWIN_MAX_M = 25;
export const TWIN_MIN_M = 6;
export const TWIN_ANGLE_DEG = 30;
export const TWIN_MIN_SHARE = 0.5;
const MAJOR = new Set(['primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link']);

interface Item { seg: StreetSegment; way: string; idx: number; s: Sample }

/** Tronçon jumeau → pour chacun de ses échantillons, [tronçon jumeau, échantillon] ou null. */
export function findTwins(streets: Streets, excluded: ReadonlySet<string> = new Set()): SideMap {
  const cos = Math.cos((TWIN_ANGLE_DEG * Math.PI) / 180);
  const cell = TWIN_MAX_M;
  const grid = new Map<string, Item[]>();
  const mine = new Map<StreetSegment, Item[]>();
  for (const seg of streets.segments) {
    if (!seg.name || !MAJOR.has(seg.highway) || excluded.has(seg.id)) continue;
    const way = seg.id.split(':')[0];
    const items = samplesOf(seg).map((s, idx) => ({ seg, way, idx, s }));
    mine.set(seg, items);
    for (const it of items) {
      const k = `${Math.floor(it.s.x / cell)},${Math.floor(it.s.y / cell)}`;
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(it);
    }
  }
  const twins: SideMap = new Map();
  for (const [seg, items] of mine) {
    const map: ([string, number] | null)[] = [];
    let n = 0;
    for (const a of items) {
      let best: Item | null = null, bd = Infinity;
      const gx = Math.floor(a.s.x / cell), gy = Math.floor(a.s.y / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const b of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
          if (b.way === a.way || b.seg.name !== seg.name) continue;
          const ex = b.s.x - a.s.x, ey = b.s.y - a.s.y, d = Math.hypot(ex, ey);
          if (d > TWIN_MAX_M || d >= bd || Math.abs(a.s.dx * b.s.dx + a.s.dy * b.s.dy) < cos) continue;
          // Sur le côté, pas dans le prolongement (deux voies qui se suivent).
          if (Math.abs(ex * a.s.dy - ey * a.s.dx) < TWIN_MIN_M) continue;
          best = b; bd = d;
        }
      }
      map.push(best ? [best.seg.id, best.idx] : null);
      if (best) n++;
    }
    if (items.length && n / items.length >= TWIN_MIN_SHARE) twins.set(seg.id, map);
  }
  return twins;
}
