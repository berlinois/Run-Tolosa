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
      <!-- 15/12/2026 : version « tuiles », comme la fiche quartier. -->
      <div class="tiles" [class]="tone(s)">
        <div class="tile main"><b>{{ pct(s.bestM / s.lengthM) }}</b><span>{{ s.allee ? 'toutes marches' : 'meilleure marche' }}</span></div>
        <div class="tile"><b>{{ s.passages }}</b><span>👣 passage{{ s.passages > 1 ? 's' : '' }}</span></div>
        <div class="tile"><b>{{ s.lastAt ? date(s.lastAt) : '–' }}</b><span>🕒 dernière fois</span></div>
      </div>
      <div class="pieces" [class]="tone(s)" [attr.aria-label]="s.segmentsDone + ' tronçons parcourus sur ' + s.segmentIds.length">
        @for (on of pieces(s); track $index) {
          <i [class.on]="on"></i>
        }
        <small>{{ s.segmentsDone }} / {{ s.segmentIds.length }} tronçon{{ s.segmentIds.length > 1 ? 's' : '' }}</small>
      </div>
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
    .tiles { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 10px; }
    .tile { border-radius: 12px; padding: 7px 4px 5px; text-align: center; background: #eef1f3; color: #455a64; }
    .tile b { display: block; font-size: 20px; line-height: 1.15; }
    .tile span { font-size: 11px; }
    .gold .main { background: #FFF4CC; color: #6b4e00; }
    .pink .main { background: #FDE3EE; color: #8e2f55; }
    .park .main { background: #E3F1E4; color: #1b5e20; }
    .pieces { display: flex; align-items: center; gap: 4px; margin-top: 10px; }
    .pieces i { flex: 1 1 0; max-width: 22px; min-width: 2px; height: 8px; border-radius: 4px; background: #eceff1; }
    .pieces.gold i.on { background: #F2B705; }
    .pieces.pink i.on { background: #EC6A9C; }
    .pieces.park i.on { background: #2E7D32; }
    .pieces small { margin-left: 4px; font-size: 13px; white-space: nowrap; }
    small { font-weight: 400; color: #78909c; }
  `,
})
export class StreetCard {
  readonly selection = input.required<StreetSelection>();
  readonly closed = output<void>();
  /** Bouton « retirer des tronçons » (pas pour une allée de parc). */
  readonly removable = input(false);
  /** Tronçons de cette rue déjà retirés à la main. */
  readonly removedCount = input(0);
  readonly remove = output<void>();

  protected pct(r: number): string {
    return `${Math.round(Math.min(1, r) * 100)} %`;
  }
  /** Couleur des tuiles et des tronçons : celle de la rue (vert pour une allée de parc). */
  protected tone(s: StreetSelection): string {
    return s.allee ? 'park' : (s.status ?? 'none');
  }
  /** Un tronçon par petite barre : les parcourus d'abord, colorés. */
  protected pieces(s: StreetSelection): boolean[] {
    return s.segmentIds.map((_, i) => i < s.segmentsDone);
  }
  protected date(t: number): string {
    const d = new Date(t);
    const year = d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {};
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...year });
  }
}
