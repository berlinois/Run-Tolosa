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
        <div class="tile"><b>{{ p.passages }}</b><span>👣 passage{{ p.passages > 1 ? 's' : '' }}</span></div>
        <div class="tile"><b>{{ p.lastAt ? date(p.lastAt) : '–' }}</b><span>🕒 dernière fois</span></div>
      </div>
      <app-palier-bar [doneM]="p.doneM" [lengthM]="p.pathM" [status]="p.status" [paliers]="paliers(p)" [feminine]="false" />
      <p class="line">🌳 {{ m(p.doneM) }} <small>faits sur {{ m(p.pathM) }} d'allées</small></p>
    </div>
  `,
  styles: `
    .card {
      position: absolute; z-index: 8; left: 12px; right: 84px;
      bottom: calc(env(safe-area-inset-bottom) + 92px);
      padding: 12px 14px; border-radius: 14px; color: #263238;
      box-shadow: 0 4px 14px #0003; border-left: 4px solid #095228;
      /* 15/12/2026 : dégradé de verdure (maquette B), pour sentir qu'on regarde un parc et pas une rue. */
      background: linear-gradient(160deg, #D3EBC6 0%, #EAF5E3 50%, #FBFDF9 100%);
    }
    .head { display: flex; align-items: flex-start; gap: 8px; }
    .title { flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 16px; }
    .badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 10px; background: #095228; color: #fff; }
    .badge.pink { background: #EC6A9C; }
    /* 21/12/2026 : ✕ un peu plus grand, zone de tap de 44 × 44 px (invisible, débordante). */
    .close { border: 0; background: none; font-size: 21px; line-height: 1; color: #607d8b; width: 44px; height: 44px; margin: -10px -12px -10px -6px; padding: 0; display: grid; place-items: center; flex: none; }
    .tiles { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 10px; }
    .tile { border-radius: 12px; padding: 7px 4px 5px; text-align: center; background: #ffffffcc; color: #455a64; }
    app-palier-bar { --palier-track: #d8e6d2; }
    .tile b { display: block; font-size: 20px; line-height: 1.15; }
    .tile span { font-size: 11px; }
    .gold .main { background: #FFF4CC; color: #6b4e00; }
    .pink .main { background: #FDE3EE; color: #8e2f55; }
    .line { margin: 6px 0 0; font-size: 14px; font-weight: 600; }
    .line small { font-weight: 400; color: #78909c; }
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
  /** Comme la fiche d'une rue : l'année seulement si ce n'est pas l'année en cours. */
  protected date(t: number): string {
    const d = new Date(t);
    const year = d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {};
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...year });
  }
  protected m(v: number): string {
    return v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(v)} m`;
  }
}
