import type { Feature, LineString, MultiLineString } from 'geojson';
import { shortBigDistrict } from './big-district-names';
import type { ClosedGround, CoverageContext } from './coverage.store';
import { coveredParts } from './matcher';
import { maskShare, unionMask } from './street-coverage';
import { mergeLines, selectStreet, type StreetSelection } from './street-selection';

/**
 * Mode « Rues » (validé le 03/12/2026) : un tap montre N'IMPORTE QUELLE voie du référentiel,
 * même jamais parcourue, pour voir où elle commence et où elle finit.
 *  - une rue qui compte : sa fiche et son halo, comme une rue rose ou dorée ;
 *  - une allée de parc : l'allée elle-même (pas tout le parc), avec ce qui en a été fait ;
 *  - une voie qui ne compte pas (trottoir, terrain fermé, petit chemin) : un court message.
 */
export type StreetPick =
  | { kind: 'street'; selection: StreetSelection }
  | { kind: 'ignored'; message: string };

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = 80_500; // à la latitude de Toulouse

/** Distance (m) d'un point à une polyligne. */
function distToLine(p: [number, number], line: readonly [number, number][]): number {
  const px = p[0] * M_PER_DEG_LON, py = p[1] * M_PER_DEG_LAT;
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const ax = line[i][0] * M_PER_DEG_LON, ay = line[i][1] * M_PER_DEG_LAT;
    const bx = line[i + 1][0] * M_PER_DEG_LON, by = line[i + 1][1] * M_PER_DEG_LAT;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
  }
  return best;
}

/**
 * Voie sous le doigt (à moins de `radiusM`) : la plus proche parmi celles qui comptent, sinon la
 * plus proche de celles qui ne comptent pas (un trottoir ne masque pas la rue qu'il longe).
 * `closedGround` : terrain fermé au public d'un tronçon (terrains.json), s'il en est un.
 */
export function pickStreet(
  ctx: CoverageContext,
  at: [number, number],
  radiusM: number,
  closedGround: (segmentId: string) => ClosedGround | undefined = () => undefined,
  removed: ReadonlySet<string> = new Set(),
): StreetPick | null {
  const dLon = radiusM / M_PER_DEG_LON, dLat = radiusM / M_PER_DEG_LAT;
  let counted: { id: string; d: number } | null = null;
  let ignored: { id: string; d: number } | null = null;
  for (const s of ctx.streets.segments) {
    const [x0, y0, x1, y1] = s.bbox;
    if (at[0] < x0 - dLon || at[0] > x1 + dLon || at[1] < y0 - dLat || at[1] > y1 + dLat) continue;
    if (removed.has(s.id)) continue; // retiré à la main : plus touchable du tout
    const d = distToLine(at, s.coords);
    if (d > radiusM) continue;
    const street = ctx.index.streetOf.get(s.id);
    const info = street !== undefined ? ctx.index.streets[street] : undefined;
    const counts = !!info && (!!info.park || !info.minor);
    if (counts) {
      if (!counted || d < counted.d) counted = { id: s.id, d };
    } else if (!ignored || d < ignored.d) ignored = { id: s.id, d };
  }
  if (counted) {
    const info = ctx.index.streets[ctx.index.streetOf.get(counted.id)!];
    const selection = info.park ? selectAllee(counted.id, ctx) : selectStreet(counted.id, ctx);
    return selection ? { kind: 'street', selection } : null;
  }
  if (ignored) return { kind: 'ignored', message: ignoredMessage(ignored.id, ctx, closedGround) };
  return null;
}

/** Pourquoi une voie ne compte pas, en une phrase courte. */
function ignoredMessage(id: string, ctx: CoverageContext, closedGround: (segmentId: string) => ClosedGround | undefined): string {
  const seg = ctx.streets.byId.get(id);
  const ground = closedGround(id);
  if (ground) {
    const what = ground.label.replace(/ \(.*\)$/, '');
    return ground.kind === 'ferme'
      ? `Terrain fermé au public (${what.toLowerCase()}) : cette voie ne compte pas.`
      : `Chemin intérieur (${what.toLowerCase()}) : il ne compte pas.`;
  }
  const side = ctx.index.sides.get(id);
  if (seg?.highway === 'service') {
    return side
      ? `Contre-allée de « ${seg.name} » : elle compte pour cette rue.`
      : `Voie de service de « ${seg.name} » : elle ne compte pas, la rue est ailleurs.`;
  }
  if (side) {
    const along = side.find((x) => !!x);
    const name = along ? ctx.streets.byId.get(along[0])?.name : '';
    return name ? `Trottoir de « ${name} » : il compte pour cette rue.` : 'Trottoir : il compte pour la rue qu’il longe.';
  }
  const name = seg?.name;
  return name ? `${name} : voie qui ne compte pas.` : 'Petit chemin sans nom (moins de 50 m) : il ne compte pas.';
}

/**
 * Une allée de parc : ses tronçons de même nom qui se touchent ; sans nom, ceux qui se suivent
 * (extrémité partagée par eux deux seulement), comme pour un chemin hors parc. Ce qui en a été
 * fait = le cumul de toutes les marches (règle des parcs).
 */
export function selectAllee(segmentId: string, ctx: CoverageContext): StreetSelection | null {
  const streetIdx = ctx.index.streetOf.get(segmentId);
  const first = ctx.streets.byId.get(segmentId);
  if (streetIdx === undefined || !first) return null;
  const park = ctx.index.streets[streetIdx];
  const segs = park.segmentIds.map((id) => ctx.streets.byId.get(id)!).filter(Boolean);
  const key = (p: [number, number]) => `${p[0]},${p[1]}`;
  // Nombre de tronçons (du référentiel entier) à chaque extrémité.
  const ends = new Set(segs.flatMap((s) => [key(s.coords[0]), key(s.coords[s.coords.length - 1])]));
  const degree = new Map<string, number>();
  for (const s of ctx.streets.segments) {
    for (const k of [key(s.coords[0]), key(s.coords[s.coords.length - 1])]) if (ends.has(k)) degree.set(k, (degree.get(k) ?? 0) + 1);
  }
  const byEnd = new Map<string, typeof segs>();
  for (const s of segs) {
    if (s.name !== first.name) continue;
    for (const k of [key(s.coords[0]), key(s.coords[s.coords.length - 1])]) (byEnd.get(k) ?? byEnd.set(k, []).get(k)!).push(s);
  }
  const picked = new Set([first]);
  const todo = [first];
  while (todo.length) {
    const s = todo.pop()!;
    for (const k of [key(s.coords[0]), key(s.coords[s.coords.length - 1])]) {
      if (!first.name && degree.get(k) !== 2) continue;
      for (const o of byEnd.get(k) ?? []) if (!picked.has(o)) { picked.add(o); todo.push(o); }
    }
  }
  const list = [...picked];
  // Couleur des parties faites : celle du parc (rien tant que le parc n'est pas rose).
  const parkStatus = ctx.byStreet.get(streetIdx)?.status ?? null;
  const parts: Feature<LineString>[] = [];
  let doneM = 0, segmentsDone = 0, passages = 0, lastAt: number | null = null;
  const walkIds = new Set<string>();
  for (const s of list) {
    const walks = ctx.raw.segments[s.id];
    if (!walks || !Object.keys(walks).length) continue;
    segmentsDone++;
    for (const w of Object.keys(walks)) walkIds.add(w);
    const mask = unionMask(walks);
    doneM += maskShare(mask) * s.lengthM;
    for (const line of coveredParts(s.coords, mask)) {
      if (parkStatus && line.length > 1) parts.push({ type: 'Feature', properties: { status: parkStatus }, geometry: { type: 'LineString', coordinates: line } });
    }
  }
  for (const w of walkIds) {
    const t = ctx.raw.walkDates[w];
    if (t && (lastAt === null || t > lastAt)) lastAt = t;
  }
  passages = walkIds.size;
  const lengthM = list.reduce((a, s) => a + s.lengthM, 0);
  const halo: Feature<MultiLineString> = { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: mergeLines(list.map((s) => s.coords)) } };
  return {
    name: first.name || 'Allée sans nom',
    district: [park.name, shortBigDistrict(first.district)].filter(Boolean).join(' · '),
    status: null,
    segmentIds: list.map((s) => s.id),
    lengthM,
    bestM: doneM,
    segmentsDone,
    passages,
    lastAt,
    halo,
    parts: { type: 'FeatureCollection', features: parts },
    allee: true,
  };
}
