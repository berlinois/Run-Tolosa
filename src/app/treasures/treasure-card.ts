import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TreasureStore, type TreasureView } from './treasure.store';
import { GRAZE_M } from './treasures';

/**
 * Fiche d'un trésor (maquettes A3, A4, A5) : trouvé → nom, vignette, description, liens ;
 * pas encore trouvé → « Trésor mystère » (famille, quartier, indices), sans le nom.
 * `floating` : carte en bas de la carte ; sinon feuille plein bas d'écran (album, récap).
 */
@Component({
  selector: 'app-treasure-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let t = treasure();
    @if (!floating()) { <div class="backdrop" (click)="closed.emit()"></div> }
    <div class="card" [class.floating]="floating()" role="dialog" aria-label="Trésor">
      @if (t.state.found) {
        <div class="head">
          <strong>{{ t.n }}</strong>
          <button type="button" class="close" (click)="closed.emit()" aria-label="Fermer">✕</button>
        </div>
        <div class="badges">
          <span class="badge">{{ fam()?.icon }} {{ fam()?.name }}</span>
          @if (t.mh) { <span class="badge mh">Monument historique</span> }
          @if (t.erased) { <span class="badge erased">effacée</span> }
        </div>
        <div class="body">
          @if (t.t) {
            <img class="thumb" [class.gray]="t.erased" [src]="t.t" alt="" loading="lazy" />
          }
          <div class="info">
            @if (t.a) { <div>{{ t.a }}</div> }
            @if (t.q) { <div class="muted">{{ t.q }}</div> }
            <div class="when">✨ Trouvé le <b>{{ day(t.state.found.at) }}</b></div>
            @if (t.state.found.walkId) { <div class="muted">en marchant, à {{ hour(t.state.found.at) }}</div> }
          </div>
        </div>
        @if (series(); as s) { <div class="chips"><span class="chip">Série {{ s.name }} · {{ s.found }} / {{ s.total }}</span></div> }
        <button type="button" class="heart" [class.on]="t.state.liked" (click)="store.toggleLike(t.id)" [attr.aria-pressed]="!!t.state.liked">
          {{ t.state.liked ? '❤️ Coup de cœur · tap pour retirer' : "♡ J'ai aimé" }}
        </button>
        @if (t.d) { <p class="desc">{{ t.d }}</p> }
        @if (t.h) {
          <a class="btn dark" [href]="t.h">Voir sur Street Art Cities ↗</a>
          <div class="src">Source : Street Art Cities</div>
        } @else if (t.w) {
          <a class="btn light" [href]="t.w">Lire sur Wikipédia ↗</a>
          <div class="src">Source : Wikipédia</div>
        }
        <!-- Recherche web « Toulouse + nom » : utile quand il n'y a pas de description. -->
        <a class="btn web" [href]="webSearch(t.n)">🔎 Rechercher « Toulouse {{ t.n }} » sur le web ↗</a>
      } @else {
        <div class="head">
          <strong>{{ t.state.pending ? 'Trésor frôlé' : reveal() ? 'Trésor tout près' : 'Trésor mystère' }}</strong>
          <button type="button" class="close" (click)="closed.emit()" aria-label="Fermer">✕</button>
        </div>
        <div class="body mystery">
          @if (t.state.pending || reveal()) {
            <!-- Frôlé, ou tout près pendant une marche : on le montre, pour pouvoir le trouver et dire si on l'a vu. -->
            @if (t.t) { <img class="thumb small" [src]="t.t" alt="" /> } @else { <div class="sil shown">{{ fam()?.icon }}</div> }
            <div class="info">
              <b>{{ t.n }}</b>
              <div class="muted">{{ fam()?.name }}{{ t.q ? ' · ' + t.q : '' }}</div>
            </div>
          } @else {
            <div class="sil" aria-hidden="true"><span>{{ fam()?.icon }}</span></div>
            <div class="info">
              <b>{{ fam()?.name }}</b>
              @if (t.q) { <div class="muted">Quartier {{ t.q }}</div> }
            </div>
          }
        </div>
        <div class="chips">
          @if (t.state.graze; as g) { <span class="chip">🔥 Frôlé à {{ g.distM }} m le {{ day(g.at) }}</span> }
          @if (distance() !== null) { <span class="chip">📍 à {{ km(distance()!) }} d'ici</span> }
        </div>
        @if (t.state.pending) {
          <!-- Frôlé : de quoi savoir ce que c'est (description, liens, recherche web). -->
          @if (t.d) { <p class="desc">{{ t.d }}</p> }
          @if (t.h) {
            <a class="btn dark" [href]="t.h">Voir sur Street Art Cities ↗</a>
          } @else if (t.w) {
            <a class="btn light" [href]="t.w">Lire sur Wikipédia ↗</a>
          }
          <a class="btn web" [href]="webSearch(t.n)">🔎 Rechercher « Toulouse {{ t.n }} » sur le web ↗</a>
          <div class="ask">Tu l'as vu en passant ?</div>
          <div class="yn">
            <button type="button" class="yes" (click)="seen.emit(true)">✓ Je l'ai vu</button>
            <button type="button" class="no" (click)="seen.emit(false)">✗ Pas vu</button>
          </div>
        } @else {
          <div class="hint">Passe à moins de {{ grazeM }} m, puis dis si tu l'as vu.</div>
        }
      }
    </div>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; z-index: 44; background: #0007; }
    .card {
      position: fixed; z-index: 45; left: 0; right: 0; bottom: 0; max-height: 86dvh; overflow-y: auto;
      padding: 16px 16px calc(env(safe-area-inset-bottom) + 18px); border-radius: 22px 22px 0 0;
      background: #fff; color: #263238; box-shadow: 0 -6px 24px #0004;
    }
    .card.floating {
      position: absolute; z-index: 8; left: 12px; right: 84px; max-height: 62dvh;
      bottom: calc(env(safe-area-inset-bottom) + 92px); padding: 12px 14px; border-radius: 14px; box-shadow: 0 4px 14px #0003;
    }
    .head { display: flex; align-items: flex-start; gap: 8px; font-size: 16px; }
    .head strong { flex: 1; }
    /* 21/12/2026 : ✕ un peu plus grand, zone de tap de 44 × 44 px (invisible, débordante). */
    .close { border: 0; background: none; font-size: 21px; line-height: 1; color: #607d8b; width: 44px; height: 44px; margin: -10px -12px -10px -6px; padding: 0; display: grid; place-items: center; flex: none; }
    .badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 10px; background: #f3eef0; color: #6E2333; }
    .badge.mh { background: #B8860B; color: #fff; }
    .badge.erased { background: #263238; color: #fff; }
    .body { display: flex; gap: 12px; margin-top: 10px; font-size: 13px; line-height: 1.4; }
    .thumb { width: 96px; height: 96px; flex: none; border-radius: 12px; object-fit: cover; background: #eceff1; }
    .thumb.gray { filter: grayscale(1) opacity(.65); }
    .when { margin-top: 6px; }
    .muted { color: #78909c; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .chip { font-size: 12px; padding: 3px 9px; border-radius: 12px; background: #f3eef0; color: #6E2333; font-weight: 600; }
    .heart { display: block; width: 100%; border: 0; border-radius: 20px; padding: 9px 0; margin-top: 10px; font-weight: 700; font-size: 14px; background: #fff; color: #C2185B; box-shadow: inset 0 0 0 2px #F8BBD0; }
    .heart.on { background: #FCE4EC; box-shadow: none; }
    .desc { font-size: 13px; line-height: 1.45; margin: 8px 0 0; color: #37474f; }
    .btn { display: block; text-align: center; text-decoration: none; border-radius: 20px; padding: 9px 0; font-weight: 700; font-size: 14px; margin-top: 10px; }
    .btn.dark { background: #263238; color: #fff; }
    .btn.light { background: #eceff1; color: #263238; }
    .btn.web { background: #fff; color: #1565C0; box-shadow: inset 0 0 0 2px #BBDEFB; font-size: 13px; padding: 8px 10px; }
    .src { text-align: center; margin-top: 6px; font-size: 12px; color: #78909c; }
    .mystery { align-items: center; }
    .sil { width: 56px; height: 56px; flex: none; border-radius: 14px; background: #eceff1; display: grid; place-items: center; font-size: 32px; }
    .sil span { filter: grayscale(1) brightness(0); opacity: .35; }
    .thumb.small { width: 64px; height: 64px; }
    .hint { margin-top: 8px; font-size: 12px; color: #78909c; }
    .ask { margin-top: 10px; font-weight: 700; font-size: 14px; }
    .yn { display: flex; gap: 8px; margin-top: 8px; }
    .yn button { flex: 1; border: 0; border-radius: 20px; padding: 10px 0; font-weight: 700; font-size: 14px; }
    .yes { background: #F2B705; color: #3e2c00; }
    .no { background: #eceff1; color: #455a64; }
  `,
})
export class TreasureCard {
  readonly treasure = input.required<TreasureView>();
  /** Carte posée sur la carte (au-dessus du bouton Démarrer), sinon feuille en bas d'écran. */
  readonly floating = input(false);
  /** Ma position, pour la distance « à 650 m d'ici ». */
  readonly here = input<{ lat: number; lng: number } | null>(null);
  /** Pendant une marche, à moins de 80 m : le nom est révélé pour aider à le trouver. */
  readonly reveal = input(false);
  readonly closed = output<void>();
  readonly seen = output<boolean>();

  protected readonly store = inject(TreasureStore);
  protected readonly grazeM = GRAZE_M;
  protected readonly fam = computed(() => this.store.familyById().get(this.treasure().f));
  protected readonly series = computed(() => {
    const t = this.treasure();
    if (!t.s) return null;
    const same = this.store.all().filter((x) => x.f === t.f && x.s === t.s);
    return { name: t.s, total: same.length, found: same.filter((x) => x.state.found).length };
  });
  protected readonly distance = computed(() => {
    const h = this.here();
    if (!h) return null;
    const t = this.treasure();
    const x = (((t.lng - h.lng) * Math.PI) / 180) * Math.cos(((t.lat + h.lat) * Math.PI) / 360);
    const y = ((t.lat - h.lat) * Math.PI) / 180;
    return Math.hypot(x, y) * 6_371_000;
  });

  /** Recherche Google « Toulouse + nom », ouverte dans le navigateur du téléphone. */
  protected webSearch(name: string): string {
    return `https://www.google.com/search?q=${encodeURIComponent(`Toulouse ${name}`)}`;
  }
  protected day(t: number): string {
    return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  protected hour(t: number): string {
    const d = new Date(t);
    return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
  }
  protected km(m: number): string {
    return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 10) * 10} m`;
  }
}
