import { sampleCounts } from './matcher';
import type { StreetSegment, Streets } from './streets';

/**
 * Voies d'accompagnement : trottoir ou piste qui longe une rue (parallèle et proche), sans nom
 * ou portant le même nom qu'elle. Ce n'est pas une rue à part : marcher dessus compte comme
 * marcher la rue au même endroit (chaque échantillon du trottoir renvoie à l'échantillon de la
 * rue le plus proche).
 */
export interface SidePathOptions {
  /** Distance maximale (m) entre le trottoir et l'axe de la rue. 0 = règle désactivée. */
  maxM: number;
  /** Écart d'angle maximal (°) pour être « parallèle ». */
  angleDeg: number;
  /** Part minimale de la longueur du trottoir qui doit longer la rue (0 à 1). */
  minShare: number;
}

export const SIDE_PATH_OFF: SidePathOptions = { maxM: 0, angleDeg: 0, minShare: 1 };

/** Pour chaque échantillon du trottoir : [tronçon de la rue, indice de son échantillon], ou null. */
export type SideMap = Map<string, ([string, number] | null)[]>;

/** Voies qui peuvent être un trottoir ou une piste. */
export const PATHS = new Set(['footway', 'cycleway', 'path', 'pedestrian', 'steps', 'bridleway', 'track']);
/** Voies « rue » qui peuvent avoir des trottoirs. */
const ROADS = new Set(['primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'road']);

const M_LAT = 111_320;
const M_LON = 80_500; // à la latitude de Toulouse

export interface Sample { x: number; y: number; dx: number; dy: number }

/** Échantillons (mêmes positions que les masques du matcher : milieu de chaque pas) et direction locale. */
export function samplesOf(s: StreetSegment): Sample[] {
  const counts = sampleCounts(s.coords);
  const out: Sample[] = [];
  for (let i = 1; i < s.coords.length; i++) {
    const [ax, ay] = [s.coords[i - 1][0] * M_LON, s.coords[i - 1][1] * M_LAT];
    const [bx, by] = [s.coords[i][0] * M_LON, s.coords[i][1] * M_LAT];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const n = counts[i - 1];
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      out.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, dx: (bx - ax) / len, dy: (by - ay) / len });
    }
  }
  return out;
}

export function findSidePaths(streets: Streets, opts: SidePathOptions): SideMap {
  const sides: SideMap = new Map();
  if (opts.maxM <= 0) return sides;
  const cos = Math.cos((opts.angleDeg * Math.PI) / 180);
  // Échantillons des rues, rangés par cases de maxM.
  const cell = opts.maxM;
  const grid = new Map<string, { seg: StreetSegment; idx: number; s: Sample }[]>();
  for (const seg of streets.segments) {
    if (!seg.name || !ROADS.has(seg.highway)) continue;
    samplesOf(seg).forEach((s, idx) => {
      const k = `${Math.floor(s.x / cell)},${Math.floor(s.y / cell)}`;
      (grid.get(k) ?? grid.set(k, []).get(k)!).push({ seg, idx, s });
    });
  }
  for (const seg of streets.segments) {
    // Une voie de service nommée comme une rue (contre-allée) peut l'accompagner, comme un trottoir.
    if (!PATHS.has(seg.highway) && !(seg.highway === 'service' && seg.name)) continue;
    const mine = samplesOf(seg);
    if (!mine.length) continue;
    const map: ([string, number] | null)[] = [];
    const count = new Map<string, number>(); // rue (nom) → échantillons qui la longent
    for (const s of mine) {
      let best: { seg: StreetSegment; idx: number; d: number } | null = null;
      const gx = Math.floor(s.x / cell), gy = Math.floor(s.y / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const r of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
          // Sans nom, ou du même nom que la rue (piste « Boulingrin » le long du Boulingrin).
          if (seg.name && seg.name !== r.seg.name) continue;
          const d = Math.hypot(r.s.x - s.x, r.s.y - s.y);
          if (d > opts.maxM || Math.abs(r.s.dx * s.dx + r.s.dy * s.dy) < cos) continue;
          if (!best || d < best.d) best = { seg: r.seg, idx: r.idx, d };
        }
      }
      map.push(best ? [best.seg.id, best.idx] : null);
      if (best) count.set(best.seg.name, (count.get(best.seg.name) ?? 0) + 1);
    }
    const top = Math.max(0, ...count.values());
    if (top / mine.length >= opts.minShare) sides.set(seg.id, map);
  }
  return sides;
}

/** Réglages validés le 02/12/2026 : 30 m, 30°, 60 % de la longueur. */
export const SIDE_PATH_DEFAULTS: SidePathOptions = { maxM: 30, angleDeg: 30, minShare: 0.6 };

/**
 * public/streets/trottoirs.json (scripts/build-side-paths.ts) : les voies d'accompagnement
 * précalculées une fois pour toutes. Pour chaque trottoir, une suite de paires
 * [indice du tronçon de la rue dans toulouse.json, indice de son échantillon] (-1, -1 : aucun).
 */
export interface SidePathsFile {
  /** Version de toulouse.json pour laquelle le calcul a été fait. */
  version: string;
  params: SidePathOptions;
  sides: Record<string, number[]>;
}

export function encodeSidePaths(sides: SideMap, streets: Streets, params: SidePathOptions): SidePathsFile {
  const indexOf = new Map(streets.segments.map((s, i) => [s.id, i]));
  const out: Record<string, number[]> = {};
  for (const [id, map] of sides) out[id] = map.flatMap((m) => (m ? [indexOf.get(m[0])!, m[1]] : [-1, -1]));
  return { version: streets.version, params, sides: out };
}

/** null si le fichier ne correspond pas à ces rues ou à ces réglages (il faut alors recalculer). */
export function decodeSidePaths(file: SidePathsFile, streets: Streets, params: SidePathOptions): SideMap | null {
  if (file.version !== streets.version || JSON.stringify(file.params) !== JSON.stringify(params)) return null;
  const sides: SideMap = new Map();
  for (const [id, flat] of Object.entries(file.sides)) {
    const map: ([string, number] | null)[] = [];
    for (let i = 0; i < flat.length; i += 2) map.push(flat[i] < 0 ? null : [streets.segments[flat[i]].id, flat[i + 1]]);
    sides.set(id, map);
  }
  return sides;
}
