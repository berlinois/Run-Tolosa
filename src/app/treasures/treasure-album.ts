import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { onBack } from '../core/back.service';
import { TreasureCard } from './treasure-card';
import { TreasureStore, type TreasureView } from './treasure.store';
import { TreasureUiService } from './treasure-ui.service';

/**
 * Album des trésors (maquettes C1 et C2) : les familles et leur progression, puis une
 * famille en grille (trouvés, effacés, silhouettes à trouver), avec ses sous-collections.
 * Aussi : la fiche d'un trésor ouverte d'ailleurs (récap, Mes marches, pop-up).
 */
@Component({
  selector: 'app-treasure-album',
  imports: [TreasureCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ui.albumOpen()) {
      <div class="page" role="dialog" aria-modal="true" aria-labelledby="album-title">
        @if (family(); as fam) {
          <header>
            <button type="button" class="back" (click)="ui.family.set(null)" aria-label="Retour">←</button>
            <h2 id="album-title">{{ fam.icon }} {{ fam.name }}</h2>
            <span class="count">{{ fam.found }} / {{ fam.total }}</span>
          </header>
          <div class="scroll">
            @if (subs().length) {
              <div class="subs">
                <button type="button" [class.on]="sub() === null" (click)="sub.set(null)">Toutes</button>
                @for (s of subs(); track s.name) {
                  <button type="button" [class.on]="sub() === s.name" (click)="sub.set(s.name)">{{ s.name }} {{ s.found }}/{{ s.total }}</button>
                }
              </div>
            }
            <div class="grid">
              @for (t of tiles(); track t.id) {
                <button type="button" class="tile" (click)="ui.sheet.set(t.id)">
                  @if (t.state.found) {
                    @if (t.t) {
                      <img class="im" [class.gray]="t.erased" [src]="t.t" alt="" loading="lazy" />
                    } @else {
                      <span class="im emo">{{ fam.icon }}</span>
                    }
                    @if (t.erased) { <span class="eff">effacée</span> }
                    <span class="cap"><b>{{ t.n }}</b><span class="muted">{{ t.q }}</span></span>
                  } @else {
                    <span class="im sil"><span>{{ fam.icon }}</span>@if (t.state.pending) { <i class="fr">🔥</i> }</span>
                    <span class="cap"><b>???</b><span class="muted">{{ t.q }}</span></span>
                  }
                </button>
              }
            </div>
          </div>
        } @else {
          <header>
            <button type="button" class="back" (click)="ui.albumOpen.set(false)" aria-label="Retour">←</button>
            <h2 id="album-title">💎 Trésors</h2>
            <span class="count">{{ store.foundCount() }} / {{ total() }}</span>
          </header>
          <div class="scroll">
            <div class="sum">
              <div><b>{{ store.foundCount() }}</b><span>trouvés</span></div>
              <div><b>❤️ {{ store.liked().length }}</b><span>coups de cœur</span></div>
              <div><b>{{ store.pending().length }}</b><span>frôlés à confirmer</span></div>
            </div>
            @if (store.unavailable()) { <p class="info">La liste des trésors n'a pas pu être chargée.</p> }
            @if (store.liked().length) {
              <div class="month love">❤️ MES COUPS DE CŒUR</div>
              <div class="likes">
                @for (t of store.liked(); track t.id) {
                  <button type="button" class="like" (click)="ui.sheet.set(t.id)">
                    @if (t.t) { <img class="lim" [class.gray]="t.erased" [src]="t.t" alt="" loading="lazy" /> } @else { <span class="lim">{{ icon(t.f) }}</span> }
                    <span class="hb">❤️</span>
                    <span class="cap"><b>{{ t.n }}</b><span class="muted">{{ t.q }}</span></span>
                  </button>
                }
              </div>
            }
            @if (store.pending().length) {
              <div class="month">🔥 FRÔLÉS, À CONFIRMER</div>
              @for (t of store.pending(); track t.id) {
                <button type="button" class="fam" (click)="ui.sheet.set(t.id)">
                  <span class="e sil"><span>{{ icon(t.f) }}</span></span>
                  <span class="m"><b>Trésor mystère</b><span class="n">{{ t.q }} · frôlé à {{ t.state.graze?.distM }} m le {{ day(t.state.graze!.at) }}</span></span>
                  <span class="muted">›</span>
                </button>
              }
              <div class="month">FAMILLES</div>
            }
            @for (f of families(); track f.id) {
              <button type="button" class="fam" (click)="openFamily(f.id)">
                <span class="e" [class.off]="f.found === 0">{{ f.icon }}</span>
                <span class="m">
                  <span class="top"><b>{{ f.name }}</b><span class="n">{{ f.found }} / {{ f.total }}</span></span>
                  <span class="bar"><i [style.width.%]="pct(f.found, f.total)"></i></span>
                </span>
                <span class="muted">›</span>
              </button>
            }
          </div>
        }
      </div>
    }

    @if (sheetTreasure(); as t) {
      <app-treasure-card [treasure]="t" (closed)="ui.sheet.set(null)" (seen)="answer(t, $event)" />
    }
  `,
  styles: `
    .page { position: fixed; inset: 0; z-index: 40; background: #fff; color: #263238; display: flex; flex-direction: column; animation: slide .25s ease-out; }
    @keyframes slide { from { transform: translateY(24px); opacity: 0; } }
    header { display: flex; align-items: center; gap: 10px; padding: calc(env(safe-area-inset-top) + 12px) 16px 12px; border-bottom: 1px solid #eceff1; }
    header h2 { margin: 0; flex: 1; font-size: 20px; }
    .back { border: 0; background: none; font-size: 22px; padding: 4px 8px 4px 0; color: #263238; }
    .count { font-size: 13px; color: #78909c; }
    .scroll { flex: 1; overflow-y: auto; padding-bottom: calc(env(safe-area-inset-bottom) + 20px); }
    .sum { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 12px 16px; }
    .sum div { background: #f7f3f4; border-radius: 12px; padding: 8px 10px; }
    .sum b { display: block; font-size: 18px; } .sum span { font-size: 11px; color: #78909c; }
    .info { margin: 6px 16px; font-size: 13px; color: #78909c; }
    .month { padding: 12px 16px 4px; font-size: 12px; font-weight: 700; letter-spacing: .08em; color: #78909c; }
    .fam { display: flex; width: 100%; align-items: center; gap: 12px; padding: 10px 16px; border: 0; border-bottom: 1px solid #eceff1; background: none; text-align: left; color: inherit; font: inherit; }
    .fam .e { width: 40px; height: 40px; flex: none; border-radius: 12px; display: grid; place-items: center; font-size: 22px; background: #f7f3f4; }
    .fam .e.off { filter: grayscale(1); opacity: .55; }
    .sil span { filter: grayscale(1) brightness(0); opacity: .3; }
    .fam .m { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .fam .top { display: flex; justify-content: space-between; gap: 8px; }
    .fam b { font-size: 15px; }
    .fam .n { font-size: 13px; color: #78909c; font-weight: 600; }
    .bar { display: block; height: 7px; border-radius: 4px; background: #eceff1; overflow: hidden; margin-top: 5px; }
    .bar i { display: block; height: 100%; background: #F2B705; }
    .muted { color: #78909c; }
    .month.love { color: #C2185B; }
    .likes { display: flex; gap: 8px; padding: 6px 16px 10px; overflow-x: auto; }
    .like { position: relative; width: 110px; flex: none; border: 0; padding: 0; border-radius: 12px; overflow: hidden; background: #f7f3f4; text-align: left; font: inherit; color: inherit; display: flex; flex-direction: column; }
    .lim { display: grid; place-items: center; width: 100%; height: 80px; object-fit: cover; font-size: 32px; background: #fff; }
    .lim.gray { filter: grayscale(1) opacity(.6); }
    .hb { position: absolute; right: 6px; top: 6px; font-size: 14px; }
    .subs { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 16px 2px; }
    .subs button { border: 0; white-space: nowrap; font-size: 12.5px; padding: 6px 11px; border-radius: 16px; background: #eceff1; font-weight: 600; color: #546e7a; }
    .subs .on { background: #263238; color: #fff; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 10px 16px; }
    .tile { position: relative; border: 0; padding: 0; border-radius: 12px; overflow: hidden; background: #f7f3f4; font: inherit; color: inherit; text-align: left; display: flex; flex-direction: column; }
    .im { display: grid; place-items: center; width: 100%; height: 92px; object-fit: cover; font-size: 34px; position: relative; }
    .im.gray { filter: grayscale(1) opacity(.6); }
    .im.sil span { opacity: .18; }
    .fr { position: absolute; right: 6px; top: 4px; font-size: 14px; font-style: normal; }
    .eff { position: absolute; left: 6px; top: 6px; background: #263238; color: #fff; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 8px; }
    .cap { display: flex; flex-direction: column; padding: 5px 7px 7px; font-size: 11px; line-height: 1.25; }
    .cap b { font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  `,
})
export class TreasureAlbum {
  /** Retour : la fiche, puis la famille, puis l'album. */
  private readonly backSheet = onBack(80, () => (this.ui.sheet() ? (this.ui.sheet.set(null), true) : false));
  private readonly backFamily = onBack(60, () => (this.ui.albumOpen() && this.ui.family() ? (this.ui.family.set(null), true) : false));
  private readonly backAlbum = onBack(55, () => (this.ui.albumOpen() ? (this.ui.albumOpen.set(false), true) : false));

  protected readonly store = inject(TreasureStore);
  protected readonly ui = inject(TreasureUiService);
  protected readonly sub = signal<string | null>(null);

  /** Familles avec leur progression (les trésors effacés comptent seulement s'ils ont été trouvés). */
  protected readonly families = computed(() => {
    const all = this.store.all();
    return this.store.families().map((f) => {
      const mine = all.filter((t) => t.f === f.id);
      return { ...f, found: mine.filter((t) => t.state.found).length, total: mine.filter((t) => !t.erased).length };
    }).filter((f) => f.total > 0 || f.found > 0);
  });
  protected readonly total = computed(() => this.store.all().filter((t) => !t.erased).length);
  protected readonly family = computed(() => this.families().find((f) => f.id === this.ui.family()) ?? null);
  /** Sous-collections (street art : séries d'artistes, grands murs). */
  protected readonly subs = computed(() => {
    const id = this.ui.family();
    const by = new Map<string, { name: string; found: number; total: number }>();
    for (const t of this.store.all()) {
      if (t.f !== id || !t.s) continue;
      const cur = by.get(t.s) ?? { name: t.s, found: 0, total: 0 };
      if (t.state.found) cur.found++;
      if (!t.erased) cur.total++;
      by.set(t.s, cur);
    }
    return [...by.values()].sort((a, b) => b.total - a.total);
  });
  /** Trouvés d'abord (les plus récents en tête), puis les frôlés, puis le reste par quartier. */
  protected readonly tiles = computed<TreasureView[]>(() => {
    const id = this.ui.family();
    const sub = this.sub();
    const rank = (t: TreasureView) => (t.state.found ? 0 : t.state.pending ? 1 : 2);
    return this.store.all()
      .filter((t) => t.f === id && (sub === null || t.s === sub))
      .sort((a, b) => rank(a) - rank(b) || (b.state.found?.at ?? 0) - (a.state.found?.at ?? 0) || (a.q ?? '').localeCompare(b.q ?? '', 'fr'));
  });
  protected readonly sheetTreasure = computed(() => {
    const id = this.ui.sheet();
    return id ? this.store.byId().get(id) ?? null : null;
  });

  protected openFamily(id: string): void {
    this.sub.set(null);
    this.ui.family.set(id);
  }
  protected icon(f: string): string {
    return this.store.familyById().get(f)?.icon ?? '💎';
  }
  protected pct(n: number, total: number): number {
    return total > 0 ? Math.max(n > 0 ? 1.5 : 0, (n / total) * 100) : 0;
  }
  protected day(t: number): string {
    return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }
  protected async answer(t: TreasureView, seen: boolean): Promise<void> {
    await this.store.answer(t, seen);
    if (seen) {
      this.ui.sheet.set(null);
      this.ui.found.set(this.store.byId().get(t.id) ?? null);
    }
  }
}
