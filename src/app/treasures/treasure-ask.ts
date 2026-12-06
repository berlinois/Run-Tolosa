import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { onBack } from '../core/back.service';
import { TreasureStore, type TreasureView } from './treasure.store';
import { nearPhrase, shortFamily } from './treasures';

/**
 * Fin de marche (maquettes D4, F1 à F3) : avant le récap, « vu / pas vu » pour chaque trésor
 * frôlé pendant la marche et resté sans réponse.
 * « 📍 Où est-il ? » : la feuille descend en bas de l'écran et la carte se centre sur le trésor,
 * avec la trace de la marche ; on reste dans cette étape (rien n'est validé sans « Vu / Pas vu »).
 */
@Component({
  selector: 'app-treasure-ask',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!compact()) { <div class="backdrop"></div> }
    <div class="pop" [class.compact]="compact()" role="dialog" aria-modal="true" aria-labelledby="ask-title">
      @if (compact()) {
        <div class="bar">
          <span id="ask-title">AVANT TON RÉCAP · {{ list().length }} FRÔLÉ{{ list().length > 1 ? 'S' : '' }}</span>
          <span class="acts">
            <button type="button" class="grow" (click)="expand()">⌃ Agrandir</button>
            <button type="button" class="skip-c" (click)="finish()">Passer</button>
          </span>
        </div>
      } @else {
        <div class="hero">
          <button type="button" class="later" (click)="finish()">Plus tard</button>
          <div class="t">MARCHE TERMINÉE</div>
          <div class="big" id="ask-title">Avant ton récap…</div>
          <div class="sub">Tu as frôlé {{ list().length }} trésor{{ list().length > 1 ? 's' : '' }} sans répondre</div>
        </div>
      }
      <div class="body">
        @for (t of list(); track t.id) {
          <div class="row" [class.sel]="selected() === t.id">
            @if (t.t) { <img class="ic" [src]="t.t" alt="" /> } @else { <div class="ic">{{ icon(t.f) }}</div> }
            <button type="button" class="mid" (click)="show(t)">
              <b>{{ t.n }}</b>
              <span class="muted">{{ short(t.f) }} · {{ t.state.graze?.distM }} m</span>
              @if (selected() === t.id) {
                <span class="muted">{{ where(t) }}</span>
              } @else {
                <span class="loc">📍 Où est-il ?</span>
              }
            </button>
            <div class="seg">
              <button type="button" class="yes" (click)="store.answer(t, true)">✓ Vu</button>
              <button type="button" class="no" (click)="store.answer(t, false)">✕ Pas vu</button>
            </div>
          </div>
        }
        @if (!compact()) {
          <div class="note">Un tap sur un trésor le montre sur la carte, sans quitter cette étape. Sans réponse, il reste « frôlé » : tu pourras répondre depuis l'album 💎.</div>
        }
      </div>
      @if (!compact()) {
        <div class="foot"><button type="button" class="go" (click)="finish()">Voir mon récap →</button></div>
      }
    </div>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; z-index: 30; background: #1b0a10a6; }
    .pop {
      position: fixed; z-index: 31; left: 16px; right: 16px; top: 50%; transform: translateY(-50%); max-width: 440px; margin: 0 auto;
      max-height: calc(100dvh - 40px); overflow-y: auto; background: #fff; color: #263238; border-radius: 22px; box-shadow: 0 10px 30px #0006;
    }
    .pop.compact {
      left: 0; right: 0; top: auto; bottom: 0; transform: none; max-width: none; max-height: 46dvh;
      border-radius: 22px 22px 0 0; padding-bottom: env(safe-area-inset-bottom); box-shadow: 0 -6px 24px #0004;
    }
    .bar { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px 4px; font-size: 12px; font-weight: 700; letter-spacing: .08em; color: #7a5600; }
    .grow { border: 0; background: none; color: #1565C0; font-weight: 700; font-size: 12.5px; letter-spacing: 0; }
    .hero { position: relative; padding: 14px 16px; text-align: center; color: #fff; background: radial-gradient(circle at 50% 25%, #FFD66B, #B8860B 55%, #6b4a00); border-radius: 22px 22px 0 0; }
    .later {
      position: absolute; top: 8px; right: 8px; border: 0; border-radius: 14px; padding: 6px 11px;
      background: #ffffff33; color: #fff; font-weight: 700; font-size: 12.5px;
    }
    .acts { display: flex; gap: 6px; align-items: center; }
    .skip-c { border: 0; border-radius: 12px; padding: 5px 10px; background: #eceff1; color: #546e7a; font-weight: 700; font-size: 12.5px; letter-spacing: 0; }
    .t { font-size: 12px; letter-spacing: .18em; }
    .big { font-size: 22px; font-weight: 800; margin-top: 4px; }
    .sub { font-size: 13px; }
    .body { padding: 6px 16px 4px; }
    .row { display: flex; gap: 10px; align-items: center; padding: 8px 6px; border-bottom: 1px solid #eceff1; border-radius: 12px; }
    .row.sel { background: #FFF6D6; box-shadow: inset 0 0 0 2px #F2B705; }
    .ic { width: 50px; height: 50px; flex: none; border-radius: 12px; display: grid; place-items: center; font-size: 26px; background: #f7f3f4; object-fit: cover; }
    .mid { flex: 1; min-width: 0; font-size: 14px; display: flex; flex-direction: column; border: 0; background: none; padding: 0; text-align: left; color: inherit; font-family: inherit; }
    .muted { color: #78909c; font-size: 12px; }
    .loc { color: #1565C0; font-size: 12px; font-weight: 700; }
    /* Boutons assez grands pour le pouce (≥ 44 px de haut), l'un sous l'autre. */
    .seg { display: flex; flex-direction: column; gap: 6px; flex: none; }
    .seg button { border: 0; min-width: 96px; min-height: 44px; padding: 0 12px; border-radius: 14px; font-size: 15px; font-weight: 800; white-space: nowrap; }
    .seg .yes { background: #E8F5E9; color: #2E7D32; box-shadow: inset 0 0 0 1.5px #A5D6A7; }
    .seg .no { background: #eceff1; color: #546e7a; }
    .note { margin-top: 8px; font-size: 12px; color: #78909c; }
    /* Toujours visible, même quand la liste défile. */
    .foot { position: sticky; bottom: 0; padding: 8px 16px 14px; background: #fff; box-shadow: 0 -6px 10px -6px #0002; }
    .go { display: block; width: 100%; border: 0; border-radius: 20px; padding: 11px 0; font-weight: 700; font-size: 14px; background: #F2B705; color: #3e2c00; }
  `,
})
export class TreasureAsk {
  /** Retour : on passe la question (les trésors restent « frôlés ») et on va au récap. */
  private readonly backAsk = onBack(41, () => {
    this.finish();
    return true;
  });

  readonly walkId = input.required<string>();
  /** « près de la rue … » pour un trésor (calculé par la carte, qui a les rues). */
  readonly nearStreet = input<(t: TreasureView) => string | null>(() => null);
  readonly done = output<void>();
  /** Trésor à montrer sur la carte (null : plus rien à montrer). */
  readonly locate = output<TreasureView | null>();
  protected readonly store = inject(TreasureStore);
  protected readonly compact = signal(false);
  protected readonly selected = signal<string | null>(null);
  /** Frôlés pendant cette marche ; ceux auxquels on vient de répondre disparaissent de la liste. */
  protected readonly list = computed<TreasureView[]>(() => this.store.pending().filter((t) => t.state.graze?.walkId === this.walkId()));

  constructor() {
    // Le trésor montré vient d'être répondu : on passe au suivant, ou on remonte la liste.
    effect(() => {
      const id = this.selected();
      const list = this.list();
      if (!id || list.some((t) => t.id === id)) return;
      if (list.length) this.show(list[0]);
      else this.expand();
    });
  }

  protected show(t: TreasureView): void {
    this.compact.set(true);
    this.selected.set(t.id);
    this.locate.emit(t);
  }
  protected expand(): void {
    this.compact.set(false);
    this.selected.set(null);
    this.locate.emit(null);
  }
  protected finish(): void {
    this.locate.emit(null);
    this.done.emit();
  }
  protected where(t: TreasureView): string {
    const street = t.a ? null : this.nearStreet()(t);
    return [t.a ?? (street ? `près ${nearPhrase(street)}` : null), t.q].filter(Boolean).join(' · ');
  }
  protected icon(f: string): string {
    return this.store.familyById().get(f)?.icon ?? '💎';
  }
  protected short(f: string): string {
    return shortFamily(this.store.familyById().get(f)?.name ?? '');
  }
}
