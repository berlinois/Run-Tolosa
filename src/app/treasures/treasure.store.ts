import { Injectable, computed, signal } from '@angular/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { TrackPoint, Walk } from '../tracking/model';
import { Tracking } from '../tracking/tracking.plugin';
import {
  APPROACH_FAR_M, GRAZE_M, TreasureGrid, answer, applyGrazes, grazesOf, mergeStates, toggleLike,
  type Graze, type StateFile, type Treasure, type TreasureFamily, type TreasureState, type TreasuresFile,
} from './treasures';

const STATE_PATH = 'treasures-state.json';
/** Déposé par l'import d'un zip (WalkZipImporter.java), fusionné puis supprimé. */
const IMPORT_PATH = 'treasures-state.import.json';

/** Un trésor tel qu'affiché : données de la liste (ou copie gardée s'il a disparu) + état. */
export interface TreasureView extends Treasure {
  state: TreasureState;
  /** Trouvé, puis disparu de la liste (œuvre effacée ou recouverte). */
  erased: boolean;
}

/**
 * Trésors : la liste (public/tresors/tresors.json, en lecture seule) et ce que tu en sais
 * (treasures-state.json, données de l'utilisateur : réponses « vu / pas vu », impossibles à recalculer).
 */
@Injectable({ providedIn: 'root' })
export class TreasureStore {
  private readonly file = signal<TreasuresFile | null>(null);
  private readonly state = signal<StateFile>({ walkIds: [], byId: {} });
  private loaded?: Promise<void>;
  private running: Promise<void> = Promise.resolve();
  private grid?: TreasureGrid;

  readonly families = computed<TreasureFamily[]>(() => this.file()?.families ?? []);
  readonly familyById = computed(() => new Map(this.families().map((f) => [f.id, f])));

  /** Tous les trésors (liste + trouvés effacés depuis). */
  readonly all = computed<TreasureView[]>(() => {
    const f = this.file();
    const byId = this.state().byId;
    const list: TreasureView[] = (f?.items ?? []).map((t) => ({ ...t, state: byId[t.id] ?? {}, erased: false }));
    const known = new Set(list.map((t) => t.id));
    for (const [id, s] of Object.entries(byId)) {
      if (s.found && s.snap && !known.has(id)) list.push({ ...s.snap, state: s, erased: true });
    }
    return list;
  });
  readonly byId = computed(() => new Map(this.all().map((t) => [t.id, t])));
  readonly foundCount = computed(() => this.all().filter((t) => t.state.found).length);
  /** Coups de cœur, les plus récemment trouvés d'abord. */
  readonly liked = computed(() => this.all().filter((t) => t.state.found && t.state.liked).sort((a, b) => b.state.found!.at - a.state.found!.at));
  /** Frôlés sans réponse. */
  readonly pending = computed(() => this.all().filter((t) => t.state.pending && !t.state.found));
  /** Marches déjà examinées (pour ne montrer le récap qu'après la question « vu / pas vu »). */
  readonly processedWalks = computed(() => new Set(this.state().walkIds));
  /** La liste n'a pas pu être lue : les trésors ne bloquent rien. */
  readonly unavailable = signal(false);

  load(): Promise<void> {
    this.loaded ??= (async () => {
      try {
        const res = await fetch('tresors/tresors.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const f = (await res.json()) as TreasuresFile;
        this.grid = new TreasureGrid(f.items);
        this.file.set(f);
      } catch (e) {
        console.warn('Trésors indisponibles', e);
        this.unavailable.set(true);
      }
      try {
        const { data } = await Filesystem.readFile({ path: STATE_PATH, directory: Directory.Data, encoding: Encoding.UTF8 });
        const s = JSON.parse(data as string) as StateFile;
        this.state.set({ walkIds: s.walkIds ?? [], byId: s.byId ?? {} });
      } catch {
        /* premier lancement */
      }
      await this.mergeImport();
    })();
    return this.loaded;
  }

  /** Après l'import d'un zip : fusionne l'état des trésors qu'il contenait. */
  async mergeImport(): Promise<void> {
    let data: string;
    try {
      data = (await Filesystem.readFile({ path: IMPORT_PATH, directory: Directory.Data, encoding: Encoding.UTF8 })).data as string;
    } catch {
      return; // rien à importer
    }
    try {
      this.state.set(mergeStates(this.state(), JSON.parse(data) as StateFile));
      await this.save();
    } catch (e) {
      console.warn('Trésors importés illisibles', e);
    }
    await Filesystem.deleteFile({ path: IMPORT_PATH, directory: Directory.Data }).catch(() => undefined);
  }

  /** Trésors à moins de `radius` d'un point (approche pendant une marche). */
  around(lat: number, lng: number, radius = APPROACH_FAR_M): { t: Treasure; d: number }[] {
    return this.grid?.around(lat, lng, radius) ?? [];
  }

  /** Zones de trésors où l'on se trouve pendant la marche en cours, gardées d'un point au suivant. */
  private liveZones: { walkId: string; inside: Map<string, Graze> } | null = null;

  /**
   * Points reçus en direct pendant une marche : trésors frôlés tout de suite (icône 💎).
   * `fromStart` : `points` est toute la trace depuis le début (retour dans l'appli) : les zones
   * sont recalculées depuis zéro. Sinon, ce sont les nouveaux points, à la suite des précédents.
   */
  live(walkId: string, points: readonly TrackPoint[], fromStart = false): void {
    if (!this.grid || points.length === 0) return;
    if (fromStart || this.liveZones?.walkId !== walkId) this.liveZones = { walkId, inside: new Map() };
    const g = grazesOf(points, this.grid, GRAZE_M, this.liveZones.inside);
    if (g.size === 0) return;
    const before = this.state().byId;
    const next = applyGrazes(this.state(), walkId, g);
    if (JSON.stringify(next.byId) !== JSON.stringify(before)) {
      // La vibration d'un trésor frôlé est faite par le service GPS (TrackingService.java), même écran éteint.
      this.state.set(next);
      void this.save();
    }
  }

  /** Marches terminées pas encore examinées : leurs trésors frôlés (sérialisé). */
  sync(walks: readonly Walk[]): Promise<void> {
    this.running = this.running.then(() => this.doSync(walks)).catch((e) => console.warn('Trésors : examen des marches impossible', e));
    return this.running;
  }

  private async doSync(walks: readonly Walk[]): Promise<void> {
    await this.load();
    if (!this.grid) return;
    const todo = walks.filter((w) => w.status !== 'recording' && !this.state().walkIds.includes(w.id)).sort((a, b) => a.startedAt - b.startedAt);
    for (const w of todo) {
      let next = this.state();
      try {
        const { points } = await Tracking.getTrack({ walkId: w.id });
        next = applyGrazes(next, w.id, grazesOf(points, this.grid));
      } catch (e) {
        console.warn('Trésors : trace illisible', w.id, e); // marquée examinée quand même : le récap ne doit pas attendre
      }
      this.state.set({ ...next, walkIds: [...next.walkIds, w.id] });
      await this.save();
    }
  }

  async toggleLike(id: string): Promise<void> {
    this.state.set(toggleLike(this.state(), id));
    await this.save();
  }

  async answer(t: Treasure, seen: boolean): Promise<void> {
    this.state.set(answer(this.state(), t, seen));
    await this.save();
  }

  /** Une marche supprimée : elle sera réexaminée si elle revient (import). Les trésors trouvés restent. */
  async forgetWalk(walkId: string): Promise<void> {
    const byId: Record<string, TreasureState> = {};
    for (const [id, s] of Object.entries(this.state().byId)) {
      byId[id] = s.graze?.walkId === walkId && !s.found ? { ...s, graze: undefined, pending: false } : s;
    }
    this.state.set({ walkIds: this.state().walkIds.filter((x) => x !== walkId), byId });
    await this.save();
  }

  private async save(): Promise<void> {
    await Filesystem.writeFile({
      path: STATE_PATH, directory: Directory.Data, encoding: Encoding.UTF8, data: JSON.stringify(this.state()),
    }).catch(() => undefined);
  }
}
