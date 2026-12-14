import { countsOnMap } from './street-counts';
import type { CoverageContext } from './coverage.store';
import type { StreetIndex } from './street-index';
import { mergeLines } from './street-selection';

/**
 * Tronçons retirés à la main (validé le 14/12/2026) : une voie qui n'en est pas une (barrière de
 * résidence, parking privé) se retire depuis la fiche de la rue. Ses tronçons
 * deviennent comme ceux d'un terrain fermé : ni colorés, ni comptés, ni touchables, et leurs
 * mètres déjà marchés ne comptent plus. On les remet depuis « … » › Tronçons retirés.
 *
 * Un tronçon, ici, va d'un carrefour à l'autre (les découpages d'OSM sans carrefour sont recollés),
 * et un bout de moins de PIECE_MIN_M est fondu dans son voisin le plus court : pas de mini-tronçon.
 */
export const PIECE_MIN_M = 25;

export interface StreetPiece {
  /** Clé stable : le plus petit id de ses tronçons OSM. */
  key: string;
  segmentIds: string[];
  lengthM: number;
  /** Traits recollés, pour le dessin. */
  lines: [number, number][][];
}

/** Ce qu'on garde d'un tronçon retiré (fichier removed-segments.json). */
export interface RemovedPiece {
  key: string;
  segmentIds: string[];
  /** Nom de la rue et quartier (brut) au moment du retrait, pour la page de gestion. */
  name: string;
  district: string;
  lengthM: number;
  at: number;
}

const nodeKey = (p: readonly number[]) => `${p[0]},${p[1]}`;

/** Nombre de voies qui comptent à chaque extrémité de tronçon (calculé une fois par index). */
const degreeCache = new WeakMap<StreetIndex, Map<string, number>>();

function countedDegree(ctx: CoverageContext): Map<string, number> {
  let deg = degreeCache.get(ctx.index);
  if (deg) return deg;
  deg = new Map();
  for (const s of ctx.streets.segments) {
    const street = ctx.index.streetOf.get(s.id);
    const info = street !== undefined ? ctx.index.streets[street] : undefined;
    if (!info || !countsOnMap(info)) continue;
    for (const p of [s.coords[0], s.coords[s.coords.length - 1]]) deg.set(nodeKey(p), (deg.get(nodeKey(p)) ?? 0) + 1);
  }
  degreeCache.set(ctx.index, deg);
  return deg;
}

/** Les tronçons d'une rue, de carrefour à carrefour, sans bout de moins de PIECE_MIN_M. */
export function streetPieces(segmentIds: readonly string[], ctx: CoverageContext, minM = PIECE_MIN_M): StreetPiece[] {
  const segs = segmentIds.map((id) => ctx.streets.byId.get(id)).filter((s) => !!s);
  const deg = countedDegree(ctx);
  // Extrémités de chaque tronçon de la rue.
  const at = new Map<string, number[]>();
  segs.forEach((s, i) => {
    for (const p of [s.coords[0], s.coords[s.coords.length - 1]]) {
      const k = nodeKey(p);
      (at.get(k) ?? at.set(k, []).get(k)!).push(i);
    }
  });
  const parent = segs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  // Pas un carrefour : deux tronçons de la rue s'y suivent et aucune autre voie qui compte n'y arrive.
  for (const [k, list] of at) {
    if (list.length === 2 && (deg.get(k) ?? 0) <= 2) parent[find(list[0])] = find(list[1]);
  }
  const groups = new Map<number, number[]>();
  segs.forEach((_, i) => (groups.get(find(i)) ?? groups.set(find(i), []).get(find(i))!).push(i));
  type P = { idx: number[]; len: number; nodes: Set<string> };
  let pieces: P[] = [...groups.values()].map((idx) => ({
    idx,
    len: idx.reduce((a, i) => a + segs[i].lengthM, 0),
    nodes: new Set(idx.flatMap((i) => [nodeKey(segs[i].coords[0]), nodeKey(segs[i].coords[segs[i].coords.length - 1])])),
  }));
  // Bouts trop courts : fondus dans le voisin (qui touche le même carrefour) le plus court.
  for (;;) {
    const short = pieces.filter((p) => p.len < minM).sort((a, b) => a.len - b.len);
    let merged = false;
    for (const p of short) {
      const near = pieces.filter((q) => q !== p && [...q.nodes].some((n) => p.nodes.has(n))).sort((a, b) => a.len - b.len)[0];
      if (!near) continue;
      near.idx.push(...p.idx);
      near.len += p.len;
      for (const n of p.nodes) near.nodes.add(n);
      pieces = pieces.filter((q) => q !== p);
      merged = true;
      break;
    }
    if (!merged) break;
  }
  return pieces.map((p) => {
    const ids = p.idx.map((i) => segs[i].id);
    return {
      key: [...ids].sort()[0],
      segmentIds: ids,
      lengthM: p.len,
      lines: mergeLines(p.idx.map((i) => segs[i].coords)),
    };
  });
}

/**
 * Empreinte de la liste des tronçons retirés (vide = ''). Un récap garde celle du moment de
 * son calcul : si elle a changé, ses compteurs sont recalculés (CoverageStore.backfillRecaps).
 */
export function removedKey(ids: ReadonlySet<string>): string {
  if (!ids.size) return '';
  let h = 0x811c9dc5;
  for (const id of [...ids].sort()) {
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ 44, 0x01000193); // séparateur
  }
  return `${ids.size}-${(h >>> 0).toString(16)}`;
}
