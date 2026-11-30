// Importe un export JSON Street Art Cities (accord écrit du 30/11/2026, usage personnel non commercial).
// Garde les entrées situées dans la commune de Toulouse (contours des grands quartiers) et écrit
// docs/street-art-cities-toulouse.json. S'il en existe déjà une version, affiche la différence :
// œuvres ajoutées, disparues de l'export, et changements de statut (active ↔ retirée).
// Usage : node scripts/import-street-art-cities.mjs chemin/vers/export.json [AAAA-MM-JJ]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const [src, date = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
if (!src) throw new Error('Usage : node scripts/import-street-art-cities.mjs export.json [date]');
const OUT = 'docs/street-art-cities-toulouse.json';

const quartiers = JSON.parse(readFileSync('public/streets/grands-quartiers.geojson', 'utf8')).features;
const inRing = ([x, y], r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const inPoly = (p, g) =>
  (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some((pl) => inRing(p, pl[0]) && !pl.slice(1).some((h) => inRing(p, h)));

const items = [];
for (const x of JSON.parse(readFileSync(src, 'utf8')).items ?? []) {
  const { lat, lng, address = null } = x.location ?? {};
  if (lat === undefined) continue;
  const q = quartiers.find((f) => inPoly([lng, lat], f.geometry));
  if (!q) continue;
  items.push({
    id: x.id, type: x.type, status: x.status, title: x.title ?? null, lat, lng, address,
    quartier: q.properties.ref, thumb: x.marker ?? null, href: x.href,
  });
}
items.sort((a, b) => a.id.localeCompare(b.id));

if (existsSync(OUT)) {
  const prev = new Map(JSON.parse(readFileSync(OUT, 'utf8')).items.map((i) => [i.id, i]));
  const cur = new Map(items.map((i) => [i.id, i]));
  const added = items.filter((i) => !prev.has(i.id));
  const gone = [...prev.values()].filter((i) => !cur.has(i.id));
  const changed = items.filter((i) => prev.has(i.id) && prev.get(i.id).status !== i.status);
  console.log(`Ajoutées : ${added.length}`); for (const i of added) console.log(`  + ${i.title ?? '(sans titre)'} — ${i.address}`);
  console.log(`Disparues de l'export : ${gone.length}`); for (const i of gone) console.log(`  - ${i.title ?? '(sans titre)'} — ${i.address}`);
  console.log(`Statut changé : ${changed.length}`); for (const i of changed) console.log(`  ~ ${i.title ?? '(sans titre)'} : ${prev.get(i.id).status} → ${i.status}`);
}

writeFileSync(OUT, JSON.stringify({
  source: 'Street Art Cities (streetartcities.com), accord écrit pour un usage personnel non commercial, vignettes comprises',
  export: date,
  items,
}, null, 1));
const art = items.filter((i) => i.type === 'artwork');
console.log(`\n${items.length} entrées dans la commune : ${art.length} œuvres (${art.filter((i) => i.status === 'active').length} visibles), ${items.length - art.length} lieux.`);
