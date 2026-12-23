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
// Rapide et économe (02/12/2026) :
//  - UNE seule requête Overpass pour toutes les familles (au lieu de 13), dans le rectangle de
//    Toulouse (plus léger qu'une recherche par commune) ; le tri par famille se fait ici ;
//  - Wikipédia par lots : 50 fiches Wikidata et 20 résumés par requête ; recherches 4 en parallèle ;
//  - durées bornées : 120 s par requête Overpass, 20 s par requête Wikipédia, budget total
//    DEADLINE_MIN ; au-delà, on s'arrête proprement (ce qui manque sera demandé au passage suivant).
// Cache (docs/tresors-cache.json, commité même si l'extraction échoue) : rien de déjà obtenu n'est
// redemandé. Overpass : réutilisé 7 jours (et en secours au-delà). Wikipédia : chaque fiche, chaque
// recherche, gardée définitivement ; seules celles jamais obtenues (échec réseau) sont redemandées.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// Serveur principal, puis miroirs publics quand il est saturé (HTTP 502 / 504 fréquents).
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
/** Rectangle englobant la commune (sud, ouest, nord, est) ; le tri fin se fait par les IRIS. */
const BBOX = '43.53,1.35,43.67,1.52';
/** Budget total de l'extraction réseau, en minutes. */
const DEADLINE_MIN = 25;
const START = Date.now();
const timeLeft = () => DEADLINE_MIN * 60_000 - (Date.now() - START);
const UA = 'run-tolosa-treasures/1.0 (personal, non-commercial)';
const OFFLINE = process.argv.includes('--street-art-seul');
const FRESH = process.argv.includes('--frais');
const CACHE_PATH = 'docs/tresors-cache.json';
const OSM_MAX_AGE = 7 * 24 * 3_600_000;
/** Article trouvé par recherche gardé s'il est géolocalisé à moins de cette distance du trésor (validé le 02/12/2026). */
const SEARCH_MAX_M = 300;
/** Deux objets OSM de même nom sont un même lieu (un pont en tronçons) s'ils sont à moins de cette distance. */
const SAME_PLACE_M = 300;
/** Tags OSM gardés dans le cache (ceux que les règles de tri utilisent). */
const KEEP_TAGS = ['name', 'name:fr', 'wikidata', 'wikipedia', 'ref:mhs', 'heritage', 'heritage:operator', 'highway', 'railway', 'amenity', 'historic', 'tourism', 'artwork_type', 'memorial', 'bridge', 'man_made', 'lock', 'waterway', 'place'];
let cache = { osm: {}, wiki: {}, search: {} };
try {
  cache = { osm: {}, wiki: {}, search: {}, ...JSON.parse(readFileSync(CACHE_PATH, 'utf8')) };
} catch { /* premier passage */ }
const saveCache = () => writeFileSync(CACHE_PATH, JSON.stringify(cache));
// v2 : les « pas d'article » obtenus avant la gestion de la continuation de l'API (extraits manquants
// dans un lot) peuvent être faux : on les redemande une fois.
if ((cache.wikiV ?? 1) < 2) {
  for (const sec of ['wiki', 'search']) for (const [k, v] of Object.entries(cache[sec] ?? {})) if (v.none) delete cache[sec][k];
  cache.wikiV = 2;
}
/**
 * Tous les objets OSM utiles. Ce qui est déjà en cache (par famille, ou la requête complète) est
 * réutilisé tel quel ; seules les familles manquantes sont demandées, en UNE requête.
 */
async function osmAll() {
  const parts = [['art-osm', ART_OSM_Q], ...FAMILIES.filter((f) => f.q).map((f) => [f.id, f.q])];
  const query = (list) => `[out:json][timeout:180][bbox:${BBOX}];(${list.map(([, q]) => q).join('').replaceAll('(area.t)', '')});out tags center;`;
  const full = query(parts);
  const all = cache.osm.all;
  if (!FRESH && all?.q === full && Date.now() - all.at < OSM_MAX_AGE) return { elements: all.elements, cached: true };
  // Familles déjà obtenues (avec la même requête), quel que soit le passage.
  // Une famille vide en cache vient d'une réponse ratée (serveur saturé) : elle est redemandée.
  const have = FRESH ? [] : parts.filter(([k, q]) => cache.osm[k]?.elements?.length && (cache.osm[k].q === q || (cache.osm[k].q ?? '').includes(q)));
  const known = new Map();
  // Un objet venu du cache d'une famille en fait partie (ses tags gardés peuvent ne pas suffire à le retrouver).
  for (const [k] of have) {
    for (const e of cache.osm[k].elements) {
      const cur = known.get(`${e.type}/${e.id}`) ?? { ...e, fams: [] };
      if (!cur.fams.includes(k)) cur.fams.push(k);
      known.set(`${e.type}/${e.id}`, cur);
    }
  }
  const missing = parts.filter((p) => !have.includes(p));
  if (missing.length) {
    try {
      const res = await overpass(query(missing));
      const elements = res.elements.map((e) => {
        const c = e.center ?? { lat: e.lat, lon: e.lon };
        const tags = {};
        for (const k of KEEP_TAGS) if (e.tags?.[k] !== undefined) tags[k] = e.tags[k];
        return { type: e.type, id: e.id, lat: c.lat, lon: c.lon, tags };
      });
      for (const e of elements) if (!known.has(`${e.type}/${e.id}`)) known.set(`${e.type}/${e.id}`, { ...e, fams: [] });
      // Rangés par famille (selon ses tags), pour être repris tels quels au passage suivant.
      for (const [k, q] of missing) {
        const fam = FAMILIES.find((f) => f.id === k);
        const mine = elements.filter((e) => (k === 'art-osm' ? isArtOsm(e.tags) : fam.match(e.tags, e.type)));
        cache.osm[k] = { q, at: Date.now(), elements: mine };
      }
    } catch (e) {
      if (all?.elements) return { elements: all.elements, cached: true, stale: true };
      if (!have.length) throw e;
      console.warn(`Overpass indisponible : ${missing.map(([k]) => k).join(', ')} repris de la liste précédente`);
      return { elements: [...known.values()], cached: true, missing: missing.map(([k]) => k) };
    }
  }
  const elements = [...known.values()];
  cache.osm.all = { q: full, at: Date.now(), elements };
  saveCache();
  return { elements, cached: missing.length === 0, reused: have.length };
}

const ART_OSM_Q = 'nwr(area.t)["tourism"="artwork"]["artwork_type"~"mural|graffiti"];';
const isArtOsm = (t) => t.tourism === 'artwork' && /mural|graffiti/.test(t.artwork_type ?? '');

/** Familles : id, nom, icône (validées le 01/12/2026), requête Overpass, filtre sur les tags. */
export const FAMILIES = [
  { id: 'art', name: 'Street art', icon: '🎨' },
  {
    id: 'pont', name: 'Ponts et passerelles', icon: '⛩️',
    q: 'way(area.t)["bridge"]["name"~"^(Pont|Passerelle)"];way(area.t)["man_made"="bridge"]["name"];',
    match: (t, type) => type === 'way' && ((!!t.bridge && /^(Pont|Passerelle)/.test(t.name ?? '')) || (t.man_made === 'bridge' && !!t.name)),
    keep: (t) => !/^(motorway|trunk)/.test(t.highway ?? '') && !t.railway && !/autoroutier|ferroviaire/i.test(t.name),
  },
  {
    id: 'hotel', name: 'Hôtels particuliers', icon: '🏛️',
    q: 'nwr(area.t)["name"~"^H[ôo]tel (de |d\'|du |des |Dumay|Bernuy|Assézat)"]["tourism"!="hotel"]["tourism"!="guest_house"];',
    match: (t) => /^H[ôo]tel (de |d'|du |des |Dumay|Bernuy|Assézat)/.test(t.name ?? '') && t.tourism !== 'hotel' && t.tourism !== 'guest_house',
    keep: (t) => !/^H[ôo]tel (de Ville|de R[ée]gion|de Police|du D[ée]partement|des Imp[ôo]ts|de la Pr[ée]fecture|des Finances)/i.test(t.name) && !t.amenity,
  },
  {
    id: 'eglise', name: 'Églises, chapelles et couvents', icon: '⛪',
    q: 'nwr(area.t)["amenity"="place_of_worship"]["name"];nwr(area.t)["name"~"^(Couvent|Cloître|Basilique|Cathédrale)"];',
    match: (t) => (t.amenity === 'place_of_worship' && !!t.name) || /^(Couvent|Cloître|Basilique|Cathédrale)/.test(t.name ?? ''),
    // Le patrimoine : une fiche, un statut de monument, ou un tag historique.
    keep: (t) => !!(t.wikidata || t.wikipedia || t['ref:mhs'] || t.heritage || t.historic),
  },
  {
    id: 'statue', name: 'Statues et sculptures', icon: '🗿',
    q: 'nwr(area.t)["tourism"="artwork"]["artwork_type"~"statue|sculpture|bust|relief|installation|stone"];',
    match: (t) => t.tourism === 'artwork' && /statue|sculpture|bust|relief|installation|stone/.test(t.artwork_type ?? ''),
  },
  {
    id: 'memo', name: 'Monuments et mémoriaux', icon: '🕯️',
    q: 'nwr(area.t)["historic"="memorial"]["memorial"!="stolperstein"];nwr(area.t)["historic"="monument"];',
    match: (t) => (t.historic === 'memorial' && t.memorial !== 'stolperstein') || t.historic === 'monument',
  },
  { id: 'fontaine', name: 'Fontaines', icon: '⛲', q: 'nwr(area.t)["amenity"="fountain"];', match: (t) => t.amenity === 'fountain' },
  { id: 'musee', name: 'Musées', icon: '🖼️', q: 'nwr(area.t)["tourism"="museum"];', match: (t) => t.tourism === 'museum' },
  {
    id: 'chateau', name: 'Châteaux et vestiges', icon: '🏰',
    q: 'nwr(area.t)["historic"~"^(castle|ruins|archaeological_site|city_gate|citywalls|tower|fort)$"];',
    match: (t) => /^(castle|ruins|archaeological_site|city_gate|citywalls|tower|fort)$/.test(t.historic ?? ''),
  },
  { id: 'canal', name: 'Canal du Midi et de Brienne', icon: '⚓', q: 'nwr(area.t)["lock"="yes"];nwr(area.t)["waterway"="lock_gate"];', match: (t) => t.lock === 'yes' || t.waterway === 'lock_gate' },
  {
    // Le Capitole, Wilson, Saint-Georges… sont souvent des aires piétonnes (highway) plutôt que place=square.
    id: 'place', name: 'Grandes places', icon: '⬜', q: 'nwr(area.t)["place"="square"]["name"];nwr(area.t)["name"~"^Place "]["wikidata"];nwr(area.t)["name"~"^Place "]["wikipedia"];',
    match: (t) => (t.place === 'square' && !!t.name) || (/^Place /.test(t.name ?? '') && !!(t.wikidata || t.wikipedia)),
    // Les vraies places connues : une « Place … » qui a sa fiche Wikidata / Wikipédia (pas les cours, parvis, petits espaces).
    keep: (t) => /^Place /.test(t.name) && !!(t.wikidata || t.wikipedia), // puis : seulement celles qui ont un article (voir plus bas)
  },
  { id: 'mh', name: 'Patrimoine classé', icon: '🏺', q: 'nwr(area.t)["heritage:operator"="mhs"];nwr(area.t)["ref:mhs"];', match: (t) => t['heritage:operator'] === 'mhs' || !!t['ref:mhs'] },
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

// ---- Réseau (durées bornées)
async function overpass(query) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    if (timeLeft() < 60_000) break;
    const url = OVERPASS[(attempt - 1) % OVERPASS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(Math.min(120_000, timeLeft())),
      });
      if (res.ok) {
        // Serveur saturé : il répond souvent « 200 » avec une remarque d'erreur et une liste vide.
        const j = await res.json();
        if (!/error|timed out|timeout|out of memory/i.test(j.remark ?? '')) return j;
        console.warn(`Overpass : ${j.remark} (${new URL(url).host}), tentative ${attempt}/4`);
      } else {
        console.warn(`Overpass HTTP ${res.status} (${new URL(url).host}), tentative ${attempt}/4`);
      }
    } catch (e) {
      console.warn(`Overpass injoignable (${new URL(url).host} : ${e.cause?.code ?? e.name}), tentative ${attempt}/4`);
    }
    await new Promise((r) => setTimeout(r, 15_000));
  }
  throw new Error('Overpass indisponible');
}
/** JSON d'une URL : null si n'existe pas (définitif), undefined si échec réseau ou budget épuisé. */
async function json(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (timeLeft() < 10_000) return undefined;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return res.json();
      if (res.status === 404) return null;
    } catch { /* on réessaie */ }
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
  return undefined;
}
/** Exécute `fn` sur chaque élément, `n` à la fois. */
async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await fn(list[i++]); }));
}
const WIKI = 'https://fr.wikipedia.org/w/api.php?format=json&formatversion=2';
const stats = { wikiFail: 0, wdFail: 0 };
const trim = (t) => (t.length > 420 ? `${t.slice(0, 400).replace(/\s+\S*$/, '')}…` : t);
/** Résumés de pages Wikipédia (fr) par lots de 20 : titre demandé → { d, w, lat, lon } ou null. undefined si échec. */
async function summaries(titles) {
  const out = new Map();
  for (let k = 0; k < titles.length; k += 20) {
    const batch = titles.slice(k, k + 20);
    // L'API ne renvoie pas toujours tous les extraits d'un coup : on suit la « continuation ».
    const alias = new Map();
    const pages = new Map();
    let cont = '';
    for (let guard = 0; guard < 25; guard++) {
      const res = await json(`${WIKI}&action=query&prop=extracts|coordinates|info&exintro=1&explaintext=1&exlimit=20&colimit=max&inprop=url&redirects=1${cont}&titles=${encodeURIComponent(batch.join('|'))}`);
      if (res === undefined) { stats.wikiFail++; for (const t of batch) out.set(t, undefined); pages.clear(); break; }
      for (const n of [...(res?.query?.normalized ?? []), ...(res?.query?.redirects ?? [])]) alias.set(n.from, n.to);
      for (const pg of res?.query?.pages ?? []) {
        const cur = pages.get(pg.title) ?? {};
        pages.set(pg.title, { ...cur, ...pg, extract: pg.extract ?? cur.extract, coordinates: pg.coordinates ?? cur.coordinates });
      }
      if (!res?.continue) break;
      cont = Object.entries(res.continue).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join('');
    }
    for (const t of batch) {
      if (out.has(t)) continue; // lot en échec : redemandé au prochain passage
      let cur = t;
      for (let i = 0; i < 3 && alias.has(cur); i++) cur = alias.get(cur);
      const pg = pages.get(cur);
      out.set(t, pg && !pg.missing && pg.extract ? { d: trim(pg.extract), w: pg.canonicalurl ?? `https://fr.wikipedia.org/wiki/${encodeURIComponent(cur)}`, lat: pg.coordinates?.[0]?.lat, lon: pg.coordinates?.[0]?.lon } : null);
    }
  }
  return out;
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
  let osm = null;
  try {
    osm = await osmAll();
    report.push(`Overpass : ${osm.elements.length} objets${osm.reused ? `, ${osm.reused} familles reprises du cache` : ''}${osm.stale ? ' (cache ancien, serveur indisponible)' : ''}`);
  } catch {
    report.push('Overpass : ÉCHEC, familles OSM reprises de la liste précédente');
  }
  let addedArt = 0;
  if (osm) {
    for (const e of osm.elements.filter((x) => x.fams?.includes('art-osm') || isArtOsm(x.tags))) {
      const p = { lat: e.lat, lng: e.lon };
      if (items.some((x) => x.f === 'art' && distM(x, p) < 25)) continue; // déjà dans Street Art Cities
      const t = e.tags ?? {};
      items.push({ id: `osm-${e.type[0]}${e.id}`, f: 'art', n: t.name ?? 'Fresque', lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), a: null, s: null, wd: t.wikidata, wp: t.wikipedia });
      addedArt++;
    }
  } else {
    for (const x of previous.filter((y) => y.f === 'art' && y.id.startsWith('osm-'))) items.push({ ...x });
  }
  report.push(`Street art : ${items.length} (dont ${addedArt} d'OSM)`);

  for (const fam of FAMILIES.filter((x) => x.q)) {
    if (!osm || osm.missing?.includes(fam.id)) {
      const old = previous.filter((x) => x.f === fam.id);
      for (const x of old) items.push({ ...x });
      report.push(`${fam.name} : ${old.length} repris de la liste précédente`);
      continue;
    }
    // Un lieu peut être découpé en plusieurs objets (un pont en tronçons) : regroupement par nom,
    // mais seulement entre objets proches (21/12/2026). Deux lieux homonymes éloignés (les deux
    // « Église Saint-Joseph », Lespinet et Balma) restent deux lieux : regroupés, ils donnaient un
    // trésor au milieu, là où il n'y a rien.
    const groups = [];
    for (const e of osm.elements) {
      const t = e.tags ?? {};
      const name = t.name ?? t['name:fr'];
      if (!name || !(e.fams?.includes(fam.id) || fam.match(t, e.type)) || (fam.keep && !fam.keep({ ...t, name }))) continue;
      const pt = { lat: e.lat, lng: e.lon };
      let cur = groups.find((g) => g.name === name && g.pts.some((q) => distM(q, pt) < SAME_PLACE_M));
      if (!cur) groups.push((cur = { name, pts: [], wd: null, wp: null, mh: false, id: `osm-${e.type[0]}${e.id}` }));
      cur.pts.push(pt);
      cur.wd ??= t.wikidata ?? null;
      cur.wp ??= t.wikipedia ?? null;
      cur.mh ||= !!(t['ref:mhs'] || t['heritage:operator'] === 'mhs');
    }
    let n = 0;
    for (const { name, ...v } of groups) {
      const lat = v.pts.reduce((s, q) => s + q.lat, 0) / v.pts.length;
      const lng = v.pts.reduce((s, q) => s + q.lng, 0) / v.pts.length;
      const p = { lat, lng };
      // Même lieu déjà rangé dans une autre famille (ex. une église classée) : on ne garde que le badge.
      // Par la distance, seulement pour le patrimoine classé (un monument historique est souvent un objet
      // OSM à part, au même endroit) : sinon une grande place serait absorbée par le monument en son centre.
      const dup = items.find((x) => x.f !== 'art' && ((x.n === name && distM(x, p) < SAME_PLACE_M) || (fam.id === 'mh' && distM(x, p) < 15)));
      if (dup) { dup.mh ||= v.mh; continue; }
      items.push({ id: v.id, f: fam.id, n: name, lat: +lat.toFixed(6), lng: +lng.toFixed(6), mh: v.mh || undefined, wd: v.wd, wp: v.wp });
      n++;
    }
    report.push(`${fam.name} : ${n}`);
  }

  // ---- Descriptions : Wikidata → article Wikipédia fr → résumé (par lots ; cache définitif).
  const withSheet = items.filter((x) => x.wd || x.wp);
  const todo = withSheet.filter((x) => FRESH || !cache.wiki[x.wp ?? x.wd]);
  // Titres frwiki des fiches Wikidata, 50 par requête.
  const titleOf = new Map();
  for (const x of todo) if (x.wp?.startsWith('fr:')) titleOf.set(x, x.wp.slice(3));
  const ids = [...new Set(todo.filter((x) => !titleOf.has(x) && x.wd).map((x) => x.wd))];
  const wdTitle = new Map();
  const wdFailed = new Set();
  for (let k = 0; k < ids.length; k += 50) {
    const batch = ids.slice(k, k + 50);
    const res = await json(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks&sitefilter=frwiki&ids=${batch.join('|')}`);
    if (res === undefined) { stats.wdFail++; for (const id of batch) wdFailed.add(id); continue; }
    for (const id of batch) wdTitle.set(id, res?.entities?.[id]?.sitelinks?.frwiki?.title ?? null);
  }
  for (const x of todo) if (!titleOf.has(x) && x.wd && wdTitle.has(x.wd)) titleOf.set(x, wdTitle.get(x.wd));
  const sums = await summaries([...new Set([...titleOf.values()].filter(Boolean))]);
  for (const x of todo) {
    const key = x.wp ?? x.wd;
    if (x.wd && wdFailed.has(x.wd) && !titleOf.has(x)) continue; // échec réseau : redemandé au prochain passage
    const title = titleOf.get(x);
    if (title && sums.get(title) === undefined) continue; // échec réseau : redemandé au prochain passage
    const s = title ? sums.get(title) : null;
    cache.wiki[key] = s ? { d: s.d, w: s.w, at: Date.now() } : { none: true, at: Date.now() };
  }
  saveCache();
  for (const x of withSheet) {
    const hit = cache.wiki[x.wp ?? x.wd];
    if (hit?.d) { x.d = hit.d; x.w = hit.w; }
  }
  report.push(`Descriptions Wikipédia : ${items.filter((x) => x.d).length} / ${withSheet.length} fiches`);

  // ---- Descriptions manquantes : recherche « Toulouse + nom » sur Wikipédia (fr).
  // On ne garde un article que s'il est géolocalisé près du trésor et que son titre partage un
  // mot significatif avec le nom (sinon : description d'un autre lieu). Le street art est exclu
  // (titres d'œuvres, pas d'articles).
  cache.search ??= {};
  const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', "l'", 'd', 'l', 'et', 'à', 'au', 'aux', 'en', 'sur', 'toulouse', 'saint', 'sainte']);
  const words = (t) => new Set(t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)));
  let searched = 0;
  const toSearch = items.filter((y) => !y.d && y.f !== 'art' && (FRESH || !cache.search[`${y.f}|${y.n}`]));
  await pool(toSearch, 4, async (x) => {
    const res = await json(`${WIKI}&action=query&list=search&srnamespace=0&srlimit=3&srsearch=${encodeURIComponent(`Toulouse ${x.n}`)}`);
    if (res === undefined) return; // échec réseau ou budget épuisé : redemandé au prochain passage
    const mine = words(x.n);
    const cands = (res?.query?.search ?? []).map((r) => r.title).filter((t) => [...words(t)].some((w) => mine.has(w)));
    let hit = { none: true, at: Date.now() };
    if (cands.length) {
      const sm = await summaries(cands);
      if (cands.some((t) => sm.get(t) === undefined)) return; // échec réseau : redemandé au prochain passage
      for (const t of cands) {
        const v = sm.get(t);
        if (!v || v.lat === undefined) continue;
        hit = { title: t, distM: Math.round(distM({ lat: v.lat, lng: v.lon }, x)), lat: v.lat, lng: v.lon, d: v.d, w: v.w, at: Date.now() };
        break;
      }
    }
    cache.search[`${x.f}|${x.n}`] = hit;
    if (++searched % 20 === 0) saveCache();
  });
  for (const x of items.filter((y) => !y.d && y.f !== 'art')) {
    const hit = cache.search[`${x.f}|${x.n}`];
    // Distance recalculée pour chaque trésor : deux homonymes partagent la même recherche.
    const far = hit?.lat !== undefined ? distM({ lat: hit.lat, lng: hit.lng }, x) : hit?.distM;
    if (hit?.d && far <= SEARCH_MAX_M) { x.d = hit.d; x.w = hit.w; }
  }
  saveCache();
  const found = Object.values(cache.search).filter((h) => h.d);
  report.push(`Recherche Wikipédia (nom + Toulouse) : ${items.filter((y) => y.d).length} trésors décrits au total`);
  for (const lim of [150, 300, 500, 1000]) report.push(`  articles trouvés à moins de ${lim} m : ${found.filter((h) => h.distM <= lim).length}`);
}

// Grandes places : seulement celles qui ont un article Wikipédia (beaucoup de rues « Place … » ont
// une fiche Wikidata de nom de voie, sans article : ce ne sont pas de grandes places).
for (let i = items.length - 1; i >= 0; i--) if (items[i].f === 'place' && !items[i].d) items.splice(i, 1);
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
report.push(`Échecs réseau : ${stats.wdFail} lots Wikidata, ${stats.wikiFail} lots Wikipédia (redemandés au prochain passage)`);
report.push(`Durée : ${Math.round((Date.now() - START) / 1000)} s`);
console.log(report.join('\n'));
console.log(`\n${kept.length} trésors dans la commune :`, by);
