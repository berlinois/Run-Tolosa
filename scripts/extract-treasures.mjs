// Construit public/tresors/tresors.json : les trésors de Toulouse, par famille.
//  - familles OSM (Overpass) avec les règles de tri de docs/TRESORS.md ;
//  - street art : export Street Art Cities (docs/street-art-cities-toulouse.json) + œuvres OSM absentes de l'export ;
//  - description : résumé Wikipédia (fr) quand le lieu a une fiche Wikidata / Wikipédia ;
//  - badge « Monument historique » (ref:mhs / heritage:operator=mhs) ;
//  - petit quartier de chaque trésor (IRIS regroupés, comme public/streets/petits-quartiers.geojson).
// Usage : node scripts/extract-treasures.mjs   (workflow d'extraction, option « tresors-liste »)
// Sans réseau : node scripts/extract-treasures.mjs --street-art-seul
// Tout redemander (ignorer le cache) : --frais
//
// Cache (docs/tresors-cache.json, commité) : chaque réponse est gardée au fur et à mesure, pour ne
// jamais repartir de zéro. Overpass : la réponse de chaque famille (avec sa requête), réutilisée
// 7 jours ; une famille qui échoue sera redemandée au prochain passage. Wikipédia : le résumé de
// chaque fiche (ou « pas d'article »), gardé ; seules les fiches jamais obtenues sont redemandées.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// Serveur principal, puis miroirs publics quand il est saturé (HTTP 502 / 504 fréquents).
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const AREA = 'area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"="31555"]->.t;';
const UA = 'run-tolosa-treasures/1.0 (personal, non-commercial)';
const OFFLINE = process.argv.includes('--street-art-seul');
const FRESH = process.argv.includes('--frais');
const CACHE_PATH = 'docs/tresors-cache.json';
const OSM_MAX_AGE = 7 * 24 * 3_600_000;
/** Article trouvé par recherche gardé s'il est géolocalisé à moins de cette distance du trésor (à valider). */
const SEARCH_MAX_M = 300;
/** Tags OSM gardés dans le cache (ceux que les règles de tri utilisent). */
const KEEP_TAGS = ['name', 'name:fr', 'wikidata', 'wikipedia', 'ref:mhs', 'heritage', 'heritage:operator', 'highway', 'railway', 'amenity', 'historic', 'tourism', 'artwork_type', 'memorial'];
let cache = { osm: {}, wiki: {} };
try {
  cache = { osm: {}, wiki: {}, ...JSON.parse(readFileSync(CACHE_PATH, 'utf8')) };
} catch { /* premier passage */ }
const saveCache = () => writeFileSync(CACHE_PATH, JSON.stringify(cache));
/** Overpass avec cache : réponse récente gardée, sinon requête (et mise en cache). */
async function osmCached(key, body) {
  const q = `[out:json][timeout:180];${AREA}(${body});out tags center;`;
  const hit = cache.osm[key];
  if (!FRESH && hit && hit.q === q && Date.now() - hit.at < OSM_MAX_AGE) return { elements: hit.elements, cached: true };
  const res = await overpass(q);
  const elements = res.elements.map((e) => {
    const c = e.center ?? { lat: e.lat, lon: e.lon };
    const tags = {};
    for (const k of KEEP_TAGS) if (e.tags?.[k] !== undefined) tags[k] = e.tags[k];
    return { type: e.type, id: e.id, lat: c.lat, lon: c.lon, tags };
  });
  cache.osm[key] = { q, at: Date.now(), elements };
  saveCache();
  return { elements, cached: false };
}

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
      if (res.status === 404) return null; // réponse définitive : n'existe pas
    } catch { /* on réessaie */ }
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
  return undefined; // échec réseau : on redemandera au prochain passage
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
    osmArt = await osmCached('art-osm', 'nwr(area.t)["tourism"="artwork"]["artwork_type"~"mural|graffiti"];');
  } catch {
    for (const x of previous.filter((y) => y.f === 'art' && y.id.startsWith('osm-'))) items.push({ ...x });
    report.push('Street art OSM : ÉCHEC Overpass, repris de la liste précédente');
  }
  let addedArt = 0;
  for (const e of osmArt.elements) {
    const p = { lat: e.lat, lng: e.lon };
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
      osm = await osmCached(fam.id, fam.q);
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
      const cur = byName.get(name) ?? { pts: [], wd: null, wp: null, mh: false, id: `osm-${e.type[0]}${e.id}` };
      cur.pts.push({ lat: e.lat, lng: e.lon });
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
    report.push(`${fam.name} : ${n}${osm.cached ? ' (cache)' : ''}`);
  }

  // ---- Descriptions : Wikidata → article Wikipédia fr → résumé.
  const withSheet = items.filter((x) => x.wd || x.wp);
  let asked = 0;
  for (const x of withSheet) {
    const key = x.wp ?? x.wd;
    const hit = cache.wiki[key];
    if (hit && !FRESH) {
      if (hit.d) { x.d = hit.d; x.w = hit.w; }
      continue;
    }
    let title = x.wp?.startsWith('fr:') ? x.wp.slice(3) : null;
    let failed = false;
    if (!title && x.wd) {
      const wd = await json(`https://www.wikidata.org/wiki/Special:EntityData/${x.wd}.json`);
      if (wd === undefined) failed = true;
      title = wd?.entities?.[x.wd]?.sitelinks?.frwiki?.title ?? null;
    }
    if (title) {
      const s = await json(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
      if (s === undefined) failed = true;
      if (s?.extract) {
        x.d = s.extract.length > 420 ? `${s.extract.slice(0, 400).replace(/\s+\S*$/, '')}…` : s.extract;
        x.w = s.content_urls?.mobile?.page ?? `https://fr.wikipedia.org/wiki/${encodeURIComponent(title)}`;
      }
    }
    // Résultat définitif (résumé, ou pas d'article en français) : gardé. Échec réseau : redemandé la prochaine fois.
    if (!failed) cache.wiki[key] = x.d ? { d: x.d, w: x.w, at: Date.now() } : { none: true, at: Date.now() };
    if (++asked % 20 === 0) saveCache();
    await new Promise((r) => setTimeout(r, 150));
  }
  saveCache();
  report.push(`Descriptions Wikipédia : ${items.filter((x) => x.d).length} / ${withSheet.length} fiches`);

  // ---- Descriptions manquantes : recherche « Toulouse + nom » sur Wikipédia (fr).
  // On ne garde un article que s'il est géolocalisé près du trésor et que son titre partage un
  // mot significatif avec le nom (sinon : description d'un autre lieu). Le street art est exclu
  // (titres d'œuvres, pas d'articles).
  cache.search ??= {};
  const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', "l'", 'd', 'l', 'et', 'à', 'au', 'aux', 'en', 'sur', 'toulouse', 'saint', 'sainte']);
  const words = (t) => new Set(t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)));
  let searched = 0;
  for (const x of items.filter((y) => !y.d && y.f !== 'art')) {
    const key = `${x.f}|${x.n}`;
    let hit = FRESH ? undefined : cache.search[key];
    if (!hit) {
      const res = await json(`https://fr.wikipedia.org/w/api.php?action=query&list=search&srnamespace=0&srlimit=3&format=json&srsearch=${encodeURIComponent(`Toulouse ${x.n}`)}`);
      if (res === undefined) continue; // échec réseau : redemandé au prochain passage
      hit = { none: true, at: Date.now() };
      const mine = words(x.n);
      for (const r of res?.query?.search ?? []) {
        if (![...words(r.title)].some((w) => mine.has(w))) continue;
        const sum = await json(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(r.title.replace(/ /g, '_'))}`);
        if (sum === undefined) { hit = undefined; break; }
        if (!sum?.extract || !sum.coordinates) continue;
        const d = Math.round(distM({ lat: sum.coordinates.lat, lng: sum.coordinates.lon }, x));
        hit = {
          title: r.title, distM: d, at: Date.now(),
          d: sum.extract.length > 420 ? `${sum.extract.slice(0, 400).replace(/\s+\S*$/, '')}…` : sum.extract,
          w: sum.content_urls?.mobile?.page ?? `https://fr.wikipedia.org/wiki/${encodeURIComponent(r.title)}`,
        };
        break;
      }
      if (!hit) continue;
      cache.search[key] = hit;
      if (++searched % 20 === 0) saveCache();
      await new Promise((r) => setTimeout(r, 150));
    }
    if (hit.d && hit.distM <= SEARCH_MAX_M) { x.d = hit.d; x.w = hit.w; }
  }
  saveCache();
  const found = Object.values(cache.search).filter((h) => h.d);
  report.push(`Recherche Wikipédia (nom + Toulouse) : ${items.filter((y) => y.d).length} trésors décrits au total`);
  for (const lim of [150, 300, 500, 1000]) report.push(`  articles trouvés à moins de ${lim} m : ${found.filter((h) => h.distM <= lim).length}`);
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
