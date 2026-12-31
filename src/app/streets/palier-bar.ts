import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { nextPalier, type Paliers, type StreetStatus } from './matcher';

/**
 * Barre à paliers (15/12/2026), commune aux fiches rue et parc : la part faite, une pastille rose
 * et une dorée aux paliers (`streetPaliers` / `parkPaliers`), le % au-dessus, puis ce qu'il reste
 * pour le prochain palier (`nextPalier`).
 */
@Component({
  selector: 'app-palier-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let v = view();
    <div class="pal" [class]="v.tone">
      @if (v.gainFrom !== null) {
        <!-- 31/12/2026 : part gagnée par la marche du jour, hachurée au-dessus de l'ancien niveau. -->
        <span class="fill before" [style.width.%]="v.gainFrom"></span>
        <span class="gain-fill" [style.left.%]="v.gainFrom" [style.width.%]="v.pct - v.gainFrom"></span>
      } @else {
        <span class="fill" [style.width.%]="v.pct"></span>
      }
      <!-- Le % reste dans la fiche aux deux bouts ; la flèche, elle, pointe la vraie position. -->
      <span class="now" [style.left.%]="v.labelAt">{{ v.pctLabel }}</span>
      <i class="caret" [style.left.%]="v.pct"></i>
      <i class="mk pink" [style.left.%]="v.pinkAt"></i><span class="ml" [style.left.%]="v.pinkAt">{{ v.pinkLabel }}</span>
      <i class="mk gold" [style.left.%]="v.goldAt"></i><span class="ml" [style.left.%]="v.goldAt">{{ v.goldLabel }}</span>
    </div>
    <p class="goal">
      @if (v.next; as n) {
        🎯 encore {{ m(n.leftM) }} <small>pour passer {{ n.to === 'gold' ? 'à' : 'au' }}</small>
        <i class="dot" [class]="n.to"></i> <small>{{ n.to === 'gold' ? "l'or" : 'rose' }}</small>
      } @else if (status() === 'gold') {
        ✓ <small>Validé{{ feminine() ? 'e' : '' }}</small>
      }
    </p>
    @if (v.gainLabel; as g) {
      <p class="gain">{{ g }}</p>
    }
  `,
  styles: `
    :host { display: block; }
    .pal { position: relative; margin-top: 26px; height: 10px; border-radius: 5px; background: var(--palier-track, #eceff1); }
    .fill { position: absolute; inset: 0 auto 0 0; border-radius: 5px; background: #B0BEC5; }
    .pink .fill { background: #EC6A9C; } .gold .fill { background: #F2B705; }
    .fill.before { border-radius: 5px 0 0 5px; }
    .gain-fill { position: absolute; top: 0; bottom: 0; border-radius: 0 5px 5px 0;
      background: repeating-linear-gradient(135deg, #CFD8DC 0 4px, #B0BEC5 4px 8px); }
    .pink .gain-fill { background: repeating-linear-gradient(135deg, #F7A8C8 0 4px, #F49BC0 4px 8px); }
    .gold .gain-fill { background: repeating-linear-gradient(135deg, #F9DA7A 0 4px, #F6D065 4px 8px); }
    .gain { margin: 4px 0 0; text-align: right; font-size: 12px; font-weight: 700; color: #607d8b; }
    .pink ~ .gain { color: #c2457a; } .gold ~ .gain { color: #8a6500; }
    .now { position: absolute; top: -21px; transform: translateX(-50%); font-size: 12px; font-weight: 700; white-space: nowrap; color: #455a64; }
    .caret { position: absolute; top: -6px; margin-left: -4px; border: 4px solid transparent; border-top-color: #455a64; }
    .pink .now { color: #8e2f55; } .gold .now { color: #6b4e00; }
    .pink .caret { border-top-color: #8e2f55; } .gold .caret { border-top-color: #6b4e00; }
    .mk { position: absolute; top: -3px; width: 16px; height: 16px; border-radius: 50%; transform: translateX(-50%);
      box-sizing: border-box; border: 2px solid #fff; box-shadow: 0 0 0 1px #0003; }
    .mk.pink { background: #EC6A9C; } .mk.gold { background: #F2B705; }
    .ml { position: absolute; top: 17px; transform: translateX(-50%); font-size: 10.5px; color: #78909c; white-space: nowrap; }
    .goal { margin: 22px 0 0; font-size: 14px; font-weight: 600; }
    .goal small { font-weight: 400; color: #78909c; }
    .dot { display: inline-block; width: 10px; height: 10px; margin: 0 3px; border-radius: 50%; vertical-align: -1px; }
    .dot.pink { background: #EC6A9C; } .dot.gold { background: #F2B705; }
  `,
})
export class PalierBar {
  readonly doneM = input.required<number>();
  readonly lengthM = input.required<number>();
  readonly status = input<StreetStatus | null>(null);
  readonly paliers = input.required<Paliers>();
  /** Niveau d'avant la marche du jour (m) : la suite, jusqu'à doneM, est hachurée. null = rien. */
  readonly beforeM = input<number | null>(null);
  /** « Validée » (rue) ou « Validé » (parc). */
  readonly feminine = input(true);

  protected readonly view = computed(() => {
    const L = this.lengthM(), done = Math.min(this.doneM(), L), p = this.paliers();
    const at = (v: number) => (L > 0 ? Math.min(100, (v / L) * 100) : 0);
    const pct = at(done);
    const before = this.beforeM();
    const gainFrom = before !== null && before < done ? at(Math.max(0, before)) : null;
    const gain = gainFrom === null ? 0 : Math.round(pct) - Math.round(gainFrom);
    return {
      gainFrom,
      gainLabel: gain > 0 ? `+${gain} % aujourd'hui` : null,
      tone: this.status() ?? 'none',
      pct,
      pctLabel: `${Math.round(pct)} %`,
      labelAt: Math.min(92, Math.max(8, pct)),
      pinkAt: at(p.pinkM),
      goldAt: at(p.goldM),
      pinkLabel: p.pinkByMeters ? this.m(p.pinkM) : `${Math.round(at(p.pinkM))} %`,
      goldLabel: `${Math.round(at(p.goldM))} %`,
      next: nextPalier(done, this.status(), p),
    };
  });

  /** Au moins 1 m : un reste arrondi à 0 alors que le palier n'est pas atteint serait faux. */
  protected m(v: number): string {
    return v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} km` : `${Math.max(1, Math.round(v))} m`;
  }
}
