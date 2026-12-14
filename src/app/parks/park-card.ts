import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { parkPaliers } from '../streets/street-coverage';
import type { Paliers } from '../streets/matcher';
import { PalierBar } from '../streets/palier-bar';
import type { ParkProgress } from './park-progress';

/** Carte compacte en bas de l'écran : avancement du parc sélectionné. */
@Component({
  selector: 'app-park-card',
  imports: [PalierBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let p = park();
    <div class="card" role="dialog" aria-label="Avancement du parc">
      <div class="head">
        <div class="title">
          <strong>{{ p.name || 'Parc sans nom' }}</strong>
          @if (p.status === 'gold') { <span class="badge">✓ Doré</span> } @else if (p.status === 'pink') { <span class="badge pink">En cours</span> }
        </div>
        <button type="button" class="close" (click)="closed.emit()" aria-label="Fermer">✕</button>
      </div>
      <!-- 15/12/2026 : tuiles et barre à paliers, comme la fiche d'une rue. -->
      <div class="tiles" [class]="p.status ?? 'none'">
        <div class="tile main"><b>{{ pct() }} %</b><span>toutes marches</span></div>
        <div class="tile"><b>{{ m(p.doneM) }}</b><span>📏 faits</span></div>
        <div class="tile"><b>{{ m(p.pathM) }}</b><span>🌳 d'allées</span></div>
      </div>
      <app-palier-bar [doneM]="p.doneM" [lengthM]="p.pathM" [status]="p.status" [paliers]="paliers(p)" [feminine]="false" />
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
    .badge.pink { background: #EC6A9C; }
    .close { border: 0; background: none; font-size: 16px; color: #78909c; padding: 2px 4px; }
    .tiles { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 10px; }
    .tile { border-radius: 12px; padding: 7px 4px 5px; text-align: center; background: #eef1f3; color: #455a64; }
    .tile b { display: block; font-size: 20px; line-height: 1.15; }
    .tile span { font-size: 11px; }
    .gold .main { background: #FFF4CC; color: #6b4e00; }
    .pink .main { background: #FDE3EE; color: #8e2f55; }
  `,
})
export class ParkCard {
  readonly park = input.required<ParkProgress>();
  readonly closed = output<void>();

  protected pct(): number {
    return Math.min(100, Math.round(this.park().ratio * 100));
  }
  protected paliers(p: ParkProgress): Paliers {
    return parkPaliers(p.pathM);
  }
  protected m(v: number): string {
    return v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(v)} m`;
  }
}
