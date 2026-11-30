// Sonde (lecture seule) : inventaire des « trésors » possibles dans la commune de Toulouse,
// famille par famille, depuis OpenStreetMap. Affiche les comptes, la part qui a une fiche
// Wikidata / Wikipédia (pour la description) et la liste des noms.
// Usage : node scripts/probe-treasures.mjs   (workflow d'extraction, option « tresors »)
import { mkdirSync, writeFileSync } from 'node:fs';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const AREA = 'area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"="31555"]->.t;';

/** Familles candidates : requête Overpass (dans .t) et éventuel filtre de nom. */
const FAMILIES = [
  ['Ponts', 'way(area.t)["bridge"]["name"~"^(Pont|Passerelle)"];way(area.t)["man_made"="bridge"]["name"];'],
  ['Places', 'nwr(area.t)["place"="square"]["name"];way(area.t)["highway"]["name"~"^Place "];'],
  ['Monuments historiques', 'nwr(area.t)["heritage:operator"="mhs"];nwr(area.t)["ref:mhs"];'],
  ['Hôtels particuliers', 'nwr(area.t)["name"~"^H[ôo]tel (de |d\'|du |des |Dumay|Bernuy|Assézat)"]["tourism"!="hotel"]["tourism"!="guest_house"];'],
  ['Églises, chapelles, couvents', 'nwr(area.t)["amenity"="place_of_worship"]["name"];nwr(area.t)["name"~"^(Couvent|Cloître|Basilique|Cathédrale)"];'],
  ['Street art (fresques, graffitis)', 'nwr(area.t)["tourism"="artwork"]["artwork_type"~"mural|graffiti"];'],
  ['Statues et sculptures', 'nwr(area.t)["tourism"="artwork"]["artwork_type"~"statue|sculpture|bust|relief|installation|stone"];nwr(area.t)["tourism"="artwork"][!"artwork_type"];'],
  ['Monuments commémoratifs', 'nwr(area.t)["historic"="memorial"]["memorial"!="plaque"]["memorial"!="stolperstein"];nwr(area.t)["historic"="monument"];'],
  ['Plaques commémoratives', 'nwr(area.t)["historic"="memorial"]["memorial"="plaque"];'],
  ['Fontaines', 'nwr(area.t)["amenity"="fountain"];'],
  ['Musées', 'nwr(area.t)["tourism"="museum"];'],
  ['Points de vue', 'nwr(area.t)["tourism"="viewpoint"];'],
  ['Écluses (canal du Midi, Brienne)', 'nwr(area.t)["lock"="yes"];nwr(area.t)["waterway"="lock_gate"];'],
  ['Remparts, portes, tours', 'nwr(area.t)["historic"~"^(city_gate|citywalls|tower|castle|fort|ruins|archaeological_site)$"];'],
  ['Arbres remarquables', 'node(area.t)["natural"="tree"]["denotation"~"natural_monument|landmark"];node(area.t)["natural"="tree"]["name"];'],
  ['Marchés couverts et halles', 'nwr(area.t)["amenity"="marketplace"]["name"];'],
  ['Kiosques et lavoirs', 'nwr(area.t)["building"="kiosk"]["name"];nwr(area.t)["amenity"="lavoir"];nwr(area.t)["leisure"="bandstand"];'],
  ['Cimetières', 'nwr(area.t)["landuse"="cemetery"]["name"];nwr(area.t)["amenity"="grave_yard"]["name"];'],
  ['Lieux à voir (attractions)', 'nwr(area.t)["tourism"="attraction"];'],
  ['Bâtiments historiques (autres)', 'nwr(area.t)["historic"~"^(building|manor|house|church|monastery|wayside_cross|wayside_shrine|boundary_stone|milestone)$"];'],
];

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

const report = [];
const all = {};
for (const [family, body] of FAMILIES) {
  let osm;
  try {
    osm = await overpass(`[out:json][timeout:180];${AREA}(${body});out tags center;`);
  } catch {
    console.log(`${family} : ÉCHEC (Overpass indisponible)`);
    report.push(`## ${family} : échec de la requête`, '');
    continue;
  }
  // Un même lieu peut être découpé en plusieurs objets (ex. un pont en plusieurs tronçons) : on regroupe par nom.
  const byName = new Map();
  let unnamed = 0;
  for (const e of osm.elements) {
    const t = e.tags ?? {};
    const name = t.name ?? t['name:fr'];
    const c = e.center ?? (e.lat !== undefined ? { lat: e.lat, lon: e.lon } : null);
    if (!name) { unnamed++; continue; }
    const cur = byName.get(name) ?? { wikidata: false, wikipedia: false, c, tags: new Set() };
    cur.wikidata ||= !!t.wikidata;
    cur.wikipedia ||= !!t.wikipedia;
    for (const k of ['artwork_type', 'historic', 'memorial', 'heritage', 'amenity']) if (t[k]) cur.tags.add(`${k}=${t[k]}`);
    byName.set(name, cur);
  }
  const names = [...byName.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'));
  const wd = names.filter(([, v]) => v.wikidata || v.wikipedia).length;
  all[family] = names.map(([n, v]) => ({ name: n, wikidata: v.wikidata, wikipedia: v.wikipedia, lat: v.c?.lat, lon: v.c?.lon }));
  report.push(`## ${family} : ${names.length} lieux nommés (+ ${unnamed} sans nom), ${wd} avec fiche Wikidata/Wikipédia`);
  report.push(names.map(([n, v]) => `${v.wikidata || v.wikipedia ? '📖 ' : ''}${n}`).join(' · '));
  report.push('');
  console.log(`${family} : ${names.length} nommés, ${unnamed} sans nom, ${wd} avec fiche`);
  await new Promise((r) => setTimeout(r, 8000)); // laisser souffler Overpass
}
// Inventaire brut, pour travailler les familles (pas embarqué dans l'appli).
mkdirSync('docs', { recursive: true });
writeFileSync('docs/tresors-sonde.json', JSON.stringify(all, null, 1));
console.log('\n' + report.join('\n'));
