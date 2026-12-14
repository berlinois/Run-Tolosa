import type { CoverageContext } from '../streets/coverage.store';
import { computeStreetCoverage, type RawCoverage } from '../streets/street-coverage';
import { buildStreetIndex } from '../streets/street-index';
import type { StreetSegment, Streets } from '../streets/streets';
import type { Walk } from '../tracking/model';
import { citySummary, quartierAt, rawUntil, streetGains, streetShare, weekSummary } from './stats';

const seg = (id: string, name: string, a: [number, number], b: [number, number], lengthM: number): StreetSegment => ({
  id, name, highway: 'residential', district: 'Q', lengthM, coords: [a, b], bbox: [0, 0, 1, 1],
});
// Rue A (2 tronçons), Rue B, Rue C, un chemin sans nom (pas une « rue » des compteurs).
const segs = [
  seg('a1', 'Rue A', [0, 0], [1, 0], 100), seg('a2', 'Rue A', [1, 0], [2, 0], 100),
  seg('b1', 'Rue B', [5, 5], [6, 5], 200), seg('c1', 'Rue C', [8, 8], [9, 8], 50), seg('x', '', [7, 7], [7, 8], 80),
];
const streets: Streets = { version: 't', segments: segs, byId: new Map(segs.map((s) => [s.id, s])) };
const index = buildStreetIndex(streets);

const DAY = 86_400_000;
const now = new Date(2026, 11, 14, 12).getTime(); // lundi 14 décembre 2026, midi
const ago = (days: number) => now - days * DAY;

// w1 il y a 10 jours : Rue A dorée. w2 il y a 2 jours : Rue B rose, Rue C dorée, chemin.
const raw: RawCoverage = {
  walkDates: { w1: ago(10), w2: ago(2) },
  segments: {
    a1: { w1: [1, '1'] }, a2: { w1: [1, '1'] },
    b1: { w2: [0.5, '1'] }, c1: { w2: [1, '1'] }, x: { w2: [1, '1'] },
  },
};
const ctx: CoverageContext = { streets, index, raw, byStreet: computeStreetCoverage(raw, index, streets) };
const walk = (id: string, startedAt: number, distanceM: number): Walk =>
  ({ id, startedAt, endedAt: startedAt + 3_600_000, status: 'processed', distanceM, pointCount: 100, processedWith: null });

describe('stats en rues (coin et bloc Toulouse)', () => {
  it('rawUntil garde les marches finies avant la date', () => {
    const r = rawUntil(raw, ago(5));
    expect(Object.keys(r.walkDates)).toEqual(['w1']);
    expect(Object.keys(r.segments)).toEqual(['a1', 'a2']);
  });

  it('rues gagnées : devenues dorées, ou passées de rien à rose ; pas le chemin sans nom', () => {
    const before = computeStreetCoverage(rawUntil(raw, ago(5)), index, streets);
    expect(streetGains(before, ctx.byStreet, index)).toEqual({ gold: 1, pink: 1 });
  });

  it('7 jours glissants : km par jour, gains, et les 7 jours d\'avant', () => {
    const w = weekSummary(ctx, [walk('w1', ago(10), 3000), walk('w2', ago(2), 4200), walk('w3', ago(0), 800)], now);
    expect(w.days.map((d) => d.letter).join('')).toBe('MMJVSDL'); // mardi 8 → lundi 14
    expect(w.days[6].today).toBe(true);
    expect(w.days.map((d) => d.km)).toEqual([0, 0, 0, 0, 4.2, 0, 0.8]);
    expect([w.walks, w.km]).toEqual([2, 5]);
    expect(w.gains).toEqual({ gold: 1, pink: 1 });
    expect(w.prev).toEqual({ walks: 1, km: 3, gains: { gold: 1, pink: 0 } });
  });

  it('bilan de Toulouse en rues, quartier le plus avancé', () => {
    const c = citySummary(ctx, { Sud: ['c1', 'x'], Nord: ['a1', 'a2', 'b1'], Vide: [] });
    expect([c.streets, c.gold, c.pink]).toEqual([3, 2, 1]);
    expect([c.quartiers, c.quartiersStarted]).toEqual([3, 2]);
    expect(c.best?.name).toBe('Nord'); // 100 % des deux côtés : 2 rues contre 1
    expect(streetShare(c)).toBe(100);
  });

  it('quartier sous un point (contours fermés, trou compris)', () => {
    const shapes = [
      { name: 'Troué', rings: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] },
      { name: 'Centre', rings: [[[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] },
    ];
    expect(quartierAt(shapes, [1, 1])).toBe('Troué');
    expect(quartierAt(shapes, [5, 5])).toBe('Centre');
    expect(quartierAt(shapes, [20, 20])).toBeNull();
  });
});
