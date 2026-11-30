// Parcs de Toulouse (OSM leisure=park) et chemins du référentiel qu'ils contiennent.
// Usage : node scripts/extract-parks.mjs   → public/streets/parcs.geojson
// Un parc est validé en entier quand on a parcouru au moins 50 % de la longueur de ses chemins.
import { readFileSync, writeFileSync } from 'node:fs';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const QUERY = `
[out:json][timeout:180];
area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"="31555"]->.t;
(way(area.t)["leisure"="park"]; relation(area.t)["leisure"="park"];);
out tags geom;
`;
/** Un parc doit contenir au moins cette longueur de chemins pour compter (écarte les squares sans allée). */
const MIN_PATHS_M = 150;

async function overpass(query) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(OVERPASS, {
        method: 'POST',
        headers: { 'User-Agent': 'run-tolosa-street-extractor/1.0 (personal, non-commercial)', Accept: 'application/json' },
        body: new URLSearchParams({ data: query }),
      });
      if (res.ok) return res.json();
      console.warn(`Overpass HTTP ${res.status}, tentative ${attempt}/4`);
    } catch (e) {
      console.warn(`Overpass injoignable (${e.cause?.code ?? e.message}), tentative ${attempt}/4`);
    }
    await new Promise((r) => setTimeout(r, 30_000 * attempt));
  }
  throw new Error('Overpass indisponible');
}

const key = (p) => `${p[0]},${p[1]}`;
/** Recolle des morceaux de contour (relations) en anneaux fermés. */
function rings(parts) {
  const pool = parts.map((p) => [...p]);
  const out = [];
  while (pool.length) {
    let cur = pool.shift();
    let grew = true;
    while (key(cur[0]) !== key(cur.at(-1)) && grew) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const l = pool[i];
        if (key(cur.at(-1)) === key(l[0])) cur = [...cur, ...l.slice(1)];
        else if (key(cur.at(-1)) === key(l.at(-1))) cur = [...cur, ...[...l].reverse().slice(1)];
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (cur.length >= 4 && key(cur[0]) === key(cur.at(-1))) out.push(cur);
  }
  return out;
}

function inRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Polygones [outer, ...inners] : dans un outer et hors de ses trous. */
const inPark = (pt, polys) => polys.some(([outer, ...holes]) => inRing(pt, outer) && !holes.some((h) => inRing(pt, h)));

function areaM2(ring) {
  const k = 111_320 * Math.cos((ring[0][1] * Math.PI) / 180);
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] * k) * (ring[i][1] * 110_574) - (ring[i][0] * k) * (ring[j][1] * 110_574);
  return Math.abs(a / 2);
}

const osm = await overpass(QUERY);
const g = (geom) => geom.map((p) => [p.lon, p.lat]);
const parks = [];
for (const e of osm.elements) {
  let polys = [];
  if (e.type === 'way' && e.geometry) {
    const r = g(e.geometry);
    if (key(r[0]) === key(r.at(-1))) polys = [[r]];
  } else if (e.type === 'relation') {
    const outers = rings((e.members ?? []).filter((m) => m.role !== 'inner' && m.geometry).map((m) => g(m.geometry)));
    const inners = rings((e.members ?? []).filter((m) => m.role === 'inner' && m.geometry).map((m) => g(m.geometry)));
    polys = outers.map((o) => [o, ...inners.filter((i) => inRing(i[0], o))]);
  }
  if (polys.length) parks.push({ id: `${e.type[0]}${e.id}`, name: e.tags?.name ?? '', polys });
}

// Chemins du référentiel (tous types de voies) dont le milieu est dans le parc.
const streets = JSON.parse(readFileSync('public/streets/toulouse.json', 'utf8'));
const mid = (c) => {
  const n = c.length / 2, i = Math.floor((n - 1) / 2);
  return n % 2 ? [c[2 * i], c[2 * i + 1]] : [(c[2 * i] + c[2 * i + 2]) / 2, (c[2 * i + 1] + c[2 * i + 3]) / 2];
};
const segs = streets.segments.map(([id, , , lengthM, , c]) => ({ id, lengthM, m: mid(c) }));
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const features = [];
for (const p of parks) {
  const box = p.polys.flatMap(([o]) => o).reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const inside = segs.filter((s) => s.m[0] >= box[0] && s.m[0] <= box[2] && s.m[1] >= box[1] && s.m[1] <= box[3] && inPark(s.m, p.polys));
  const pathM = inside.reduce((t, s) => t + s.lengthM, 0);
  if (pathM < MIN_PATHS_M) continue;
  features.push({
    type: 'Feature',
    properties: {
      id: p.id,
      name: p.name,
      areaM2: Math.round(p.polys.reduce((t, [o, ...h]) => t + areaM2(o) - h.reduce((s, x) => s + areaM2(x), 0), 0)),
      pathM: Math.round(pathM),
      segmentIds: inside.map((s) => s.id),
    },
    geometry: { type: 'MultiPolygon', coordinates: p.polys.map((poly) => poly.map((ring) => ring.map(([x, y]) => [r5(x), r5(y)]))) },
  });
}
features.sort((a, b) => b.properties.pathM - a.properties.pathM);
writeFileSync('public/streets/parcs.geojson', JSON.stringify({ type: 'FeatureCollection', attribution: '© OpenStreetMap contributors (ODbL)', streetsVersion: streets.version, features }));
console.log(`${parks.length} parcs OSM, ${features.length} gardés (≥ ${MIN_PATHS_M} m de chemins, dont ${features.filter((f) => f.properties.name).length} nommés)`);
for (const f of features.slice(0, 25)) console.log(`  ${f.properties.name || '(sans nom)'} : ${f.properties.pathM} m de chemins, ${f.properties.segmentIds.length} tronçons, ${Math.round(f.properties.areaM2 / 10_000 * 10) / 10} ha`);
