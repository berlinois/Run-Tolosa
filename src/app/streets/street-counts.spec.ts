import { nextPalier, statusFor, streetPaliers } from './matcher';
import { parkPaliers, parkStatus } from './street-coverage';
import { computeStreetCoverage, type RawCoverage } from './street-coverage';
import { buildStreetIndex } from './street-index';
import type { StreetSegment, Streets } from './streets';
import { changesBetween, countsOnMap, isRoadWay, isStreet, rawUntil, statusChange, streetShare, totalsOf } from './street-counts';

const seg = (id: string, name: string, a: [number, number], b: [number, number], lengthM: number): StreetSegment => ({
  id, name, highway: 'residential', district: 'Q', lengthM, coords: [a, b], bbox: [0, 0, 1, 1],
});
// Rue A, Rue B, un chemin sans nom de 80 m (compte sur la carte, pas en rues), un petit chemin de 20 m (ne compte pas).
const segs = [
  seg('a1', 'Rue A', [0, 0], [1, 0], 100), seg('b1', 'Rue B', [5, 5], [6, 5], 200),
  seg('x', '', [7, 7], [7, 8], 80), seg('y', '', [9, 9], [9, 10], 20),
];
const streets: Streets = { version: 't', segments: segs, byId: new Map(segs.map((s) => [s.id, s])) };
const index = buildStreetIndex(streets);
const info = (id: string) => index.streets[index.streetOf.get(id)!];

describe('street-counts : les fonctions racines des compteurs', () => {
  it('voie sur la carte, voie de la ville, rue', () => {
    expect([countsOnMap(info('a1')), isRoadWay(info('a1')), isStreet(info('a1'))]).toEqual([true, true, true]);
    expect([countsOnMap(info('x')), isRoadWay(info('x')), isStreet(info('x'))]).toEqual([true, true, false]);
    expect([countsOnMap(info('y')), isRoadWay(info('y')), isStreet(info('y'))]).toEqual([false, false, false]);
  });

  it('changements de statut', () => {
    expect([statusChange(null, 'pink'), statusChange(null, 'gold'), statusChange('pink', 'gold')]).toEqual(['np', 'ng', 'pg']);
    expect([statusChange('gold', 'gold'), statusChange('pink', 'pink'), statusChange(null, null)]).toEqual([null, null, null]);
  });

  it('changements, totaux et part de Toulouse ne comptent que les rues', () => {
    const raw: RawCoverage = { walkDates: { w1: 10, w2: 20 }, segments: { a1: { w1: [0.5, '1'], w2: [1, '1'] }, x: { w2: [1, '1'] } } };
    const before = computeStreetCoverage(rawUntil(raw, 15), index, streets);
    const after = computeStreetCoverage(raw, index, streets);
    expect(changesBetween(before, after, index).streets).toEqual({ np: 0, ng: 0, pg: 1 }); // le chemin x ne compte pas
    const t = totalsOf(after, index);
    expect([t.streets, t.gold, t.pink]).toEqual([2, 1, 0]);
    expect(streetShare(t)).toBe(0.5);
  });

  it('rawUntil garde les marches finies avant la date', () => {
    const raw: RawCoverage = { walkDates: { w1: 10, w2: 20 }, segments: { a1: { w1: [1, '1'] }, b1: { w2: [1, '1'] } } };
    const r = rawUntil(raw, 15);
    expect(Object.keys(r.walkDates)).toEqual(['w1']);
    expect(Object.keys(r.segments)).toEqual(['a1']);
  });
});

describe('paliers (barre des fiches rue et parc)', () => {
  it('rue : les paliers tombent exactement là où statusFor change de couleur', () => {
    for (const L of [8, 15, 40, 120, 310, 999, 2000, 4500]) {
      const p = streetPaliers(L);
      expect(statusFor(p.goldM, L), `doré ${L} m`).toBe('gold');
      expect(statusFor(p.goldM - 0.5, L), `pas doré ${L} m`).not.toBe('gold');
      expect(statusFor(p.pinkM, L), `rose ${L} m`).not.toBeNull();
      expect(statusFor(p.pinkM - 0.5, L), `pas rose ${L} m`).toBeNull();
    }
  });
  it('rue longue : le rose vient du plancher de 300 m', () => {
    expect(streetPaliers(2000)).toMatchObject({ pinkM: 300, pinkByMeters: true });
    expect(streetPaliers(310).pinkByMeters).toBe(false);
  });
  it('parc : mêmes seuils que parkStatus', () => {
    const p = parkPaliers(2900);
    expect(parkStatus(p.goldM / 2900)).toBe('gold');
    expect(parkStatus((p.goldM - 1) / 2900)).toBe('pink');
    expect(parkStatus((p.pinkM - 1) / 2900)).toBeNull();
  });
  it('prochain palier', () => {
    const p = streetPaliers(310);
    expect(nextPalier(240, 'pink', p)!.to).toBe('gold');
    expect(Math.round(nextPalier(240, 'pink', p)!.leftM)).toBe(51);
    expect(nextPalier(50, null, p)).toEqual({ to: 'pink', leftM: p.pinkM - 50 });
    expect(nextPalier(310, 'gold', p)).toBeNull();
  });
});

