import type { Feature, Polygon, Position } from 'geojson';

/**
 * Voile autour d'un quartier filtré : le monde entier moins le quartier.
 *
 * Les contours de petits quartiers sont des morceaux de frontière (les bords internes
 * entre IRIS ont été retirés) : on les recolle par leurs extrémités en anneaux fermés.
 * Les morceaux qui ne se referment pas sont ignorés.
 */
export function joinRings(lines: readonly Position[][]): Position[][] {
  const k = (p: Position) => `${p[0]},${p[1]}`;
  const pool = lines.filter((l) => l.length > 1).map((l) => l.slice());
  const rings: Position[][] = [];
  while (pool.length) {
    const ring = pool.shift()!;
    for (let guard = 0; k(ring[0]) !== k(ring[ring.length - 1]) && guard < 10_000; guard++) {
      const end = k(ring[ring.length - 1]);
      const i = pool.findIndex((l) => k(l[0]) === end || k(l[l.length - 1]) === end);
      if (i < 0) break;
      const next = pool.splice(i, 1)[0];
      ring.push(...(k(next[0]) === end ? next : next.reverse()).slice(1));
    }
    if (ring.length >= 4 && k(ring[0]) === k(ring[ring.length - 1])) rings.push(ring);
  }
  return rings;
}

/** Aire signée (positive = sens anti-horaire, en lon/lat). */
function signedArea(r: Position[]): number {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a / 2;
}

function inside([x, y]: Position, r: Position[]): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/**
 * Anneaux du quartier orientés pour le voile : un anneau contenu dans un nombre pair
 * d'autres anneaux est un trou du voile (sens horaire), sinon (enclave) il est voilé
 * (anti-horaire, comme le grand rectangle).
 */
export function orientedRings(lines: readonly Position[][]): Position[][] {
  const rings = joinRings(lines);
  return rings.map((r) => {
    const depth = rings.filter((o) => o !== r && inside(r[0], o)).length;
    const wantCcw = depth % 2 === 1;
    return (signedArea(r) > 0) === wantCcw ? r : [...r].reverse();
  });
}

const WORLD: Position[] = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];

export function districtMask(lines: readonly Position[][]): Feature<Polygon> {
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [WORLD, ...orientedRings(lines)] } };
}
