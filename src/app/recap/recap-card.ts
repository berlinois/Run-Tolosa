import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { onBack } from '../core/back.service';
import { TreasureStore } from '../treasures/treasure.store';
import { TreasureUiService } from '../treasures/treasure-ui.service';
import type { WalkRecap } from './recap.model';
import { recapDistance, recapDuration } from './recap-format';
import { countersOf } from '../replay/replay-overlay';

/**
 * Récapitulatif de fin de marche, à deux niveaux (maquettes E1 / E2) : une feuille compacte
 * en bas (l'essentiel), qui s'agrandit en plein écran (toutes les stats par section)
 * avec le bouton « Toutes les stats » ou en la tirant vers le haut.
 */
@Component({
  selector: 'app-recap-card',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = recap();
    <div class="backdrop" (click)="closed.emit()"></div>
    <div class="sheet" [class.full]="expanded()" role="dialog" aria-modal="true" aria-label="Récapitulatif de la marche"
      (touchstart)="touchStart($event)" (touchend)="touchEnd($event)">
      <div class="hero">
        <button type="button" class="grab" (click)="expanded.set(!expanded())" [attr.aria-label]="expanded() ? 'Réduire' : 'Toutes les stats'"></button>
        @if (expanded()) { <button type="button" class="x" (click)="closed.emit()" aria-label="Fermer">✕</button> }
        <div class="t">{{ expanded() ? longDate() : 'MARCHE TERMINÉE' }}</div>
        <div class="big">{{ duration() }} · {{ distance() }}</div>
        @if (r.quartiers.length) {
          <div class="sub">{{ r.quartiers.slice(0, 3).join(' → ') }}</div>
        }
        @if (expanded()) {
          <svg class="walk" viewBox="0 0 360 54" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <path [attr.d]="tracePath()" stroke="#FFD66B" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round" />
            @if (traceEnd(); as e) { <circle [attr.cx]="e[0]" [attr.cy]="e[1]" r="3.2" fill="#FFD66B" /> }
          </svg>
        }
      </div>

      @if (!expanded()) {
        <!-- Niveau 1 : l'essentiel. -->
        <div class="tiles four">
          <div class="tile pink"><div class="n">+{{ r.noneToPink }}</div><div class="l">{{ r.noneToPink > 1 ? 'rues' : 'rue' }}<br />parcourue{{ r.noneToPink > 1 ? 's' : '' }}</div></div>
          <div class="tile gold"><div class="n">+{{ r.noneToGold }}</div><div class="l">{{ r.noneToGold > 1 ? 'rues' : 'rue' }}<br />validée{{ r.noneToGold > 1 ? 's' : '' }}</div></div>
          <div class="tile up"><div class="n">+{{ r.pinkToGold }}</div><div class="l">rose<br />→ or</div></div>
          <div class="tile tr"><div class="n">💎 {{ found().length }}</div><div class="l">trésor{{ found().length > 1 ? 's' : '' }}<br />trouvé{{ found().length > 1 ? 's' : '' }}</div></div>
          @for (p of parkChanges(); track p.id) {
            <div class="tile park"><div class="n">🌳 +{{ p.count }}</div><div class="l">{{ p.label }}</div></div>
          }
        </div>
        @if (r.record; as rec) {
          <div class="fact record"><span class="emo">{{ rec.icon }}</span><span><b>Record !</b> {{ rec.text }}</span></div>
        }
        <ng-container *ngTemplateOutlet="cta" />
        <div class="links">
          <button type="button" (click)="closed.emit()">Plus tard</button>
          <button type="button" (click)="expanded.set(true)">Toutes les stats ⌃</button>
        </div>
      } @else {
        <!-- Niveau 2 : toutes les stats, par section. -->
        <div class="sec">RUES</div>
        <div class="kv">
          <div><b>+{{ r.noneToPink }}</b><span>{{ r.noneToPink > 1 ? 'nouvelles rues parcourues' : 'nouvelle rue parcourue' }}</span></div>
          <div><b>+{{ r.noneToGold }}</b><span>{{ r.noneToGold > 1 ? 'rues validées' : 'rue validée' }} du premier coup</span></div>
          <div><b>+{{ r.pinkToGold }}</b><span>{{ r.pinkToGold > 1 ? 'rues passées' : 'rue passée' }} du rose à l'or</span></div>
          <div><b>+{{ pct(r.toulouseAfter - r.toulouseBefore) }} %</b><span>de Toulouse (total {{ pct(r.toulouseAfter) }} %)</span></div>
          @for (p of parkChanges(); track p.id) {
            <div><b>🌳 +{{ p.count }}</b><span>{{ p.label }}{{ p.kind === 'pg' ? ' (rose → or)' : '' }}</span></div>
          }
        </div>

        <div class="sec">💎 TRÉSORS</div>
        @for (t of found(); track t.id) {
          <button type="button" class="row" (click)="ui.sheet.set(t.id)">
            @if (t.t) { <img class="ic" [src]="t.t" alt="" /> } @else { <span class="ic">{{ icon(t.f) }}</span> }
            <span class="mid"><b>{{ t.n }}</b><span class="muted">{{ famName(t.f) }}</span></span>
            <span class="muted">›</span>
          </button>
        } @empty {
          <div class="muted pad">Aucun trésor trouvé pendant cette marche.</div>
        }
        @if (missed().length) {
          <div class="muted pad">Frôlé{{ missed().length > 1 ? 's' : '' }}, pas vu{{ missed().length > 1 ? 's' : '' }} : {{ missed().length }} trésor{{ missed().length > 1 ? 's' : '' }} mystère</div>
        }

        <div class="sec">RECORDS ET STAT RIGOLOTE</div>
        @if (r.record; as rec) {
          <div class="fact record"><span class="emo">{{ rec.icon }}</span><span><b>Record !</b> {{ rec.text }}</span></div>
        }
        <div class="fact fun"><span class="emo">{{ r.fun.icon }}</span><span>{{ r.fun.text }}</span></div>

        <div class="sec">QUARTIERS</div>
        <div class="chips">
          @for (q of r.newQuartiers; track q) { <span class="chip">📍 Nouveau quartier : {{ q }}</span> }
          @for (q of r.quartiers; track q) { @if (!r.newQuartiers.includes(q)) { <span class="chip">{{ q }}</span> } }
        </div>

        <div class="sec">EFFORT</div>
        <div class="kv three">
          <div><b>{{ speed() ?? '–' }}</b><span>km/h</span></div>
          <div><b>{{ r.steps !== undefined ? r.steps.toLocaleString('fr-FR') : '–' }}</b><span>pas</span></div>
          <div><b>{{ r.ascentM !== undefined ? '+' + round(r.ascentM) + ' m' : '–' }}</b><span>{{ r.ascentM !== undefined ? '/ −' + round(r.descentM ?? 0) + ' m' : 'dénivelé' }}</span></div>
        </div>
        <ng-container *ngTemplateOutlet="cta" />
        <div class="links"><button type="button" (click)="closed.emit()">Plus tard</button></div>
      }
    </div>
    <!-- Le moment le plus gratifiant : revivre la marche, rues qui s'allument une à une. -->
    <ng-template #cta>
      <button type="button" class="cta" (click)="showOnMap.emit()">
        ✨ Revivre ma marche<small>tes nouvelles rues s'allument une à une</small>
      </button>
    </ng-template>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; z-index: 30; background: #1b0a1066; }
    .sheet {
      position: fixed; z-index: 31; left: 0; right: 0; bottom: 0; max-height: 92dvh; overflow-y: auto;
      background: #fff; color: #263238; border-radius: 22px 22px 0 0; box-shadow: 0 -8px 26px #0005;
      padding-bottom: env(safe-area-inset-bottom);
      animation: up .35s cubic-bezier(.2,.9,.3,1.1) both;
    }
    .sheet.full { top: 0; max-height: none; border-radius: 0; }
    @keyframes up { from { transform: translateY(40px); opacity: 0; } }
    .hero { position: relative; padding: 10px 16px 12px; text-align: center; color: #fff;
      background: radial-gradient(circle at 50% 25%, #C9586D, #6E2333); }
    .full .hero { padding-top: calc(env(safe-area-inset-top) + 14px); }
    .grab { display: block; width: 44px; height: 6px; border: 0; border-radius: 3px; background: #ffffff88; margin: 0 auto 10px; padding: 0; }
    .x { position: absolute; right: 2px; top: calc(env(safe-area-inset-top) + 0px); width: 44px; height: 44px; padding: 0; display: grid; place-items: center; border: 0; background: none; color: #fff; font-size: 22px; line-height: 1; }
    .t { font-size: 12px; letter-spacing: .18em; opacity: .85; text-transform: uppercase; }
    .big { font-size: 28px; font-weight: 800; margin-top: 2px; }
    .sub { font-size: 13px; opacity: .9; margin-top: 2px; }
    .walk { display: block; width: 100%; height: 54px; margin-top: 4px; }
    .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 12px 14px 4px; }
    .tiles.four { grid-template-columns: repeat(4, 1fr); gap: 6px; }
    .tile { border-radius: 12px; padding: 8px 2px 7px; text-align: center; }
    .tile .n { font-size: 20px; font-weight: 800; line-height: 1.15; white-space: nowrap; }
    .tile .l { font-size: 10.5px; line-height: 1.25; margin-top: 2px; }
    .pink { background: #fde7ef; color: #a3305a; } .gold { background: #fff4cf; color: #7a5600; }
    .up { background: linear-gradient(135deg, #fde7ef, #fff4cf); color: #6d3b12; }
    .tr { background: linear-gradient(135deg, #FFF1C2, #FFD66B); color: #4a3300; }
    .park { background: #e3f1e6; color: #095228; }
    .fact { display: flex; gap: 10px; align-items: flex-start; margin: 8px 14px 0; padding: 10px 12px; border-radius: 14px; font-size: 14px; line-height: 1.35; }
    .fact .emo { font-size: 20px; line-height: 1; }
    .record { background: linear-gradient(135deg, #FFF1C2, #FFD66B); color: #4a3300; }
    .fun { background: #f4f1fb; color: #3b2a5e; }
    .sec { margin: 16px 16px 6px; font-size: 12px; font-weight: 800; letter-spacing: .1em; color: #78909c; }
    .kv { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 0 16px; }
    .kv.three { grid-template-columns: repeat(3, 1fr); }
    .kv div { background: #f7f3f4; border-radius: 12px; padding: 8px 10px; }
    .kv b { display: block; font-size: 17px; } .kv span { font-size: 11px; color: #78909c; }
    .row { display: flex; width: calc(100% - 32px); margin: 0 16px; gap: 10px; align-items: center; padding: 8px 0; border: 0; border-bottom: 1px solid #eceff1; background: none; text-align: left; font: inherit; color: inherit; }
    .ic { width: 46px; height: 46px; flex: none; border-radius: 10px; display: grid; place-items: center; font-size: 24px; background: #f7f3f4; object-fit: cover; }
    .mid { flex: 1; min-width: 0; display: flex; flex-direction: column; font-size: 14px; }
    .muted { color: #78909c; font-size: 12px; }
    .pad { padding: 4px 16px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px; }
    .chip { font-size: 12.5px; background: #f3eef0; color: #6E2333; border-radius: 20px; padding: 6px 10px; font-weight: 600; }
    .cta {
      display: flex; flex-direction: column; align-items: center; gap: 2px; width: calc(100% - 28px); margin: 14px 14px 2px;
      border: 0; border-radius: 18px; padding: 14px 10px; font-size: 18px; font-weight: 800; color: #3e2c00;
      background: linear-gradient(135deg, #FFD66B, #F2B705 50%, #E0A800); box-shadow: 0 4px 14px #F2B70588;
      animation: pulse 1.6s ease-in-out infinite;
    }
    .cta small { font-size: 12px; font-weight: 600; opacity: .85; }
    @keyframes pulse { 50% { transform: scale(1.025); box-shadow: 0 6px 22px #F2B705bb; } }
    .links { display: flex; justify-content: center; gap: 28px; padding: 4px 14px 14px; }
    .links button { border: 0; background: none; padding: 8px 4px; font-size: 13.5px; font-weight: 600; color: #78909c; }
  `,
})
export class RecapCard {
  /** Retour : le récap agrandi se réduit, puis se ferme. */
  private readonly backRecap = onBack(42, () => {
    if (this.expanded()) this.expanded.set(false);
    else this.closed.emit();
    return true;
  });

  readonly recap = input.required<WalkRecap>();
  readonly closed = output<void>();
  readonly showOnMap = output<void>();
  protected readonly expanded = signal(false);
  private readonly treasures = inject(TreasureStore);
  protected readonly ui = inject(TreasureUiService);
  /** Parcs qui ont changé de couleur pendant la marche (rien si aucun). */
  protected readonly parkChanges = computed(() => countersOf({ np: 0, pg: 0, ng: 0 }, this.recap().parks).filter((c) => c.park));
  /** Trésors trouvés pendant cette marche, et ceux frôlés sans être vus. */
  protected readonly found = computed(() => this.treasures.all().filter((t) => t.state.found?.walkId === this.recap().walkId));
  protected readonly missed = computed(() => this.treasures.all().filter((t) => !t.state.found && t.state.graze?.walkId === this.recap().walkId));
  private startY = 0;

  protected touchStart(e: TouchEvent): void {
    this.startY = e.touches[0]?.clientY ?? 0;
  }
  /** Tirer vers le haut agrandit ; vers le bas (en haut de la liste) réduit. */
  protected touchEnd(e: TouchEvent): void {
    const dy = (e.changedTouches[0]?.clientY ?? 0) - this.startY;
    const sheet = e.currentTarget as HTMLElement;
    if (!this.expanded() && dy < -40) this.expanded.set(true);
    else if (this.expanded() && dy > 80 && sheet.scrollTop <= 0) this.expanded.set(false);
  }
  protected icon(f: string): string {
    return this.treasures.familyById().get(f)?.icon ?? '💎';
  }
  protected famName(f: string): string {
    return this.treasures.familyById().get(f)?.name ?? '';
  }
  protected longDate(): string {
    const d = new Date(this.recap().startedAt);
    const day = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
    return `${day} · ${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
  }

  /** Trace de la marche ramenée dans le bandeau (360 × 54), proportions conservées. */
  private readonly projected = computed(() => {
    const pts = this.recap().trace;
    if (pts.length < 2) return [] as [number, number][];
    const k = Math.cos((43.6 * Math.PI) / 180);
    const xs = pts.map((p) => p[0] * k), ys = pts.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const s = Math.min(340 / Math.max(x1 - x0, 1e-9), 46 / Math.max(y1 - y0, 1e-9));
    const ox = (360 - (x1 - x0) * s) / 2, oy = (54 - (y1 - y0) * s) / 2;
    return pts.map((p, i) => [ox + (xs[i] - x0) * s, oy + (y1 - ys[i]) * s] as [number, number]);
  });
  protected readonly tracePath = computed(() => {
    const p = this.projected();
    return p.length ? 'M' + p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') : '';
  });
  protected readonly traceEnd = computed(() => this.projected().at(-1) ?? null);

  protected duration(): string {
    return recapDuration(this.recap().durationMs);
  }
  protected distance(): string {
    return recapDistance(this.recap().distanceM);
  }
  protected speed(): string | null {
    const r = this.recap();
    if (r.durationMs < 60_000 || r.distanceM < 100) return null;
    return ((r.distanceM / 1000) / (r.durationMs / 3_600_000)).toFixed(1).replace('.', ',');
  }
  protected round(v: number): number {
    return Math.round(v);
  }
  protected pct(v: number): string {
    const p = Math.max(0, v) * 100;
    return p < 0.01 && p > 0 ? '< 0,01' : p.toFixed(2).replace('.', ',');
  }
}
