import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { StreetSelection } from './street-selection';
import { streetPaliers, type Paliers } from './matcher';
import { PalierBar } from './palier-bar';

/** Carte compacte en bas de l'écran : stats de la rue sélectionnée. */
@Component({
  selector: 'app-street-card',
  imports: [PalierBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = selection();
    <div class="card" role="dialog" aria-label="Détail de la rue">
      <div class="head">
        <div class="title">
          <strong>{{ s.name }}</strong>
          <span class="badge" [class.gold]="s.status === 'gold'" [class.todo]="!s.status">{{ s.status === 'gold' ? 'Validée' : s.status ? 'En cours' : 'À découvrir' }}</span>
          @if (live()) {
            <!-- 31/12/2026 : la rue où l'on marche en ce moment, fiche mise à jour tous les ~20 m. -->
            <span class="live"><i></i>EN DIRECT</span>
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
        <div class="tile main"><b>{{ pct(s.bestM / s.lengthM) }}</b><span>meilleure marche</span>
          @if (s.today; as t) {
            <em>{{ t.walkM >= s.bestM && t.walkM > t.beforeM ? "c'est celle-ci" : "aujourd'hui : " + pct(t.walkM / s.lengthM) }}</em>
          }
        </div>
        <div class="tile"><b>{{ s.passages }}</b><span>👣 passage{{ s.passages > 1 ? 's' : '' }}</span></div>
        <div class="tile"><b [class.sm]="s.lastAt && isToday(s.lastAt)">{{ s.lastAt ? date(s.lastAt) : '–' }}</b><span>🕒 dernière fois</span></div>
      </div>
      <!-- Paliers rose / doré de la rue. -->
      <app-palier-bar [doneM]="s.bestM" [lengthM]="s.lengthM" [status]="s.status" [paliers]="paliers(s)" [beforeM]="gainFrom(s)" />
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
    .trim { width: 34px; height: 34px; margin-top: -4px; border: 0; border-radius: 50%; background: #ECEFF1; color: #C62828; display: grid; place-items: center; flex: none; }
    /* Zone de tap portée à 44 px sans changer le rond visible. */
    .trim { position: relative; }
    .trim::after { content: ""; position: absolute; inset: -5px; border-radius: 50%; }
    .removed { margin-top: 8px; font-size: 12px; color: #78909c; }
    /* 21/12/2026 : ✕ un peu plus grand, zone de tap de 44 × 44 px (invisible, débordante). */
    .close { border: 0; background: none; font-size: 21px; line-height: 1; color: #607d8b; width: 44px; height: 44px; margin: -10px -12px -10px -6px; padding: 0; display: grid; place-items: center; flex: none; }
    .district { margin-top: 2px; font-size: 11px; color: #78909c; }
    .tiles { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 10px; }
    .tile { border-radius: 12px; padding: 7px 4px 5px; text-align: center; background: #eef1f3; color: #455a64; }
    .tile b { display: block; font-size: 20px; line-height: 1.15; }
    .tile span { font-size: 11px; }
    .tile b.sm { font-size: 15px; line-height: 1.55; }
    .tile em { display: block; font-style: normal; font-size: 10.5px; font-weight: 700; margin-top: 1px; }
    .live { font-size: 10.5px; font-weight: 700; color: #1E88E5; letter-spacing: .04em; display: inline-flex; align-items: center; gap: 4px; }
    .live i { width: 7px; height: 7px; border-radius: 50%; background: #1E88E5; box-shadow: 0 0 0 3px #1E88E533; }
    .gold .main { background: #FFF4CC; color: #6b4e00; }
    .pink .main { background: #FDE3EE; color: #8e2f55; }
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
  /** La rue où l'on marche en ce moment (marche en cours) : « EN DIRECT ». */
  readonly live = input(false);
  readonly remove = output<void>();

  protected pct(r: number): string {
    return `${Math.round(Math.min(1, r) * 100)} %`;
  }
  /** Couleur de la première tuile : celle de la rue. */
  protected tone(s: StreetSelection): string {
    return s.status ?? 'none';
  }
  protected paliers(s: StreetSelection): Paliers {
    return streetPaliers(s.lengthM);
  }
  /** Marche du jour plus haute que les autres : sa part est hachurée sur la barre. */
  protected gainFrom(s: StreetSelection): number | null {
    return s.today && s.today.walkM >= s.bestM && s.today.walkM > s.today.beforeM ? s.today.beforeM : null;
  }
  protected isToday(t: number): boolean {
    return new Date(t).toDateString() === new Date().toDateString();
  }
  protected date(t: number): string {
    if (this.isToday(t)) return "aujourd'hui";
    const d = new Date(t);
    const year = d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {};
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...year });
  }
}
