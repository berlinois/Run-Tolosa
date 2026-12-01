import type { TrackPoint } from '../tracking/model';
import { TreasureGrid, answer, applyGrazes, distM, grazesOf, mergeStates, toggleLike, type StateFile, type Treasure } from './treasures';

const t = (id: string, lat: number, lng: number): Treasure => ({ id, f: 'art', n: id, lat, lng });
const pt = (lat: number, lon: number, time: number, acc = 5): TrackPoint => ({ t: time, lat, lon, acc });
// 0,0001° de latitude ≈ 11 m.
const A = t('a', 43.6, 1.45), B = t('b', 43.6, 1.4510), FAR = t('far', 43.62, 1.45);
const grid = new TreasureGrid([A, B, FAR]);

describe('trésors', () => {
  it('distance en mètres', () => {
    expect(Math.round(distM({ lat: 43.6, lng: 1.45 }, { lat: 43.6001, lng: 1.45 }))).toBe(11);
  });

  it('frôlé = passé à moins de 50 m, avec la plus petite distance et son moment', () => {
    const g = grazesOf([pt(43.6004, 1.45, 1), pt(43.6002, 1.45, 2), pt(43.6003, 1.45, 3)], grid);
    expect([...g.keys()]).toEqual(['a']);
    expect(g.get('a')).toEqual({ distM: 22, at: 2 });
  });

  it('ignore les points imprécis', () => {
    expect(grazesOf([pt(43.6, 1.45, 1, 60)], grid).size).toBe(0);
  });

  it('frôlé → en attente ; « vu » le débloque, « pas vu » le laisse à trouver', () => {
    let s: StateFile = { walkIds: [], byId: {} };
    s = applyGrazes(s, 'w1', new Map([['a', { distM: 20, at: 5 }], ['b', { distM: 40, at: 6 }]]));
    expect(s.byId['a'].pending).toBe(true);
    s = answer(s, A, true, 99);
    s = answer(s, B, false, 99);
    expect(s.byId['a'].found).toEqual({ at: 5, walkId: 'w1' });
    expect(s.byId['a'].snap?.n).toBe('a');
    expect(s.byId['b'].found).toBeUndefined();
    expect(s.byId['b'].pending).toBe(false);
    // Une autre marche frôle à nouveau B : la question revient. A, déjà trouvé, ne bouge plus.
    s = applyGrazes(s, 'w2', new Map([['a', { distM: 3, at: 50 }], ['b', { distM: 30, at: 51 }]]));
    expect(s.byId['b'].pending).toBe(true);
    expect(s.byId['b'].graze?.walkId).toBe('w2');
    expect(s.byId['a'].graze?.walkId).toBe('w1');
  });

  it('même marche réexaminée : la réponse donnée reste', () => {
    let s: StateFile = { walkIds: [], byId: {} };
    s = applyGrazes(s, 'w1', new Map([['b', { distM: 40, at: 6 }]]));
    s = answer(s, B, false);
    s = applyGrazes(s, 'w1', new Map([['b', { distM: 35, at: 7 }]]));
    expect(s.byId['b'].pending).toBe(false);
    expect(s.byId['b'].graze?.distM).toBe(35);
  });

  it('import : fusion sans rien perdre', () => {
    const local: StateFile = { walkIds: ['w9'], byId: {
      a: { graze: { at: 10, walkId: 'w1', distM: 20 }, pending: true },
      b: { found: { at: 50, walkId: 'w2' }, snap: B },
    } };
    const imported: StateFile = { walkIds: ['x'], byId: {
      a: { found: { at: 8, walkId: 'w0' }, snap: A, pending: false },
      b: { found: { at: 30, walkId: 'w1' }, snap: B },
      far: { graze: { at: 3, walkId: 'w0', distM: 40 }, pending: false },
    } };
    const m = mergeStates(local, imported);
    expect(m.walkIds).toEqual(['w9']);
    expect(m.byId['a'].found?.at).toBe(8);
    expect(m.byId['a'].pending).toBe(false);
    expect(m.byId['b'].found?.at).toBe(30);
    expect(m.byId['far'].graze?.distM).toBe(40);
  });

  it('coup de cœur : seulement sur un trésor trouvé, se met et s\'enlève, gardé à l\'import', () => {
    let s: StateFile = { walkIds: [], byId: { a: { found: { at: 1, walkId: 'w' } }, b: { pending: true } } };
    s = toggleLike(s, 'b');
    expect(s.byId['b'].liked).toBeUndefined();
    s = toggleLike(s, 'a');
    expect(s.byId['a'].liked).toBe(true);
    const merged = mergeStates({ walkIds: [], byId: { a: { found: { at: 1, walkId: 'w' } } } }, s);
    expect(merged.byId['a'].liked).toBe(true);
    s = toggleLike(s, 'a');
    expect(s.byId['a'].liked).toBeUndefined();
  });
});
