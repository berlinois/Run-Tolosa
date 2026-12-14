import type { CoverageContext } from './coverage.store';
import { removedKey, streetPieces } from './removed';
import { buildStreetIndex, STREET_INDEX_DEFAULTS } from './street-index';
import { computeStreetCoverage, type RawCoverage } from './street-coverage';
import { pickWay } from './street-pick';

const pickStreet = (...a: Parameters<typeof pickWay>) => { const h = pickWay(...a); return h && 'street' in h ? h.street : null; };
import type { StreetSegment, Streets } from './streets';

const M_LON = 1 / 80_500; // 1 m en longitude (Toulouse)
const M = 1 / 111_320; // 1 m en latitude
const X = 1.4, Y = 43.6;
const p = (dx: number, dy = 0): [number, number] => [X + dx * M_LON, Y + dy * M];
const seg = (id: string, a: [number, number], b: [number, number], len: number, name: string, highway = 'residential'): StreetSegment => ({
  id, name, highway, district: 'Q', lengthM: len, coords: [a, b],
  bbox: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])],
});

// Rue M d'ouest en est : 0→40 (découpage OSM sans carrefour), 40→80, carrefour avec la rue N en 80,
// 80→88 (8 m), carrefour avec la rue O en 88, puis 88→150 ; un chemin sans nom la prolonge.
const all: StreetSegment[] = [
  seg('m1', p(0), p(40), 40, 'Rue M'),
  seg('m2', p(40), p(80), 40, 'Rue M'),
  seg('m3', p(80), p(88), 8, 'Rue M'),
  seg('m4', p(88), p(150), 62, 'Rue M'),
  seg('n1', p(80), p(80, 100), 100, 'Rue N'),
  seg('o1', p(88), p(88, -100), 100, 'Rue O'),
];
/** Comme CoverageStore : les tronçons retirés sont ajoutés aux terrains fermés de l'index. */
const build = (removed: string[] = []) => {
  const streets: Streets = { version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) };
  const index = buildStreetIndex(streets, STREET_INDEX_DEFAULTS, null, [], new Set(removed));
  const raw: RawCoverage = { walkDates: {}, segments: {} };
  return { streets, index, raw, byStreet: computeStreetCoverage(raw, index, streets) } as CoverageContext;
};

describe('tronçons retirés : découpage', () => {
  it('de carrefour à carrefour, sans mini-tronçon', () => {
    const ctx = build();
    const pieces = streetPieces(['m1', 'm2', 'm3', 'm4'], ctx);
    // m1+m2 recollés (pas de carrefour en 40) ; m3 (8 m) fondu dans son voisin le plus court (m4).
    expect(pieces.map((x) => x.segmentIds.sort().join('+')).sort()).toEqual(['m1+m2', 'm3+m4']);
    expect(pieces.find((x) => x.key === 'm1')?.lengthM).toBe(80);
    expect(pieces.find((x) => x.key === 'm3')?.lengthM).toBe(70);
  });

  it('un tronçon retiré ne se touche plus', () => {
    expect(pickStreet(build(), p(20, 2), 10)?.name).toBe('Rue M');
    expect(pickStreet(build(['m1']), p(20, 2), 10)).toBeNull();
    expect(pickStreet(build(['m1']), p(60, 2), 10)?.segmentIds).not.toContain('m1');
  });
});

describe('tronçons retirés : empreinte', () => {
  it("ne dépend pas de l'ordre, change avec la liste, vide = ''", () => {
    expect(removedKey(new Set())).toBe('');
    expect(removedKey(new Set(['w1:0', 'w2:0']))).toBe(removedKey(new Set(['w2:0', 'w1:0'])));
    expect(removedKey(new Set(['w1:0', 'w2:0']))).not.toBe(removedKey(new Set(['w1:0'])));
    expect(removedKey(new Set(['w1:0', 'w2:0']))).not.toBe(removedKey(new Set(['w1:0w2:0'])));
  });
});
