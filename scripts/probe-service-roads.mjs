// Sonde (lecture seule) : voies de service NOMMÉES de Toulouse, aujourd'hui exclues du référentiel
// (rue Madeleine Malraux, place Dupuy). Combien de km, de quelles sortes, où, avec des exemples,
// pour décider si on les compte. Usage : node scripts/probe-service-roads.mjs   (workflow
// d'extraction, option « services ») → docs/services-sonde.json
import { readFileSync, writeFileSync } from 'node:fs';

const QUERY = `[out:json][timeout:200];
area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"="31555"]->.t;
way(area.t)["highway"="service"]["name"];
out tags geom;`;

// Overpass répond parfois 502 : plusieurs essais, sur deux serveurs.
const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
let json = null;
for (let attempt = 0; attempt < 12 && !json; attempt++) {
  const url = SERVERS[attempt % SERVERS.length];
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'User-Agent': 'run-tolosa-street-extractor/1.0 (personal, non-commercial)', Accept: 'application/json' },
      body: new URLSearchParams({ data: QUERY }),
      signal: AbortSignal.timeout(240_000),
    });
    const text = await res.text();
    if (res.ok && text.trimStart().startsWith('{')) json = JSON.parse(text);
    else console.warn(`${url} : HTTP ${res.status} ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
  } catch (e) {
    console.warn(`${url} : ${e.message}`);
  }
  if (!json) await new Promise((r) => setTimeout(r, 20_000));
}
if (!json) throw new Error('Overpass indisponible');

const hav = (a, b) => {
  const R = 6371008.8, rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

// Référentiel actuel : quartier et nom des rues voisines, tronçons des terrains fermés.
const streets = JSON.parse(readFileSync('public/streets/toulouse.json', 'utf8'));
const closed = JSON.parse(readFileSync('public/streets/terrains.json', 'utf8'));
const CELL = 0.002;
const grid = new Map();
for (const [id, ni, , , di, c] of streets.segments) {
  for (let i = 0; i < c.length; i += 2) {
    const k = `${Math.floor(c[i] / CELL)},${Math.floor(c[i + 1] / CELL)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)).push({ id, name: streets.names[ni] ?? '', district: streets.districts[di] ?? '', p: [c[i], c[i + 1]] });
  }
}
const near = (p) => {
  let best = null, d = Infinity;
  const gx = Math.floor(p[0] / CELL), gy = Math.floor(p[1] / CELL);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    for (const o of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
      const dd = hav(p, o.p);
      if (dd < d) { d = dd; best = o; }
    }
  }
  return best ? { ...best, d } : null;
};
const known = new Set(streets.names);

// Règle proposée : voie de service nommée, sauf allée de parking, accès privé à une maison, drive,
// accès d'urgence, accès privé ou interdit (sauf piétons autorisés), ou dans un terrain fermé.
const EXCLUDED_SERVICE = new Set(['parking_aisle', 'driveway', 'drive-through', 'emergency_access']);
const OPEN = new Set(['yes', 'designated', 'permissive']);
const out = { total: { n: 0, km: 0 }, kept: { n: 0, km: 0 }, excluded: {}, byService: {}, byDistrict: {}, newNames: { n: 0, km: 0 }, examples: [] };
for (const e of json.elements) {
  const t = e.tags ?? {};
  const g = (e.geometry ?? []).map((p) => [p.lon, p.lat]);
  if (g.length < 2) continue;
  let m = 0;
  for (let i = 1; i < g.length; i++) m += hav(g[i - 1], g[i]);
  const km = m / 1000;
  out.total.n++; out.total.km += km;
  const mid = g[Math.floor(g.length / 2)];
  const nb = near(mid);
  let why = null;
  if (EXCLUDED_SERVICE.has(t.service)) why = `service=${t.service}`;
  else if (['private', 'no', 'customers', 'delivery'].includes(t.access) && !OPEN.has(t.foot)) why = `access=${t.access}`;
  else if (['private', 'no'].includes(t.foot)) why = `foot=${t.foot}`;
  else if (t.area === 'yes') why = 'area=yes';
  else if (nb && nb.d < 40 && closed.segments[nb.id] !== undefined) why = `terrain fermé (${closed.categories[closed.segments[nb.id]].id})`;
  if (why) {
    const x = (out.excluded[why] ??= { n: 0, km: 0, examples: [] });
    x.n++; x.km += km;
    if (x.examples.length < 8) x.examples.push(t.name);
    continue;
  }
  out.kept.n++; out.kept.km += km;
  const s = t.service ?? '(sans précision)';
  const bs = (out.byService[s] ??= { n: 0, km: 0, examples: [] });
  bs.n++; bs.km += km;
  if (bs.examples.length < 10 && !bs.examples.includes(t.name)) bs.examples.push(t.name);
  const q = nb?.district || '(inconnu)';
  const bq = (out.byDistrict[q] ??= { n: 0, km: 0, examples: [] });
  bq.n++; bq.km += km;
  if (bq.examples.length < 6 && !bq.examples.includes(t.name)) bq.examples.push(t.name);
  // Nom absent du référentiel : une rue entière qui manque (comme Madeleine Malraux), pas le bout
  // d'une rue déjà connue.
  if (!known.has(t.name)) { out.newNames.n++; out.newNames.km += km; }
  out.examples.push({ id: e.id, name: t.name, service: t.service ?? null, m: Math.round(m), q, newName: !known.has(t.name), tags: t });
}
const r1 = (o) => { for (const v of Object.values(o)) v.km = Math.round(v.km * 10) / 10; };
out.total.km = Math.round(out.total.km * 10) / 10;
out.kept.km = Math.round(out.kept.km * 10) / 10;
out.newNames.km = Math.round(out.newNames.km * 10) / 10;
r1(out.excluded); r1(out.byService); r1(out.byDistrict);
out.examples.sort((a, b) => b.m - a.m);
writeFileSync('docs/services-sonde.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify({ total: out.total, kept: out.kept, newNames: out.newNames, excluded: out.excluded, byService: out.byService }, null, 1));
