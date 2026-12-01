import type { FeatureCollection, Point } from 'geojson';
import type { Map as MlMap } from 'maplibre-gl';
import type { TreasureFamily } from './treasures';
import type { TreasureView } from './treasure.store';

/**
 * Trésors sur la carte (maquettes A1, A2, B1, B2) :
 *  - vue ville (zoom < 14) : points, gris presque invisibles (à trouver) ou dorés (trouvés) ;
 *  - zoom quartier : silhouette noire très pâle de l'icône de la famille, ou médaillon cerclé d'or ;
 *  - en marche : silhouette plus marquée à moins de 250 m, plus grosse avec un halo doré à moins de 80 m.
 */
export const TREASURE_LAYERS = ['treasure-glow', 'treasure-dots', 'treasure-icons'] as const;
const ICON_MIN_ZOOM = 14;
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
      properties: { id: t.id, f: t.f, found: !!t.state.found, near: t.state.found ? 0 : approach.get(t.id) ?? 0 },
      geometry: { type: 'Point', coordinates: [t.lng, t.lat] },
    })),
  };
}

/** Icônes dessinées depuis les emojis : silhouette (« sil-<famille> ») et médaillon (« med-<famille> »). */
function addIcons(map: MlMap, families: readonly TreasureFamily[], dark: boolean): void {
  const S = 64;
  for (const f of families) {
    if (!map.hasImage(`sil-${f.id}`)) {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d')!;
      g.font = `${S * 0.78}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(f.icon, S / 2, S / 2 + S * 0.04);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = dark ? '#ECEFF1' : '#000'; // fond sombre : silhouette claire
      g.fillRect(0, 0, S, S);
      map.addImage(`sil-${f.id}`, g.getImageData(0, 0, S, S), { pixelRatio: 2 });
    }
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
  map.addLayer({
    id: 'treasure-dots', type: 'circle', source: 'treasures', maxzoom: ICON_MIN_ZOOM,
    paint: {
      'circle-radius': ['case', ['get', 'found'], 3.5, 3],
      'circle-color': ['case', ['get', 'found'], GOLD, dark ? '#CFD8DC' : '#37474F'],
      'circle-opacity': ['case', ['get', 'found'], 1, 0.28],
      'circle-stroke-width': ['case', ['get', 'found'], 1.5, 0],
      'circle-stroke-color': '#fff',
    },
  }, before);
  map.addLayer({
    id: 'treasure-icons', type: 'symbol', source: 'treasures', minzoom: ICON_MIN_ZOOM,
    layout: {
      'icon-image': ['case', ['get', 'found'], ['concat', 'med-', ['get', 'f']], ['concat', 'sil-', ['get', 'f']]],
      'icon-size': ['case', ['get', 'found'], 0.95, ['match', ['get', 'near'], 2, 1.45, 1, 1.05, 0.8]],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      // Pas de symbol-sort-key : avec des icônes qui se chevauchent, il force un dessin par icône
      // (lent sur téléphone). L'ordre des features suffit : trouvés et proches en dernier, donc dessus.
    },
    paint: {
      'icon-opacity': ['case', ['get', 'found'], 1, ['match', ['get', 'near'], 2, 0.8, 1, 0.5, dark ? 0.45 : 0.32]],
    },
  }, before);
}
