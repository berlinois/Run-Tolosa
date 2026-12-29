import { countsOnMap } from './street-counts';
import { PINK_MIN_METERS, PINK_MIN_RATIO, sampleCounts, statusFor, type Paliers, type StreetStatus } from './matcher';
import type { StreetIndex } from './street-index';
import type { Streets } from './streets';

/** Pour un tronçon : marche → [part parcourue (0 à 1), masque des mètres parcourus]. */
export type SegmentWalks = Record<string, [number, string]>;

/** Couverture brute (coverage.json), dérivée des traces. */
export interface RawCoverage {
  /** Date de chaque marche comptée (fin, ou début à défaut). */
  walkDates: Record<string, number>;
  segments: Record<string, SegmentWalks>;
}

/** Couverture d'une rue entière. */
export interface StreetCoverage {
  street: number;
  status: StreetStatus | null;
  lengthM: number;
  /** Meilleure marche sur cette rue, et mètres de la rue qu'elle a parcourus. */
  bestWalkId: string;
  bestM: number;
  /** Mètres de la rue parcourus par chaque marche. */
  perWalkM: Map<string, number>;
  /** Marches qui comptent comme un passage (≥ 30 % ou ≥ 300 m de la rue). */
  passages: number;
  lastAt: number | null;
}

/**
 * Trou bouché (validé le 02/12/2026) : pendant une même marche, un morceau de rue non compté
 * de GAP_FILL_M mètres au plus, avec du fait juste avant et juste après, compte comme fait
 * (GPS un peu à côté, trottoir éloigné, détour de travaux). Dans un tronçon, à cheval sur une
 * jonction, ou un petit tronçon entier coincé entre deux tronçons faits de la même rue.
 */
export const GAP_FILL_M = 20;

/** Couverture brute avec les petits trous bouchés (les masques et les parts parcourues changent). */
export function fillGaps(raw: RawCoverage, index: StreetIndex, streets: Streets, gapM = GAP_FILL_M): RawCoverage {
  const segments: RawCoverage['segments'] = {};
  for (const [id, walks] of Object.entries(raw.segments)) segments[id] = { ...walks };
  const len = (id: string) => streets.byId.get(id)?.lengthM ?? 0;
  const samples = (id: string) => {
    const s = streets.byId.get(id);
    return s ? Math.max(1, sampleCounts(s.coords).reduce((a, b) => a + b, 0)) : 1;
  };
  /** Remplace le masque d'un tronçon pour une marche ; la part parcourue suit les échantillons ajoutés. */
  const setMask = (id: string, walk: string, mask: string) => {
    const old = segments[id]?.[walk];
    const added = [...mask].filter((c, i) => c === '1' && old?.[1][i] !== '1').length;
    const ratio = Math.min(1, (old?.[0] ?? 0) + added / mask.length);
    segments[id] = { ...(segments[id] ?? {}), [walk]: [Math.round(ratio * 1000) / 1000, mask] };
  };
  const maskOf = (id: string, walk: string) => segments[id]?.[walk]?.[1] ?? null;
  const step = (id: string, mask: string) => len(id) / Math.max(mask.length, 1);

  // 0) Voies d'accompagnement : chaque échantillon parcouru du trottoir compte pour la rue qu'il longe.
  for (const [sideId, map] of index.sides) {
    for (const [walk, [, mask]] of Object.entries(raw.segments[sideId] ?? {})) {
      const add = new Map<string, Set<number>>();
      for (let i = 0; i < mask.length; i++) {
        const target = mask[i] === '1' ? map[i] : null;
        if (target) (add.get(target[0]) ?? add.set(target[0], new Set()).get(target[0])!).add(target[1]);
      }
      for (const [roadId, idxs] of add) {
        const arr = [...(maskOf(roadId, walk) ?? '0'.repeat(samples(roadId)))];
        for (const i of idxs) if (i < arr.length) arr[i] = '1';
        setMask(roadId, walk, arr.join(''));
      }
    }
  }

  // 0 bis) Chaussées jumelles (twins.ts) : chaque échantillon parcouru d'une chaussée compte pour
  // l'échantillon le plus proche de l'autre (après les trottoirs, qui marquent déjà la chaussée).
  // Masques d'avant cette étape : ce qu'une chaussée reçoit de sa jumelle n'est pas renvoyé.
  const own = new Map([...(index.twins ?? []).keys()].map((id) => [id, { ...(segments[id] ?? {}) }]));
  for (const [id, map] of index.twins ?? []) {
    for (const [walk, [, mask]] of Object.entries(own.get(id) ?? {})) {
      const add = new Map<string, Set<number>>();
      for (let i = 0; i < mask.length; i++) {
        const target = mask[i] === '1' ? map[i] : null;
        if (target) (add.get(target[0]) ?? add.set(target[0], new Set()).get(target[0])!).add(target[1]);
      }
      for (const [twinId, idxs] of add) {
        const arr = [...(maskOf(twinId, walk) ?? '0'.repeat(samples(twinId)))];
        let changed = false;
        for (const i of idxs) if (i < arr.length && arr[i] !== '1') { arr[i] = '1'; changed = true; }
        if (changed) setMask(twinId, walk, arr.join(''));
      }
    }
  }

  // 1) Trous à l'intérieur d'un tronçon.
  for (const [id, walks] of Object.entries(segments)) {
    for (const [walk, [, mask]] of Object.entries(walks)) {
      const st = step(id, mask);
      const filled = mask.replace(/1(0+)(?=1)/g, (m, z: string) => (z.length * st <= gapM + 1e-6 ? '1'.repeat(z.length + 1) : m));
      if (filled !== mask) setMask(id, walk, filled);
    }
  }

  // 2) Jonctions et petits tronçons entre deux tronçons faits, rue par rue.
  const key = (p: [number, number]) => `${p[0]},${p[1]}`;
  const touched = new Set<number>();
  for (const id of Object.keys(segments)) {
    const st = index.streetOf.get(id);
    if (st !== undefined && countsOnMap(index.streets[st]) && index.streets[st].segmentIds.length > 1) touched.add(st);
  }
  const walksOf = (ids: string[]) => new Set(ids.flatMap((id) => Object.keys(segments[id] ?? {})));
  for (const st of touched) {
    const ids = index.streets[st].segmentIds;
    const ends = new Map<string, { id: string; atEnd: boolean }[]>();
    for (const id of ids) {
      const c = streets.byId.get(id)!.coords;
      for (const atEnd of [false, true]) {
        const k = key(atEnd ? c[c.length - 1] : c[0]);
        (ends.get(k) ?? ends.set(k, []).get(k)!).push({ id, atEnd });
      }
    }
    for (const walk of walksOf(ids)) {
      const done = (id: string) => !!maskOf(id, walk)?.includes('1');
      /** Mètres non faits au bout d'un tronçon fait. */
      const zeros = (id: string, atEnd: boolean) => {
        const m = maskOf(id, walk)!;
        const k = (atEnd ? [...m].reverse().join('') : m).indexOf('1');
        return k * step(id, m);
      };
      const fillEnd = (id: string, atEnd: boolean) => {
        const arr = [...maskOf(id, walk)!];
        if (atEnd) for (let i = arr.length - 1; i >= 0 && arr[i] === '0'; i--) arr[i] = '1';
        else for (let i = 0; i < arr.length && arr[i] === '0'; i++) arr[i] = '1';
        setMask(id, walk, arr.join(''));
      };
      // Jonction entre deux tronçons faits.
      for (const list of ends.values()) {
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          if (a.id === b.id || !done(a.id) || !done(b.id)) continue;
          const gap = zeros(a.id, a.atEnd) + zeros(b.id, b.atEnd);
          if (gap > 0 && gap <= gapM + 1e-6) { fillEnd(a.id, a.atEnd); fillEnd(b.id, b.atEnd); }
        }
      }
      // Petit tronçon pas fait, entre deux tronçons faits.
      for (const id of ids) {
        if (done(id)) continue;
        const c = streets.byId.get(id)!.coords;
        const sides = [c[0], c[c.length - 1]].map((p) => (ends.get(key(p)) ?? []).filter((x) => x.id !== id && done(x.id)));
        if (sides.some((x) => x.length === 0)) continue;
        const za = Math.min(...sides[0].map((x) => zeros(x.id, x.atEnd)));
        const zb = Math.min(...sides[1].map((x) => zeros(x.id, x.atEnd)));
        if (za + len(id) + zb <= gapM + 1e-6) {
          setMask(id, walk, '1'.repeat(samples(id)));
          for (const x of [...sides[0], ...sides[1]]) fillEnd(x.id, x.atEnd);
        }
      }
    }
  }
  return { ...raw, segments };
}

/**
 * Parcs (validé le 02/12/2026) : toutes les allées du parc, toutes marches cumulées.
 * Rose dès 30 % de la longueur des allées, doré dès 80 %. Pas de plancher en mètres.
 */
export const PARK_PINK_RATIO = 0.3;
export const PARK_GOLD_RATIO = 0.8;

/** Paliers d'un parc (mêmes seuils que `parkStatus`), en mètres d'allées. */
export function parkPaliers(pathM: number): Paliers {
  return { pinkM: PARK_PINK_RATIO * pathM, goldM: PARK_GOLD_RATIO * pathM, pinkByMeters: false };
}

export function parkStatus(ratio: number): StreetStatus | null {
  return ratio >= PARK_GOLD_RATIO - 1e-9 ? 'gold' : ratio >= PARK_PINK_RATIO - 1e-9 ? 'pink' : null;
}

/** Masque cumulé d'un tronçon : un échantillon est fait si au moins une marche l'a fait. */
export function unionMask(walks: SegmentWalks | undefined): string {
  let out = '';
  for (const [, mask] of Object.values(walks ?? {})) {
    if (!out) { out = mask; continue; }
    let m = '';
    for (let i = 0; i < Math.max(out.length, mask.length); i++) m += out[i] === '1' || mask[i] === '1' ? '1' : '0';
    out = m;
  }
  return out;
}

/** Part faite d'un masque (0 à 1). */
export function maskShare(mask: string): number {
  return mask.length ? [...mask].filter((c) => c === '1').length / mask.length : 0;
}

/**
 * Mètres faits sur des tronçons, TOUTES MARCHES CUMULÉES (règle des parcs). Seule source du
 * « fait » d'un parc : sa couleur, sa fiche, ses étiquettes en découlent (via computeStreetCoverage).
 */
export function cumulativeDoneM(segmentIds: readonly string[], raw: RawCoverage, streets: Streets): number {
  let doneM = 0;
  for (const id of segmentIds) doneM += maskShare(unionMask(raw.segments[id])) * (streets.byId.get(id)?.lengthM ?? 0);
  return doneM;
}

/** Calcule la couverture de toutes les rues touchées par au moins une marche (petits trous bouchés). */
export function computeStreetCoverage(rawIn: RawCoverage, index: StreetIndex, streets: Streets): Map<number, StreetCoverage> {
  const raw = fillGaps(rawIn, index, streets);
  const perStreet = new Map<number, Map<string, number>>();
  for (const [segId, walks] of Object.entries(raw.segments)) {
    const street = index.streetOf.get(segId);
    const seg = streets.byId.get(segId);
    if (street === undefined || !seg || !countsOnMap(index.streets[street])) continue; // voie qui ne compte pas
    const m = perStreet.get(street) ?? perStreet.set(street, new Map()).get(street)!;
    for (const [walkId, [ratio]] of Object.entries(walks)) m.set(walkId, (m.get(walkId) ?? 0) + ratio * seg.lengthM);
  }
  const out = new Map<number, StreetCoverage>();
  for (const [street, perWalkM] of perStreet) {
    const info = index.streets[street];
    const lengthM = info.lengthM;
    if (info.park) {
      // Allées d'un parc : le cumul de toutes les marches.
      let lastAt: number | null = null, bestWalkId = '', best = -1;
      const doneM = cumulativeDoneM(info.segmentIds, raw, streets);
      for (const [walkId, m] of perWalkM) {
        if (m > best) { best = m; bestWalkId = walkId; }
        lastAt = Math.max(lastAt ?? 0, raw.walkDates[walkId] ?? 0);
      }
      const status = lengthM > 0 ? parkStatus(doneM / lengthM) : null;
      out.set(street, { street, status, lengthM, bestWalkId, bestM: doneM, perWalkM, passages: perWalkM.size, lastAt });
      continue;
    }
    let bestWalkId = '', bestM = -1, passages = 0, lastAt: number | null = null;
    for (const [walkId, m] of perWalkM) {
      if (m > bestM) { bestM = m; bestWalkId = walkId; }
      if (m / lengthM >= PINK_MIN_RATIO || m >= PINK_MIN_METERS) {
        passages++;
        lastAt = Math.max(lastAt ?? 0, raw.walkDates[walkId] ?? 0);
      }
    }
    out.set(street, { street, status: statusFor(bestM, lengthM), lengthM, bestWalkId, bestM, perWalkM, passages, lastAt });
  }
  return out;
}
