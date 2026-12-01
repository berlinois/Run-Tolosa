import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TreasureStore, type TreasureView } from './treasure.store';
import { shortFamily } from './treasures';

/**
 * Fin de marche (maquette D4) : avant le récap, « vu / pas vu » pour chaque trésor
 * frôlé pendant la marche et resté sans réponse.
 */
@Component({
  selector: 'app-treasure-ask',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="backdrop"></div>
    <div class="pop" role="dialog" aria-modal="true" aria-labelledby="ask-title">
      <div class="hero">
        <div class="t">MARCHE TERMINÉE</div>
        <div class="big" id="ask-title">Avant ton récap…</div>
        <div class="sub">Tu as frôlé {{ list().length }} trésor{{ list().length > 1 ? 's' : '' }} sans répondre</div>
      </div>
      <div class="body">
        @for (t of list(); track t.id) {
          <div class="row">
            @if (t.t) { <img class="ic" [src]="t.t" alt="" /> } @else { <div class="ic">{{ icon(t.f) }}</div> }
            <div class="mid"><b>{{ t.n }}</b><div class="muted">{{ short(t.f) }} · {{ t.state.graze?.distM }} m</div></div>
            <div class="seg">
              <button type="button" (click)="store.answer(t, true)">Vu</button>
              <button type="button" (click)="store.answer(t, false)">Pas vu</button>
            </div>
          </div>
        }
        <div class="note">Sans réponse, ils restent « frôlés » : tu pourras répondre depuis l'album 💎.</div>
        <button type="button" class="go" (click)="done.emit()">Voir mon récap →</button>
      </div>
    </div>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; z-index: 30; background: #1b0a10a6; }
    .pop {
      position: fixed; z-index: 31; left: 16px; right: 16px; top: 50%; transform: translateY(-50%); max-width: 440px; margin: 0 auto;
      max-height: calc(100dvh - 40px); overflow-y: auto; background: #fff; color: #263238; border-radius: 22px; box-shadow: 0 10px 30px #0006;
    }
    .hero { padding: 14px 16px; text-align: center; color: #fff; background: radial-gradient(circle at 50% 25%, #FFD66B, #B8860B 55%, #6b4a00); border-radius: 22px 22px 0 0; }
    .t { font-size: 12px; letter-spacing: .18em; }
    .big { font-size: 22px; font-weight: 800; margin-top: 4px; }
    .sub { font-size: 13px; }
    .body { padding: 6px 16px 16px; }
    .row { display: flex; gap: 10px; align-items: center; padding: 9px 0; border-bottom: 1px solid #eceff1; }
    .ic { width: 50px; height: 50px; flex: none; border-radius: 12px; display: grid; place-items: center; font-size: 26px; background: #f7f3f4; object-fit: cover; }
    .mid { flex: 1; min-width: 0; font-size: 14px; }
    .muted { color: #78909c; font-size: 12px; }
    .seg { display: flex; gap: 4px; }
    .seg button { border: 0; font-size: 12.5px; font-weight: 700; padding: 7px 10px; border-radius: 16px; background: #eceff1; color: #546e7a; }
    .note { margin-top: 8px; font-size: 12px; color: #78909c; }
    .go { display: block; width: 100%; border: 0; border-radius: 20px; padding: 11px 0; margin-top: 12px; font-weight: 700; font-size: 14px; background: #F2B705; color: #3e2c00; }
  `,
})
export class TreasureAsk {
  readonly walkId = input.required<string>();
  readonly done = output<void>();
  protected readonly store = inject(TreasureStore);
  /** Frôlés pendant cette marche ; ceux auxquels on vient de répondre disparaissent de la liste. */
  protected readonly list = computed<TreasureView[]>(() => this.store.pending().filter((t) => t.state.graze?.walkId === this.walkId()));

  protected icon(f: string): string {
    return this.store.familyById().get(f)?.icon ?? '💎';
  }
  protected short(f: string): string {
    return shortFamily(this.store.familyById().get(f)?.name ?? '');
  }
}
