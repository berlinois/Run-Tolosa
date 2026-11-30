import type { RawCoverage } from '../streets/street-coverage';
import type { StreetSegment, Streets } from '../streets/streets';
import { parkPaths, parkProgress, type ParkProps } from './park-progress';

const seg = (id: string, lengthM: number, x: number): StreetSegment => ({
  id, name: '', highway: 'footway', district: '', lengthM, coords: [[x, 43.6], [x + 0.001, 43.6]], bbox: [x, 43.6, x + 0.001, 43.6],
});
const segs = [seg('a', 100, 1.40), seg('b', 100, 1.41), seg('c', 100, 1.42), seg('d', 100, 1.43)];
const streets: Streets = { version: 't', segments: segs, byId: new Map(segs.map((s) => [s.id, s])) };
const park: ParkProps = { id: 'w1', name: 'Jardin test', areaM2: 10_000, pathM: 400, segmentIds: ['a', 'b', 'c', 'd'] };
const full = '1'.repeat(10), none = '0'.repeat(10), half = '1'.repeat(5) + '0'.repeat(5), otherHalf = '0'.repeat(5) + '1'.repeat(5);

describe('parkProgress', () => {
  it('cumule les marches : deux moitiés faites par deux marches = tronçon fait', () => {
    const raw: RawCoverage = { walkDates: { w1: 1, w2: 2 }, segments: { a: { w1: [0.5, half], w2: [0.5, otherHalf] }, b: { w2: [1, full] } } };
    const p = parkProgress(park, raw, streets);
    expect(p.doneM).toBeCloseTo(200);
    expect(p.validated).toBe(true); // 200 / 400 = 50 %
  });

  it('moins de la moitié des allées : pas validé', () => {
    const raw: RawCoverage = { walkDates: { w1: 1 }, segments: { a: { w1: [1, full] }, b: { w1: [0.5, half] }, c: { w1: [0, none] } } };
    const p = parkProgress(park, raw, streets);
    expect(p.ratio).toBeCloseTo(0.375);
    expect(p.validated).toBe(false);
  });

  it('allées pour la sélection : chaque tronçon, plus ses morceaux faits', () => {
    const raw: RawCoverage = { walkDates: { w1: 1 }, segments: { a: { w1: [1, full] } } };
    const fc = parkPaths(park, raw, streets);
    expect(fc.features.filter((f) => !f.properties?.['done'])).toHaveLength(4);
    expect(fc.features.filter((f) => f.properties?.['done'])).toHaveLength(1);
  });
});
