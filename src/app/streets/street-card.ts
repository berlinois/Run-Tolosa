import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { StreetSelection } from './street-selection';

/** Carte compacte en bas de l'écran : stats de la rue sélectionnée. */
@Component({
  selector: 'app-street-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = selection();
    <div class="card" role="dialog" aria-label="Détail de la rue">
      <div class="head">
        <div class="title">
          <strong>{{ s.name }}</strong>
          @if (s.allee) {
            <span class="badge park">Allée de parc</span>
          } @else {
            <span class="badge" [class.gold]="s.status === 'gold'" [class.todo]="!s.status">{{ s.status === 'gold' ? 'Validée' : s.status ? 'En cours' : 'À découvrir' }}</span>
          }
        </div>
        @if (removable()) {
          <!-- Retirer des tronçons (voie fermée par une barrière, parking privé…). -->
          <button type="button" class="trim" (click)="remove.emit()" aria-label="Retirer des tronçons de cette rue">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2.5" y="7" width="19" height="6" rx="1.5" /><path d="M7 7l-3 6M12.5 7l-3 6M18 7l-3 6" stroke-width="1.8" /><path d="M5 13v7M19 13v7" />
            </svg>
          </button>
        }
        <button type="button" class="close" (click)="closed.emit()" aria-label="Fermer">✕</button>
      </div>
      @if (s.district) {
        <div class="district">{{ s.district }}</div>
      }
      <dl>
        <div class="wide"><dt>Parcourue ({{ s.allee ? 'toutes marches' : 'meilleure marche' }})</dt><dd>{{ pct(s.bestM / s.lengthM) }} <small>({{ m(s.bestM) }} / {{ m(s.lengthM) }})</small></dd></div>
        <div><dt>Passages</dt><dd>{{ s.passages }}</dd></div>
        <div><dt>Dernier passage</dt><dd>{{ s.lastAt ? date(s.lastAt) : '–' }}</dd></div>
        <div class="wide"><dt>Tronçons parcourus</dt><dd>{{ s.segmentsDone }} <small>/ {{ s.segmentIds.length }}</small></dd></div>
      </dl>
      @if (removedCount(); as n) {
        <div class="removed">🚧 {{ n }} tronçon{{ n > 1 ? 's' : '' }} retiré{{ n > 1 ? 's' : '' }} de cette rue</div>
      }
    </div>
  `,
  styles: `
    .card {
      position: absolute; z-index: 8; left: 12px; right: 84px;
      bottom: calc(env(safe-area-inset-bottom) + 92px);
      padding: 12px 14px; border-radius: 14px; background: #fff; color: #263238;
      box-shadow: 0 4px 14px #0003; border-left: 4px solid #1E88E5;
    }
    .head { display: flex; align-items: flex-start; gap: 8px; }
    .title { flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 16px; }
    .badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 10px; background: #EC6A9C; color: #fff; }
    .badge.gold { background: #F2B705; color: #3e2c00; }
    .badge.todo { background: #B0BEC5; color: #263238; }
    .badge.park { background: #2E7D32; color: #fff; }
    .trim { width: 34px; height: 34px; margin-top: -4px; border: 0; border-radius: 50%; background: #ECEFF1; color: #C62828; display: grid; place-items: center; flex: none; }
    .removed { margin-top: 8px; font-size: 12px; color: #78909c; }
    .close { border: 0; background: none; font-size: 16px; color: #78909c; padding: 2px 4px; }
    .district { margin-top: 2px; font-size: 11px; color: #78909c; }
    dl { margin: 10px 0 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; }
    dl .wide { grid-column: 1 / -1; }
    dt { font-size: 11px; color: #78909c; }
    dd { margin: 1px 0 0; font-size: 14px; font-weight: 600; }
    small { font-weight: 400; color: #78909c; }
  `,
})
export class StreetCard {
  readonly selection = input.required<StreetSelection>();
  readonly closed = output<void>();
  /** Bouton « retirer des tronçons » (mode Rues, pas pour une allée de parc). */
  readonly removable = input(false);
  /** Tronçons de cette rue déjà retirés à la main. */
  readonly removedCount = input(0);
  readonly remove = output<void>();

  protected pct(r: number): string {
    return `${Math.round(Math.min(1, r) * 100)} %`;
  }
  protected m(v: number): string {
    return v >= 1000 ? `${(v / 1000).toFixed(2).replace('.', ',')} km` : `${Math.round(v)} m`;
  }
  protected date(t: number): string {
    return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }
}
