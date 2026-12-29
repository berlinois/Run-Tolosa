import { SIDE_PATH_DEFAULTS, findSidePaths, type SideMap, type SidePathOptions } from './side-paths';
import type { Streets } from './streets';
import { findTwins } from './twins';

/** Une rue = tronçons de même nom, voisins (extrémités proches), ou un chemin sans nom d'un seul tenant. */
export interface StreetInfo {
  name: string;
  segmentIds: string[];
  lengthM: number;
  /**
   * Petit chemin sans nom (bout de trottoir, de piste cyclable, marches…), ou voie d'un terrain
   * fermé au public (terrains.json) : ni coloré, ni compté comme une rue.
   */
  minor: boolean;
  /**
   * Allées d'un parc (exception validée le 02/12/2026) : toutes les voies piétonnes à l'intérieur
   * du parc forment UNE « rue » à part, jugée sur le cumul des marches (street-coverage.ts).
   * Ni minimum de longueur, ni rattachement, ni règle des trottoirs. Jamais comptée comme une rue.
   */
  park?: string;
}

/** Allées d'un parc : voies piétonnes (pas les vraies rues) dont le milieu est dans le parc. */
export interface ParkAllees {
  id: string;
  name: string;
  segmentIds: string[];
}

export interface StreetIndex {
  streets: StreetInfo[];
  /** Tronçon → indice de sa rue dans `streets`. */
  streetOf: Map<string, number>;
  /** Voies d'accompagnement (trottoirs, pistes le long d'une rue) : échantillon → échantillon de la rue. */
  sides: SideMap;
  /** Chaussées jumelles (twins.ts) : échantillon d'une chaussée → échantillon de l'autre. */
  twins: SideMap;
}

export interface StreetIndexOptions {
  /** Deux tronçons de même nom dont des extrémités sont à moins de cette distance sont la même rue. */
  joinM: number;
  /** Un chemin sans nom plus court que ça n'est pas une rue (minor). */
  minPathM: number;
  /**
   * Un court chemin sans nom (< minPathM) collé au bout d'une rue nommée et dans son
   * prolongement (écart d'angle ≤ attachDeg) est rattaché à cette rue au lieu d'être retiré.
   * 0 = jamais.
   */
  attachDeg: number;
  /** Écart maximal (m) entre le bout de la rue et le chemin rattaché (une chaussée à traverser). */
  attachGapM: number;
  /** Voies d'accompagnement (voir side-paths.ts). */
  side: SidePathOptions;
}

/**
 * Réglages validés le 01/12/2026 : chemin sans nom compté à partir de 50 m ; un plus court, dans
 * l'axe d'une rue (± 40°) et à moins de 12 m de son bout (la marge GPS), lui est rattaché.
 * Les morceaux de même nom ne sont recollés que s'ils se touchent (chaussées séparées : deux rues).
 */
export const STREET_INDEX_DEFAULTS: StreetIndexOptions = { joinM: 0, minPathM: 50, attachDeg: 40, attachGapM: 12, side: SIDE_PATH_DEFAULTS };

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = 80_500; // à la latitude de Toulouse

/**
 * Regroupe les tronçons en rues :
 *  - même nom et extrémités à moins de `joinM` (chaussées séparées, pont, place…) ;
 *  - sans nom : tronçons qui se suivent (extrémité partagée par eux deux seulement),
 *    pour qu'un long chemin coupé à chaque croisement reste un seul chemin ;
 *  - un chemin sans nom de moins de `minPathM` est marqué `minor`.
 */
/** `precomputedSides` : voies d'accompagnement lues dans trottoirs.json (sinon calculées ici, ~1 s). */
export function buildStreetIndex(
  streets: Streets,
  opts: StreetIndexOptions = STREET_INDEX_DEFAULTS,
  precomputedSides?: SideMap | null,
  parks: readonly ParkAllees[] = [],
  closed: ReadonlySet<string> = new Set(),
): StreetIndex {
  const segs = streets.segments;
  // Allées des parcs : à part, regroupées par parc à la fin.
  const parkOf = new Map<string, ParkAllees>();
  for (const p of parks) for (const id of p.segmentIds) if (!parkOf.has(id)) parkOf.set(id, p);
  const parent = segs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => { parent[find(a)] = find(b); };
  const key = (p: [number, number]) => `${p[0]},${p[1]}`;
  // Trottoirs et pistes le long d'une rue : à part, cachés ; leur parcours compte pour la rue.
  // Une allée de parc n'est jamais le trottoir d'une rue.
  const sides: SideMap = new Map([...(precomputedSides ?? findSidePaths(streets, opts.side))].filter(([id]) => !parkOf.has(id)));
  // Terrains fermés au public (terrains.json) : tronçons à part, jamais une rue. S'ils longent une
  // rue, ils restent ses trottoirs (sides) : les marcher compte pour elle.
  const isClosed = segs.map((s) => closed.has(s.id) && !parkOf.has(s.id));
  // Voie de service qui porte le nom d'une vraie rue (contre-allée, bout d'impasse) : jamais une
  // rue à part ni exigée (une rue dorée ne perd pas sa couleur) ; si elle la longe, c'est son
  // trottoir (sides) et la marcher compte pour elle. Règle validée le 04/12/2026.
  const roadNames = new Set(segs.filter((s) => s.name && s.highway !== 'service').map((s) => s.name));
  const isServicePiece = segs.map((s) => s.highway === 'service' && roadNames.has(s.name) && !parkOf.has(s.id));
  const isSide = segs.map((s, i) => sides.has(s.id) || parkOf.has(s.id) || isClosed[i] || isServicePiece[i]);
  const union0 = union;
  const unionNoSide = (a: number, b: number) => { if (!isSide[a] && !isSide[b]) union0(a, b); };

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
          if (d <= opts.joinM + 1e-6) unionNoSide(i, o.i);
        }
      }
      const k = `${s.name}|${gx},${gy}`;
      (grid.get(k) ?? grid.set(k, []).get(k)!).push({ i, p });
    }
  });

  // Chemins sans nom : on recolle les tronçons qui se suivent (exactement deux à cette extrémité).
  for (const list of degree.values()) {
    if (list.length === 2 && !segs[list[0]].name && !segs[list[1]].name && list[0] !== list[1]) unionNoSide(list[0], list[1]);
  }

  // Courts chemins sans nom dans le prolongement d'une rue nommée : rattachés à elle.
  if (opts.attachDeg > 0) {
    const chainLen = new Map<number, number>();
    segs.forEach((s, i) => { if (!s.name) chainLen.set(find(i), (chainLen.get(find(i)) ?? 0) + s.lengthM); });
    const cosMax = Math.cos((opts.attachDeg * Math.PI) / 180);
    /** Direction (en mètres) en sortant du tronçon par l'extrémité `atEnd`, ou en y entrant (`inward`). */
    const dir = (c: [number, number][], atEnd: boolean, inward: boolean): [number, number] => {
      const a = atEnd ? c[c.length - 1] : c[0], b = atEnd ? c[c.length - 2] : c[1];
      const v: [number, number] = [(a[0] - b[0]) * M_PER_DEG_LON, (a[1] - b[1]) * M_PER_DEG_LAT];
      const n = Math.hypot(v[0], v[1]) || 1;
      return inward ? [-v[0] / n, -v[1] / n] : [v[0] / n, v[1] / n];
    };
    // Bouts de rues nommées (là où la rue s'arrête), avec leur direction en sortant.
    const gap = Math.max(opts.attachGapM, 0);
    const endCell = Math.max(gap, 1);
    const ends = new Map<string, { j: number; p: [number, number]; d: [number, number] }[]>();
    segs.forEach((n, j) => {
      if (!n.name) return;
      for (const atEnd of [false, true]) {
        const p = atEnd ? n.coords[n.coords.length - 1] : n.coords[0];
        if ((degree.get(key(p)) ?? []).filter((k) => segs[k].name === n.name).length !== 1) continue;
        const gx = Math.floor((p[0] * M_PER_DEG_LON) / endCell), gy = Math.floor((p[1] * M_PER_DEG_LAT) / endCell);
        const k = `${gx},${gy}`;
        (ends.get(k) ?? ends.set(k, []).get(k)!).push({ j, p, d: dir(n.coords, atEnd, false) });
      }
    });
    const attached = new Set<number>(); // un chemin n'est rattaché qu'à une seule rue (sinon il en souderait deux)
    segs.forEach((u, i) => {
      if (u.name || isSide[i] || attached.has(find(i)) || (chainLen.get(find(i)) ?? 0) >= opts.minPathM) return;
      let best: { j: number; dist: number } | null = null;
      for (const uEnd of [false, true]) {
        const p = uEnd ? u.coords[u.coords.length - 1] : u.coords[0];
        const du = dir(u.coords, uEnd, true); // le chemin part de ce point
        const gx = Math.floor((p[0] * M_PER_DEG_LON) / endCell), gy = Math.floor((p[1] * M_PER_DEG_LAT) / endCell);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          for (const e of ends.get(`${gx + dx},${gy + dy}`) ?? []) {
            const v = [(p[0] - e.p[0]) * M_PER_DEG_LON, (p[1] - e.p[1]) * M_PER_DEG_LAT];
            const dist = Math.hypot(v[0], v[1]);
            if (dist > gap + 1e-6) continue;
            // Le chemin continue la rue : même direction, et l'écart éventuel est lui aussi dans l'axe.
            if (du[0] * e.d[0] + du[1] * e.d[1] < cosMax) continue;
            if (dist > 1 && (v[0] * e.d[0] + v[1] * e.d[1]) / dist < cosMax) continue;
            if (!best || dist < best.dist) best = { j: e.j, dist };
          }
        }
      }
      if (best) {
        attached.add(find(i));
        unionNoSide(i, best.j);
        attached.add(find(i));
      }
    });
  }

  const servicePiece = new Set(segs.filter((_, i) => isServicePiece[i]).map((s) => s.id));
  const byRoot = new Map<number | string, number>();
  const out: StreetInfo[] = [];
  const streetOf = new Map<string, number>();
  segs.forEach((s, i) => {
    const park = parkOf.get(s.id);
    const root: number | string = park ? `parc:${park.id}` : find(i);
    let idx = byRoot.get(root);
    if (idx === undefined) {
      idx = out.length;
      byRoot.set(root, idx);
      out.push(park ? { name: park.name, segmentIds: [], lengthM: 0, minor: false, park: park.id } : { name: s.name, segmentIds: [], lengthM: 0, minor: false });
    }
    out[idx].segmentIds.push(s.id);
    out[idx].lengthM += s.lengthM;
    streetOf.set(s.id, idx);
  });
  for (const st of out) {
    if (st.park) continue;
    st.minor = st.segmentIds.some((id) => closed.has(id) || servicePiece.has(id)) || (!st.name && st.lengthM < opts.minPathM) || st.segmentIds.every((id) => sides.has(id));
  }
  const twins = findTwins(streets, new Set([...closed, ...parkOf.keys()]));
  return { streets: out, streetOf, sides, twins };
}
