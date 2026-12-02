// Terrains fermés au public (règles validées le 02/12/2026) : tronçons du référentiel qui ne
// comptent pas comme des rues, parce qu'ils sont à l'intérieur d'un terrain où l'on n'entre pas.
// Usage : node scripts/extract-closed-grounds.mjs   (workflow d'extraction, option « terrains »)
//   → public/streets/terrains.json
//
// Un tronçon est « dans » un terrain si son milieu est dans le contour. Deux sortes de terrains :
//  - sites fermés : on retire les chemins ET les rues internes (une rue qui ressort du terrain,
//    même nom hors du contour, ou une grande route, reste) ;
//  - chemins seulement : on retire les chemins sans nom (footway, path…), les vraies rues et les
//    chemins nommés (passerelle, promenade, chemin de halage) restent.
// Les campus universitaires (amenity=university) restent ouverts. Les allées des parcs gardent
// leur propre règle (exception des parcs) et ne sont jamais retirées ici.
import { readFileSync, writeFileSync } from 'node:fs';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const AREA = 'area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"="31555"]->.t;';

/** [id, libellé, sélecteurs de tags, sorte, filtre éventuel sur les tags du terrain]. */
const CATEGORIES = [
  ['ecoles', 'Écoles, maternelles, crèches', ['["amenity"~"^(school|kindergarten|childcare)$"]'], 'ferme'],
  ['grandes-ecoles', 'Grandes écoles (INSA, ENVT, ISAE…)', ['["amenity"="college"]'], 'ferme'],
  ['militaire', 'Sites militaires', ['["landuse"="military"]', '["military"~"^(barracks|base|training_area|danger_area|office)$"]'], 'ferme'],
  ['prisons', 'Prisons', ['["amenity"="prison"]'], 'ferme'],
  ['entreprises', "Sites d'entreprises", ['["landuse"="industrial"]', '["man_made"="works"]'], 'ferme', (t) => isCompany(t)],
  ['aeroport', 'Aéroport', ['["aeroway"="aerodrome"]'], 'ferme'],
  ['prive', 'Zones accès privé ou interdit', ['["access"~"^(private|no)$"]["landuse"]', '["access"~"^(private|no)$"]["amenity"]', '["access"~"^(private|no)$"]["leisure"]'], 'ferme'],
  ['hopitaux', 'Hôpitaux, cliniques, maisons de retraite', ['["amenity"~"^(hospital|clinic|nursing_home)$"]', '["amenity"="social_facility"]'], 'chemins'],
  ['cimetieres', 'Cimetières', ['["landuse"="cemetery"]', '["amenity"="grave_yard"]'], 'chemins'],
  ['ferroviaire', 'Emprises ferroviaires', ['["landuse"="railway"]'], 'chemins'],
  ['zones-activite', "Zones d'activité", ['["landuse"="industrial"]'], 'chemins', (t) => !isCompany(t)],
  ['sport', 'Stades, centres sportifs, golfs', ['["leisure"~"^(sports_centre|stadium|golf_course|track)$"]'], 'chemins'],
];

/** Site d'une entreprise : zone industrielle nommée (ou avec un exploitant) qui n'est pas une zone d'activité. */
function isCompany(t) {
  if (t.man_made === 'works') return true;
  const name = t.name ?? '';
  if (!name) return !!t.operator;
  return !/^(zone|parc|z\.?\s?[ai]\.?\b|za\b|zi\b|zac\b|centre de gros|march[ée] d'int[ée]r[êe]t)/i.test(name);
}

/** Chemins (retirés partout) ; les autres types sont des rues. */
const PATHS = new Set(['footway', 'cycleway', 'path', 'pedestrian', 'steps', 'bridleway', 'track', 'service']);
/** Grandes routes : jamais retirées, même dans un site fermé. */
const MAJOR = new Set(['primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'trunk', 'trunk_link']);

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

// Référentiel : milieu, nom et type de voie de chaque tronçon.
const streets = JSON.parse(readFileSync('public/streets/toulouse.json', 'utf8'));
const mid = (c) => {
  const n = c.length / 2, i = Math.floor((n - 1) / 2);
  return n % 2 ? [c[2 * i], c[2 * i + 1]] : [(c[2 * i] + c[2 * i + 2]) / 2, (c[2 * i + 1] + c[2 * i + 3]) / 2];
};
const segs = streets.segments.map(([id, ni, hi, lengthM, , c]) => ({ id, name: streets.names[ni] ?? '', highway: streets.highways[hi], lengthM, m: mid(c) }));
const byName = new Map();
for (const s of segs) if (s.name) (byName.get(s.name) ?? byName.set(s.name, []).get(s.name)).push(s);
// Allées des parcs : exception des parcs, jamais retirées ici.
const parkSegs = new Set(JSON.parse(readFileSync('public/streets/parcs.geojson', 'utf8')).features.flatMap((f) => f.properties.segmentIds));

const g = (geom) => geom.map((p) => [p.lon, p.lat]);
const removed = {};
const lines = [];
for (const [ci, [id, label, selectors, kind, filter]] of CATEGORIES.entries()) {
  const body = selectors.map((s) => `way(area.t)${s};relation(area.t)${s};`).join('');
  const osm = await overpass(`[out:json][timeout:200];${AREA}(${body});out tags geom;`);
  let areas = 0, count = 0, km = 0;
  const examples = [];
  for (const e of osm.elements) {
    const tags = e.tags ?? {};
    if (filter && !filter(tags)) continue;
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
    const inside = (s) => s.m[0] >= box[0] && s.m[0] <= box[2] && s.m[1] >= box[1] && s.m[1] <= box[3] && inPolys(s.m, polys);
    let here = 0;
    for (const s of segs) {
      if (removed[s.id] !== undefined || parkSegs.has(s.id) || !inside(s)) continue;
      // Un chemin nommé reste dans un terrain « chemins seulement » (passerelle, promenade, chemin
      // de halage : publics) ; ses trottoirs nommés comme la rue comptent déjà pour elle.
      let drop = PATHS.has(s.highway) && (kind === 'ferme' || !s.name);
      // Site fermé : une rue interne aussi, sauf grande route ou rue qui ressort du terrain.
      if (!drop && kind === 'ferme' && !MAJOR.has(s.highway)) drop = !s.name || (byName.get(s.name) ?? []).every((o) => inside(o));
      if (!drop) continue;
      removed[s.id] = ci;
      here++;
      count++;
      km += s.lengthM / 1000;
    }
    if (here) {
      areas++;
      examples.push([tags.name || '(sans nom)', here]);
    }
  }
  examples.sort((a, b) => b[1] - a[1]);
  lines.push(`${label} : ${areas} terrains, ${count} tronçons retirés, ${km.toFixed(1)} km — ${examples.slice(0, 6).map(([n, k]) => `${n} (${k})`).join(', ')}`);
}

writeFileSync(
  'public/streets/terrains.json',
  JSON.stringify({
    attribution: '© OpenStreetMap contributors (ODbL)',
    version: streets.version,
    categories: CATEGORIES.map(([id, label, , kind]) => ({ id, label, kind })),
    segments: removed,
  }),
);
console.log(lines.join('\n'));
console.log(`Total : ${Object.keys(removed).length} tronçons retirés`);
