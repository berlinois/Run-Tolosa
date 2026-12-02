// Précalcule les voies d'accompagnement (trottoirs, pistes le long d'une rue) une fois pour toutes :
// public/streets/trottoirs.json, lu par l'appli au lieu de tout recalculer à chaque ouverture.
// À relancer quand public/streets/toulouse.json change (sinon l'appli recalcule elle-même).
// Usage : npx esbuild scripts/build-side-paths.ts --bundle --platform=node --format=esm --outfile=/tmp/side.mjs && node /tmp/side.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { SIDE_PATH_DEFAULTS, encodeSidePaths, findSidePaths } from '../src/app/streets/side-paths';
import { parseStreets, type StreetsFile } from '../src/app/streets/streets';

const streets = parseStreets(JSON.parse(readFileSync('public/streets/toulouse.json', 'utf8')) as StreetsFile);
const t0 = Date.now();
const sides = findSidePaths(streets, SIDE_PATH_DEFAULTS);
const file = encodeSidePaths(sides, streets, SIDE_PATH_DEFAULTS);
writeFileSync('public/streets/trottoirs.json', JSON.stringify(file));
console.log(`${sides.size} tronçons « trottoir » (${Date.now() - t0} ms), version ${streets.version}`);
