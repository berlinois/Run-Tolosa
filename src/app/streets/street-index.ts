import type { Streets } from './streets';

/** Une rue = tronçons de même nom, voisins (extrémités proches), ou un chemin sans nom d'un seul tenant. */
export interface StreetInfo {
  name: string;
  segmentIds: string[];
  lengthM: number;
  /**
   * Petit chemin sans nom (bout de trottoir, de piste cyclable, marches…) : ni coloré,
   * ni compté comme une rue. Ses tronçons servent encore aux parcs.
   */
  minor: boolean;
}

export interface StreetIndex {
  streets: StreetInfo[];
  /** Tronçon → indice de sa rue dans `streets`. */
  streetOf: Map<string, number>;
}

export interface StreetIndexOptions {
  /** Deux tronçons de même nom dont des extrémités sont à moins de cette distance sont la même rue. */
  joinM: number;
  /** Un chemin sans nom plus court que ça n'est pas une rue (minor). */
  minPathM: number;
}

/** Réglages par défaut (à valider). */
export const STREET_INDEX_DEFAULTS: StreetIndexOptions = { joinM: 0, minPathM: 0 };

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = 80_500; // à la latitude de Toulouse

/**
 * Regroupe les tronçons en rues :
 *  - même nom et extrémités à moins de `joinM` (chaussées séparées, pont, place…) ;
 *  - sans nom : tronçons qui se suivent (extrémité partagée par eux deux seulement),
 *    pour qu'un long chemin coupé à chaque croisement reste un seul chemin ;
 *  - un chemin sans nom de moins de `minPathM` est marqué `minor`.
 */
export function buildStreetIndex(streets: Streets, opts: StreetIndexOptions = STREET_INDEX_DEFAULTS): StreetIndex {
  const segs = streets.segments;
  const parent = segs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => { parent[find(a)] = find(b); };
  const key = (p: [number, number]) => `${p[0]},${p[1]}`;

  // Nombre de tronçons (tous) à chaque extrémité.
  const degree = new Map<string, number[]>();
  segs.forEach((s, i) => {
    for (const p of [s.coords[0], s.coords[s.coords.length - 1]]) {
      const k = key(p);
      (degree.get(k) ?? degree.set(k, []).get(k)!).push(i);
    }
  });

  // Rues nommées : même nom, extrémités identiques ou à moins de joinM (grille de cases de joinM).
  const cell = Math.max(opts.joinM, 1);
  const grid = new Map<string, { i: number; p: [number, number] }[]>();
  segs.forEach((s, i) => {
    if (!s.name) return;
    for (const p of [s.coords[0], s.coords[s.coords.length - 1]]) {
      const gx = Math.floor((p[0] * M_PER_DEG_LON) / cell), gy = Math.floor((p[1] * M_PER_DEG_LAT) / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const o of grid.get(`${s.name}|${gx + dx},${gy + dy}`) ?? []) {
          const d = Math.hypot((p[0] - o.p[0]) * M_PER_DEG_LON, (p[1] - o.p[1]) * M_PER_DEG_LAT);
          if (d <= opts.joinM + 1e-6) union(i, o.i);
        }
      }
      const k = `${s.name}|${gx},${gy}`;
      (grid.get(k) ?? grid.set(k, []).get(k)!).push({ i, p });
    }
  });

  // Chemins sans nom : on recolle les tronçons qui se suivent (exactement deux à cette extrémité).
  for (const list of degree.values()) {
    if (list.length === 2 && !segs[list[0]].name && !segs[list[1]].name && list[0] !== list[1]) union(list[0], list[1]);
  }

  const byRoot = new Map<number, number>();
  const out: StreetInfo[] = [];
  const streetOf = new Map<string, number>();
  segs.forEach((s, i) => {
    const root = find(i);
    let idx = byRoot.get(root);
    if (idx === undefined) {
      idx = out.length;
      byRoot.set(root, idx);
      out.push({ name: s.name, segmentIds: [], lengthM: 0, minor: false });
    }
    out[idx].segmentIds.push(s.id);
    out[idx].lengthM += s.lengthM;
    streetOf.set(s.id, idx);
  });
  for (const st of out) st.minor = !st.name && st.lengthM < opts.minPathM;
  return { streets: out, streetOf };
}
