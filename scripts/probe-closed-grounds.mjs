// Sonde (lecture seule) : terrains souvent fermés au public (écoles, sites militaires, hôpitaux…)
// et tronçons du référentiel qu'ils contiennent, catégorie par catégorie.
// But : choisir les catégories dont les allées internes ne doivent plus compter comme des rues.
// Usage : node scripts/probe-closed-grounds.mjs   (workflow d'extraction, option « terrains »)
// Produit docs/terrains-sonde.json (terrains et leurs tronçons) et affiche un résumé.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const AREA = 'area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"="31555"]->.t;';
/** Zones (ways fermés et relations) d'une catégorie : sélecteurs de tags. */
const CATEGORIES = [
  ['ecoles', 'Écoles, maternelles, crèches', ['["amenity"~"^(school|kindergarten|childcare)$"]']],
  ['superieur', 'Universités, lycées et grandes écoles (college)', ['["amenity"~"^(university|college)$"]']],
  ['sante', 'Hôpitaux, cliniques, maisons de retraite', ['["amenity"~"^(hospital|clinic|nursing_home)$"]', '["amenity"="social_facility"]']],
  ['militaire', 'Sites militaires', ['["landuse"="military"]', '["military"~"^(barracks|base|training_area|danger_area|office)$"]']],
  ['prisons', 'Prisons', ['["amenity"="prison"]']],
  ['industrie', 'Zones industrielles, usines', ['["landuse"="industrial"]', '["man_made"="works"]']],
  ['transports', 'Aéroport, emprises ferroviaires', ['["aeroway"="aerodrome"]', '["landuse"="railway"]']],
  ['sport', 'Stades, centres sportifs, golfs', ['["leisure"~"^(sports_centre|stadium|golf_course|track)$"]']],
  ['cimetieres', 'Cimetières', ['["landuse"="cemetery"]', '["amenity"="grave_yard"]']],
  ['prive', 'Zones marquées accès privé ou interdit', ['["access"~"^(private|no)$"]["landuse"]', '["access"~"^(private|no)$"]["amenity"]', '["access"~"^(private|no)$"]["leisure"]']],
];

async function overpass(query) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(OVERPASS, {
        method: 'POST',
        headers: { 'User-Agent': 'run-tolosa-street-extractor/1.0 (personal, non-commercial)', Accept: 'application/json' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(240_000),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.remark && !json.elements?.length) throw new Error(json.remark);
        return json;
      }
      console.warn(`Overpass HTTP ${res.status}, tentative ${attempt}/4`);
    } catch (e) {
      console.warn(`Overpass en échec (${e.cause?.code ?? e.message}), tentative ${attempt}/4`);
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
const inPolys = (pt, polys) => polys.some(([outer, ...holes]) => inRing(pt, outer) && !holes.some((h) => inRing(pt, h)));

// Référentiel : milieu de chaque tronçon, nom et type de voie.
const streets = JSON.parse(readFileSync('public/streets/toulouse.json', 'utf8'));
const mid = (c) => {
  const n = c.length / 2, i = Math.floor((n - 1) / 2);
  return n % 2 ? [c[2 * i], c[2 * i + 1]] : [(c[2 * i] + c[2 * i + 2]) / 2, (c[2 * i + 1] + c[2 * i + 3]) / 2];
};
const segs = streets.segments.map(([id, ni, hi, lengthM, , c]) => ({ id, name: streets.names[ni] ?? '', highway: streets.highways[hi], lengthM, m: mid(c) }));
// Parcs : déjà traités à part (exception des parcs), signalés pour ne pas les compter deux fois.
const parkSegs = new Set(JSON.parse(readFileSync('public/streets/parcs.geojson', 'utf8')).features.flatMap((f) => f.properties.segmentIds));

const g = (geom) => geom.map((p) => [p.lon, p.lat]);
const out = { streetsVersion: streets.version, categories: [] };
const lines = [];
for (const [id, label, selectors] of CATEGORIES) {
  const body = selectors.map((s) => `way(area.t)${s};relation(area.t)${s};`).join('');
  let osm;
  try {
    osm = await overpass(`[out:json][timeout:200];${AREA}(${body});out tags geom;`);
  } catch {
    lines.push(`${label} : ÉCHEC (Overpass indisponible)`);
    out.categories.push({ id, label, failed: true, areas: [] });
    continue;
  }
  const areas = [];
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
    if (!polys.length) continue;
    const box = polys.flatMap(([o]) => o).reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
    const inside = segs.filter((s) => s.m[0] >= box[0] && s.m[0] <= box[2] && s.m[1] >= box[1] && s.m[1] <= box[3] && inPolys(s.m, polys));
    if (!inside.length) continue;
    const t = e.tags ?? {};
    areas.push({
      osm: `${e.type[0]}${e.id}`,
      name: t.name ?? '',
      tags: Object.fromEntries(Object.entries(t).filter(([k]) => ['amenity', 'landuse', 'leisure', 'military', 'aeroway', 'man_made', 'access', 'operator', 'isced:level', 'school:FR'].includes(k))),
      segments: inside.map((s) => [s.id, s.name, s.highway, Math.round(s.lengthM), parkSegs.has(s.id) ? 1 : 0]),
    });
  }
  // Résumé : km par type de voie, nommés / sans nom.
  const seen = new Set();
  const byHw = {};
  let km = 0, named = 0, unnamed = 0;
  for (const a of areas) for (const [sid, name, hw, len] of a.segments) {
    if (seen.has(sid)) continue;
    seen.add(sid);
    km += len / 1000;
    byHw[hw] = (byHw[hw] ?? 0) + len / 1000;
    if (name) named += len / 1000; else unnamed += len / 1000;
  }
  lines.push(`\n## ${label} : ${osm.elements.length} zones OSM, ${areas.length} avec des tronçons, ${seen.size} tronçons, ${km.toFixed(1)} km (nommés ${named.toFixed(1)} km, sans nom ${unnamed.toFixed(1)} km)`);
  lines.push('   par type : ' + Object.entries(byHw).sort((a, b) => b[1] - a[1]).map(([h, k]) => `${h} ${k.toFixed(1)}`).join(', '));
  for (const a of [...areas].sort((x, y) => y.segments.length - x.segments.length).slice(0, 12)) {
    lines.push(`   - ${a.name || '(sans nom)'} [${Object.values(a.tags).join(', ')}] : ${a.segments.length} tronçons, ${(a.segments.reduce((s, x) => s + x[3], 0) / 1000).toFixed(2)} km`);
  }
  out.categories.push({ id, label, areas });
}
mkdirSync('docs', { recursive: true });
writeFileSync('docs/terrains-sonde.json', JSON.stringify(out));
console.log(lines.join('\n'));
