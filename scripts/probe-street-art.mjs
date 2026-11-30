// Sonde (lecture seule) : street art à Toulouse dans les sources OUVERTES.
//  - OpenStreetMap : tourism=artwork (fresques, graffitis), nommés ou non ;
//  - Wikimedia Commons : photos géolocalisées (licences libres) dont les catégories
//    parlent de street art, graffiti, fresque, Rose Béton…, + membres de ces catégories.
// Usage : node scripts/probe-street-art.mjs   (workflow d'extraction, option « streetart »)
import { mkdirSync, writeFileSync } from 'node:fs';

const UA = { 'User-Agent': 'run-tolosa-street-extractor/1.0 (personal, non-commercial)' };
const STREET_ART = /street.?art|graffit|mural|fresque|fresco|stencil|pochoir|rose b[ée]ton|art urbain|urban art|wall art/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function json(url, init) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, { ...init, headers: { ...UA, Accept: 'application/json', ...(init?.headers ?? {}) } });
      if (res.ok) return res.json();
      console.warn(`HTTP ${res.status} (${url.slice(0, 60)}…), tentative ${attempt}/4`);
    } catch (e) {
      console.warn(`injoignable (${e.cause?.code ?? e.message}), tentative ${attempt}/4`);
    }
    await sleep(15_000 * attempt);
  }
  throw new Error(`indisponible : ${url.slice(0, 80)}`);
}

// ---- OpenStreetMap
const osm = await json('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  body: new URLSearchParams({
    data: `[out:json][timeout:180];area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"="31555"]->.t;
(nwr(area.t)["tourism"="artwork"]["artwork_type"~"mural|graffiti|stencil|street_art"];
 nwr(area.t)["artwork_type"~"mural|graffiti"];
 nwr(area.t)["tourism"="artwork"]["name"~"fresque|graff|mur",i];);out tags center;`,
  }),
});
const osmArt = osm.elements.map((e) => ({
  source: 'osm',
  id: `${e.type}/${e.id}`,
  name: e.tags?.name ?? null,
  artist: e.tags?.artist_name ?? e.tags?.['artist:name'] ?? null,
  lat: e.center?.lat ?? e.lat,
  lon: e.center?.lon ?? e.lon,
  wikidata: e.tags?.wikidata ?? null,
}));
console.log(`OSM : ${osmArt.length} œuvres (dont ${osmArt.filter((a) => a.name).length} nommées)`);

// ---- Wikimedia Commons : photos géolocalisées autour de Toulouse (grille de cercles de 10 km max)
const API = 'https://commons.wikimedia.org/w/api.php';
const files = new Map();
const centers = [];
for (let lat = 43.54; lat <= 43.67; lat += 0.045) for (let lon = 1.36; lon <= 1.52; lon += 0.06) centers.push([lat, lon]);
for (const [lat, lon] of centers) {
  let cont = {};
  for (let page = 0; page < 6; page++) {
    const q = new URLSearchParams({
      action: 'query', format: 'json', generator: 'geosearch', ggscoord: `${lat}|${lon}`, ggsradius: '5000',
      ggslimit: '500', ggsnamespace: '6', prop: 'categories|coordinates', cllimit: 'max', clshow: '!hidden', ...cont,
    });
    const r = await json(`${API}?${q}`);
    for (const p of Object.values(r.query?.pages ?? {})) {
      const cats = (p.categories ?? []).map((c) => c.title.replace(/^Category:/, ''));
      const prev = files.get(p.title);
      files.set(p.title, { title: p.title, cats: [...new Set([...(prev?.cats ?? []), ...cats])], lat: p.coordinates?.[0]?.lat, lon: p.coordinates?.[0]?.lon });
    }
    if (!r.continue) break;
    cont = r.continue;
    await sleep(500);
  }
  await sleep(800);
}
const geoArt = [...files.values()].filter((f) => f.cats.some((c) => STREET_ART.test(c)) || STREET_ART.test(f.title));
console.log(`Commons : ${files.size} photos géolocalisées autour de Toulouse, ${geoArt.length} de street art`);

// Catégories de street art rencontrées, puis leurs membres (photos parfois non géolocalisées).
const artCats = new Map();
for (const f of geoArt) for (const c of f.cats) if (STREET_ART.test(c) || /Toulouse/.test(c)) artCats.set(c, (artCats.get(c) ?? 0) + 1);
const search = await json(`${API}?${new URLSearchParams({ action: 'query', format: 'json', list: 'search', srnamespace: '14', srlimit: '50', srsearch: 'Toulouse street art OR graffiti OR mural OR "Rose Béton"' })}`);
for (const s of search.query?.search ?? []) artCats.set(s.title.replace(/^Category:/, ''), artCats.get(s.title.replace(/^Category:/, '')) ?? 0);
const catMembers = {};
for (const [cat] of [...artCats].filter(([c]) => STREET_ART.test(c) && /Toulouse|Rose B/i.test(c))) {
  const r = await json(`${API}?${new URLSearchParams({ action: 'query', format: 'json', list: 'categorymembers', cmtitle: `Category:${cat}`, cmlimit: '500', cmtype: 'file|subcat' })}`);
  catMembers[cat] = (r.query?.categorymembers ?? []).map((m) => m.title);
  await sleep(500);
}

mkdirSync('docs', { recursive: true });
writeFileSync('docs/street-art-sonde.json', JSON.stringify({ osm: osmArt, commons: geoArt, categories: Object.fromEntries(artCats), catMembers }, null, 1));
console.log('\nCatégories Commons :');
for (const [c, n] of [...artCats].sort((a, b) => b[1] - a[1]).slice(0, 60)) console.log(`  ${n} · ${c}${catMembers[c] ? ` (${catMembers[c].length} membres)` : ''}`);
console.log('\nOSM :');
for (const a of osmArt) console.log(`  ${a.name ?? '(sans nom)'}${a.artist ? ` — ${a.artist}` : ''} @ ${a.lat?.toFixed(5)},${a.lon?.toFixed(5)}`);
console.log('\nCommons (street art géolocalisé) :');
for (const f of geoArt.slice(0, 200)) console.log(`  ${f.title} @ ${f.lat?.toFixed(5)},${f.lon?.toFixed(5)} [${f.cats.filter((c) => STREET_ART.test(c)).join(' ; ')}]`);
