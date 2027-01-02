import { quartierAt, type QuartierShape } from '../stats/stats';
import { districtMembership, segmentMidpoint } from './district-membership';
import type { StreetSegment, Streets } from './streets';

const seg = (id: string, coords: [number, number][]): StreetSegment => ({
  id, name: 'Rue', highway: 'residential', district: '', lengthM: 100, coords,
  bbox: [Math.min(...coords.map((c) => c[0])), Math.min(...coords.map((c) => c[1])), Math.max(...coords.map((c) => c[0])), Math.max(...coords.map((c) => c[1]))],
});
// Deux quartiers côte à côte (frontière x = 1) ; A a un trou (un parc, par exemple).
const shapes: QuartierShape[] = [
  { name: 'A', rings: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], [[0.2, 0.2], [0.4, 0.2], [0.4, 0.4], [0.2, 0.4], [0.2, 0.2]]] },
  { name: 'B', rings: [[[1, 0], [2, 0], [2, 1], [1, 1], [1, 0]]] },
];

describe('appartenance des tronçons aux quartiers (règle unique)', () => {
  it('milieu : sommet central, ou milieu des deux sommets centraux', () => {
    expect(segmentMidpoint([[0, 0], [1, 0], [5, 0]])).toEqual([1, 0]);
    expect(segmentMidpoint([[0, 0], [2, 0], [4, 0], [9, 0]])).toEqual([3, 0]);
  });

  it('range chaque tronçon dans le quartier qui contient son milieu, comme « le quartier sous mes pieds »', () => {
    const segs = [
      seg('dedans', [[0.6, 0.5], [0.8, 0.5]]),
      seg('frontiere', [[0.7, 0.5], [1.5, 0.5]]), // milieu x = 1,1 : côté B
      seg('trou', [[0.25, 0.3], [0.35, 0.3]]),
      seg('dehors', [[5, 5], [6, 5]]),
    ];
    const streets: Streets = { version: 't', segments: segs, byId: new Map(segs.map((s) => [s.id, s])) };
    const m = districtMembership(streets, shapes);
    expect(m.ids).toEqual({ A: ['dedans'], B: ['frontiere'] });
    expect(m.of.get('trou')).toBeUndefined();
    expect(m.of.get('dehors')).toBeUndefined();
    for (const s of segs) expect(m.of.get(s.id) ?? null).toBe(quartierAt(shapes, segmentMidpoint(s.coords)));
  });
});
