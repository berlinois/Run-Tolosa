import { countsOnMap } from './street-counts';
import type { CoverageContext } from './coverage.store';
import { mergeLines } from './street-selection';

/**
 * Mode Focus (validé le 11/12/2026), pendant une marche uniquement :
 *  - la rue où l'on marche (une rue qui compte) est mise en surbrillance, et la carte la cadre ;
 *  - on ne passe à une autre rue qu'après FOCUS_SWITCH_M mètres dessus : au carrefour, on garde
 *    la rue précédente (et son cadrage) ;
 *  - dans un parc, c'est le parc entier qui joue le rôle de la rue.
 */
export const FOCUS_SWITCH_M = 20;
/** Distance maximale (m) entre ma position et une voie pour dire que je suis dessus (bruit GPS). */
export const FOCUS_SNAP_M = 20;
/** Zoom le plus large du mode Focus : une rue plus longue que l'écran est suivie à ce zoom. */
export const FOCUS_MIN_ZOOM = 15;

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = 80_500; // à la latitude de Toulouse

/** Ce que cadre le mode Focus : une rue (indice dans l'index) ou un parc. */
export interface FocusTarget {
  /** Clé stable : `rue:<indice>` ou `parc:<id>`. */
  key: string;
  name: string;
  /** Traits à mettre en surbrillance (la rue entière, ou le contour du parc). */
  lines: [number, number][][];
}

export interface FocusPark {
  id: string;
  name: string;
  /** Anneaux extérieurs du parc (un par polygone). */
  rings: [number, number][][];
}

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

function inRing([x, y]: [number, number], r: readonly [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export function distM(a: [number, number], b: [number, number]): number {
  return Math.hypot((a[0] - b[0]) * M_PER_DEG_LON, (a[1] - b[1]) * M_PER_DEG_LAT);
}

/**
 * Rue (qui compte) ou parc sous mes pieds : la voie qui compte la plus proche à moins de
 * FOCUS_SNAP_M ; une allée de parc donne tout le parc. Sans voie proche, mais dans un parc :
 * le parc. Sinon null (on garde alors la cible précédente).
 */
export function focusTargetAt(ctx: CoverageContext, at: [number, number], parks: readonly FocusPark[]): FocusTarget | null {
  const dLon = FOCUS_SNAP_M / M_PER_DEG_LON, dLat = FOCUS_SNAP_M / M_PER_DEG_LAT;
  let best: { street: number; d: number } | null = null;
  for (const s of ctx.streets.segments) {
    const [x0, y0, x1, y1] = s.bbox;
    if (at[0] < x0 - dLon || at[0] > x1 + dLon || at[1] < y0 - dLat || at[1] > y1 + dLat) continue;
    const street = ctx.index.streetOf.get(s.id);
    const info = street !== undefined ? ctx.index.streets[street] : undefined;
    if (!info || !countsOnMap(info)) continue;
    const d = distToLine(at, s.coords);
    if (d <= FOCUS_SNAP_M && (!best || d < best.d)) best = { street: street!, d };
  }
  const parkTarget = (p: FocusPark): FocusTarget => ({ key: `parc:${p.id}`, name: p.name, lines: p.rings });
  if (best) {
    const info = ctx.index.streets[best.street];
    if (info.park) {
      const p = parks.find((x) => x.id === info.park);
      if (p) return parkTarget(p);
    }
    const coords = info.segmentIds.map((id) => ctx.streets.byId.get(id)?.coords).filter((c): c is [number, number][] => !!c);
    return { key: `rue:${best.street}`, name: info.name || 'Voie sans nom', lines: mergeLines(coords) };
  }
  const park = parks.find((p) => p.rings.some((r) => inRing(at, r)));
  return park ? parkTarget(park) : null;
}

/** Suivi de la cible du mode Focus, point GPS après point GPS. */
export interface FocusState {
  current: FocusTarget | null;
  /** Autre rue sous mes pieds, pas encore adoptée, et les mètres faits dessus. */
  candidate: FocusTarget | null;
  candidateM: number;
  last: [number, number] | null;
}

export const FOCUS_START: FocusState = { current: null, candidate: null, candidateM: 0, last: null };

/**
 * Nouveau point : la première rue est adoptée tout de suite ; ensuite, une autre rue ne l'est
 * qu'après FOCUS_SWITCH_M mètres dessus. Sans voie sous les pieds, rien ne change.
 */
export function stepFocus(state: FocusState, at: [number, number], here: FocusTarget | null): FocusState {
  const stepM = state.last ? distM(state.last, at) : 0;
  const base = { ...state, last: at };
  if (!here) return base;
  if (!state.current) return { current: here, candidate: null, candidateM: 0, last: at };
  if (here.key === state.current.key) return { ...base, candidate: null, candidateM: 0 };
  const candidateM = state.candidate?.key === here.key ? state.candidateM + stepM : 0;
  if (candidateM >= FOCUS_SWITCH_M) return { current: here, candidate: null, candidateM: 0, last: at };
  return { ...base, candidate: here, candidateM };
}

/** Bout de la rue le plus loin de `from` (là où le suivi s'arrête, pour une rue plus longue que l'écran). */
export function farEnd(lines: readonly [number, number][][], from: [number, number]): [number, number] | null {
  let best: { p: [number, number]; d: number } | null = null;
  for (const l of lines) {
    for (const p of [l[0], l[l.length - 1]]) {
      if (!p) continue;
      const d = distM(p, from);
      if (!best || d > best.d) best = { p, d };
    }
  }
  return best?.p ?? null;
}
