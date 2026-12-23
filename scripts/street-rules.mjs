// Règles de tri des voies OSM : ce qui compte comme une « rue » de l'appli.
// Partagées par extract-streets.mjs (ce qui est gardé) et extract-hors-jeu.mjs (le reste, estompé).

// Voies comptées comme des « rues » (y compris chemins : bords de Garonne, canal…).
export const HIGHWAYS = [
  'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link',
  'unclassified', 'residential', 'living_street', 'pedestrian', 'road',
  'footway', 'path', 'cycleway', 'steps', 'track', 'bridleway',
  // Voies de service NOMMÉES seulement (règle validée le 04/12/2026, ex. rue Madeleine Malraux) :
  // les sans-nom sont des parkings, accès, livraisons (voir keep()).
  'service',
];
/** Voies de service jamais comptées, même nommées. */
export const SERVICE_OUT = new Set(['parking_aisle', 'driveway', 'drive-through', 'emergency_access']);

/** Règles d'exclusion : accès privés, trottoirs, passages piétons, surfaces, intérieur. */
export function keep(tags) {
  const open = ['yes', 'designated', 'permissive'];
  if (['private', 'no', 'customers', 'delivery'].includes(tags.access) && !open.includes(tags.foot)) return false;
  if (['private', 'no'].includes(tags.foot)) return false;
  if (['sidewalk', 'crossing', 'traffic_island', 'access_aisle'].includes(tags.footway)) return false;
  if (['sidewalk', 'crossing'].includes(tags.path) || ['crossing'].includes(tags.cycleway)) return false;
  if (tags.area === 'yes' || tags.indoor === 'yes' || tags.indoor === 'corridor') return false;
  if (tags.highway === 'service') {
    if (!tags.name || SERVICE_OUT.has(tags.service)) return false;
    // Anneaux du campus du Mirail (« Contour 1 »…) et gare routière de Borderouge : pas des rues.
    if (/^(Contour\b|Gare Bus\b)/i.test(tags.name)) return false;
  }
  if (tags.highway === 'track' && ['grade3', 'grade4', 'grade5'].includes(tags.tracktype) && !open.includes(tags.foot)) return false;
  return true;
}

