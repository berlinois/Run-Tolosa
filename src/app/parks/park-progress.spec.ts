import type { RawCoverage } from '../streets/street-coverage';
import type { StreetSegment, Streets } from '../streets/streets';
import { computeStreetCoverage } from '../streets/street-coverage';
import { buildStreetIndex, STREET_INDEX_DEFAULTS } from '../streets/street-index';
import { parkAllees, parkPaths, parksProgress, type ParkProps } from './park-progress';

const seg = (id: string, lengthM: number, x: number): StreetSegment => ({
  id, name: '', highway: 'footway', district: '', lengthM, coords: [[x, 43.6], [x + 0.001, 43.6]], bbox: [x, 43.6, x + 0.001, 43.6],
});
const segs = [seg('a', 100, 1.40), seg('b', 100, 1.41), seg('c', 100, 1.42), seg('d', 100, 1.43)];
const streets: Streets = { version: 't', segments: segs, byId: new Map(segs.map((s) => [s.id, s])) };
const park: ParkProps = { id: 'w1', name: 'Jardin test', areaM2: 10_000, pathM: 400, segmentIds: ['a', 'b', 'c', 'd'] };
/** Avancement lu dans la couverture, comme dans l'appli (une seule source). */
function parkProgress(pk: ParkProps, raw: RawCoverage, st: Streets) {
  const index = buildStreetIndex(st, STREET_INDEX_DEFAULTS, null, [{ id: pk.id, name: pk.name, segmentIds: parkAllees(pk, st) }]);
  return parksProgress(index, computeStreetCoverage(raw, index, st)).get(pk.id)!;
}
const full = '1'.repeat(10), none = '0'.repeat(10), half = '1'.repeat(5) + '0'.repeat(5), otherHalf = '0'.repeat(5) + '1'.repeat(5);

describe('parkProgress', () => {
  it('cumule les marches : deux moitiés faites par deux marches = tronçon fait', () => {
    const raw: RawCoverage = { walkDates: { w1: 1, w2: 2 }, segments: { a: { w1: [0.5, half], w2: [0.5, otherHalf] }, b: { w2: [1, full] } } };
    const p = parkProgress(park, raw, streets);
    expect(p.doneM).toBeCloseTo(200);
    expect(p.passages).toBe(2);
    expect(p.lastAt).toBe(2);
    expect(p.status).toBe('pink'); // 50 % : rose (30 %), pas encore doré (80 %)
    expect(p.validated).toBe(false);
  });

  it('moins de 30 % des allées : pas de couleur', () => {
    const raw: RawCoverage = { walkDates: { w1: 1 }, segments: { a: { w1: [1, full] } } };
    expect(parkProgress(park, raw, streets).status).toBeNull();
  });

  it('80 % des allées, en plusieurs marches : doré, parc validé', () => {
    const raw: RawCoverage = {
      walkDates: { w1: 1, w2: 2 },
      segments: { a: { w1: [1, full] }, b: { w1: [1, full] }, c: { w2: [1, full] }, d: { w2: [0.2, '1'.repeat(2) + '0'.repeat(8)] } },
    };
    const p = parkProgress(park, raw, streets);
    expect(p.ratio).toBeCloseTo(0.8);
    expect(p.status).toBe('gold');
    expect(p.validated).toBe(true);
  });

  it("une vraie rue qui traverse le parc n'est pas une allée", () => {
    const road: StreetSegment = { ...seg('r', 100, 1.44), highway: 'residential', name: 'Rue du Parc' };
    const st: Streets = { version: 't', segments: [...segs, road], byId: new Map([...segs, road].map((s) => [s.id, s])) };
    const p = parkProgress({ ...park, segmentIds: [...park.segmentIds, 'r'] }, { walkDates: {}, segments: {} }, st);
    expect(p.pathM).toBe(400);
  });

  it('allées pour la sélection : chaque tronçon, plus ses morceaux faits', () => {
    const raw: RawCoverage = { walkDates: { w1: 1 }, segments: { a: { w1: [1, full] } } };
    const fc = parkPaths(park.segmentIds, raw, streets);
    expect(fc.features.filter((f) => !f.properties?.['done'])).toHaveLength(4);
    expect(fc.features.filter((f) => f.properties?.['done'])).toHaveLength(1);
  });
});
