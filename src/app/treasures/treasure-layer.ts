import type { FeatureCollection, Point } from 'geojson';
import type { Map as MlMap } from 'maplibre-gl';
import type { TreasureFamily } from './treasures';
import type { TreasureView } from './treasure.store';

/**
 * Trésors sur la carte (maquettes A1, A2, B1, B2) :
 *  - jusqu'au zoom 15 : des ronds, gris presque invisibles (à trouver) ou dorés (trouvés) ;
 *  - à partir du zoom 15 : silhouette pâle de l'icône de la famille là où elle a la place (sinon un rond),
 *    médaillon cerclé d'or pour un trésor trouvé ;
 *  - en marche : silhouette plus marquée à moins de 250 m, plus grosse avec un halo doré à moins de 80 m.
 */
/** Calques où un tap ouvre la fiche d'un trésor. */
export const TREASURE_TAP_LAYERS = ['treasure-near', 'treasure-found', 'treasure-icons'];
/** Icônes à partir de ce zoom (en dessous : des ronds). */
const ICON_MIN_ZOOM = 15;
const GOLD = '#F2B705';

/** Approche : 0 = loin, 1 = moins de 250 m, 2 = moins de 80 m. */
export type Approach = 0 | 1 | 2;

export function treasureFeatures(list: readonly TreasureView[], approach: ReadonlyMap<string, Approach>): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: list.filter((t) => !t.erased).map((t) => ({ t, rank: t.state.found ? 9 : approach.get(t.id) ?? 0 }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ t }) => ({
      type: 'Feature',
      properties: { id: t.id, f: t.f, found: !!t.state.found, liked: !!t.state.liked, near: t.state.found ? 0 : approach.get(t.id) ?? 0 },
      geometry: { type: 'Point', coordinates: [t.lng, t.lat] },
    })),
  };
}

/**
 * Silhouettes opaques, en trois teintes (loin, à moins de 250 m, à moins de 80 m) : opaques pour
 * qu'un rond dessous ne se voie pas au travers. Teinte = noir à 32 / 50 / 80 % posé sur le fond
 * clair (sur fond sombre : gris clair à 45 / 60 / 85 %).
 */
const SIL_LIGHT = ['#A9A7A2', '#7B7975', '#353534'];
const SIL_DARK = ['#6E7072', '#9A9C9E', '#D3D6D8'];

/** Icônes dessinées depuis les emojis : silhouettes (« sil<n>-<famille> ») et médaillon (« med-<famille> »). */
function addIcons(map: MlMap, families: readonly TreasureFamily[], dark: boolean): void {
  const S = 64;
  for (const f of families) {
    (dark ? SIL_DARK : SIL_LIGHT).forEach((color, near) => {
      const id = `sil${near}-${f.id}`;
      if (map.hasImage(id)) return;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d')!;
      g.font = `${S * 0.78}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(f.icon, S / 2, S / 2 + S * 0.04);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color;
      g.fillRect(0, 0, S, S);
      map.addImage(id, g.getImageData(0, 0, S, S), { pixelRatio: 2 });
    });
    if (!map.hasImage(`med-${f.id}`)) {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d')!;
      g.beginPath();
      g.arc(S / 2, S / 2, S / 2 - 5, 0, Math.PI * 2);
      g.fillStyle = '#fff';
      g.shadowColor = '#0006';
      g.shadowBlur = 4;
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 5;
      g.strokeStyle = GOLD;
      g.stroke();
      g.font = `${S * 0.46}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(f.icon, S / 2, S / 2 + S * 0.03);
      map.addImage(`med-${f.id}`, g.getImageData(0, 0, S, S), { pixelRatio: 2 });
      // Coup de cœur : le même médaillon avec un petit cœur en haut à droite.
      g.font = `${S * 0.3}px sans-serif`;
      g.fillText('❤️', S * 0.8, S * 0.2);
      map.addImage(`medh-${f.id}`, g.getImageData(0, 0, S, S), { pixelRatio: 2 });
    }
  }
}

export function addTreasureLayers(map: MlMap, families: readonly TreasureFamily[], before: string | undefined, dark: boolean): void {
  if (map.getSource('treasures')) return;
  addIcons(map, families, dark);
  map.addSource('treasures', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  // Halo doré sur les rues autour d'un trésor tout proche (≈ 80 m de rayon au sol).
  map.addLayer({
    id: 'treasure-glow', type: 'circle', source: 'treasures', filter: ['==', ['get', 'near'], 2],
    paint: {
      'circle-color': GOLD, 'circle-opacity': 0.35, 'circle-blur': 0.9,
      'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 10, 80 * 1024 / 113_280, 20, 80 * 1_048_576 / 113_280],
    },
  }, before);
  const dot = (id: string, filter: unknown, zoom: { minzoom?: number; maxzoom?: number }) => map.addLayer({
    id, type: 'circle', source: 'treasures', filter: filter as never, ...zoom,
    paint: {
      'circle-radius': ['case', ['get', 'found'], 3.5, 3],
      'circle-color': ['case', ['get', 'found'], GOLD, dark ? '#CFD8DC' : '#37474F'],
      'circle-opacity': ['case', ['get', 'found'], 1, 0.28],
      'circle-stroke-width': ['case', ['get', 'found'], 1.5, 0],
      'circle-stroke-color': '#fff',
    },
  }, before);
  // Vue ville et quartier : seulement des ronds (décision du 01/12/2026).
  dot('treasure-dots', ['all'], { maxzoom: ICON_MIN_ZOOM });
  // Plus près : un rond pour chaque trésor à trouver dont l'icône n'a pas la place (dessous, caché par l'icône sinon).
  dot('treasure-dots-rest', ['all', ['!', ['get', 'found']], ['==', ['get', 'near'], 0]], { minzoom: ICON_MIN_ZOOM });
  const icon = (near: number) => ['case',
    ['get', 'liked'], ['concat', 'medh-', ['get', 'f']],
    ['get', 'found'], ['concat', 'med-', ['get', 'f']],
    ['concat', `sil${near}-`, ['get', 'f']]];
  // À trouver, loin : icône seulement là où elle ne chevauche pas une autre.
  map.addLayer({
    id: 'treasure-icons', type: 'symbol', source: 'treasures', minzoom: ICON_MIN_ZOOM,
    filter: ['all', ['!', ['get', 'found']], ['==', ['get', 'near'], 0]],
    layout: { 'icon-image': icon(0) as never, 'icon-size': 0.8, 'icon-padding': 4 },
  }, before);
  // Trouvés : toujours affichés (à partir du même zoom).
  map.addLayer({
    id: 'treasure-found', type: 'symbol', source: 'treasures', minzoom: ICON_MIN_ZOOM, filter: ['get', 'found'],
    layout: { 'icon-image': icon(0) as never, 'icon-size': 0.95, 'icon-allow-overlap': true, 'icon-ignore-placement': true },
  }, before);
  // En marche, à l'approche : toujours affichés, quel que soit le zoom.
  map.addLayer({
    id: 'treasure-near', type: 'symbol', source: 'treasures', filter: ['>', ['get', 'near'], 0],
    layout: {
      'icon-image': ['match', ['get', 'near'], 2, ['concat', 'sil2-', ['get', 'f']], ['concat', 'sil1-', ['get', 'f']]] as never,
      'icon-size': ['match', ['get', 'near'], 2, 1.45, 1.05] as never,
      'icon-allow-overlap': true, 'icon-ignore-placement': true,
    },
  }, before);
}
