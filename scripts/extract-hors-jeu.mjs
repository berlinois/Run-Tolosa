// Voies hors jeu (option C, validée le 23/12/2026) : les voies du fond de carte qui ne comptent pas
// comme des rues (accès privés, voies de service sans nom, parkings, pistes fermées…), pour les
// estomper sur la carte. Sans elles, une rue à faire et une voie hors jeu se ressemblent.
// Ce sont les voies que extract-streets.mjs écarte (mêmes règles : street-rules.mjs), dans le
// périphérique seulement (public/streets/periph.geojson). Les trottoirs et passages piétons ne sont
// pas repris : collés aux rues, les estomper effacerait le bord de la rue elle-même.
// Usage : node scripts/extract-hors-jeu.mjs   (workflow d'extraction, après scripts/periph.py)
//   → public/streets/hors-jeu.json = { attribution, date, lines: [[lon, lat, lon, lat, …]] }
import { readFileSync, writeFileSync } from 'node:fs';
import { HIGHWAYS, keep } from './street-rules.mjs';

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
/** Collées aux rues : on ne les estompe pas (le bord de la rue partirait avec). */
const ALONG = (t) => ['sidewalk', 'crossing', 'traffic_island', 'access_aisle'].includes(t.footway)
  || ['sidewalk', 'crossing'].includes(t.path) || t.cycleway === 'crossing';

const periph = JSON.parse(readFileSync('public/streets/periph.geojson', 'utf8')).features[0].geometry;
const polys = periph.type === 'Polygon' ? [periph.coordinates] : periph.coordinates;
const inRing = ([x, y], r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const inside = (p) => polys.some((pl) => inRing(p, pl[0]) && !pl.slice(1).some((h) => inRing(p, h)));
let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
for (const [x, y] of polys[0][0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }

const QUERY = `[out:json][timeout:300][bbox:${s},${w},${n},${e}];way["highway"~"^(${HIGHWAYS.join('|')})$"];out tags geom;`;
let osm = null;
for (let attempt = 0; attempt < 6 && !osm; attempt++) {
  const url = SERVERS[attempt % SERVERS.length];
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'User-Agent': 'run-tolosa-street-extractor/1.0 (personal, non-commercial)', Accept: 'application/json' },
      body: new URLSearchParams({ data: QUERY }),
      signal: AbortSignal.timeout(300_000),
    });
    if (res.ok) osm = await res.json();
    else console.warn(`${url} : HTTP ${res.status}`);
  } catch (err) {
    console.warn(`${url} : ${err.cause?.code ?? err.message}`);
  }
  if (!osm) await new Promise((r) => setTimeout(r, 20_000));
}
if (!osm) throw new Error('Overpass indisponible');

const r5 = (v) => Math.round(v * 1e5) / 1e5; // ~1 m : assez pour un trait estompé
const lines = [];
const kinds = {};
for (const way of osm.elements) {
  const t = way.tags ?? {};
  if (!way.geometry || keep(t) || ALONG(t) || t.area === 'yes' || t.indoor) continue;
  const pts = way.geometry.map((p) => [r5(p.lon), r5(p.lat)]);
  if (!inside(pts[Math.floor(pts.length / 2)])) continue;
  const flat = [];
  for (const [x, y] of pts) if (flat.at(-2) !== x || flat.at(-1) !== y) flat.push(x, y);
  if (flat.length < 4) continue;
  lines.push(flat);
  const k = t.highway === 'service' ? `service${t.service ? `:${t.service}` : ''}` : t.highway;
  kinds[k] = (kinds[k] ?? 0) + 1;
}
writeFileSync('public/streets/hors-jeu.json', JSON.stringify({
  attribution: '© OpenStreetMap contributors (ODbL)',
  date: new Date().toISOString().slice(0, 10),
  lines,
}));
console.log(`${lines.length} voies hors jeu dans le périph`, kinds);
