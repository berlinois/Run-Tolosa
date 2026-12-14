import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { onBack } from '../core/back.service';
import { shortBigDistrict } from './big-district-names';
import type { RemovedPiece } from './removed';
import { RemovedStore } from './removed.store';
import { PerfStore } from '../core/perf.store';

interface Group {
  id: string;
  name: string;
  district: string;
  pieces: RemovedPiece[];
  lengthM: number;
  lastAt: number;
}

/** « … » › Tronçons retirés : les voies retirées à la main, par rue, pour les remettre. */
@Component({
  selector: 'app-removed-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.pageOpen()) {
      <div class="page" role="dialog" aria-modal="true" aria-labelledby="removed-title">
        <header>
          <button type="button" class="back" (click)="store.pageOpen.set(false)" aria-label="Retour">←</button>
          <h2 id="removed-title">Tronçons retirés</h2>
        </header>
        <div class="scroll">
          <p class="intro">Voies que tu as retirées de la carte : elles ne comptent plus. « Remettre » les fait revenir.</p>
          @for (g of groups(); track g.id) {
            <div class="card">
              <div class="row">
                <div class="txt">
                  <b>{{ g.name || 'Voie sans nom' }}</b>
                  <span>{{ g.district ? g.district + ' · ' : '' }}{{ g.pieces.length }} tronçon{{ g.pieces.length > 1 ? 's' : '' }} · {{ m(g.lengthM) }} · retiré{{ g.pieces.length > 1 ? 's' : '' }} le {{ date(g.lastAt) }}</span>
                </div>
                <button type="button" class="put" (click)="restore(g.pieces)">Remettre</button>
              </div>
              @if (open() === g.id) {
                <div class="detail">
                  @for (p of g.pieces; track p.key) {
                    <div class="piece">
                      <span>Tronçon de {{ m(p.lengthM) }}</span>
                      <button type="button" class="link" (click)="restore([p])">Remettre</button>
                    </div>
                  }
                  <button type="button" class="link see" (click)="show(g)">Voir sur la carte ›</button>
                </div>
              } @else {
                <button type="button" class="link more" (click)="open.set(g.id)">Détail ›</button>
              }
            </div>
          } @empty {
            <p class="empty">Aucun tronçon retiré. Le bouton 🚧 de la fiche d'une rue permet d'en retirer (barrière, parking privé…).</p>
          }
        </div>
      </div>
    }
  `,
  styles: `
    .page { position: fixed; inset: 0; z-index: 40; background: #F5F5F5; color: #263238; display: flex; flex-direction: column; animation: slide .25s ease-out; }
    @keyframes slide { from { transform: translateY(24px); opacity: 0; } }
    header { display: flex; align-items: center; gap: 10px; padding: calc(env(safe-area-inset-top) + 12px) 16px 12px; background: #fff; border-bottom: 1px solid #eceff1; }
    header h2 { margin: 0; flex: 1; font-size: 20px; }
    .back { border: 0; background: none; font-size: 22px; padding: 4px 8px 4px 0; color: #263238; }
    .scroll { flex: 1; overflow-y: auto; padding-bottom: calc(env(safe-area-inset-bottom) + 20px); }
    .intro { margin: 12px 16px 4px; color: #607D8B; font-size: 13px; }
    .card { background: #fff; border-radius: 14px; margin: 10px 14px; padding: 12px 14px; box-shadow: 0 1px 4px #0002; }
    .row { display: flex; align-items: center; gap: 10px; }
    .txt { flex: 1; min-width: 0; }
    .txt b { display: block; font-size: 15px; }
    .txt span { display: block; margin-top: 2px; color: #78909c; font-size: 12.5px; }
    .put { flex: none; height: 36px; padding: 0 14px; border-radius: 18px; border: 1.5px solid #1E88E5; background: #fff; color: #1565C0; font-size: 13px; font-weight: 700; }
    .link { border: 0; background: none; padding: 0; color: #1565C0; font-size: 13px; font-weight: 600; }
    .more { margin-top: 6px; font-size: 12.5px; }
    .detail { margin-top: 10px; border-top: 1px solid #eceff1; padding-top: 4px; }
    .piece { display: flex; align-items: center; padding: 7px 0; }
    .piece span { flex: 1; color: #455A64; font-size: 14px; }
    .see { margin-top: 6px; }
    .empty { margin: 30px 24px; text-align: center; color: #78909c; font-size: 14px; }
  `,
})
export class RemovedPage {
  protected readonly store = inject(RemovedStore);
  private readonly perf = inject(PerfStore);
  /** Rue dont le détail (tronçon par tronçon) est déplié. */
  protected readonly open = signal<string | null>(null);
  private readonly back = onBack(50, () => (this.store.pageOpen() ? (this.store.pageOpen.set(false), true) : false));

  /** Une carte par rue (même nom, même quartier), la plus récente en haut. */
  protected readonly groups = computed<Group[]>(() => {
    const by = new Map<string, Group>();
    for (const p of this.store.pieces()) {
      const id = `${p.name}|${p.district}`;
      const g = by.get(id) ?? by.set(id, { id, name: p.name, district: shortBigDistrict(p.district), pieces: [], lengthM: 0, lastAt: 0 }).get(id)!;
      g.pieces.push(p);
      g.lengthM += p.lengthM;
      g.lastAt = Math.max(g.lastAt, p.at);
    }
    return [...by.values()].sort((a, b) => b.lastAt - a.lastAt);
  });

  protected restore(pieces: readonly RemovedPiece[]): void {
    const t0 = performance.now();
    void this.store.restore(pieces.map((p) => p.key));
    this.perf.untilPainted('Remettre · total, tap → carte à jour', t0);
  }

  /** Ferme la page et montre les tronçons de la rue sur la carte (jusqu'au prochain tap). */
  protected show(g: Group): void {
    this.store.preview.set(g.pieces.flatMap((p) => p.segmentIds));
    this.store.pageOpen.set(false);
  }

  protected m(v: number): string {
    return v >= 1000 ? `${(v / 1000).toFixed(2).replace('.', ',')} km` : `${Math.round(v)} m`;
  }

  protected date(t: number): string {
    return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }
}
