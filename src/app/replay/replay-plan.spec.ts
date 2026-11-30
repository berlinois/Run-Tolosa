import { buildStreetIndex } from '../streets/street-index';
import type { RawCoverage } from '../streets/street-coverage';
import type { StreetSegment, Streets } from '../streets/streets';
import { buildReplayPlan, replayTimeline, walkedEnough } from './replay-plan';

const LAT0 = 43.6, LON0 = 1.44;
const DLAT = 1 / 110_574, DLON = 1 / (111_320 * Math.cos((LAT0 * Math.PI) / 180));
const pt = (east: number, north: number): [number, number] => [LON0 + east * DLON, LAT0 + north * DLAT];

/** Rue est-ouest de 100 m, à `north` m au nord. */
function street(id: string, north: number): StreetSegment {
  const a = pt(0, north), b = pt(100, north);
  return { id, name: `Rue ${id}`, highway: 'residential', district: '', lengthM: 100, coords: [a, b], bbox: [a[0], a[1], b[0], b[1]] };
}

const segs = [street('A', 0), street('B', 200), street('C', 400)];
const streets: Streets = { version: 't', segments: segs, byId: new Map(segs.map((s) => [s.id, s])) };
const index = buildStreetIndex(streets);
const full = '1'.repeat(25), half = '1'.repeat(12) + '0'.repeat(13);

describe('buildReplayPlan', () => {
  // Marche w2 : d'abord la rue C (au nord), puis B, puis A. Avant elle, w1 avait fait la moitié de B.
  const raw: RawCoverage = {
    walkDates: { w1: 1, w2: 2, w3: 3 },
    segments: {
      A: { w2: [1, full] },
      B: { w1: [0.48, half], w2: [1, full] },
      C: { w2: [0.4, half], w3: [1, full] },
    },
  };
  const trace = [pt(0, 400), pt(100, 400), pt(100, 200), pt(0, 200), pt(0, 0), pt(100, 0)];
  const plan = buildReplayPlan('w2', trace, { streets, index, raw });

  it("part de l'état d'avant la marche (marches antérieures seulement)", () => {
    expect(plan.before.features.map((f) => [f.properties?.['id'], f.properties?.['status']])).toEqual([['B', 'pink']]);
  });

  it('classe les rues gagnées et les met dans l’ordre de la marche', () => {
    expect(plan.pops.map((p) => [p.name, p.kind, p.status])).toEqual([
      ['Rue C', 'np', 'pink'],
      ['Rue B', 'pg', 'gold'],
      ['Rue A', 'ng', 'gold'],
    ]);
    expect(plan.counts).toEqual({ np: 1, pg: 1, ng: 1 });
    const at = plan.pops.map((p) => p.at);
    expect(at[0]).toBeLessThan(at[1]);
    expect(at[1]).toBeLessThan(at[2]);
  });

  it("une marche plus récente (w3) n'influence pas le revivre de w2", () => {
    expect(plan.pops.find((p) => p.name === 'Rue C')?.status).toBe('pink');
  });

  it('durée bornée et pops espacés, même avec beaucoup de rues', () => {
    const many = { ...plan, pops: Array.from({ length: 80 }, () => ({ ...plan.pops[0], at: 0.5 })) };
    const tl = replayTimeline(many);
    expect(tl.end).toBeLessThan(13);
    for (let i = 1; i < tl.popAt.length; i++) expect(tl.popAt[i]).toBeGreaterThan(tl.popAt[i - 1]);
  });

  it("une rue déjà de sa couleur, reparcourue, s'épaissit sans compter ; une rue juste croisée est ignorée", () => {
    const raw2: RawCoverage = {
      walkDates: { w1: 1, w2: 2 },
      segments: {
        A: { w1: [1, full], w2: [1, full] }, // dorée avant, refaite en entier
        B: { w1: [1, full], w2: [0.12, '111' + '0'.repeat(22)] }, // dorée, juste croisée
      },
    };
    const p2 = buildReplayPlan('w2', [pt(0, 0), pt(100, 0)], { streets, index, raw: raw2 });
    expect(p2.pops.map((p) => [p.name, p.kind, p.status])).toEqual([['Rue A', null, 'gold']]);
    expect(p2.counts).toEqual({ np: 0, pg: 0, ng: 0 });
    expect(replayTimeline(p2).end).toBeLessThan(6);
  });

  it('reparcourue = un passage : au moins 30 % de la rue ou au moins 300 m', () => {
    expect(walkedEnough(24, 100)).toBe(false); // traversée d'un carrefour
    expect(walkedEnough(30, 100)).toBe(true);
    expect(walkedEnough(299, 2000)).toBe(false);
    expect(walkedEnough(300, 2000)).toBe(true);
  });
});
