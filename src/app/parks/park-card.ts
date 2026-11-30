import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { PARK_DONE_RATIO, type ParkProgress } from './park-progress';

/** Carte compacte en bas de l'écran : avancement du parc sélectionné. */
@Component({
  selector: 'app-park-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let p = park();
    <div class="card" role="dialog" aria-label="Avancement du parc">
      <div class="head">
        <div class="title">
          <strong>{{ p.name || 'Parc sans nom' }}</strong>
          @if (p.validated) { <span class="badge">✓ Validé</span> }
        </div>
        <button type="button" class="close" (click)="closed.emit()" aria-label="Fermer">✕</button>
      </div>
      <div class="bar" aria-hidden="true">
        <span class="done" [style.width.%]="pct()"></span>
        <i class="goal" [style.left.%]="goal"></i>
      </div>
      <div class="legend">
        <span><b>{{ pct() }} %</b> des allées faites</span>
        <span class="muted">{{ m(p.doneM) }} / {{ m(p.pathM) }}</span>
      </div>
      <div class="hint">
        @if (p.validated) { Parc validé en entier 🌳 } @else { Encore {{ m(left()) }} d'allées pour le valider (50 %) }
      </div>
    </div>
  `,
  styles: `
    .card {
      position: absolute; z-index: 8; left: 12px; right: 84px;
      bottom: calc(env(safe-area-inset-bottom) + 92px);
      padding: 12px 14px; border-radius: 14px; background: #fff; color: #263238;
      box-shadow: 0 4px 14px #0003; border-left: 4px solid #095228;
    }
    .head { display: flex; align-items: flex-start; gap: 8px; }
    .title { flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 16px; }
    .badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 10px; background: #095228; color: #fff; }
    .close { border: 0; background: none; font-size: 16px; color: #78909c; padding: 2px 4px; }
    .bar { position: relative; height: 8px; margin-top: 10px; border-radius: 4px; background: #eceff1; }
    .bar .done { position: absolute; inset: 0 auto 0 0; border-radius: 4px; background: #43A047; }
    .bar .goal { position: absolute; top: -3px; bottom: -3px; width: 2px; background: #095228; }
    .legend { display: flex; justify-content: space-between; margin-top: 6px; font-size: 13px; }
    .muted { color: #78909c; }
    .hint { margin-top: 4px; font-size: 12px; color: #455a64; }
  `,
})
export class ParkCard {
  readonly park = input.required<ParkProgress>();
  readonly closed = output<void>();
  protected readonly goal = PARK_DONE_RATIO * 100;

  protected pct(): number {
    return Math.min(100, Math.round(this.park().ratio * 100));
  }
  protected left(): number {
    const p = this.park();
    return Math.max(0, p.pathM * PARK_DONE_RATIO - p.doneM);
  }
  protected m(v: number): string {
    return v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(v)} m`;
  }
}
