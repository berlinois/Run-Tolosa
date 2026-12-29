import { isStreet } from './street-counts';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { FeatureCollection, LineString } from 'geojson';
import type { TrackPoint, Walk } from '../tracking/model';
import { Tracking } from '../tracking/tracking.plugin';
import { COUNT_VERSION, buildRecap, recapCounts } from '../recap/recap-builder';
import { RecapStore } from '../recap/recap.store';
import { ELEVATION_VERSION, elevationFromPressure } from '../tracking/elevation';
import { coveredLinesOf } from '../replay/replay-plan';
import { mergeLines } from './street-selection';
import { MATCHER_ID, matchWalk } from './matcher';
import { computeStreetCoverage, fillGaps, type RawCoverage, type StreetCoverage } from './street-coverage';
import { STREET_INDEX_DEFAULTS, buildStreetIndex, type ParkAllees, type StreetIndex } from './street-index';
import { parkAllees, type ParkFeature } from '../parks/park-progress';
import { RemovedStore } from './removed.store';
import { PerfStore } from '../core/perf.store';
import { decodeSidePaths, type SidePathsFile } from './side-paths';
import { parseStreets, type Streets, type StreetsFile } from './streets';

/** terrains.json (scripts/extract-closed-grounds.mjs) : tronçon → indice de sa catégorie de terrain. */
interface ClosedGroundsFile {
  version: string;
  segments: Record<string, number>;
}

/** coverage.json : données DÉRIVÉES des traces, recalculables à tout moment. */
interface CoverageFile extends RawCoverage {
  /** Algo + version des rues : s'il change, tout est recalculé depuis les traces. */
  processedWith: string;
  /** Marches déjà comptées (source de vérité pour ne pas compter deux fois). */
  walkIds: string[];
}

const COVERAGE_PATH = 'coverage.json';

/** Tout ce qu'il faut pour afficher et interroger la couverture. */
export interface CoverageContext {
  streets: Streets;
  index: StreetIndex;
  raw: RawCoverage;
  /** Couverture par rue (indice de rue → couverture). */
  byStreet: Map<number, StreetCoverage>;
}

@Injectable({ providedIn: 'root' })
export class CoverageStore {
  private streetsPromise?: Promise<Streets>;
  private readonly streets = signal<Streets | null>(null);
  /** Voies d'accompagnement précalculées (trottoirs.json), null si absentes ou périmées. */
  private sidePaths: SidePathsFile | null = null;
  /** Allées de chaque parc (parcs.geojson), lues avec les rues. */
  private parkAllees: ParkAllees[] = [];
  /** Tronçons des terrains fermés au public (terrains.json), lus avec les rues. */
  private closed: ReadonlySet<string> = new Set();
  private readonly file = signal<CoverageFile | null>(null);
  private running: Promise<void> = Promise.resolve();
  private readonly recaps = inject(RecapStore);
  private readonly removed = inject(RemovedStore);
  private readonly perf = inject(PerfStore);
  private quartierOf?: Promise<Map<string, string>>;

  readonly error = signal<string | null>(null);

  private readonly index = computed(() => {
    const streets = this.streets();
    if (!streets) return null;
    const removedCount = this.removed.ids().size;
    return this.perf.time(`${this.phase()} · liste des rues (index, ${removedCount} tronçon${removedCount > 1 ? 's' : ''} retiré${removedCount > 1 ? 's' : ''})`, () => this.buildIndex(streets));
  });

  private buildIndex(streets: Streets): StreetIndex {
    let sides = this.sidePaths ? decodeSidePaths(this.sidePaths, streets, STREET_INDEX_DEFAULTS.side) : null;
    // Tronçons retirés à la main (removed.ts) : traités comme un terrain fermé, et jamais
    // trottoir ni allée (marcher dessus ne compte plus pour rien).
    const removed = this.removed.ids();
    if (!removed.size) return buildStreetIndex(streets, STREET_INDEX_DEFAULTS, sides, this.parkAllees, this.closed);
    if (sides) sides = new Map([...sides].filter(([id]) => !removed.has(id)));
    const allees = this.parkAllees.map((p) => ({ ...p, segmentIds: p.segmentIds.filter((id) => !removed.has(id)) }));
    return buildStreetIndex(streets, STREET_INDEX_DEFAULTS, sides, allees, new Set([...this.closed, ...removed]));
  }

  /** Tronçons des chaussées jumelles : tolérance GPS élargie (TWIN_MATCH_RADIUS_M). */
  private wideIds(): ReadonlySet<string> {
    return new Set(this.index()?.twins.keys() ?? []);
  }

  /** Mesures de vitesse : « Démarrage » jusqu'aux premières rues colorées, ensuite « Recalcul ». */
  private colored = false;
  private phase(): string {
    return this.colored ? 'Recalcul' : 'Démarrage';
  }

  /** Couverture complète, recalculée quand les marches ou les rues changent. */
  readonly context = computed<CoverageContext | null>(() => {
    const streets = this.streets(), index = this.index(), raw = this.file();
    if (!streets || !index || !raw) return null;
    // Petits trous bouchés (fillGaps) : les masques affichés (parties parcourues) suivent aussi.
    const t = performance.now();
    const filled = fillGaps(raw, index, streets);
    const ctx = { streets, index, raw: filled, byStreet: computeStreetCoverage(filled, index, streets) };
    if (!this.colored) {
      // Les recalculs suivants (quelques ms, à chaque marche relue) ne sont pas gardés : ils noieraient les autres mesures.
      this.perf.record('Démarrage · couverture des rues', performance.now() - t);
      this.colored = true;
      // Depuis le lancement de l'appli (origine de performance.now()).
      this.perf.record('Démarrage · total, ouverture → rues colorées', performance.now());
    }
    return ctx;
  });

  /**
   * Couverture comme si la marche en cours était finie (récap du quartier en marche) : ses
   * points sont associés aux rues, puis tout est recalculé. Quelques dizaines de ms ; appelé
   * seulement à l'écran, à chaque changement de rue (corner-stats.ts).
   */
  withLive(walkId: string, points: readonly TrackPoint[]): CoverageContext | null {
    const streets = this.streets(), index = this.index(), raw = this.file();
    if (!streets || !index || !raw) return null;
    const segments: RawCoverage['segments'] = { ...raw.segments };
    for (const { id, ratio, mask } of matchWalk(points, streets.segments, this.wideIds())) {
      segments[id] = { ...(segments[id] ?? {}), [walkId]: [ratio, mask] };
    }
    const filled = fillGaps({ walkDates: { ...raw.walkDates, [walkId]: Date.now() }, segments }, index, streets);
    return { streets, index, raw: filled, byStreet: computeStreetCoverage(filled, index, streets) };
  }

  /** Tronçons des rues roses ou dorées, colorés selon le statut de LEUR RUE. */
  readonly coveredLines = computed<FeatureCollection<LineString>>(() => {
    const ctx = this.context();
    return ctx ? coveredLinesOf(ctx.byStreet, ctx.index, ctx.streets) : { type: 'FeatureCollection', features: [] };
  });

  /**
   * Noms des rues roses ou dorées : un trait par rue (tronçons recollés), pour
   * écrire le nom sur la rue colorée, et liste des noms (masqués sur le fond de carte).
   */
  readonly namedLines = computed(() => {
    const ctx = this.context();
    const features: FeatureCollection<LineString>['features'] = [];
    const names = new Set<string>();
    for (const cov of ctx?.byStreet.values() ?? []) {
      const info = ctx!.index.streets[cov.street];
      if (!cov.status || !isStreet(info)) continue;
      names.add(info.name);
      const coords = info.segmentIds.map((id) => ctx!.streets.byId.get(id)?.coords).filter((c) => !!c);
      for (const line of mergeLines(coords)) {
        features.push({ type: 'Feature', properties: { name: info.name, status: cov.status }, geometry: { type: 'LineString', coordinates: line } });
      }
    }
    return { lines: { type: 'FeatureCollection', features } as FeatureCollection<LineString>, names: [...names] };
  });


  /** Prend en compte les marches terminées pas encore comptées (sérialisé). */
  sync(walks: Walk[]): Promise<void> {
    this.running = this.running.then(() => this.doSync(walks)).catch((e) => {
      this.error.set(`Calcul des rues impossible : ${(e as Error).message}`);
    });
    return this.running;
  }

  private async doSync(walks: Walk[]): Promise<void> {
    const streets = await this.loadStreets();
    const processedWith = `${MATCHER_ID}/${streets.version}`;
    let cov: CoverageFile | null = this.file() ?? (await this.readFile());
    if (!cov || cov.processedWith !== processedWith) {
      cov = { processedWith, walkIds: [], walkDates: {}, segments: {} }; // algo ou rues changés : on repart des traces
    }
    this.file.set(cov);

    const todo = walks
      .filter((w) => w.status !== 'recording' && !cov!.walkIds.includes(w.id))
      .sort((a, b) => a.startedAt - b.startedAt);
    if (todo.length === 0) return;

    for (const walk of todo) {
      const { points } = await Tracking.getTrack({ walkId: walk.id });
      const at = walk.endedAt ?? walk.startedAt;
      const before = cov;
      const segments: RawCoverage['segments'] = { ...cov.segments };
      for (const { id, ratio, mask } of matchWalk(points, streets.segments, this.wideIds())) {
        segments[id] = { ...(segments[id] ?? {}), [walk.id]: [ratio, mask] };
      }
      cov = { processedWith, walkIds: [...cov.walkIds, walk.id], walkDates: { ...cov.walkDates, [walk.id]: at }, segments };
      // Récap de fin de marche : seulement pour une marche qui vient de se terminer
      // (pas pour les anciennes marches recalculées), et une seule fois.
      if (Date.now() - at < 24 * 3_600_000 && !(await this.recaps.has(walk.id))) {
        const index = this.index();
        if (index) {
          try {
            await this.recaps.add(buildRecap({
              walk, points, before, after: cov, streets, index,
              quartierOf: await this.loadQuartiers(),
              walks, history: await this.recaps.history(), removedKey: this.removed.key(),
            }));
          } catch (e) {
            console.warn('Récap impossible', e);
          }
        }
      }
      await this.writeFile(cov);
      this.file.set(cov);
      await Tracking.markProcessed({ walkId: walk.id, processedWith }).catch(() => undefined);
    }
  }

  /**
   * Récaps des marches qui n'en ont pas (marches antérieures à la feature) : on rejoue
   * les marches dans l'ordre chronologique à partir de la couverture brute, sans refaire
   * l'association GPS / rues. Ces récaps sont marqués « déjà vus » (pas de popup).
   * Au passage, les compteurs des récaps d'une ancienne règle (countV) sont recalculés.
   * Renvoie le nombre de récaps créés.
   */
  async backfillRecaps(walks: Walk[]): Promise<number> {
    const created = await this.backfillMissing(walks);
    await this.fixElevation();
    return created;
  }

  /** Dénivelé des récaps calculés avec l'ancien cumul (faux) : recalculé depuis la pression brute. */
  private async fixElevation(): Promise<void> {
    for (const r of await this.recaps.history()) {
      if (r.ascentM === undefined || r.elevationV === ELEVATION_VERSION) continue;
      try {
        const { points } = await Tracking.getTrack({ walkId: r.walkId });
        const e = elevationFromPressure(points);
        await this.recaps.add(e ? { ...r, ...e, elevationV: ELEVATION_VERSION } : { ...r, ascentM: undefined, descentM: undefined });
      } catch (e) {
        console.warn('Dénivelé non recalculé', r.walkId, e);
      }
    }
  }

  private async backfillMissing(walks: Walk[]): Promise<number> {
    await this.running;
    const cov = this.file();
    const streets = this.streets();
    const index = this.index();
    const key = this.removed.key();
    if (!cov || !streets || !index) return 0;
    const finished = walks.filter((w) => w.status !== 'recording' && cov.walkIds.includes(w.id)).sort((a, b) => a.startedAt - b.startedAt);
    const missing = new Set<string>();
    for (const w of finished) if (!(await this.recaps.has(w.id))) missing.add(w.id);
    // Récaps comptés avec une ancienne règle, ou avant un retrait / « Remettre » de tronçons :
    // seuls leurs compteurs sont recalculés (stat rigolote et record gardés).
    const stale = new Map((await this.recaps.history()).filter((r) => r.countV !== COUNT_VERSION || (r.removedKey ?? '') !== key).map((r) => [r.walkId, r]));
    if (missing.size === 0 && stale.size === 0) return 0;
    const quartierOf = await this.loadQuartiers();
    // On rejoue jusqu'à la dernière marche à traiter ; l'état d'avant une marche est celui d'après la précédente.
    let last = finished.length - 1;
    while (last >= 0 && !missing.has(finished[last].id) && !stale.has(finished[last].id)) last--;
    let before: RawCoverage = { walkDates: {}, segments: {} };
    let beforeCov = new Map<number, StreetCoverage>();
    let created = 0;
    for (const walk of finished.slice(0, last + 1)) {
      const segments = { ...before.segments };
      for (const [segId, entries] of Object.entries(cov.segments)) {
        const e = entries[walk.id];
        if (e) segments[segId] = { ...(segments[segId] ?? {}), [walk.id]: e };
      }
      const after: RawCoverage = { walkDates: { ...before.walkDates, [walk.id]: cov.walkDates[walk.id] ?? walk.startedAt }, segments };
      if (missing.has(walk.id)) {
        try {
          const { points } = await Tracking.getTrack({ walkId: walk.id });
          const history = (await this.recaps.history()).filter((r) => r.startedAt < walk.startedAt);
          const recap = buildRecap({ walk, points, before, after, streets, index, quartierOf, walks: finished, history, removedKey: key });
          await this.recaps.add({ ...recap, shown: true });
          created++;
        } catch (e) {
          console.warn('Récap rétroactif impossible', walk.id, e);
        }
      }
      const afterCov = computeStreetCoverage(after, index, streets);
      if (!missing.has(walk.id) && stale.has(walk.id)) {
        await this.recaps.add({ ...stale.get(walk.id)!, ...recapCounts(beforeCov, afterCov, index, key) });
      }
      before = after;
      beforeCov = afterCov;
    }
    return created;
  }

  /** Une marche supprimée ne doit plus compter : on recalcule tout. */
  async reset(): Promise<void> {
    await this.running;
    this.file.set(null);
    await Filesystem.deleteFile({ path: COVERAGE_PATH, directory: Directory.Data }).catch(() => undefined);
  }

  /** Tronçon → petit quartier (pour les quartiers traversés du récap). */
  private loadQuartiers(): Promise<Map<string, string>> {
    this.quartierOf ??= fetch('streets/petits-quartiers-troncons.json')
      .then((r) => (r.ok ? r.json() : { quartiers: {} }))
      .then((f: { quartiers: Record<string, string[]> }) => {
        const m = new Map<string, string>();
        for (const [q, ids] of Object.entries(f.quartiers ?? {})) for (const id of ids) m.set(id, q);
        return m;
      })
      .catch(() => new Map());
    return this.quartierOf;
  }

  private loadStreets(): Promise<Streets> {
    const t0 = performance.now();
    this.streetsPromise ??= fetch('streets/toulouse.json')
      .then((r) => {
        if (!r.ok) throw new Error(`rues introuvables (HTTP ${r.status})`);
        return r.json() as Promise<StreetsFile>;
      })
      .then(async (f) => {
        const streets = parseStreets(f);
        // Trottoirs précalculés (sinon l'appli les recalcule, plus lentement).
        this.sidePaths = await fetch('streets/trottoirs.json')
          .then((r) => (r.ok ? (r.json() as Promise<SidePathsFile>) : null))
          .catch(() => null);
        // Parcs : leurs allées sont jugées à part (exception des parcs, street-index.ts).
        const parks = await fetch('streets/parcs.geojson')
          .then((r) => (r.ok ? (r.json() as Promise<{ features: ParkFeature[] }>) : null))
          .catch(() => null);
        // Terrains fermés au public : tronçons retirés (scripts/extract-closed-grounds.mjs).
        const closed = await fetch('streets/terrains.json')
          .then((r) => (r.ok ? (r.json() as Promise<ClosedGroundsFile>) : null))
          .catch(() => null);
        const closedOk = closed && closed.version === streets.version ? closed : null;
        this.closed = new Set(closedOk ? Object.keys(closedOk.segments) : []);
        this.parkAllees = (parks?.features ?? []).map((f) => ({ id: f.properties.id, name: f.properties.name, segmentIds: parkAllees(f.properties, streets) }));
        await this.removed.load();
        this.perf.record('Démarrage · lecture des fichiers (rues, trottoirs, parcs, terrains)', performance.now() - t0);
        this.streets.set(streets);
        return streets;
      });
    return this.streetsPromise;
  }

  private async readFile(): Promise<CoverageFile | null> {
    try {
      const { data } = await Filesystem.readFile({ path: COVERAGE_PATH, directory: Directory.Data, encoding: Encoding.UTF8 });
      const f = JSON.parse(data as string) as CoverageFile;
      return f.walkDates ? f : null; // ancien format : on recalcule
    } catch {
      return null;
    }
  }

  private async writeFile(cov: CoverageFile): Promise<void> {
    await Filesystem.writeFile({
      path: COVERAGE_PATH,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      data: JSON.stringify(cov),
    });
  }
}
