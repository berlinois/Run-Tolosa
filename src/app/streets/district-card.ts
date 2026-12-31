import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import type { DistrictFilter, DistrictStats } from './district-stats';
import { streetShare, streetsLeft } from './street-counts';

const counts = (s: DistrictStats) => ({ streets: s.streets, gold: s.goldStreets, pink: s.pinkStreets });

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

      <!-- 14/12/2026 : version « tuiles » (maquette B), des icônes plutôt que des libellés. -->
      <div class="tiles">
        <div class="tile gold"><b>{{ s.goldStreets }}</b><span>★ dorée{{ s.goldStreets > 1 ? 's' : '' }}</span></div>
        <div class="tile pink"><b>{{ s.pinkStreets }}</b><span>● rose{{ s.pinkStreets > 1 ? 's' : '' }}</span></div>
        <div class="tile none"><b>{{ left(s) }}</b><span>○ à faire</span></div>
      </div>
      @if (s.finishedAt; as at) {
        <!-- 31/12/2026 : quartier fini (toutes ses rues dorées), à la place de la barre à 100 %. -->
        <p class="finished"><span class="star">★</span> Quartier fini le {{ date(at) }}<span class="muted"> · {{ s.streets }} rue{{ s.streets > 1 ? 's' : '' }}</span></p>
      } @else {
        <div class="bar" aria-hidden="true">
          <span class="gold" [style.width.%]="w(s.goldStreets)"></span>
          <span class="pink" [style.width.%]="w(s.pinkStreets)"></span>
        </div>
        <p class="share"><b>{{ pct(s) }} %</b>&nbsp;<span class="muted">des {{ s.streets }} rue{{ s.streets > 1 ? 's' : '' }}</span></p>
      }

      <div class="seg" role="group" aria-label="Rues mises en valeur">
        @for (f of filters; track f.id) {
          <button type="button" [class]="f.id" [class.on]="filter() === f.id" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">
            {{ f.label }}
          </button>
        }
      </div>

      <div class="row">
        <span aria-label="Marches">👟 {{ s.walks }} <small>marche{{ s.walks > 1 ? 's' : '' }}</small></span>
        <span aria-label="Distance parcourue">📏 {{ kmNum(s.doneM) }} <small>/ {{ kmNum(s.totalM) }} km</small></span>
        @if (s.lastAt) {
          <span aria-label="Dernier passage">🕒 {{ date(s.lastAt) }}</span>
        }
      </div>
      @if (treasures(); as t) {
        <div class="chips" aria-label="Trésors">
          <span class="chip">💎 {{ t.found }}/{{ t.total }}</span>
          @for (f of t.fams; track f.icon) {
            <span class="chip">{{ f.icon }} {{ f.found }}/{{ f.total }}</span>
          }
        </div>
      }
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
    /* 21/12/2026 : ✕ un peu plus grand, zone de tap de 44 × 44 px (invisible, débordante). */
    .close { border: 0; background: none; font-size: 21px; line-height: 1; color: #607d8b; width: 44px; height: 44px; margin: -10px -12px -10px -6px; padding: 0; display: grid; place-items: center; flex: none; }
    .tiles { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 10px; }
    .tile { border-radius: 12px; padding: 7px 4px 5px; text-align: center; }
    .tile b { display: block; font-size: 22px; line-height: 1.1; }
    .tile span { font-size: 11px; }
    .tile.gold { background: #FFF4CC; color: #6b4e00; }
    .tile.pink { background: #FDE3EE; color: #8e2f55; }
    .tile.none { background: #eef1f3; color: #455a64; }
    .share { margin: 5px 0 0; font-size: 13px; }
    .bar { display: flex; height: 8px; margin-top: 10px; border-radius: 4px; overflow: hidden; background: #eceff1; }
    .bar .gold { background: #F2B705; }
    .bar .pink { background: #EC6A9C; }
    .muted { color: #78909c; }
    .finished { margin: 10px 0 0; padding: 7px 12px; border-radius: 12px; background: #3A2A06; color: #FFD54F; font-size: 14px; font-weight: 700; }
    .finished .star { margin-right: 2px; }
    .finished .muted { color: #E6C766; font-weight: 400; }
    .seg { display: flex; gap: 3px; margin-top: 10px; padding: 3px; border-radius: 20px; background: #eceff1; }
    .seg button {
      flex: 1; border: 0; padding: 7px 0; border-radius: 17px; background: none;
      font: inherit; font-size: 13px; font-weight: 600; color: #546e7a;
    }
    .seg .on { background: #fff; color: #263238; box-shadow: 0 1px 3px #0003; }
    .seg .on.done { background: #F2B705; color: #3e2c00; }
    .seg .on.todo { background: #B0BEC5; color: #263238; }
    .row { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 10px; font-size: 14px; font-weight: 600; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    .chip { padding: 4px 9px; border-radius: 14px; background: #f3f1f6; font-size: 13px; font-weight: 600; }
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
  protected pct(s: DistrictStats): string {
    const v = streetShare(counts(s)) * 100;
    return v > 0 && v < 1 ? v.toFixed(1).replace('.', ',') : String(Math.round(v));
  }
  protected left(s: DistrictStats): number {
    return streetsLeft(counts(s));
  }
  /** Largeur d'un morceau de la barre, en % des rues du quartier. */
  protected w(n: number): number {
    const total = this.stats().streets;
    return total > 0 ? (Math.max(0, n) / total) * 100 : 0;
  }
  /** Km sans l'unité (elle suit le total : « 6,8 / 21,4 km »). */
  protected kmNum(m: number): string {
    return (m / 1000).toFixed(1).replace('.', ',');
  }
  protected date(t: number): string {
    const d = new Date(t);
    const year = d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {};
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...year });
  }
}
