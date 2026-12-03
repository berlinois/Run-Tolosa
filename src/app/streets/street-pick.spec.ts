import type { CoverageContext } from './coverage.store';
import { buildStreetIndex, STREET_INDEX_DEFAULTS } from './street-index';
import { computeStreetCoverage, type RawCoverage } from './street-coverage';
import { pickStreet } from './street-pick';
import type { StreetSegment, Streets } from './streets';

/** Tronçon est-ouest de `len` mètres partant de (x, y). */
const seg = (id: string, x: number, y: number, len: number, highway = 'footway', name = ''): StreetSegment => {
  const dx = len / 80_500;
  return { id, name, highway, district: '', lengthM: len, coords: [[x, y], [x + dx, y]], bbox: [x, y, x + dx, y] };
};
const end = (s: StreetSegment) => s.coords[1][0];
const M = 1 / 111_320; // 1 m en latitude

// Une rue jamais parcourue en deux tronçons, son trottoir de 20 m juste au nord, un petit chemin isolé,
// une voie d'un terrain fermé, et un parc : une allée nommée en deux tronçons + une allée sans nom.
const r1 = seg('r1', 1.4, 43.6, 100, 'residential', 'Rue des Tests');
const r2 = seg('r2', end(r1), 43.6, 100, 'residential', 'Rue des Tests');
const petit = seg('c', 1.4, 43.6 + 12 * M, 20);
const isole = seg('k', 1.43, 43.6, 20);
const ferme = seg('f', 1.41, 43.6, 120, 'service', 'Allée des Sciences');
const a1 = seg('a1', 1.42, 43.6, 60, 'footway', 'Allée Jules Guesde');
const a2 = seg('a2', end(a1), 43.6, 60, 'footway', 'Allée Jules Guesde');
const a3 = seg('a3', 1.42, 43.6 + 40 * M, 80);
const all = [r1, r2, petit, isole, ferme, a1, a2, a3];
const streets: Streets = { version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) };
const parks = [{ id: 'p1', name: 'Grand Rond', segmentIds: ['a1', 'a2', 'a3'] }];
const index = buildStreetIndex(streets, STREET_INDEX_DEFAULTS, null, parks, new Set(['f']));
const raw: RawCoverage = { walkDates: { w1: 5 }, segments: { a1: { w1: [1, '111111'] } } };
const ctx: CoverageContext = { streets, index, raw, byStreet: computeStreetCoverage(raw, index, streets) };
const ground = (id: string) => (id === 'f' ? { id: 'grandes-ecoles', label: 'Grandes écoles (INSA, ENVT, ISAE…)', kind: 'ferme' as const } : undefined);

describe('mode Rues : voie sous le doigt', () => {
  it('une rue jamais parcourue : toute la rue, « à découvrir »', () => {
    const pick = pickStreet(ctx, [1.4005, 43.6], 15, ground);
    expect(pick?.kind).toBe('street');
    if (pick?.kind !== 'street') return;
    expect(pick.selection.segmentIds.sort()).toEqual(['r1', 'r2']);
    expect(pick.selection.status).toBeNull();
    expect(pick.selection.bestM).toBe(0);
    expect(pick.selection.halo.geometry.coordinates).toHaveLength(1); // un seul trait de bout en bout
  });

  it('un chemin qui ne compte pas ne masque pas la rue voisine, même plus proche du doigt', () => {
    const pick = pickStreet(ctx, [1.4001, 43.6 + 9 * M], 15, ground);
    expect(pick?.kind).toBe('street');
  });

  it('seul sous le doigt, un chemin qui ne compte pas donne un message', () => {
    expect(pickStreet(ctx, [1.4001, 43.6 + 20 * M], 10, ground)).toEqual({ kind: 'ignored', message: 'Trottoir de « Rue des Tests » : il compte pour cette rue.' });
    expect(pickStreet(ctx, [1.4301, 43.6], 10, ground)).toEqual({ kind: 'ignored', message: 'Petit chemin sans nom (moins de 50 m) : il ne compte pas.' });
    expect(pickStreet(ctx, [1.4105, 43.6], 10, ground)).toEqual({ kind: 'ignored', message: 'Terrain fermé au public (grandes écoles) : cette voie ne compte pas.' });
  });

  it("une allée de parc : l'allée seule, pas tout le parc, avec ce qui en a été fait", () => {
    const pick = pickStreet(ctx, [1.4205, 43.6], 10, ground);
    expect(pick?.kind).toBe('street');
    if (pick?.kind !== 'street') return;
    const s = pick.selection;
    expect(s.allee).toBe(true);
    expect(s.segmentIds.sort()).toEqual(['a1', 'a2']);
    expect(s.name).toBe('Allée Jules Guesde');
    expect(s.district).toContain('Grand Rond');
    expect(s.bestM).toBeCloseTo(60);
    expect(s.passages).toBe(1);
    expect(s.lastAt).toBe(5);
  });

  it('rien sous le doigt : rien', () => {
    expect(pickStreet(ctx, [1.5, 43.7], 15, ground)).toBeNull();
  });
});
