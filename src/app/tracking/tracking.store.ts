import { Injectable, computed, inject, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { RecapStore } from '../recap/recap.store';
import { CoverageStore } from '../streets/coverage.store';
import { TreasureStore } from '../treasures/treasure.store';
import type { TrackPoint, TrackingStatus, Walk } from './model';
import { isTooShort, linesCollection, trackToLine } from './track-geo';
import { Tracking } from './tracking.plugin';

/**
 * État des marches côté interface. La vérité est dans les fichiers écrits par
 * TrackingService.java : ce store les relit à l'ouverture et à chaque retour
 * dans l'appli, et écoute les points en direct quand l'appli est visible.
 */
/** La demande de sortie de l'économie de batterie a déjà été faite (21/12/2026). */
const BATTERY_ASKED_KEY = 'run-tolosa.batterie-demandee';

@Injectable({ providedIn: 'root' })
export class TrackingStore {
  readonly available = Capacitor.isNativePlatform();

  readonly status = signal<TrackingStatus>({ recording: false, walk: null });
  readonly walks = signal<Walk[]>([]);
  readonly liveTrack = signal<TrackPoint[]>([]);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  private readonly coverage = inject(CoverageStore);
  private readonly recaps = inject(RecapStore);
  private readonly treasures = inject(TreasureStore);

  /** Trace de la marche en cours : rien dès qu'aucune marche n'est en cours (même si un vieux relevé traîne). */
  readonly liveLine = computed(() => linesCollection(this.status().walk ? [trackToLine(this.liveTrack())] : []));
  /** Rafraîchissements qui se chevauchent (arrêt, retour dans l'appli) : seul le dernier écrit. */
  private refreshSeq = 0;
  /** Retours dans l'appli, une fois la marche relue (la carte recentre sur la position). */
  readonly resumed = signal(0);

  private started = false;

  init(): void {
    if (!this.available || this.started) return;
    this.started = true;
    void Tracking.addListener('point', ({ point, walk }) => {
      this.liveTrack.update((pts) => [...pts, point]);
      this.status.set({ recording: true, walk });
      this.treasures.live(walk.id, [point]);
    });
    void Tracking.addListener('state', () => void this.refresh());
    // Retour dans l'appli (déverrouillage, autre appli) : marche relue, puis la carte peut recentrer.
    void App.addListener('resume', () => void this.refresh().then(() => this.resumed.update((n) => n + 1)));
    void this.refresh();
  }

  async refresh(): Promise<void> {
    try {
      const seq = ++this.refreshSeq;
      const status = await Tracking.getStatus();
      const { walks } = await Tracking.listWalks();
      // Points reçus pendant que l'écran était éteint : on relit le fichier.
      const points = status.walk ? (await Tracking.getTrack({ walkId: status.walk.id })).points : [];
      // Un rafraîchissement plus récent est passé entre-temps (ex. : marche arrêtée) : il a raison.
      // Sans ça, un vieux relevé remettait la trace bleue de la marche finie sur la carte.
      if (seq !== this.refreshSeq) return;
      this.status.set(status);
      this.walks.set(walks);
      this.liveTrack.set(points);
      if (status.walk) {
        const id = status.walk.id;
        void this.treasures.load().then(() => this.treasures.live(id, this.liveTrack(), true));
      }
      // Trésors frôlés d'abord : le récap n'apparaît qu'après la question « vu / pas vu ».
      void this.treasures.sync(walks);
      void this.coverage.sync(walks);
    } catch (e) {
      this.error.set(`Lecture des marches impossible : ${(e as Error).message}`);
    }
  }

  async start(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      // « Activité physique » sert au podomètre : facultative, la marche s'enregistre sans.
      const perms = await Tracking.requestPermissions({ permissions: ['location', 'notifications', 'activity'] });
      if (perms.location !== 'granted') {
        this.error.set('Il faut autoriser la localisation « précise » pour enregistrer une marche.');
        return;
      }
      this.liveTrack.set([]);
      await Tracking.start();
      await this.refresh();
      this.askBatteryOnce();
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Au démarrage d'une marche, UNE SEULE FOIS : demander de sortir l'appli de l'économie de batterie,
   * pour qu'Android ne coupe pas l'enregistrement d'une longue marche écran éteint. Refusé : on ne
   * redemande plus (réglage possible dans Paramètres → Applis → Run Tolosa → Batterie).
   */
  private askBatteryOnce(): void {
    try {
      if (localStorage.getItem(BATTERY_ASKED_KEY)) return;
      localStorage.setItem(BATTERY_ASKED_KEY, '1');
    } catch {
      return;
    }
    void Tracking.requestBatteryExemption().catch(() => undefined);
  }

  /** Marche juste arrêtée et trop courte : en attente de la décision de l'utilisateur. */
  readonly shortWalk = signal<Walk | null>(null);

  async stop(): Promise<void> {
    const walk = this.status().walk;
    this.busy.set(true);
    try {
      await Tracking.stop();
      if (walk && isTooShort(walk.startedAt, Date.now())) {
        this.shortWalk.set({ ...walk, endedAt: Date.now(), status: 'finished' });
      }
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  /** « Sauvegarder quand même » : la marche est déjà enregistrée, on ferme juste la popup. */
  keepShortWalk(): void {
    this.shortWalk.set(null);
  }

  /** « Supprimer » : suppression définitive des fichiers de la marche. */
  async deleteShortWalk(): Promise<void> {
    const walk = this.shortWalk();
    if (!walk) return;
    this.shortWalk.set(null);
    await this.deleteWalk(walk.id);
  }

  /** Suppression définitive d'une marche (trace, récap) ; la couverture est recalculée. */
  async deleteWalk(walkId: string): Promise<void> {
    this.busy.set(true);
    try {
      await Tracking.deleteWalk({ walkId });
      await this.recaps.remove(walkId);
      await this.treasures.forgetWalk(walkId);
      await this.coverage.reset(); // elle a peut-être déjà été comptée : on recalcule
      await this.refresh();
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

}
