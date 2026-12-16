import type { TrackPoint } from '../tracking/model';
import { MAX_POINT_ACCURACY_M } from '../streets/matcher';

/** public/tresors/tresors.json (scripts/extract-treasures.mjs). */
export interface TreasuresFile {
  version: string;
  families: TreasureFamily[];
  items: Treasure[];
}

export interface TreasureFamily {
  id: string;
  name: string;
  icon: string;
}

export interface Treasure {
  id: string;
  /** Famille. */
  f: string;
  /** Nom (ou titre de remplacement pour une œuvre sans titre). */
  n: string;
  lat: number;
  lng: number;
  /** Petit quartier. */
  q?: string;
  /** Adresse (street art). */
  a?: string;
  /** Sous-collection (street art : série d'artiste, grands murs). */
  s?: string;
  /** Vignette et fiche Street Art Cities. */
  t?: string;
  h?: string;
  /** Monument historique. */
  mh?: boolean;
  /** Résumé Wikipédia et lien vers l'article. */
  d?: string;
  w?: string;
}

/** Passer à moins de cette distance d'un trésor le rend « frôlé » (décision du 01/12/2026). */
export const GRAZE_M = 50;
/** Approche pendant une marche : silhouette plus marquée, puis halo doré et bandeau (maquettes B1 / B2 validées). */
export const APPROACH_FAR_M = 250;
export const APPROACH_NEAR_M = 80;
/**
 * On est sorti de la zone d'un trésor au-delà de cette distance : y revenir le refait frôler (07/12/2026).
 * 120 m depuis le 16/12/2026 (80 m avant) : longer un trésor en zigzaguant ne compte pas comme plusieurs passages.
 * Même valeur côté Android (TreasureProximity.EXIT_M), pour la vibration.
 */
export const GRAZE_EXIT_M = 120;
/** Pendant une marche, le 💎 ne montre que les frôlés encore à moins de cette distance (07/12/2026). */
export const RECENT_GRAZE_M = 200;

/** Ce que l'utilisateur sait d'un trésor (treasures-state.json). */
export interface TreasureState {
  /** Débloqué (« Je l'ai vu ») : quand, pendant quelle marche. */
  found?: { at: number; walkId: string | null };
  /** Dernier passage à moins de GRAZE_M. */
  graze?: { at: number; walkId: string; distM: number };
  /** Frôlé et sans réponse « vu / pas vu ». */
  pending?: boolean;
  /** Moment de la dernière réponse : un « pas vu » est redemandé si on revient dans la zone après. */
  answeredAt?: number;
  /** Coup de cœur (« J'ai aimé »), pour retrouver ses trésors préférés. */
  liked?: boolean;
  /** Copie du trésor au moment où il a été trouvé : il reste dans l'album s'il disparaît de la liste (« effacée »). */
  snap?: Treasure;
}

export interface StateFile {
  /** Marches déjà examinées (trésors frôlés). */
  walkIds: string[];
  byId: Record<string, TreasureState>;
}

/** Distance en mètres (équirectangulaire, largement assez précis à l'échelle d'une ville). */
export function distM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const x = (((b.lng - a.lng) * Math.PI) / 180) * Math.cos(((a.lat + b.lat) * Math.PI) / 360);
  const y = ((b.lat - a.lat) * Math.PI) / 180;
  return Math.hypot(x, y) * 6_371_000;
}

/** Index par cases (~550 m) : seuls les trésors des cases voisines d'un point sont testés. */
export class TreasureGrid {
  private readonly cells = new Map<string, Treasure[]>();
  private static readonly STEP = 0.005;
  constructor(items: readonly Treasure[]) {
    for (const t of items) {
      const k = this.key(t.lat, t.lng);
      (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(t);
    }
  }
  private key(lat: number, lng: number): string {
    return `${Math.floor(lat / TreasureGrid.STEP)},${Math.floor(lng / TreasureGrid.STEP)}`;
  }
  /** Trésors à moins de `radius` (≤ 550 m) du point. */
  around(lat: number, lng: number, radius: number): { t: Treasure; d: number }[] {
    const i = Math.floor(lat / TreasureGrid.STEP), j = Math.floor(lng / TreasureGrid.STEP);
    const out: { t: Treasure; d: number }[] = [];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      for (const t of this.cells.get(`${i + di},${j + dj}`) ?? []) {
        const d = distM({ lat, lng }, t);
        if (d <= radius) out.push({ t, d });
      }
    }
    return out.sort((a, b) => a.d - b.d);
  }
}

/** Passage dans la zone d'un trésor : plus petite distance et son moment, moment d'entrée. */
export interface Graze { distM: number; at: number; enter?: number }

/**
 * Trésors frôlés (moins de `radius`) par une trace, avec leur DERNIER passage : entrée dans la zone,
 * sortie au-delà de GRAZE_EXIT_M, puis éventuel retour (nouveau passage).
 *
 * `inside` : les zones où l'on se trouve encore. Pendant une marche, les points arrivent un par un :
 * la carte des zones est GARDÉE d'un appel à l'autre (TreasureStore.live), sinon chaque point
 * proche passerait pour une nouvelle entrée et la question reviendrait en rafale (bug du 16/12/2026).
 */
export function grazesOf(points: readonly TrackPoint[], grid: TreasureGrid, radius = GRAZE_M, inside = new Map<string, Graze>()): Map<string, Graze> {
  const out = new Map<string, Graze>();
  const exit = Math.max(radius, GRAZE_EXIT_M);
  for (const p of points) {
    if (p.acc > MAX_POINT_ACCURACY_M) continue;
    const near = grid.around(p.lat, p.lon, exit);
    const ids = new Set(near.map((x) => x.t.id));
    for (const id of inside.keys()) if (!ids.has(id)) inside.delete(id);
    for (const { t, d } of near) {
      if (d > radius) continue;
      const cur = inside.get(t.id);
      if (!cur) {
        const g = { distM: Math.round(d), at: p.t, enter: p.t };
        inside.set(t.id, g);
        out.set(t.id, g);
      } else {
        if (d < cur.distM) {
          cur.distM = Math.round(d);
          cur.at = p.t;
        }
        out.set(t.id, cur); // toujours le même passage (même moment d'entrée)
      }
    }
  }
  return out;
}

/** Enregistre les trésors frôlés par une marche : ceux pas encore trouvés deviennent « en attente de réponse ». */
export function applyGrazes(state: StateFile, walkId: string, grazes: Map<string, Graze>): StateFile {
  const byId = { ...state.byId };
  for (const [id, g] of grazes) {
    const cur = byId[id] ?? {};
    if (cur.found) continue;
    if (cur.graze?.walkId === walkId) {
      // Revenu dans la zone après avoir répondu « pas vu » : la question revient.
      if (!cur.pending && g.enter !== undefined && g.enter > (cur.answeredAt ?? Infinity)) {
        byId[id] = { ...cur, graze: { at: g.at, walkId, distM: g.distM }, pending: true };
        continue;
      }
      // Sinon, même passage ou réponse donnée depuis : on suit le dernier passage, la réponse reste.
      if (g.at !== cur.graze.at || g.distM !== cur.graze.distM) byId[id] = { ...cur, graze: { at: g.at, walkId, distM: g.distM } };
      continue;
    }
    byId[id] = { ...cur, graze: { at: g.at, walkId, distM: g.distM }, pending: true };
  }
  return { ...state, byId };
}

/** Réponse « Je l'ai vu » (true) ou « Pas vu » (false) à un trésor frôlé. */
export function answer(state: StateFile, t: Treasure, seen: boolean, now = Date.now()): StateFile {
  const cur = state.byId[t.id] ?? {};
  const next: TreasureState = seen
    ? { ...cur, pending: false, answeredAt: now, found: { at: cur.graze?.at ?? now, walkId: cur.graze?.walkId ?? null }, snap: t }
    : { ...cur, pending: false, answeredAt: now };
  return { ...state, byId: { ...state.byId, [t.id]: next } };
}

/** Titre court d'une famille dans les listes (« Églises » pour « Églises, chapelles et couvents », « Street art » inchangé). */
export function shortFamily(name: string): string {
  return name.split(',')[0].split(' et ')[0];
}

/** « de la rue … », « du boulevard … », « des allées … », « de l'avenue … », « de Machin ». */
export function nearPhrase(withArt: string): string {
  if (withArt.startsWith('le ')) return `du ${withArt.slice(3)}`;
  if (withArt.startsWith('les ')) return `des ${withArt.slice(4)}`;
  return `de ${withArt}`;
}

/**
 * État importé (zip d'export) fusionné avec celui du téléphone : rien n'est perdu.
 * Un trésor trouvé d'un côté l'est dans le résultat (date la plus ancienne) ; le passage
 * le plus récent est gardé. Les marches importées seront réexaminées (walkIds du téléphone).
 */
export function mergeStates(local: StateFile, imported: StateFile): StateFile {
  const byId: Record<string, TreasureState> = { ...local.byId };
  for (const [id, imp] of Object.entries(imported.byId ?? {})) {
    const cur = byId[id];
    if (!cur) {
      byId[id] = imp;
      continue;
    }
    const found = !cur.found ? imp.found : !imp.found ? cur.found : cur.found.at <= imp.found.at ? cur.found : imp.found;
    const graze = !cur.graze ? imp.graze : !imp.graze ? cur.graze : cur.graze.at >= imp.graze.at ? cur.graze : imp.graze;
    byId[id] = {
      ...cur, found, graze, snap: cur.snap ?? imp.snap, liked: cur.liked || imp.liked || undefined,
      pending: found ? false : graze === cur.graze ? cur.pending : imp.pending,
    };
  }
  return { walkIds: local.walkIds, byId };
}

/** Met ou retire le coup de cœur d'un trésor trouvé. */
export function toggleLike(state: StateFile, id: string): StateFile {
  const cur = state.byId[id];
  if (!cur?.found) return state;
  return { ...state, byId: { ...state.byId, [id]: { ...cur, liked: !cur.liked || undefined } } };
}

/** « la rue Saint-Aubin », « les allées Jean-Jaurès », « l'avenue de Muret »… (nom inchangé si le type est inconnu). */
export function withArticle(name: string): string {
  const [first, ...rest] = name.split(' ');
  const low = first.toLowerCase();
  const tail = rest.length ? ` ${rest.join(' ')}` : '';
  const elided = ['avenue', 'allée', 'impasse', 'esplanade'];
  const fem = ['rue', 'place', 'promenade', 'route', 'passerelle', 'cité', 'voie', 'descente', 'montée', 'traverse', 'ruelle', 'cour'];
  const masc = ['boulevard', 'chemin', 'quai', 'pont', 'port', 'square', 'cours', 'passage', 'parvis', 'sentier', 'rond-point', 'carrefour', 'jardin', 'parc', 'faubourg'];
  if (low === 'allées') return `les allées${tail}`;
  if (elided.includes(low)) return `l'${low}${tail}`;
  if (fem.includes(low)) return `la ${low}${tail}`;
  if (masc.includes(low)) return `le ${low}${tail}`;
  return name;
}

/** Nom de la rue nommée la plus proche d'un point (à moins de `maxM`), pour situer un trésor sans adresse. */
export function nearestStreetName(
  segments: readonly { name: string; coords: [number, number][]; bbox: [number, number, number, number] }[],
  lat: number, lng: number, maxM = 80,
): string | null {
  const kx = Math.cos((lat * Math.PI) / 180) * 111_320, ky = 111_320;
  const pad = maxM / ky;
  let best: { name: string; d: number } | null = null;
  for (const s of segments) {
    if (!s.name) continue;
    const [x0, y0, x1, y1] = s.bbox;
    if (lng < x0 - pad * 1.5 || lng > x1 + pad * 1.5 || lat < y0 - pad || lat > y1 + pad) continue;
    for (let i = 1; i < s.coords.length; i++) {
      const ax = (s.coords[i - 1][0] - lng) * kx, ay = (s.coords[i - 1][1] - lat) * ky;
      const bx = (s.coords[i][0] - lng) * kx, by = (s.coords[i][1] - lat) * ky;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      const u = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
      const d = Math.hypot(ax + u * dx, ay + u * dy);
      if (d <= maxM && (!best || d < best.d)) best = { name: s.name, d };
    }
  }
  return best?.name ?? null;
}
