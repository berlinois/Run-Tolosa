import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { CoverageStore, type CoverageContext } from '../streets/coverage.store';
import { distM, focusTargetAt } from '../streets/focus';
import { TrackingStore } from '../tracking/tracking.store';
import { WalksUiService } from '../walks/walks-ui.service';
import { isFalseStart } from '../walks/walks-page';
import { QuartiersStore } from './quartiers.store';
import { streetShare, streetsLeft } from '../streets/street-counts';
import { DAY_MS, quartierAt, quartierProgress, weekSummary, type QuartierProgress } from './stats';

/** Hors changement de rue, le récap du quartier en marche est quand même recalculé tous les… */
export const LIVE_REFRESH_M = 150;
const OPEN_KEY = 'run-tolosa.coin-ouvert';

/**
 * Coin en haut à gauche (14/12/2026, remplace la légende) : une pilule qui se déplie au tap.
 * - Hors marche : les 7 derniers jours (km par jour, marches, rues gagnées) et les 7 d'avant.
 * - En marche : le petit quartier où je marche, en rues, avec ce que la marche y rapporte (+N).
 *   Ce récap est recalculé seulement appli à l'écran : au retour dans l'appli, à chaque
 *   changement de rue ou de quartier, et au moins tous les LIVE_REFRESH_M mètres.
 */
@Component({
  selector: 'app-corner-stats',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="corner">
      @if (live(); as q) {
        @let d = Math.round(share(q.after)) - Math.round(share(q.before));
        @if (!open()) {
          <button type="button" class="pill" (click)="toggle()" aria-label="Récap du quartier, déplier">
            <b>{{ q.after.name }}</b><span>{{ round(share(q.after)) }} %</span>
            @if (d > 0) { <em class="up">+{{ d }}</em> }
          </button>
        } @else {
          <button type="button" class="card" (click)="toggle()" aria-label="Récap du quartier, replier">
            <span class="head">
              <span><b class="name">{{ q.after.name }}</b> <small>· {{ q.after.streets }} rues</small></span>
              <span><b class="pct">{{ round(share(q.after)) }} %</b>@if (d > 0) { <em class="up">+{{ d }}</em> }</span>
            </span>
            <span class="bar" aria-hidden="true">
              <i class="g" [style.width.%]="w(q.after, q.before.gold)"></i>
              <i class="g new" [style.width.%]="w(q.after, q.after.gold - q.before.gold)"></i>
              <i class="p" [style.width.%]="w(q.after, Math.min(q.before.pink, q.after.pink))"></i>
              <i class="p new" [style.width.%]="w(q.after, q.after.pink - q.before.pink)"></i>
            </span>
            <span class="counts">
              <span><i class="dot g"></i>{{ q.after.gold }}<em class="dg">{{ signed(q.after.gold - q.before.gold) }}</em></span>
              <span><i class="dot p"></i>{{ q.after.pink }}<em class="dp">{{ signed(q.after.pink - q.before.pink) }}</em></span>
              <span class="rest"><i class="dot n"></i>{{ rest(q.after) }}<em>{{ signed(rest(q.after) - rest(q.before)) }}</em></span>
            </span>
          </button>
        }
      } @else if (week(); as w) {
        @if (!open()) {
          <button type="button" class="pill" (click)="toggle()" aria-label="Mes 7 derniers jours, déplier">
            @if (w.walks === 0) {
              <span class="muted">7 jours : pas encore de marche</span>
            } @else if (w.gains.gold + w.gains.pink === 0) {
              <b>7 jours</b><span class="muted">{{ w.walks }} marche{{ w.walks > 1 ? 's' : '' }} · {{ km(w.km) }}</span>
            } @else {
              <b>7 jours</b>
              <span><i class="dot g"></i><em class="dg">+{{ w.gains.gold }}</em></span>
              <span><i class="dot p"></i><em class="dp">+{{ w.gains.pink }}</em></span>
            }
          </button>
        } @else {
          <div class="card">
            <button type="button" class="fold" (click)="toggle()" aria-label="Mes 7 derniers jours, replier">
              <span class="head"><b class="name">7 derniers jours</b><small>{{ range(w.days[0].start, w.days[6].start) }}</small></span>
              <span class="days" aria-hidden="true">
                @for (day of w.days; track day.start) {
                  <span class="day">
                    <span class="col"><i [class.on]="day.km > 0" [style.height.px]="barH(day.km, w)"></i></span>
                    <span class="l" [class.today]="day.today">{{ day.letter }}</span>
                  </span>
                }
              </span>
              <span class="line">{{ w.walks }} marche{{ w.walks > 1 ? 's' : '' }} · {{ km(w.km) }}</span>
              @if (w.gains.gold + w.gains.pink > 0) {
                <span class="gains">
                  <span><i class="dot g"></i><em class="dg">+{{ w.gains.gold }}</em> dorée{{ w.gains.gold > 1 ? 's' : '' }}</span>
                  <span><i class="dot p"></i><em class="dp">+{{ w.gains.pink }}</em> rose{{ w.gains.pink > 1 ? 's' : '' }}</span>
                </span>
              }
              <span class="prev">
                @if (w.prev.walks === 0) { 7 jours d'avant : aucune marche }
                @else { 7 jours d'avant : {{ km(w.prev.km) }} · +{{ w.prev.gains.gold }} dorée{{ w.prev.gains.gold > 1 ? 's' : '' }} }
              </span>
            </button>
            <button type="button" class="all" (click)="walksUi.pageOpen.set(true)">Tout voir ›</button>
          </div>
        }
      }
      @if (coverage.error(); as err) {
        <p class="err">{{ err }}</p>
      }
    </div>
  `,
  styles: `
    :host { position: absolute; z-index: 4; top: calc(env(safe-area-inset-top) + 10px); left: 10px; max-width: calc(100vw - 100px); }
    .corner { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; font-size: 13px; color: #263238; }
    button { font: inherit; color: inherit; border: 0; text-align: left; }
    .pill, .card { background: #fff; box-shadow: 0 2px 6px #0004; }
    .pill { height: 44px; margin-top: 4px; padding: 0 14px; border-radius: 22px; display: flex; align-items: center; gap: 10px; font-weight: 600; white-space: nowrap; }
    .card { width: 236px; max-width: 100%; border-radius: 14px; padding: 10px 12px 11px; display: block; }
    .fold { display: block; width: 100%; padding: 0; background: none; }
    .head { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
    .head small { color: #90a4ae; font-size: 11.5px; }
    .name { font-size: 14px; }
    .pct { font-size: 17px; }
    em { font-style: normal; font-weight: 700; font-size: 11.5px; margin-left: 2px; color: #78909c; }
    em.up { color: #2E7D32; }
    em.dg { color: #B07F00; } em.dp { color: #C2185B; }
    .muted { color: #78909c; font-weight: 500; }
    .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 4px; vertical-align: 0; }
    .dot.g { background: #F2B705; box-shadow: 0 0 0 1.5px #9A6B00; }
    .dot.p { background: #EC6A9C; box-shadow: 0 0 0 1.5px #8E2450; }
    .dot.n { background: #fff; box-shadow: 0 0 0 1.5px #B0BEC5; }
    .bar { display: flex; height: 8px; margin-top: 7px; border-radius: 4px; overflow: hidden; background: #ECEFF1; }
    .bar i.g { background: #F2B705; } .bar i.p { background: #EC6A9C; }
    .bar i.g.new { background: repeating-linear-gradient(135deg, #F2B705 0 3px, #fff9 3px 5px); }
    .bar i.p.new { background: repeating-linear-gradient(135deg, #EC6A9C 0 3px, #fff9 3px 5px); }
    .counts { display: flex; justify-content: space-between; margin-top: 7px; font-size: 12.5px; font-weight: 600; }
    .rest { color: #607d8b; }
    .days { display: flex; margin: 8px 0 6px; }
    .day { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px; }
    .col { height: 38px; display: flex; align-items: flex-end; }
    .col i { display: block; width: 14px; height: 3px; border-radius: 3px; background: #ECEFF1; }
    .col i.on { background: #5C6BC0; }
    .l { font-size: 10.5px; color: #90a4ae; }
    .l.today { font-weight: 700; color: #263238; }
    .line, .gains { display: flex; gap: 14px; font-size: 12.5px; font-weight: 600; }
    .gains { margin-top: 5px; }
    .prev { display: block; margin-top: 6px; padding-top: 6px; border-top: 1px solid #ECEFF1; font-size: 11.5px; color: #90a4ae; }
    .all { display: block; margin: 6px 0 0 auto; padding: 4px 0 0; background: none; font-size: 12.5px; font-weight: 600; color: #3949AB; }
    .err { margin: 0; padding: 6px 10px; border-radius: 8px; background: #fffe; color: #c62828; font-size: 12px; box-shadow: 0 1px 4px #0003; }
  `,
})
export class CornerStats {
  protected readonly coverage = inject(CoverageStore);
  private readonly tracking = inject(TrackingStore);
  private readonly quartiers = inject(QuartiersStore);
  protected readonly walksUi = inject(WalksUiService);
  protected readonly Math = Math;

  protected readonly open = signal(readOpen());

  /** Jour en cours (minuit) : les 7 jours glissants ne bougent qu'au changement de jour. */
  private readonly now = signal(Date.now());
  private readonly dayKey = computed(() => {
    const d = new Date(this.now());
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  });

  protected readonly week = computed(() => {
    const ctx = this.coverage.context();
    if (!ctx) return null;
    const walks = this.tracking.walks().filter((w) => w.status !== 'recording' && !isFalseStart(w));
    // Midi du jour : weekSummary ne regarde que le jour de ce « maintenant ».
    return weekSummary(ctx, walks, this.dayKey() + DAY_MS / 2);
  });

  protected readonly live = signal<{ before: QuartierProgress; after: QuartierProgress } | null>(null);
  private last?: { walkId: string; ctx: CoverageContext; resumed: number; quartier: string | null; key: string | null; at: [number, number] };

  constructor() {
    void this.quartiers.load();
    const timer = setInterval(() => this.now.set(Date.now()), 10 * 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect(() => {
      this.tracking.resumed();
      this.now.set(Date.now());
    });
    effect(() => {
      const walk = this.tracking.status().walk;
      const points = this.tracking.liveTrack();
      const ctx = this.coverage.context();
      const shapes = this.quartiers.shapes(), segments = ctx ? this.quartiers.small(ctx.streets)?.ids : null;
      const resumed = this.tracking.resumed();
      if (!walk || !ctx || !shapes || !segments || points.length === 0) {
        this.last = undefined;
        this.live.set(null);
        return;
      }
      // Écran éteint ou appli en fond : rien ; le retour dans l'appli relit la marche et recalcule.
      if (document.visibilityState === 'hidden') return;
      untracked(() => {
        const p = points[points.length - 1];
        const at: [number, number] = [p.lon, p.lat];
        const quartier = quartierAt(shapes, at);
        const l = this.last;
        const key = focusTargetAt(ctx, at, [])?.key ?? l?.key ?? null;
        const due = !l || l.walkId !== walk.id || l.ctx !== ctx || l.resumed !== resumed || l.quartier !== quartier
          || l.key !== key || distM(l.at, at) >= LIVE_REFRESH_M;
        if (!due) return;
        this.last = { walkId: walk.id, ctx, resumed, quartier, key, at };
        if (!quartier) {
          this.live.set(null);
          return;
        }
        const ids = segments[quartier] ?? [];
        const liveCtx = this.coverage.withLive(walk.id, points);
        const before = quartierProgress(quartier, ids, ctx);
        this.live.set({ before, after: liveCtx ? quartierProgress(quartier, ids, liveCtx) : before });
      });
    });
  }

  protected toggle(): void {
    const v = !this.open();
    this.open.set(v);
    try {
      localStorage.setItem(OPEN_KEY, v ? '1' : '0');
    } catch {
      // Stockage indisponible : le choix vaut pour cette session.
    }
  }

  /** Part des rues parcourues, en %. */
  protected share(p: QuartierProgress): number {
    return streetShare(p) * 100;
  }
  protected round(v: number): number {
    return Math.round(v);
  }
  protected rest(p: QuartierProgress): number {
    return streetsLeft(p);
  }
  protected w(p: QuartierProgress, n: number): number {
    return p.streets > 0 ? (Math.max(0, n) / p.streets) * 100 : 0;
  }
  protected signed(n: number): string {
    return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '';
  }
  protected barH(km: number, w: { days: { km: number }[] }): number {
    const max = Math.max(...w.days.map((d) => d.km));
    return km > 0 && max > 0 ? Math.max(4, (km / max) * 38) : 3;
  }
  protected km(v: number): string {
    return `${v.toFixed(1).replace('.', ',')} km`;
  }
  protected range(from: number, to: number): string {
    const f = new Date(from), t = new Date(to);
    const month = (d: Date) => d.toLocaleDateString('fr-FR', { month: 'short' });
    return f.getMonth() === t.getMonth() ? `${f.getDate()} – ${t.getDate()} ${month(t)}` : `${f.getDate()} ${month(f)} – ${t.getDate()} ${month(t)}`;
  }
}

function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}
