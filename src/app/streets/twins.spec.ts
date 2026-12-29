import { matchWalk } from './matcher';
import { buildStreetIndex } from './street-index';
import { computeStreetCoverage, fillGaps, type RawCoverage } from './street-coverage';
import type { StreetSegment, Streets } from './streets';
import type { TrackPoint } from '../tracking/model';

/** Tronçon est-ouest de `len` mètres partant de (x, y). */
const seg = (id: string, x: number, y: number, len: number, highway: string, name: string): StreetSegment => {
  const dx = len / 80_500;
  return { id, name, highway, district: '', lengthM: len, coords: [[x, y], [x + dx, y]], bbox: [x, y, x + dx, y] };
};
/** Tronçon nord-sud. */
const segNS = (id: string, x: number, y: number, len: number, highway: string, name: string): StreetSegment => {
  const dy = len / 111_320;
  return { id, name, highway, district: '', lengthM: len, coords: [[x, y], [x, y + dy]], bbox: [x, y, x, y + dy] };
};
const M = 1 / 111_320; // 1 m en latitude

// Boulevard à deux chaussées (une par sens, 20 m d'écart) ; petite rue en U dont les deux branches
// sont parallèles à 20 m (pas une chaussée double : rue résidentielle).
const nord = seg('w1:0', 1.45, 43.6 + 20 * M, 400, 'primary', 'Boulevard Test');
const sud = seg('w2:0', 1.45, 43.6, 400, 'primary', 'Boulevard Test');
const u1 = seg('w3:0', 1.47, 43.6, 100, 'residential', 'Rue en U');
const u2 = seg('w4:0', 1.47, 43.6 + 20 * M, 100, 'residential', 'Rue en U');
const u3 = segNS('w5:0', 1.47, 43.6, 20, 'residential', 'Rue en U');
const all = [nord, sud, u1, u2, u3];
const streets: Streets = { version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) };
const index = buildStreetIndex(streets);

/** Marche le long du boulevard, `off` m au sud de la chaussée sud (trottoir large). */
const walk = (off: number): TrackPoint[] =>
  Array.from({ length: 41 }, (_, i) => ({ t: i * 1000, lat: 43.6 - off * M, lon: 1.45 + (i * 10) / 80_500, acc: 5 }));

function statusOf(points: TrackPoint[]) {
  const raw: RawCoverage = { walkDates: { w: 1 }, segments: {} };
  for (const m of matchWalk(points, streets.segments, new Set(index.twins.keys()))) raw.segments[m.id] = { w: [m.ratio, m.mask] };
  const byStreet = computeStreetCoverage(fillGaps(raw, index, streets), index, streets);
  return byStreet.get(index.streetOf.get('w1:0')!)?.status ?? null;
}

describe('chaussées jumelles', () => {
  it('reconnaît les deux chaussées d’un boulevard, pas les branches d’une petite rue en U', () => {
    expect([...index.twins.keys()].sort()).toEqual(['w1:0', 'w2:0']);
  });

  it('un seul trottoir dore le boulevard entier', () => {
    expect(statusOf(walk(8))).toBe('gold');
  });

  it('trottoir large : tolérance de 18 m sur une chaussée jumelle', () => {
    expect(statusOf(walk(16))).toBe('gold');
    expect(statusOf(walk(24))).toBeNull();
  });
});
