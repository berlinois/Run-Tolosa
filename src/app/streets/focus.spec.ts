import type { CoverageContext } from './coverage.store';
import { FOCUS_START, farEnd, focusTargetAt, stepFocus, type FocusPark, type FocusState } from './focus';
import { buildStreetIndex, STREET_INDEX_DEFAULTS } from './street-index';
import { computeStreetCoverage, type RawCoverage } from './street-coverage';
import type { StreetSegment, Streets } from './streets';

const M_LON = 1 / 80_500; // 1 m en longitude (Toulouse)
const M = 1 / 111_320; // 1 m en latitude
/** Tronçon est-ouest de `len` mètres partant de (x, y). */
const ew = (id: string, x: number, y: number, len: number, highway = 'residential', name = ''): StreetSegment => ({
  id, name, highway, district: '', lengthM: len, coords: [[x, y], [x + len * M_LON, y]], bbox: [x, y, x + len * M_LON, y],
});
/** Tronçon nord-sud de `len` mètres partant de (x, y). */
const ns = (id: string, x: number, y: number, len: number, name: string): StreetSegment => ({
  id, name, highway: 'residential', district: '', lengthM: len, coords: [[x, y], [x, y + len * M]], bbox: [x, y, x, y + len * M],
});

// Rue A (est-ouest, 200 m) croisée en son milieu par la rue B (nord-sud), un petit chemin isolé,
// et un parc avec une allée.
const X = 1.4, Y = 43.6;
const a1 = ew('a1', X, Y, 100, 'residential', 'Rue A');
const a2 = ew('a2', X + 100 * M_LON, Y, 100, 'residential', 'Rue A');
const b1 = ns('b1', X + 100 * M_LON, Y - 100 * M, 100, 'Rue B');
const b2 = ns('b2', X + 100 * M_LON, Y, 100, 'Rue B');
const petit = ew('c', X + 500 * M_LON, Y, 15, 'footway');
const allee = ew('p', X + 1000 * M_LON, Y, 80, 'footway', 'Allée du parc');
const all = [a1, a2, b1, b2, petit, allee];
const streets: Streets = { version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) };
const index = buildStreetIndex(streets, STREET_INDEX_DEFAULTS, null, [{ id: 'p1', name: 'Jardin', segmentIds: ['p'] }], new Set());
const raw: RawCoverage = { walkDates: {}, segments: {} };
const ctx: CoverageContext = { streets, index, raw, byStreet: computeStreetCoverage(raw, index, streets) };
const px = X + 990 * M_LON, px2 = X + 1100 * M_LON;
const parks: FocusPark[] = [{ id: 'p1', name: 'Jardin', rings: [[[px, Y - 50 * M], [px2, Y - 50 * M], [px2, Y + 50 * M], [px, Y + 50 * M], [px, Y - 50 * M]]] }];

const at = (dx: number, dy = 0): [number, number] => [X + dx * M_LON, Y + dy * M];
const walk = (pts: [number, number][], s: FocusState = FOCUS_START) =>
  pts.reduce((st, p) => stepFocus(st, p, focusTargetAt(ctx, p, parks)), s);

describe('mode Focus : rue sous mes pieds', () => {
  it('la rue la plus proche, entière', () => {
    const t = focusTargetAt(ctx, at(30, 5), parks);
    expect(t?.name).toBe('Rue A');
    expect(t?.lines.length).toBe(1); // les deux tronçons recollés
  });

  it('un petit chemin ne compte pas ; trop loin de tout : rien', () => {
    expect(focusTargetAt(ctx, at(505, 2), parks)).toBeNull();
    expect(focusTargetAt(ctx, at(30, 60), parks)).toBeNull();
  });

  it('dans un parc : le parc entier, par son allée ou loin des allées', () => {
    expect(focusTargetAt(ctx, at(1010, 3), parks)?.key).toBe('parc:p1');
    expect(focusTargetAt(ctx, at(1050, 40), parks)?.key).toBe('parc:p1');
  });
});

describe('mode Focus : changement de rue', () => {
  it('la première rue est adoptée tout de suite', () => {
    expect(walk([at(10)]).current?.name).toBe('Rue A');
  });

  it('au carrefour, on garde la rue précédente', () => {
    // Sur A vers l'est, puis on traverse le carrefour (quelques mètres plus près de B).
    const s = walk([at(60), at(80), at(95), at(100, 2), at(105), at(120)]);
    expect(s.current?.name).toBe('Rue A');
  });

  it('après 20 m sur une autre rue, on en change', () => {
    const s1 = walk([at(60), at(80), at(100), at(100, 15)]);
    expect(s1.current?.name).toBe('Rue A');
    const s2 = walk([at(100, 25), at(100, 40)], s1);
    expect(s2.current?.name).toBe('Rue B');
  });

  it('sans voie sous les pieds, rien ne change', () => {
    const s = walk([at(10), at(30, 60)]);
    expect(s.current?.name).toBe('Rue A');
  });
});

describe('mode Focus : bout de la rue', () => {
  it('le bout le plus loin de moi', () => {
    const lines = focusTargetAt(ctx, at(10), parks)!.lines;
    expect(farEnd(lines, at(10))![0]).toBeCloseTo(X + 200 * M_LON, 9);
  });
});
