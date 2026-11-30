import { districtMask, joinRings, orientedRings } from './district-mask';

const area = (r: number[][]) => r.slice(0, -1).reduce((a, p, i) => a + p[0] * r[i + 1][1] - r[i + 1][0] * p[1], 0);

describe('district-mask', () => {
  it('recolle les morceaux de contour en anneau fermé, même à l\'envers', () => {
    const rings = joinRings([[[0, 0], [1, 0], [1, 1]], [[0, 0], [0, 1], [1, 1]]]);
    expect(rings).toEqual([[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]);
  });

  it('ignore un morceau qui ne se referme pas', () => {
    expect(joinRings([[[0, 0], [1, 0], [2, 0]]])).toEqual([]);
  });

  it('quartier = trou du voile (sens horaire), enclave = voilée (anti-horaire)', () => {
    const outer = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
    const enclave = [[4, 4], [4, 6], [6, 6], [6, 4], [4, 4]];
    const [o, e] = orientedRings([outer, enclave]);
    expect(area(o)).toBeLessThan(0);
    expect(area(e)).toBeGreaterThan(0);
    const mask = districtMask([outer]);
    expect(mask.geometry.coordinates.length).toBe(2);
    expect(area(mask.geometry.coordinates[0])).toBeGreaterThan(0); // le monde, anti-horaire
  });
});
