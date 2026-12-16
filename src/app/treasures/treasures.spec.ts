import type { TrackPoint } from '../tracking/model';
import { TreasureGrid, answer, applyGrazes, distM, grazesOf, mergeStates, nearPhrase, nearestStreetName, shortFamily, toggleLike, withArticle, type StateFile, type Treasure } from './treasures';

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
    expect(g.get('a')).toEqual({ distM: 22, at: 2, enter: 1 });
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

  it('retour dans la zone : un nouveau passage commence après une sortie au-delà de 120 m', () => {
    // A à 22 m (t=1), on s'éloigne à 133 m (t=2), retour à 11 m (t=3).
    const g = grazesOf([pt(43.6002, 1.45, 1), pt(43.6012, 1.45, 2), pt(43.6001, 1.45, 3)], grid);
    expect(g.get('a')).toEqual({ distM: 11, at: 3, enter: 3 });
    // À 110 m seulement (pas sorti) : toujours le même passage.
    const h = grazesOf([pt(43.6002, 1.45, 1), pt(43.601, 1.45, 2), pt(43.6001, 1.45, 3)], grid);
    expect(h.get('a')?.enter).toBe(1);
  });

  it('pendant la marche, point par point : « pas vu » ne revient pas tant qu\'on reste à côté (bug de la rafale)', () => {
    // Comme TreasureStore.live : un point à la fois, zones gardées d'un appel à l'autre.
    const inside = new Map();
    let s: StateFile = { walkIds: [], byId: {} };
    const step = (lat: number, time: number) => { s = applyGrazes(s, 'w1', grazesOf([pt(lat, 1.45, time)], grid, undefined, inside)); };
    step(43.6004, 1); // A à 44 m : frôlé
    expect(s.byId['a'].pending).toBe(true);
    s = answer(s, A, false, 2); // « pas vu »
    for (let i = 3; i < 30; i++) step(43.6002 + (i % 3) * 0.0001, i); // on longe le trésor, entre 22 et 44 m
    expect(s.byId['a'].pending).toBe(false);
    step(43.6015, 40); // on s'en va (167 m) : sorti de la zone
    step(43.6003, 50); // on revient sans rien dire
    expect(s.byId['a'].pending).toBe(true); // dernier passage sans réponse : proposé en fin de marche
  });

  it('« pas vu » puis retour dans la zone pendant la même marche : la question revient', () => {
    let s: StateFile = { walkIds: [], byId: {} };
    s = applyGrazes(s, 'w1', new Map([['b', { distM: 45, at: 6, enter: 6 }]]));
    s = answer(s, B, false, 10);
    // Toujours le même passage (entré à 6, avant la réponse) : rien ne change.
    s = applyGrazes(s, 'w1', new Map([['b', { distM: 40, at: 12, enter: 6 }]]));
    expect(s.byId['b'].pending).toBe(false);
    // Sorti puis revenu (entré à 20) : à nouveau frôlé.
    s = applyGrazes(s, 'w1', new Map([['b', { distM: 8, at: 21, enter: 20 }]]));
    expect(s.byId['b'].pending).toBe(true);
    expect(s.byId['b'].graze).toEqual({ at: 21, walkId: 'w1', distM: 8 });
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

  it('situer un trésor : « près de la rue … » avec le bon article', () => {
    expect(withArticle('Rue Saint-Aubin')).toBe('la rue Saint-Aubin');
    expect(withArticle('Allées Jean Jaurès')).toBe('les allées Jean Jaurès');
    expect(withArticle('Avenue de Muret')).toBe("l'avenue de Muret");
    expect(withArticle('Boulevard Riquet')).toBe('le boulevard Riquet');
    expect(withArticle('Port Saint-Étienne')).toBe('le port Saint-Étienne');
    expect(withArticle('Esplanade Compans Caffarelli')).toBe("l'esplanade Compans Caffarelli");
    expect(nearPhrase(withArticle('Boulevard de la Gare'))).toBe('du boulevard de la Gare');
    expect(nearPhrase(withArticle('Allées Jean Jaurès'))).toBe('des allées Jean Jaurès');
    expect(nearPhrase(withArticle('Rue Saint-Aubin'))).toBe('de la rue Saint-Aubin');
    expect(shortFamily('Street art')).toBe('Street art');
    expect(shortFamily('Églises, chapelles et couvents')).toBe('Églises');
    expect(shortFamily('Ponts et passerelles')).toBe('Ponts');
    const segs = [
      { name: 'Rue Proche', coords: [[1.45, 43.6], [1.451, 43.6]] as [number, number][], bbox: [1.45, 43.6, 1.451, 43.6] as [number, number, number, number] },
      { name: 'Rue Loin', coords: [[1.45, 43.601], [1.451, 43.601]] as [number, number][], bbox: [1.45, 43.601, 1.451, 43.601] as [number, number, number, number] },
      { name: '', coords: [[1.4505, 43.6001], [1.4506, 43.6001]] as [number, number][], bbox: [1.4505, 43.6001, 1.4506, 43.6001] as [number, number, number, number] },
    ];
    expect(nearestStreetName(segs, 43.6002, 1.4505)).toBe('Rue Proche'); // 22 m ; le chemin sans nom, plus près, est ignoré
    expect(nearestStreetName(segs, 43.62, 1.4505)).toBeNull();
  });
});
