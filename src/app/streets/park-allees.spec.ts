import { buildStreetIndex, STREET_INDEX_DEFAULTS } from './street-index';
import { computeStreetCoverage, type RawCoverage } from './street-coverage';
import type { StreetSegment, Streets } from './streets';

/** Petit tronçon est-ouest de `len` mètres, à la latitude `y`. */
const seg = (id: string, x: number, y: number, len: number, highway = 'footway', name = ''): StreetSegment => {
  const dx = len / 80_500;
  return { id, name, highway, district: '', lengthM: len, coords: [[x, y], [x + dx, y]], bbox: [x, y, x + dx, y] };
};
const mask = (n: number, done: number) => '1'.repeat(done) + '0'.repeat(n - done);

// Un parc : 4 petites allées de 25 m (moins que le minimum de 50 m d'un chemin sans nom),
// une rue qui le longe à 10 m (sans l'exception, les allées en seraient des trottoirs).
const allees = [seg('a1', 1.4, 43.6, 25), seg('a2', 1.401, 43.6, 25), seg('a3', 1.402, 43.6, 25), seg('a4', 1.403, 43.6, 25)];
const road = seg('r', 1.4, 43.60009, 200, 'residential', 'Boulingrin');
const all = [...allees, road];
const streets: Streets = { version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) };
const parks = [{ id: 'p1', name: 'Jardin test', segmentIds: allees.map((s) => s.id) }];

describe('exception des parcs', () => {
  const index = buildStreetIndex(streets, STREET_INDEX_DEFAULTS, null, parks);
  const parkStreet = index.streetOf.get('a1')!;

  it('toutes les allées du parc forment une seule « rue », ni mineure ni trottoir', () => {
    const info = index.streets[parkStreet];
    expect(info.park).toBe('p1');
    expect(info.minor).toBe(false);
    expect(info.segmentIds).toEqual(['a1', 'a2', 'a3', 'a4']);
    expect(index.sides.has('a1')).toBe(false);
    expect(index.streets[index.streetOf.get('r')!].park).toBeUndefined();
  });

  it('statut sur le cumul des marches : 30 % rose, 80 % doré', () => {
    const one: RawCoverage = { walkDates: { w1: 1 }, segments: { a1: { w1: [1, mask(6, 6)] }, a2: { w1: [0.5, mask(6, 3)] } } };
    expect(computeStreetCoverage(one, index, streets).get(parkStreet)?.status).toBe('pink');
    const two: RawCoverage = {
      walkDates: { w1: 1, w2: 2 },
      segments: { a1: { w1: [1, mask(6, 6)] }, a2: { w1: [1, mask(6, 6)] }, a3: { w2: [1, mask(6, 6)] }, a4: { w2: [0.5, mask(6, 3)] } },
    };
    expect(computeStreetCoverage(two, index, streets).get(parkStreet)?.status).toBe('gold');
  });
});
