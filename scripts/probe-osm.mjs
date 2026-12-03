// Sonde OSM en lecture seule (workflow d'extraction, option « osm ») : tags des voies autour d'un
// point et des voies d'un nom donné, pour comprendre pourquoi une rue manque au référentiel.
// Usage : node scripts/probe-osm.mjs   (workflow d'extraction, option « osm ») → docs/osm-sonde.json
import { writeFileSync } from 'node:fs';

const QUERY = `[out:json][timeout:120];
area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"="31555"]->.t;
(
  way(area.t)["name"~"Malraux"];
  way(around:150,43.60003,1.453733)["highway"];
);
out tags center;`;

// Overpass répond parfois 502 : plusieurs essais, sur deux serveurs.
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
let json = null;
for (let attempt = 0; attempt < 6 && !json; attempt++) {
  const url = SERVERS[attempt % SERVERS.length];
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'User-Agent': 'run-tolosa-street-extractor/1.0 (personal, non-commercial)', Accept: 'application/json' },
      body: new URLSearchParams({ data: QUERY }),
      signal: AbortSignal.timeout(150_000),
    });
    if (res.ok) json = await res.json();
    else console.warn(`${url} : HTTP ${res.status}`);
  } catch (e) {
    console.warn(`${url} : ${e.message}`);
  }
  if (!json) await new Promise((r) => setTimeout(r, 20_000));
}
if (!json) throw new Error('Overpass indisponible');
const ways = json.elements.map((e) => ({ id: e.id, center: e.center, tags: e.tags }));
writeFileSync('docs/osm-sonde.json', JSON.stringify(ways, null, 1));
console.log(`${ways.length} voies`);
for (const w of ways) console.log(w.id, w.tags.highway, w.tags.name ?? '(sans nom)', JSON.stringify(w.tags));
