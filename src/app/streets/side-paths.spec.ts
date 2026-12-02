import { SIDE_PATH_DEFAULTS, decodeSidePaths, encodeSidePaths, findSidePaths } from './side-paths';
import { buildStreetIndex, STREET_INDEX_DEFAULTS } from './street-index';
import { computeStreetCoverage, type RawCoverage } from './street-coverage';
import { sampleCounts } from './matcher';
import type { StreetSegment, Streets } from './streets';

const seg = (id: string, name: string, highway: string, a: [number, number], b: [number, number], lengthM: number): StreetSegment => ({
  id, name, highway, district: 'Q', lengthM, coords: [a, b],
  bbox: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])],
});
// Rue d'ouest en est (≈ 80 m) ; trottoir parallèle 22 m au nord ; chemin perpendiculaire ; chemin parallèle à 45 m.
const rue = seg('rue', 'Boulevard Test', 'primary', [1.45, 43.6], [1.451, 43.6], 80);
const trottoir = seg('trottoir', '', 'footway', [1.45, 43.6002], [1.451, 43.6002], 80);
const perpendiculaire = seg('perp', '', 'footway', [1.4505, 43.6003], [1.4505, 43.601], 78);
const loin = seg('loin', '', 'footway', [1.45, 43.6004], [1.451, 43.6004], 80);
const all = [rue, trottoir, perpendiculaire, loin];
const streets: Streets = { version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) };

describe('voies d\'accompagnement (30 m, 30°, 60 %)', () => {
  const sides = findSidePaths(streets, SIDE_PATH_DEFAULTS);

  it('un trottoir parallèle et proche est rattaché ; perpendiculaire ou trop loin : non', () => {
    expect([...sides.keys()]).toEqual(['trottoir']);
  });

  it('marcher le trottoir compte comme marcher la rue ; le trottoir n\'est pas une rue', () => {
    const idx = buildStreetIndex(streets);
    expect(idx.streets[idx.streetOf.get('trottoir')!].minor).toBe(true);
    const n = sampleCounts(trottoir.coords).reduce((a, b) => a + b, 0);
    const raw: RawCoverage = { walkDates: { w: 1 }, segments: { trottoir: { w: [1, '1'.repeat(n)] } } };
    const cov = computeStreetCoverage(raw, idx, streets);
    expect(cov.get(idx.streetOf.get('rue')!)?.status).toBe('gold');
    expect(cov.get(idx.streetOf.get('trottoir')!)).toBeUndefined();
  });

  it('fichier précalculé : même résultat, et ignoré si les rues ont changé', () => {
    const file = encodeSidePaths(sides, streets, SIDE_PATH_DEFAULTS);
    expect(decodeSidePaths(file, streets, SIDE_PATH_DEFAULTS)).toEqual(sides);
    expect(decodeSidePaths({ ...file, version: 'autre' }, streets, SIDE_PATH_DEFAULTS)).toBeNull();
    expect(buildStreetIndex(streets, STREET_INDEX_DEFAULTS, decodeSidePaths(file, streets, SIDE_PATH_DEFAULTS)).sides.size).toBe(1);
  });
});
