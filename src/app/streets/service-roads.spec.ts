import { findSidePaths, SIDE_PATH_DEFAULTS } from './side-paths';
import { buildStreetIndex, STREET_INDEX_DEFAULTS } from './street-index';
import type { StreetSegment, Streets } from './streets';

/** Tronçon est-ouest de `len` mètres partant de (x, y). */
const seg = (id: string, x: number, y: number, len: number, highway: string, name: string): StreetSegment => {
  const dx = len / 80_500;
  return { id, name, highway, district: '', lengthM: len, coords: [[x, y], [x + dx, y]], bbox: [x, y, x + dx, y] };
};
const M = 1 / 111_320; // 1 m en latitude

// Voies de service nommées (règle du 04/12/2026) :
//  - une rue absente ailleurs (« Rue Madeleine Malraux ») est une vraie rue ;
//  - la contre-allée d'une rue connue la longe : c'est son trottoir, jamais une rue à part ;
//  - un bout de voie de service du nom d'une rue, loin d'elle : ni rue, ni exigé.
const malraux = seg('m', 1.45, 43.6, 120, 'service', 'Rue Madeleine Malraux');
const allees = seg('a', 1.46, 43.6, 200, 'primary', 'Allées Jules Guesde');
const contre = seg('c', 1.46, 43.6 + 15 * M, 200, 'service', 'Allées Jules Guesde');
const bout = seg('b', 1.47, 43.61, 80, 'service', 'Allées Jules Guesde');
const all = [malraux, allees, contre, bout];
const streets: Streets = { version: 't', segments: all, byId: new Map(all.map((s) => [s.id, s])) };
const index = buildStreetIndex(streets, STREET_INDEX_DEFAULTS, findSidePaths(streets, SIDE_PATH_DEFAULTS));
const info = (id: string) => index.streets[index.streetOf.get(id)!];

describe('voies de service nommées', () => {
  it('une voie de service au nom inconnu ailleurs est une vraie rue', () => {
    expect(info('m').minor).toBe(false);
    expect(info('m').name).toBe('Rue Madeleine Malraux');
  });

  it("la contre-allée d'une rue est son trottoir : elle ne rallonge pas la rue", () => {
    expect(index.sides.has('c')).toBe(true);
    expect(info('a').segmentIds).toEqual(['a']);
    expect(info('c').minor).toBe(true);
  });

  it("un bout de voie de service du nom d'une rue, loin d'elle, ne compte pas", () => {
    expect(index.sides.has('b')).toBe(false);
    expect(info('b').minor).toBe(true);
    expect(info('a').lengthM).toBe(200);
  });
});
