import { sampleCounts } from './matcher';
import { computeStreetCoverage, fillGaps, type RawCoverage } from './street-coverage';
import { buildStreetIndex } from './street-index';
import type { StreetSegment, Streets } from './streets';

const seg = (id: string, name: string, a: [number, number], b: [number, number], lengthM: number): StreetSegment => ({
  id, name, highway: 'residential', district: 'Q', lengthM, coords: [a, b],
  bbox: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])],
});

// Rue de la Blanchisserie : 3 tronçons alignés (50 + 6 + 50 m) ; homonyme éloignée ; chemin sans nom.
const b1 = seg('b1', 'Rue de la Blanchisserie', [0, 0], [0, 1], 50);
const b2 = seg('b2', 'Rue de la Blanchisserie', [0, 1], [0, 2], 6);
const b3 = seg('b3', 'Rue de la Blanchisserie', [0, 2], [0, 3], 50);
const far = seg('far', 'Rue de la Blanchisserie', [9, 9], [9, 10], 80);
const path1 = seg('p1', '', [5, 5], [5, 6], 30);
const path2 = seg('p2', '', [5, 6], [5, 7], 30);
const segs = [b1, b2, b3, far, path1, path2];
const streets: Streets = { version: 't', segments: segs, byId: new Map(segs.map((s) => [s.id, s])) };

describe('buildStreetIndex', () => {
  it('regroupe les tronçons voisins de même nom, pas les homonymes éloignés ; un chemin sans nom qui se suit reste un seul chemin', () => {
    const idx = buildStreetIndex(streets);
    const of = (id: string) => idx.streetOf.get(id)!;
    expect(of('b1')).toBe(of('b2'));
    expect(of('b2')).toBe(of('b3'));
    expect(of('far')).not.toBe(of('b1'));
    expect(of('p1')).toBe(of('p2'));
    expect(idx.streets[of('b1')].lengthM).toBe(106);
  });
});

describe('computeStreetCoverage', () => {
  const idx = buildStreetIndex(streets);
  const street = idx.streetOf.get('b1')!;

  it("statut de la rue entière : 2 tronçons sur 3 faits = 53 % → rose (cas Blanchisserie)", () => {
    const raw: RawCoverage = {
      walkDates: { w1: 100 },
      segments: { b1: { w1: [1, '1'] }, b2: { w1: [1, '1'] } },
    };
    const cov = computeStreetCoverage(raw, idx, streets).get(street)!;
    expect(cov.bestM).toBe(56);
    expect(cov.status).toBe('pink');
    expect(cov.passages).toBe(1);
    expect(cov.lastAt).toBe(100);
  });

  it('pas de cumul : deux moitiés faites par deux marches restent roses', () => {
    const raw: RawCoverage = {
      walkDates: { w1: 1, w2: 2 },
      segments: { b1: { w1: [1, '1'] }, b2: { w2: [1, '1'] }, b3: { w2: [1, '1'] } },
    };
    expect(computeStreetCoverage(raw, idx, streets).get(street)!.status).toBe('pink');
  });

  it('toute la rue en une marche : doré', () => {
    const raw: RawCoverage = {
      walkDates: { w1: 1 },
      segments: { b1: { w1: [1, '1'] }, b2: { w1: [1, '1'] }, b3: { w1: [0.9, '1'] } },
    };
    expect(computeStreetCoverage(raw, idx, streets).get(street)!.status).toBe('gold');
  });
});

describe('buildStreetIndex : petits chemins sans nom (réglages du 01/12/2026)', () => {
  // Coordonnées réelles autour de Toulouse : 0,0001° ≈ 8 m en longitude, 11 m en latitude.
  const rue = seg('rue', 'Rue des Abeilles', [1.4535, 43.598], [1.4525, 43.598], 80); // vers l'ouest, s'arrête en 1.4525
  const passage = seg('passage', '', [1.4524, 43.598], [1.4521, 43.598], 24); // dans l'axe, 8 m plus loin
  const escalier = seg('escalier', '', [1.4530, 43.598], [1.4530, 43.5982], 22); // perpendiculaire, au milieu de la rue
  const berge = seg('berge', '', [1.46, 43.6], [1.46, 43.601], 110); // long chemin
  const all = [rue, passage, escalier, berge];
  const idx = buildStreetIndex({ version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) });
  const of = (id: string) => idx.streets[idx.streetOf.get(id)!];

  it("un court bout dans l'axe d'une rue, à moins de 12 m de son bout, est rattaché à la rue", () => {
    expect(of('passage')).toBe(of('rue'));
    expect(of('rue').minor).toBe(false);
    expect(of('rue').lengthM).toBe(104);
  });

  it('un court bout qui ne prolonge pas une rue est retiré ; un chemin de 50 m ou plus reste', () => {
    expect(of('escalier').minor).toBe(true);
    expect(of('berge').minor).toBe(false);
  });

  it("un bout retiré n'est ni coloré ni compté", () => {
    const raw: RawCoverage = { walkDates: { w: 1 }, segments: { escalier: { w: [1, '1'] } } };
    expect(computeStreetCoverage(raw, idx, { version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) }).size).toBe(0);
  });
});

describe('fillGaps : trous de 20 m au plus bouchés (02/12/2026)', () => {
  // Rue droite en 3 tronçons de 40 m, 12 m et 40 m (≈ 4 m par échantillon).
  const r1 = seg('r1', 'Rue du Trou', [1.45, 43.6], [1.4505, 43.6], 40);
  const r2 = seg('r2', 'Rue du Trou', [1.4505, 43.6], [1.45065, 43.6], 12);
  const r3 = seg('r3', 'Rue du Trou', [1.45065, 43.6], [1.45115, 43.6], 40);
  const all = [r1, r2, r3];
  const st: Streets = { version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) };
  const idx = buildStreetIndex(st);
  const n = (id: string) => sampleCounts(st.byId.get(id)!.coords).reduce((a, b) => a + b, 0);
  const full = (id: string) => '1'.repeat(n(id));

  it('trou de 8 m au milieu d\'un tronçon : bouché ; trou de 24 m : gardé', () => {
    const m8 = '1111' + '00' + '1'.repeat(n('r1') - 6);
    const m24 = '11' + '000000' + '1'.repeat(n('r3') - 8);
    const raw: RawCoverage = { walkDates: { w: 1 }, segments: { r1: { w: [0.8, m8] }, r3: { w: [0.8, m24] } } };
    const out = fillGaps(raw, idx, st);
    expect(out.segments['r1']['w'][1]).toBe(full('r1'));
    expect(out.segments['r3']['w'][1]).toBe(m24);
  });

  it('petit tronçon pas fait entre deux tronçons faits : compté', () => {
    const raw: RawCoverage = { walkDates: { w: 1 }, segments: { r1: { w: [1, full('r1')] }, r3: { w: [1, full('r3')] } } };
    const out = fillGaps(raw, idx, st);
    expect(out.segments['r2']['w'][1]).toBe(full('r2'));
    expect(computeStreetCoverage(raw, idx, st).get(idx.streetOf.get('r1')!)!.status).toBe('gold');
  });

  it('jamais entre deux marches différentes', () => {
    const raw: RawCoverage = { walkDates: { a: 1, b: 2 }, segments: { r1: { a: [1, full('r1')] }, r3: { b: [1, full('r3')] } } };
    expect(fillGaps(raw, idx, st).segments['r2']).toBeUndefined();
  });
});
