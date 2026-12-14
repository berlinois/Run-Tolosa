import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import type { DistrictFilter, DistrictStats } from './district-stats';

/** Carte compacte en bas de l'écran : stats du quartier dont on a tapé le nom. */
@Component({
  selector: 'app-district-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = stats();
    <div class="card" role="dialog" aria-label="Stats du quartier">
      <div class="head">
        <div class="title">
          <strong>{{ s.name }}</strong>
          <span class="badge">{{ s.kind === 'small' ? 'Quartier' : 'Grand quartier' }}</span>
        </div>
        <button type="button" class="close" (click)="closed.emit()" aria-label="Fermer">✕</button>
      </div>

      <div class="bar" aria-hidden="true">
        <span class="gold" [style.width.%]="pct(s.goldStreets)"></span>
        <span class="pink" [style.width.%]="pct(s.pinkStreets)"></span>
      </div>
      <div class="bar-legend">
        <span><i class="dot gold"></i>{{ pct(s.goldStreets) }} % validé</span>
        <span><i class="dot pink"></i>{{ pct(s.goldStreets + s.pinkStreets) }} % parcouru</span>
        <span class="muted">{{ s.streets }} rues · {{ km(s.totalM) }}</span>
      </div>

      <div class="seg" role="group" aria-label="Rues mises en valeur">
        @for (f of filters; track f.id) {
          <button type="button" [class]="f.id" [class.on]="filter() === f.id" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">
            {{ f.label }}
          </button>
        }
      </div>

      <dl>
        <div><dt>Rues dorées</dt><dd>{{ s.goldStreets }} <small>/ {{ s.streets }}</small></dd></div>
        <div><dt>Rues parcourues</dt><dd>{{ s.goldStreets + s.pinkStreets }} <small>/ {{ s.streets }}</small></dd></div>
        <div><dt>Km validés</dt><dd>{{ km(s.goldM) }}</dd></div>
        <div><dt>Km parcourus</dt><dd>{{ km(s.doneM) }}</dd></div>
        <div><dt>Marches</dt><dd>{{ s.walks }}</dd></div>
        <div><dt>Dernier passage</dt><dd>{{ s.lastAt ? date(s.lastAt) : '–' }}</dd></div>
        <div class="wide"><dt>Tronçons</dt><dd>{{ s.segments.gold }} dorés · {{ s.segments.pink }} roses · {{ s.segments.none }} non faits</dd></div>
        @if (treasures(); as t) {
          <div class="wide"><dt>Trésors</dt><dd>💎 {{ t.found }} <small>/ {{ t.total }}</small>@for (f of t.fams; track f.icon) { · {{ f.icon }} {{ f.found }}/{{ f.total }} }</dd></div>
        }
      </dl>
    </div>
  `,
  styles: `
    .card {
      position: absolute; z-index: 8; left: 12px; right: 84px;
      bottom: calc(env(safe-area-inset-bottom) + 92px);
      padding: 12px 14px; border-radius: 14px; background: #fff; color: #263238;
      box-shadow: 0 4px 14px #0003; border-left: 4px solid #7B1FA2;
    }
    .head { display: flex; align-items: flex-start; gap: 8px; }
    .title { flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 16px; }
    .badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 10px; background: #B8505E; color: #fff; }
    .close { border: 0; background: none; font-size: 16px; color: #78909c; padding: 2px 4px; }
    .bar { display: flex; height: 8px; margin-top: 10px; border-radius: 4px; overflow: hidden; background: #eceff1; }
    .bar .gold { background: #F2B705; }
    .bar .pink { background: #EC6A9C; }
    .bar-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 5px; font-size: 12px; }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; vertical-align: 0; }
    .dot.gold { background: #F2B705; }
    .dot.pink { background: #EC6A9C; }
    .muted { color: #78909c; }
    .seg { display: flex; gap: 3px; margin-top: 10px; padding: 3px; border-radius: 20px; background: #eceff1; }
    .seg button {
      flex: 1; border: 0; padding: 7px 0; border-radius: 17px; background: none;
      font: inherit; font-size: 13px; font-weight: 600; color: #546e7a;
    }
    .seg .on { background: #fff; color: #263238; box-shadow: 0 1px 3px #0003; }
    .seg .on.done { background: #F2B705; color: #3e2c00; }
    .seg .on.todo { background: #B0BEC5; color: #263238; }
    dl { margin: 10px 0 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; }
    dl .wide { grid-column: 1 / -1; }
    dt { font-size: 11px; color: #78909c; }
    dd { margin: 1px 0 0; font-size: 14px; font-weight: 600; }
    small { font-weight: 400; color: #78909c; }
  `,
})
export class DistrictCard {
  readonly stats = input.required<DistrictStats>();
  readonly closed = output<void>();
  /** Trésors du quartier (trouvés / total, par famille), s'il y en a. */
  readonly treasures = input<{ found: number; total: number; fams: { icon: string; found: number; total: number }[] } | null>(null);
  /** Rues mises en valeur sur la carte : toutes, les faites, ou celles à faire. */
  readonly filter = model<DistrictFilter>('all');
  protected readonly filters: { id: DistrictFilter; label: string }[] = [
    { id: 'all', label: 'Tout' },
    { id: 'done', label: '✓ Faites' },
    { id: 'todo', label: '○ À faire' },
  ];

  /** Part des rues du quartier, en % (14/12/2026 : on compte en rues, plus en mètres). */
  protected pct(n: number): string {
    const total = this.stats().streets;
    if (total <= 0) return '0';
    const v = (Math.max(0, n) / total) * 100;
    return v > 0 && v < 1 ? v.toFixed(1).replace('.', ',') : String(Math.round(v));
  }
  protected km(m: number): string {
    return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`;
  }
  protected date(t: number): string {
    return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }
}
