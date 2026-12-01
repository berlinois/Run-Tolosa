// Construit public/tresors/tresors.json : les trésors de Toulouse, par famille.
//  - familles OSM (Overpass) avec les règles de tri de docs/TRESORS.md ;
//  - street art : export Street Art Cities (docs/street-art-cities-toulouse.json) + œuvres OSM absentes de l'export ;
//  - description : résumé Wikipédia (fr) quand le lieu a une fiche Wikidata / Wikipédia ;
//  - badge « Monument historique » (ref:mhs / heritage:operator=mhs) ;
//  - petit quartier de chaque trésor (IRIS regroupés, comme public/streets/petits-quartiers.geojson).
// Usage : node scripts/extract-treasures.mjs   (workflow d'extraction, option « tresors-liste »)
// Sans réseau : node scripts/extract-treasures.mjs --street-art-seul
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// Serveur principal, puis miroirs publics quand il est saturé (HTTP 502 / 504 fréquents).
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const AREA = 'area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"="31555"]->.t;';
const UA = 'run-tolosa-treasures/1.0 (personal, non-commercial)';
const OFFLINE = process.argv.includes('--street-art-seul');

/** Familles : id, nom, icône (validées le 01/12/2026), requête Overpass, filtre sur les tags. */
export const FAMILIES = [
  { id: 'art', name: 'Street art', icon: '🎨' },
  {
    id: 'pont', name: 'Ponts et passerelles', icon: '⛩️',
    q: 'way(area.t)["bridge"]["name"~"^(Pont|Passerelle)"];way(area.t)["man_made"="bridge"]["name"];',
    keep: (t) => !/^(motorway|trunk)/.test(t.highway ?? '') && !t.railway && !/autoroutier|ferroviaire/i.test(t.name),
  },
  {
    id: 'hotel', name: 'Hôtels particuliers', icon: '🏛️',
    q: 'nwr(area.t)["name"~"^H[ôo]tel (de |d\'|du |des |Dumay|Bernuy|Assézat)"]["tourism"!="hotel"]["tourism"!="guest_house"];',
    keep: (t) => !/^H[ôo]tel (de Ville|de R[ée]gion|de Police|du D[ée]partement|des Imp[ôo]ts|de la Pr[ée]fecture|des Finances)/i.test(t.name) && !t.amenity,
  },
  {
    id: 'eglise', name: 'Églises, chapelles et couvents', icon: '⛪',
    q: 'nwr(area.t)["amenity"="place_of_worship"]["name"];nwr(area.t)["name"~"^(Couvent|Cloître|Basilique|Cathédrale)"];',
    // Le patrimoine : une fiche, un statut de monument, ou un tag historique.
    keep: (t) => !!(t.wikidata || t.wikipedia || t['ref:mhs'] || t.heritage || t.historic),
  },
  {
    id: 'statue', name: 'Statues et sculptures', icon: '🗿',
    q: 'nwr(area.t)["tourism"="artwork"]["artwork_type"~"statue|sculpture|bust|relief|installation|stone"];',
  },
  {
    id: 'memo', name: 'Monuments et mémoriaux', icon: '🕯️',
    q: 'nwr(area.t)["historic"="memorial"]["memorial"!="stolperstein"];nwr(area.t)["historic"="monument"];',
  },
  { id: 'fontaine', name: 'Fontaines', icon: '⛲', q: 'nwr(area.t)["amenity"="fountain"];' },
  { id: 'musee', name: 'Musées', icon: '🖼️', q: 'nwr(area.t)["tourism"="museum"];' },
  {
    id: 'chateau', name: 'Châteaux et vestiges', icon: '🏰',
    q: 'nwr(area.t)["historic"~"^(castle|ruins|archaeological_site|city_gate|citywalls|tower|fort)$"];',
  },
  { id: 'canal', name: 'Canal du Midi et de Brienne', icon: '⚓', q: 'nwr(area.t)["lock"="yes"];nwr(area.t)["waterway"="lock_gate"];' },
  {
    // Le Capitole, Wilson, Saint-Georges… sont souvent des aires piétonnes (highway) plutôt que place=square.
    id: 'place', name: 'Grandes places', icon: '⬜', q: 'nwr(area.t)["place"="square"]["name"];nwr(area.t)["name"~"^Place "]["wikidata"];nwr(area.t)["name"~"^Place "]["wikipedia"];',
    // Les vraies places connues : une « Place … » qui a sa fiche Wikidata / Wikipédia (pas les cours, parvis, petits espaces).
    keep: (t) => /^Place /.test(t.name) && !!(t.wikidata || t.wikipedia),
  },
  { id: 'mh', name: 'Patrimoine classé', icon: '🏺', q: 'nwr(area.t)["heritage:operator"="mhs"];nwr(area.t)["ref:mhs"];' },
];

// ---- Géométrie
const R = 6371000;
const distM = (a, b) => {
  const x = ((b.lng - a.lng) * Math.PI) / 180 * Math.cos(((a.lat + b.lat) * Math.PI) / 360);
  const y = ((b.lat - a.lat) * Math.PI) / 180;
  return Math.hypot(x, y) * R;
};
const inRing = ([x, y], r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const inPoly = (p, g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some((pl) => inRing(p, pl[0]) && !pl.slice(1).some((h) => inRing(p, h)));

// Petits quartiers : IRIS regroupés (codes dans petits-quartiers.geojson).
const iris = JSON.parse(readFileSync('public/streets/iris.geojson', 'utf8'));
const small = JSON.parse(readFileSync('public/streets/petits-quartiers.geojson', 'utf8'));
const irisToName = new Map();
for (const f of small.features) for (const c of f.properties.iris) irisToName.set(c, f.properties.name);
const quartierOf = (lat, lng) => {
  const f = iris.features.find((x) => inPoly([lng, lat], x.geometry));
  return f ? irisToName.get(f.properties.code) ?? null : null;
};

// ---- Réseau
async function overpass(query) {
  for (let attempt = 1; attempt <= 8; attempt++) {
    try {
      const url = OVERPASS[(attempt - 1) % OVERPASS.length];
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        body: new URLSearchParams({ data: query }),
      });
      if (res.ok) return res.json();
      console.warn(`Overpass HTTP ${res.status} (${new URL(url).host}), tentative ${attempt}/8`);
    } catch (e) {
      console.warn(`Overpass injoignable (${e.cause?.code ?? e.message}), tentative ${attempt}/8`);
    }
    await new Promise((r) => setTimeout(r, 20_000 * attempt));
  }
  throw new Error('Overpass indisponible');
}
async function json(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (res.ok) return res.json();
      if (res.status === 404) return null;
    } catch { /* on réessaie */ }
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
  return null;
}

// ---- Street art (Street Art Cities + OSM)
const SERIES = [
  ['Petits clowns', /petits?[ ._-]*clowns?/i],
  ['Quetzalcoatl / Alien', /quetzal|alien/i],
  ['N°3xx', /^n°\s*3\d\d/i],
  ['TLS_ / DEAF', /tls_|deaf/i],
  ['Moot Moot', /moot/i],
];
const WALLS = /États-Unis|Etats-Unis|Fenouillet|Gramat|Oncopole|Peyrou/i;
const NO_TITLE = /^(untitled|unknown|portrait|sans titre)$/i;
/** « Fresque du 9 rue du Canard » à partir de l'adresse, pour les œuvres sans titre. */
export function fallbackTitle(address) {
  const a = (address ?? '').split(',')[0].trim();
  if (!a) return 'Fresque sans titre';
  const m = a.match(/^(\d+\s*(?:bis|ter)?)\s+(.*)$/i);
  const street = (m ? m[2] : a).replace(/^./, (c) => c.toLowerCase());
  return m ? `Fresque du ${m[1]} ${street}` : `Fresque, ${street}`;
}
export function seriesOf(title, address) {
  for (const [n, re] of SERIES) if (re.test(title ?? '')) return n;
  return WALLS.test(address ?? '') ? 'Grands murs' : null;
}

const sac = JSON.parse(readFileSync('docs/street-art-cities-toulouse.json', 'utf8'));
const items = [];
for (const i of sac.items) {
  if (i.type !== 'artwork' || i.status !== 'active') continue;
  const titled = i.title && !NO_TITLE.test(i.title.trim());
  items.push({
    id: `sac-${i.id.slice(0, 8)}`, f: 'art', n: titled ? i.title.trim() : fallbackTitle(i.address),
    lat: +i.lat.toFixed(6), lng: +i.lng.toFixed(6), a: i.address?.split(',')[0] ?? null,
    s: seriesOf(i.title, i.address), t: i.thumb, h: i.href,
  });
}

// ---- Familles OSM
const report = [];
/** Liste précédente : secours pour une famille si Overpass ne répond pas. */
let previous = [];
try {
  previous = JSON.parse(readFileSync('public/tresors/tresors.json', 'utf8')).items;
} catch { /* première extraction */ }
if (!OFFLINE) {
  let osmArt = { elements: [] };
  try {
    osmArt = await overpass(`[out:json][timeout:180];${AREA}(nwr(area.t)["tourism"="artwork"]["artwork_type"~"mural|graffiti"];);out tags center;`);
  } catch {
    for (const x of previous.filter((y) => y.f === 'art' && y.id.startsWith('osm-'))) items.push({ ...x });
    report.push('Street art OSM : ÉCHEC Overpass, repris de la liste précédente');
  }
  let addedArt = 0;
  for (const e of osmArt.elements) {
    const c = e.center ?? { lat: e.lat, lon: e.lon };
    const p = { lat: c.lat, lng: c.lon };
    if (items.some((x) => x.f === 'art' && distM(x, p) < 25)) continue; // déjà dans Street Art Cities
    const t = e.tags ?? {};
    items.push({ id: `osm-${e.type[0]}${e.id}`, f: 'art', n: t.name ?? 'Fresque', lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), a: null, s: null, wd: t.wikidata, wp: t.wikipedia });
    addedArt++;
  }
  report.push(`Street art : ${items.length} (dont ${addedArt} d'OSM)`);

  for (const fam of FAMILIES.filter((x) => x.q)) {
    await new Promise((r) => setTimeout(r, 8000)); // laisser souffler Overpass
    let osm;
    try {
      osm = await overpass(`[out:json][timeout:180];${AREA}(${fam.q});out tags center;`);
    } catch {
      // Overpass saturé pour cette famille : on garde celle de la liste précédente plutôt que tout perdre.
      const old = previous.filter((x) => x.f === fam.id);
      for (const x of old) items.push({ ...x });
      report.push(`${fam.name} : ÉCHEC Overpass, ${old.length} repris de la liste précédente`);
      continue;
    }
    // Un lieu peut être découpé en plusieurs objets (un pont en tronçons) : regroupement par nom.
    const byName = new Map();
    for (const e of osm.elements) {
      const t = e.tags ?? {};
      const name = t.name ?? t['name:fr'];
      if (!name || (fam.keep && !fam.keep({ ...t, name }))) continue;
      const c = e.center ?? { lat: e.lat, lon: e.lon };
      const cur = byName.get(name) ?? { pts: [], wd: null, wp: null, mh: false, id: `osm-${e.type[0]}${e.id}` };
      cur.pts.push({ lat: c.lat, lng: c.lon });
      cur.wd ??= t.wikidata ?? null;
      cur.wp ??= t.wikipedia ?? null;
      cur.mh ||= !!(t['ref:mhs'] || t['heritage:operator'] === 'mhs');
      byName.set(name, cur);
    }
    let n = 0;
    for (const [name, v] of byName) {
      const lat = v.pts.reduce((s, q) => s + q.lat, 0) / v.pts.length;
      const lng = v.pts.reduce((s, q) => s + q.lng, 0) / v.pts.length;
      const p = { lat, lng };
      // Même lieu déjà rangé dans une autre famille (ex. une église classée) : on ne garde que le badge.
      const dup = items.find((x) => x.f !== 'art' && (x.n === name || distM(x, p) < 15));
      if (dup) { dup.mh ||= v.mh; continue; }
      items.push({ id: v.id, f: fam.id, n: name, lat: +lat.toFixed(6), lng: +lng.toFixed(6), mh: v.mh || undefined, wd: v.wd, wp: v.wp });
      n++;
    }
    report.push(`${fam.name} : ${n}`);
  }

  // ---- Descriptions : Wikidata → article Wikipédia fr → résumé.
  const withSheet = items.filter((x) => x.wd || x.wp);
  for (const x of withSheet) {
    let title = x.wp?.startsWith('fr:') ? x.wp.slice(3) : null;
    if (!title && x.wd) {
      const wd = await json(`https://www.wikidata.org/wiki/Special:EntityData/${x.wd}.json`);
      title = wd?.entities?.[x.wd]?.sitelinks?.frwiki?.title ?? null;
    }
    if (title) {
      const s = await json(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
      if (s?.extract) {
        x.d = s.extract.length > 420 ? `${s.extract.slice(0, 400).replace(/\s+\S*$/, '')}…` : s.extract;
        x.w = s.content_urls?.mobile?.page ?? `https://fr.wikipedia.org/wiki/${encodeURIComponent(title)}`;
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  report.push(`Descriptions Wikipédia : ${items.filter((x) => x.d).length} / ${withSheet.length} fiches`);
}

for (const x of items) {
  x.q = quartierOf(x.lat, x.lng);
  delete x.wd; delete x.wp;
  for (const k of Object.keys(x)) if (x[k] === null || x[k] === undefined) delete x[k];
}
// Hors commune (aucun IRIS) : écarté.
const kept = items.filter((x) => x.q);
kept.sort((a, b) => a.f.localeCompare(b.f) || a.n.localeCompare(b.n, 'fr'));

mkdirSync('public/tresors', { recursive: true });
writeFileSync('public/tresors/tresors.json', JSON.stringify({
  version: new Date().toISOString().slice(0, 10),
  attribution: 'OpenStreetMap contributors (ODbL) ; Street Art Cities (accord écrit, usage personnel non commercial) ; Wikipédia (CC BY-SA)',
  families: FAMILIES.map(({ id, name, icon }) => ({ id, name, icon })),
  items: kept,
}));
const by = {};
for (const x of kept) by[x.f] = (by[x.f] ?? 0) + 1;
console.log(report.join('\n'));
console.log(`\n${kept.length} trésors dans la commune :`, by);
