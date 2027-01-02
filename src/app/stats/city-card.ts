import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { CoverageStore } from '../streets/coverage.store';
import { TreasureStore } from '../treasures/treasure.store';
import { QuartiersStore } from './quartiers.store';
import { streetShare, streetsLeft } from '../streets/street-counts';
import { citySummary } from './stats';

/**
 * Bloc « Toulouse » en tête de Mes marches (14/12/2026, maquette A) : l'avancement de la ville
 * en rues, les quartiers commencés, les parcs, les trésors et le quartier le plus avancé.
 */
@Component({
  selector: 'app-city-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (city(); as c) {
      <section class="city" aria-label="Toulouse">
        <div class="head">
          <span><b class="name">Toulouse</b> <small>· {{ n(c.streets) }} rues</small></span>
          <b class="pct">{{ pct(c) }} %</b>
        </div>
        <div class="bar" aria-hidden="true">
          <i class="g" [style.width]="w(c.gold, c.streets)"></i>
          <i class="p" [style.width]="w(c.pink, c.streets)"></i>
        </div>
        <div class="counts">
          <span><i class="dot g"></i>{{ n(c.gold) }} dorée{{ c.gold > 1 ? 's' : '' }}</span>
          <span><i class="dot p"></i>{{ n(c.pink) }} rose{{ c.pink > 1 ? 's' : '' }}</span>
          <span class="rest"><i class="dot n"></i>{{ n(left(c)) }} restantes</span>
        </div>
        <div class="tiles">
          <div><b>{{ c.quartiersStarted }} <small>/ {{ c.quartiers }}</small></b><span>quartiers commencés</span></div>
          <div><b>{{ c.parksDone }} <small>/ {{ c.parks }}</small></b><span>parcs parcourus</span></div>
          <div><b>💎 {{ treasures.foundCount() }} <small>/ {{ treasureTotal() }}</small></b><span>trésors</span></div>
        </div>
        @if (c.best; as b) {
          <button type="button" class="best" (click)="quartier.emit(b.name)">
            <span>Quartier le plus avancé</span><b>{{ b.name }} · {{ round(share(b)) }} % ›</b>
          </button>
        }
      </section>
    }
  `,
  styles: `
    .city { margin: 12px 16px 0; padding: 12px 14px; border-radius: 14px; background: #fff; box-shadow: 0 1px 4px #0002; font-size: 13px; color: #263238; }
    .head { display: flex; justify-content: space-between; align-items: baseline; }
    .name { font-size: 16px; } .head small { color: #90a4ae; } .pct { font-size: 20px; }
    .bar { display: flex; height: 8px; margin-top: 8px; border-radius: 4px; overflow: hidden; background: #ECEFF1; }
    .bar i.g { background: #F2B705; } .bar i.p { background: #EC6A9C; }
    .counts { display: flex; justify-content: space-between; margin-top: 8px; font-weight: 600; }
    .rest { color: #607d8b; }
    .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 4px; vertical-align: 0; }
    .dot.g { background: #F2B705; box-shadow: 0 0 0 1.5px #9A6B00; }
    .dot.p { background: #EC6A9C; box-shadow: 0 0 0 1.5px #8E2450; }
    .dot.n { background: #fff; box-shadow: 0 0 0 1.5px #B0BEC5; }
    .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 10px; }
    .tiles div { background: #F5F7F8; border-radius: 10px; padding: 8px 6px; text-align: center; }
    .tiles b { display: block; font-size: 15px; } .tiles small { font-size: 11px; color: #90a4ae; } .tiles span { font-size: 11px; color: #78909c; }
    .best { display: flex; width: 100%; justify-content: space-between; align-items: center; margin-top: 10px; padding: 9px 0 0;
      border: 0; border-top: 1px solid #ECEFF1; background: none; font: inherit; font-size: 12.5px; color: inherit; text-align: left; }
    .best span { color: #78909c; }
  `,
})
export class CityCard {
  private readonly coverage = inject(CoverageStore);
  private readonly quartiers = inject(QuartiersStore);
  protected readonly treasures = inject(TreasureStore);
  /** Tap sur le quartier le plus avancé : le montrer sur la carte. */
  readonly quartier = output<string>();

  protected readonly treasureTotal = computed(() => this.treasures.all().filter((t) => !t.erased).length);
  protected readonly city = computed(() => {
    const ctx = this.coverage.context(), segments = ctx ? this.quartiers.small(ctx.streets)?.ids : null;
    return ctx && segments ? citySummary(ctx, segments) : null;
  });

  constructor() {
    void this.quartiers.load();
  }

  protected round(v: number): number {
    return Math.round(v);
  }
  /** Part des rues parcourues, en %. */
  protected left(c: { streets: number; gold: number; pink: number }): number {
    return streetsLeft(c);
  }
  protected share(c: { streets: number; gold: number; pink: number }): number {
    return streetShare(c) * 100;
  }
  protected pct(c: { streets: number; gold: number; pink: number }): string {
    const v = this.share(c);
    return v > 0 && v < 10 ? v.toFixed(1).replace('.', ',') : String(Math.round(v));
  }
  /** Part de la barre, avec un minimum visible dès la première rue. */
  protected w(n: number, total: number): string {
    return n > 0 && total > 0 ? `max(3px, ${(n / total) * 100}%)` : '0';
  }
  protected n(v: number): string {
    return v.toLocaleString('fr-FR');
  }
}
