import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { onBack } from '../core/back.service';
import { TrackingStore } from '../tracking/tracking.store';
import { TreasureStore, type TreasureView } from './treasure.store';
import { TreasureUiService } from './treasure-ui.service';
import { APPROACH_NEAR_M, distM, RECENT_GRAZE_M, shortFamily } from './treasures';

/**
 * Trésors pendant une marche (maquettes B2, D1, D2, D3) et pop-up « Trésor trouvé » (B3) :
 *  - bandeau « Un trésor tout près » à moins de 80 m d'un trésor pas encore frôlé ;
 *  - icône 💎 brillante (hors carte) dès qu'un trésor est frôlé (< 50 m), avec un compteur ;
 *  - un tap : « Tu l'as vu ? » pour chacun ; « Plus tard » laisse la question pour la fin de marche.
 */
@Component({
  selector: 'app-treasure-live',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (walkId()) {
      @if (near(); as n) {
        @if (!asking()) {
          <div class="hint" role="status">
            <span class="s">✨</span>
            <div>{{ n.name }} · {{ round(n.d) }} m<small>{{ familyName(n.f) }} · suis le halo doré</small></div>
          </div>
        }
      }
      @if (recent().length; as count) {
        <button type="button" class="tfab" (click)="openAsk()" [attr.aria-label]="count + ' trésor(s) frôlé(s)'">
          💎<span class="n">{{ count }}</span><span class="sp a">✨</span><span class="sp b">✨</span>
        </button>
      }
    }

    @if (asking() && recent().length) {
      <div class="backdrop" (click)="asking.set(false)"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Trésors frôlés">
        <div class="grab"></div>
        @if (recent().length === 1 && !earlier().length) {
          @let t = recent()[0];
          <div class="h3">✨ TRÉSOR FRÔLÉ · {{ t.state.graze?.distM }} M</div>
          <button type="button" class="one" (click)="ui.sheet.set(t.id)">
            @if (t.t) { <img class="ic big" [src]="t.t" alt="" /> } @else { <div class="ic big">{{ icon(t.f) }}</div> }
            <div>
              <div class="name">{{ t.n }}</div>
              <div class="muted">{{ familyName(t.f) }}{{ t.a ? ' · ' + t.a : t.q ? ' · ' + t.q : '' }}</div>
              <span class="more">Voir la fiche ›</span>
            </div>
          </button>
          <div class="ask">Tu l'as vu ?</div>
          <div class="yn">
            <button type="button" class="yes" (click)="answer(t, true)">✓ Je l'ai vu</button>
            <button type="button" class="no" (click)="answer(t, false)">✗ Pas vu</button>
          </div>
          <button type="button" class="later" (click)="asking.set(false)">Plus tard · on te le redemande en fin de marche</button>
          <div class="note">« Pas vu » : il reste à trouver, tu pourras le chercher une autre fois.</div>
        } @else {
          <div class="h3">✨ {{ recent().length }} TRÉSOR{{ recent().length > 1 ? 'S' : '' }} FRÔLÉ{{ recent().length > 1 ? 'S' : '' }} · AUTOUR DE TOI</div>
          @for (t of recent(); track t.id) {
            <div class="row">
              @if (t.t) { <img class="ic" [src]="t.t" alt="" /> } @else { <div class="ic">{{ icon(t.f) }}</div> }
              <button type="button" class="mid" (click)="ui.sheet.set(t.id)">
                <b>{{ t.n }}</b><div class="muted">{{ short(t.f) }} · {{ t.state.graze?.distM }} m</div><span class="more">Voir la fiche ›</span>
              </button>
              <div class="seg">
                <button type="button" (click)="answer(t, true)">Vu</button>
                <button type="button" (click)="answer(t, false)">Pas vu</button>
              </div>
            </div>
          }
          @if (earlier().length) {
            <button type="button" class="earlier" (click)="showEarlier.set(!showEarlier())" [attr.aria-expanded]="showEarlier()">
              <span>Plus tôt dans la marche ({{ earlier().length }})</span><span class="chev" [class.open]="showEarlier()">›</span>
            </button>
            @if (showEarlier()) {
              @for (t of earlier(); track t.id) {
                <div class="row old">
                  @if (t.t) { <img class="ic" [src]="t.t" alt="" /> } @else { <div class="ic">{{ icon(t.f) }}</div> }
                  <button type="button" class="mid" (click)="ui.sheet.set(t.id)">
                    <b>{{ t.n }}</b><div class="muted">{{ short(t.f) }} · {{ t.state.graze?.distM }} m</div><span class="more">Voir la fiche ›</span>
                  </button>
                  <div class="seg">
                    <button type="button" (click)="answer(t, true)">Vu</button>
                    <button type="button" (click)="answer(t, false)">Pas vu</button>
                  </div>
                </div>
              }
            }
          }
          <button type="button" class="btn light" (click)="asking.set(false)">Plus tard</button>
        }
      </div>
    }

    @if (ui.found(); as t) {
      <div class="backdrop top" (click)="ui.found.set(null)"></div>
      <div class="pop" role="dialog" aria-modal="true" aria-label="Trésor trouvé">
        <div class="hero">
          <div class="t">✨ TRÉSOR TROUVÉ ✨</div>
          @if (t.t) { <img class="photo" [src]="t.t" alt="" /> } @else { <div class="photo emo">{{ icon(t.f) }}</div> }
          <div class="big">{{ t.n }}</div>
          <div class="sub">{{ t.a ?? '' }}{{ t.a && t.q ? ' · ' : '' }}{{ t.q ?? '' }}</div>
        </div>
        <div class="body">
          @let p = progress(t);
          <div class="line"><b>{{ icon(t.f) }} {{ familyName(t.f) }}</b><span>{{ p.found }} / {{ p.total }}</span></div>
          <div class="bar"><i [style.width.%]="pct(p.found, p.total)"></i></div>
          @if (p.series; as s) {
            <div class="line"><b>Série {{ s.name }}</b><span>{{ s.found }} / {{ s.total }}</span></div>
            <div class="bar"><i [style.width.%]="pct(s.found, s.total)"></i></div>
          }
          @let liked = !!store.byId().get(t.id)?.state?.liked;
          <button type="button" class="heart" [class.on]="liked" (click)="store.toggleLike(t.id)" [attr.aria-pressed]="liked">
            {{ liked ? '❤️ Coup de cœur' : "♡ J'ai aimé" }}
          </button>
          <div class="yn">
            <button type="button" class="no" (click)="openSheet(t)">Voir la fiche</button>
            <button type="button" class="yes" (click)="ui.found.set(null)">{{ walkId() ? '▶ Continuer la marche' : 'Super !' }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .hint {
      position: absolute; z-index: 6; left: 12px; right: 84px; bottom: calc(env(safe-area-inset-bottom) + 140px);
      display: flex; align-items: center; gap: 10px; padding: 9px 14px; border-radius: 16px;
      background: linear-gradient(135deg, #FFF1C2, #FFD66B); color: #4a3300; font-weight: 600; font-size: 14px; box-shadow: 0 3px 10px #0003;
    }
    .hint .s { font-size: 22px; }
    .hint small { display: block; font-weight: 400; font-size: 12px; }
    .tfab {
      position: absolute; z-index: 7; right: 12px; bottom: calc(env(safe-area-inset-bottom) + 156px);
      width: 56px; height: 56px; border: 0; border-radius: 50%; font-size: 28px; display: grid; place-items: center;
      background: radial-gradient(circle at 35% 30%, #FFF6D0, #FFD66B 45%, #E0A800);
      box-shadow: 0 0 0 3px #fff, 0 0 16px 6px #F2B705aa, 0 3px 8px #0005; animation: shine 1.6s ease-in-out infinite;
    }
    @keyframes shine { 50% { box-shadow: 0 0 0 3px #fff, 0 0 26px 10px #F2B705cc, 0 3px 8px #0005; } }
    .tfab .n { position: absolute; right: -4px; top: -4px; min-width: 22px; height: 22px; border-radius: 11px; background: #D81B60; color: #fff; font-size: 13px; font-weight: 700; line-height: 22px; box-shadow: 0 0 0 2px #fff; }
    .tfab .sp { position: absolute; font-size: 14px; } .tfab .a { left: -6px; top: -2px; } .tfab .b { right: -8px; bottom: 2px; font-size: 11px; }
    .backdrop { position: fixed; inset: 0; z-index: 30; background: #1b0a10a6; }
    .backdrop.top { z-index: 50; }
    .sheet {
      position: fixed; z-index: 31; left: 0; right: 0; bottom: 0; max-height: 80dvh; overflow-y: auto; background: #fff; color: #263238;
      border-radius: 22px 22px 0 0; padding: 10px 16px calc(env(safe-area-inset-bottom) + 18px); box-shadow: 0 -6px 24px #0004;
    }
    .grab { width: 40px; height: 5px; border-radius: 3px; background: #cfd8dc; margin: 0 auto 10px; }
    .h3 { font-size: 12px; letter-spacing: .12em; font-weight: 700; color: #7a5600; }
    .one { display: flex; gap: 12px; align-items: center; margin-top: 10px; width: 100%; border: 0; background: none; padding: 0; text-align: left; color: inherit; font-family: inherit; }
    .more { display: inline-block; margin-top: 3px; color: #1565C0; font-size: 12.5px; font-weight: 700; }
    .name { font-size: 19px; font-weight: 800; }
    .muted { color: #78909c; font-size: 12px; }
    .ic { width: 50px; height: 50px; flex: none; border-radius: 12px; display: grid; place-items: center; font-size: 26px; background: #f7f3f4; object-fit: cover; }
    .ic.big { width: 72px; height: 72px; font-size: 40px; }
    .ask { margin-top: 12px; font-size: 15px; font-weight: 700; }
    .yn { display: flex; gap: 8px; margin-top: 10px; }
    .yn button { flex: 1; border: 0; border-radius: 20px; padding: 11px 0; font-weight: 700; font-size: 14px; }
    .yes { background: #F2B705; color: #3e2c00; } .no { background: #eceff1; color: #455a64; }
    .later { display: block; width: 100%; border: 0; background: none; margin-top: 10px; font-size: 13px; color: #78909c; }
    .note { margin-top: 6px; font-size: 12px; color: #78909c; }
    .row { display: flex; gap: 10px; align-items: center; padding: 9px 0; border-bottom: 1px solid #eceff1; }
    .mid { flex: 1; min-width: 0; font-size: 14px; border: 0; background: none; padding: 0; text-align: left; color: inherit; font-family: inherit; }
    .seg { display: flex; gap: 4px; }
    .seg button { border: 0; font-size: 12.5px; font-weight: 700; padding: 7px 10px; border-radius: 16px; background: #eceff1; color: #546e7a; }
    .earlier { display: flex; justify-content: space-between; align-items: center; width: 100%; border: 0; background: none; padding: 12px 2px 4px; font-size: 13px; font-weight: 700; color: #546e7a; }
    .chev { display: inline-block; font-size: 18px; transition: transform .2s; }
    .chev.open { transform: rotate(90deg); }
    .row.old { opacity: .85; }
    .btn { display: block; width: 100%; border: 0; border-radius: 20px; padding: 10px 0; font-weight: 700; font-size: 14px; margin-top: 12px; }
    .light { background: #eceff1; color: #263238; }
    .pop {
      position: fixed; z-index: 51; left: 22px; right: 22px; top: 50%; transform: translateY(-50%); max-width: 420px; margin: 0 auto;
      background: #fff; color: #263238; border-radius: 22px; overflow: hidden; box-shadow: 0 10px 30px #0006; animation: pop .35s cubic-bezier(.2,.9,.3,1.2) both;
    }
    @keyframes pop { from { opacity: 0; transform: translateY(-46%) scale(.94); } }
    .hero { padding: 16px; text-align: center; color: #fff; background: radial-gradient(circle at 50% 25%, #FFD66B, #B8860B 55%, #6b4a00); }
    .hero .t { font-size: 12px; letter-spacing: .18em; }
    .photo { display: block; width: 100%; height: 150px; object-fit: cover; border-radius: 12px; margin-top: 10px; background: #fff3; }
    .photo.emo { display: grid; place-items: center; font-size: 64px; }
    .big { font-size: 22px; font-weight: 800; margin-top: 8px; }
    .sub { font-size: 13px; opacity: .95; }
    .body { padding: 12px 16px 16px; }
    .line { display: flex; justify-content: space-between; font-size: 13px; margin-top: 8px; }
    .bar { height: 7px; border-radius: 4px; background: #eceff1; overflow: hidden; margin-top: 4px; }
    .bar i { display: block; height: 100%; background: #F2B705; }
    .heart { display: block; width: 100%; border: 0; border-radius: 20px; padding: 10px 0; margin-top: 12px; font-weight: 700; font-size: 14px; background: #fff; color: #C2185B; box-shadow: inset 0 0 0 2px #F8BBD0; }
    .heart.on { background: #FCE4EC; box-shadow: none; }
  `,
})
export class TreasureLive {
  /** Retour : pop-up « Trésor trouvé », puis la liste des frôlés. */
  private readonly backFound = onBack(90, () => (this.ui.found() ? (this.ui.found.set(null), true) : false));
  // Une fiche ouverte par-dessus (ui.sheet) se ferme d'abord.
  private readonly backAsk = onBack(85, () => (this.asking() && !this.ui.sheet() ? (this.asking.set(false), true) : false));

  private readonly tracking = inject(TrackingStore);
  protected readonly store = inject(TreasureStore);
  protected readonly ui = inject(TreasureUiService);
  protected readonly asking = signal(false);
  /** Ligne « Plus tôt dans la marche » dépliée ; repliée à chaque ouverture. */
  protected readonly showEarlier = signal(false);

  private readonly fabSync = effect(() => this.ui.fabShown.set(this.recent().length > 0));

  protected readonly walkId = computed(() => (this.tracking.status().recording ? this.tracking.status().walk?.id ?? null : null));
  /** Frôlés pendant la marche en cours, sans réponse. */
  protected readonly pendingNow = computed(() => {
    const id = this.walkId();
    return id ? this.store.pending().filter((t) => t.state.graze?.walkId === id) : [];
  });
  /** Frôlés encore à moins de RECENT_GRAZE_M de ma position : ce que montre le 💎, le plus récent en haut. */
  protected readonly recent = computed(() => this.split().recent);
  /** Les autres frôlés de la marche, sans réponse : ligne repliée « Plus tôt dans la marche ». */
  protected readonly earlier = computed(() => this.split().earlier);
  private readonly split = computed(() => {
    const last = this.tracking.liveTrack().at(-1);
    const all = [...this.pendingNow()].sort((a, b) => (b.state.graze?.at ?? 0) - (a.state.graze?.at ?? 0));
    const isNear = (t: TreasureView) => !!last && distM({ lat: last.lat, lng: last.lon }, t) <= RECENT_GRAZE_M;
    return { recent: all.filter(isNear), earlier: all.filter((t) => !isNear(t)) };
  });
  /** Trésor à moins de 80 m, ni trouvé ni déjà frôlé pendant cette marche. */
  protected readonly near = computed(() => {
    const id = this.walkId();
    const last = this.tracking.liveTrack().at(-1);
    if (!id || !last) return null;
    const views = this.store.byId();
    const hit = this.store.around(last.lat, last.lon, APPROACH_NEAR_M).find(({ t }) => {
      const v = views.get(t.id);
      return v && !v.state.found && v.state.graze?.walkId !== id;
    });
    return hit ? { d: hit.d, f: hit.t.f, name: hit.t.n } : null;
  });

  protected icon(f: string): string {
    return this.store.familyById().get(f)?.icon ?? '💎';
  }
  protected familyName(f: string): string {
    return this.store.familyById().get(f)?.name ?? '';
  }
  protected short(f: string): string {
    return shortFamily(this.familyName(f));
  }
  protected round(d: number): number {
    return Math.max(10, Math.round(d / 10) * 10);
  }
  protected pct(n: number, total: number): number {
    return total > 0 ? Math.max(n > 0 ? 1.5 : 0, (n / total) * 100) : 0;
  }
  protected progress(t: TreasureView) {
    const fam = this.store.all().filter((x) => x.f === t.f && !x.erased);
    const series = t.s ? fam.filter((x) => x.s === t.s) : null;
    return {
      found: fam.filter((x) => x.state.found).length, total: fam.length,
      series: series ? { name: t.s!, found: series.filter((x) => x.state.found).length, total: series.length } : null,
    };
  }

  protected openAsk(): void {
    this.showEarlier.set(false);
    this.asking.set(true);
  }

  protected async answer(t: TreasureView, seen: boolean): Promise<void> {
    await this.store.answer(t, seen);
    if (this.recent().length === 0) this.asking.set(false);
    if (seen) this.ui.found.set(this.store.byId().get(t.id) ?? null);
  }

  protected openSheet(t: TreasureView): void {
    this.ui.found.set(null);
    this.ui.sheet.set(t.id);
  }
}
