import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { recapDistance, recapDuration } from '../recap/recap-format';
import { WalkEndService } from '../recap/walk-end.service';
import type { WalkRecap } from '../recap/recap.model';
import { COLORS, countersOf, type Counter } from '../replay/replay-overlay';
import { TreasureStore } from '../treasures/treasure.store';
import { WalksUiService } from '../walks/walks-ui.service';
import { formatDistance, formatDuration } from './track-geo';
import { TrackingStore } from './tracking.store';

@Component({
  selector: 'app-walk-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.available) {
      <div class="panel">
        @if (store.status().walk; as walk) {
          <div class="stats">
            <span class="dot"></span>
            <strong>{{ elapsed() }}</strong>
            <span>{{ distance(walk.distanceM) }}</span>
            @if (walk.steps !== undefined) {
              <span class="muted">{{ walk.steps.toLocaleString('fr-FR') }} pas</span>
            } @else {
              <span class="muted">{{ walk.pointCount }} pts</span>
            }
          </div>
          <button type="button" class="stop" (click)="confirmStop.set(true)" [disabled]="store.busy()">■ Arrêter</button>
        } @else if (walksUi.replaying()) {
          <!-- « Revivre la marche » : rien en bas, place aux compteurs. -->
        } @else if (walkEnd.bar(); as bar) {
          <!-- Fin de marche (jusqu'à « Terminer ») ou marche revécue (jusqu'à « Fermer »). -->
          <div class="endbar" role="region" [attr.aria-label]="bar.mode === 'end' ? 'Fin de marche' : 'Marche revécue'">
            <div class="et">{{ bar.mode === 'end' ? 'FIN DE MARCHE' : barTitle(bar.recap?.startedAt) }}</div>
            @if (bar.recap; as r) {
              <div class="ehead">
                <span class="eb">{{ endDuration(r.durationMs) }} · {{ endDistance(r.distanceM) }}</span>
                @if (endTreasures(); as n) { <span class="ct">💎 {{ n }} trésor{{ n > 1 ? 's' : '' }}</span> }
              </div>
              <!-- Mêmes indicateurs que pendant « Revivre la marche ». -->
              <div class="pills">
                @for (k of counters(r); track k.id) {
                  <div class="pill">
                    <span class="ico">@if (k.park) { 🌳 }<i [style.background]="colors[k.from][0]"></i>›<i [style.background]="colors[k.to][0]"></i></span>
                    <b>+{{ k.count }}</b>
                    <small>{{ k.label }}</small>
                  </div>
                }
              </div>
            }
            <div class="erow">
              <button type="button" class="again" (click)="replayBar()">✨ Revoir</button>
              @if (bar.mode === 'end') {
                <button type="button" class="done" (click)="walkEnd.clear()">✓ Terminer</button>
              } @else {
                <button type="button" class="close" (click)="walkEnd.view(null)">✕ Fermer</button>
              }
            </div>
          </div>
        } @else {
          <button type="button" class="start" (click)="store.start()" [disabled]="store.busy()">
            ▶ Démarrer une marche
          </button>
          @if (store.walks().length; as n) {
            <div class="muted small">{{ n }} marche{{ n > 1 ? 's' : '' }} enregistrée{{ n > 1 ? 's' : '' }}</div>
          }
        }
        @if (store.error(); as err) {
          <div class="error">{{ err }}</div>
        }
      </div>

      @if (confirmStop() && store.status().walk; as walk) {
        <div class="backdrop" (click)="confirmStop.set(false)"></div>
        <div class="dialog confirm" role="alertdialog" aria-modal="true" aria-labelledby="stop-title">
          <div class="ring" aria-hidden="true">🚶</div>
          <h2 id="stop-title">Terminer la marche ?</h2>
          <p>Ta marche est enregistrée, tu peux encore continuer.</p>
          <div class="mini">
            <div><b>{{ elapsed() }}</b><span>durée</span></div>
            <div><b>{{ distance(walk.distanceM) }}</b><span>distance</span></div>
          </div>
          <div class="stack">
            <button type="button" class="green" (click)="stopConfirmed()" [disabled]="store.busy()">✓ Oui, arrêter la marche</button>
            <button type="button" class="ghost" (click)="confirmStop.set(false)">▶ Continuer à marcher</button>
          </div>
        </div>
      }

      @if (store.shortWalk(); as walk) {
        <div class="backdrop"></div>
        <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="short-title" aria-describedby="short-desc">
          <h2 id="short-title">Marche trop courte</h2>
          <p id="short-desc">
            Cette marche n'a duré que <strong>{{ duration(walk) }}</strong> ({{ distance(walk.distanceM) }}).
            Confirmez-vous sa suppression ? Elle sera effacée définitivement.
          </p>
          <div class="actions">
            <button type="button" class="keep" (click)="store.keepShortWalk()" [disabled]="store.busy()">
              Sauvegarder quand même
            </button>
            <button type="button" class="delete" (click)="store.deleteShortWalk()" [disabled]="store.busy()">
              Supprimer
            </button>
          </div>
        </div>
      }
    }
  `,
  styles: `
    .panel {
      position: absolute; z-index: 5; left: 12px; right: 84px;
      bottom: calc(env(safe-area-inset-bottom) + 20px);
      display: flex; flex-direction: column; gap: 6px;
    }
    button { border: 0; border-radius: 24px; padding: 13px 18px; font-size: 16px; font-weight: 600; color: #fff; box-shadow: 0 2px 6px #0004; }
    .start { background: #43a047; }
    .endbar { background: #fff; color: #263238; border-radius: 18px; box-shadow: 0 4px 16px #0004; padding: 12px 14px; }
    .et { font-size: 11px; letter-spacing: .14em; font-weight: 800; color: #B8505E; }
    .eb { font-size: 18px; font-weight: 800; }
    .ehead { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 2px; }
    .ct { font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 12px; white-space: nowrap; background: linear-gradient(135deg, #FFF1C2, #FFD66B); color: #4a3300; }
    .pills { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin-top: 8px; }
    .pill { flex: 0 0 calc((100% - 12px) / 3); min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 2px; background: #f5f6f7; border-radius: 12px; padding: 6px 2px 5px; }
    .ico { display: flex; align-items: center; gap: 3px; font-size: 10px; color: #90a4ae; }
    .ico i { display: inline-block; width: 14px; height: 5px; border-radius: 3px; }
    .pill b { font-size: 18px; line-height: 1.1; }
    .pill small { font-size: 10px; color: #78909c; white-space: nowrap; }
    .erow { display: flex; gap: 8px; margin-top: 10px; }
    .erow button { flex: 1; padding: 11px 0; font-size: 15px; font-weight: 800; border-radius: 16px; box-shadow: none; }
    .again { background: #fff4cf; color: #7a5600; }
    .done { background: #43a047; }
    .close { background: #455a64; }
    .stop { background: #c62828; }
    .stats {
      display: flex; gap: 10px; align-items: center; padding: 8px 12px;
      background: #fffe; border-radius: 12px; box-shadow: 0 1px 4px #0003; font-size: 15px;
    }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: #e53935; animation: blink 1.2s infinite; }
    @keyframes blink { 50% { opacity: .3; } }
    .muted { color: #757575; }
    .small { font-size: 12px; padding-left: 8px; text-shadow: 0 0 3px #fff; }
    .backdrop { position: fixed; inset: 0; z-index: 20; background: #0007; }
    .confirm { text-align: center; }
    .confirm .ring { width: 60px; height: 60px; margin: 0 auto 10px; border-radius: 50%; display: grid; place-items: center; background: #fdecef; font-size: 28px; }
    .confirm p { margin-top: 4px; }
    .mini { display: flex; justify-content: center; gap: 24px; margin: 14px 0 18px; }
    .mini b { display: block; font-size: 22px; } .mini span { font-size: 13px; color: #78909c; }
    .stack { display: flex; flex-direction: column; gap: 10px; }
    .stack button { width: 100%; padding: 14px; font-size: 16px; }
    .green { background: #2E9D57; box-shadow: 0 4px 12px #2e9d5755; }
    .ghost { background: #f1f3f4; color: #263238; box-shadow: none; }
    .dialog {
      position: fixed; z-index: 21; left: 16px; right: 16px; top: 50%; transform: translateY(-50%);
      max-width: 420px; margin: 0 auto; padding: 20px; border-radius: 16px;
      background: #fff; color: #212121; box-shadow: 0 8px 24px #0005;
    }
    .dialog h2 { margin: 0 0 8px; font-size: 18px; }
    .dialog p { margin: 0; color: #424242; font-size: 15px; line-height: 1.4; }
    .actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
    .actions button { padding: 10px 16px; font-size: 15px; box-shadow: none; }
    .keep { background: transparent; color: #B8505E; }
    .delete { background: #c62828; }
    .error { padding: 8px 10px; background: #000c; color: #fff; border-radius: 8px; font-size: 13px; }
  `,
})
export class WalkControls {
  protected readonly store = inject(TrackingStore);
  protected readonly walkEnd = inject(WalkEndService);
  protected readonly walksUi = inject(WalksUiService);
  private readonly treasures = inject(TreasureStore);
  /** Trésors trouvés pendant la marche de la barre. */
  protected readonly endTreasures = computed(() => {
    const id = this.walkEnd.bar()?.walkId;
    return id ? this.treasures.all().filter((t) => t.state.found?.walkId === id).length : 0;
  });
  protected readonly colors = COLORS;
  /** Les 3 compteurs des rues, plus ceux des parcs qui valent au moins 1. */
  protected counters(r: WalkRecap): Counter[] {
    return countersOf({ np: r.noneToPink, pg: r.pinkToGold, ng: r.noneToGold }, r.parks);
  }
  protected readonly endDuration = recapDuration;
  protected readonly endDistance = recapDistance;
  private readonly now = signal(Date.now());

  protected readonly elapsed = computed(() => {
    const walk = this.store.status().walk;
    return walk ? formatDuration(this.now() - walk.startedAt) : '';
  });

  protected readonly distance = formatDistance;
  /** Popup « Terminer la marche ? » ouverte. */
  protected readonly confirmStop = signal(false);

  protected stopConfirmed(): void {
    this.confirmStop.set(false);
    void this.store.stop();
  }

  protected duration(walk: { startedAt: number; endedAt: number | null }): string {
    return formatDuration((walk.endedAt ?? Date.now()) - walk.startedAt);
  }

  /** « ✨ Revoir » : la carte revit la marche (comète, rues qui s'allument). */
  protected replayBar(): void {
    const bar = this.walkEnd.bar();
    const trace = bar?.recap?.trace ?? this.walksUi.lastReplayTrace();
    if (bar && trace) this.walksUi.replay.set({ walkId: bar.walkId, trace });
  }

  /** « MARCHE D'AUJOURD'HUI », « MARCHE DU 28 NOV. ». */
  protected barTitle(at: number | undefined): string {
    if (at === undefined) return 'MARCHE REVÉCUE';
    const d = new Date(at);
    if (d.toDateString() === new Date().toDateString()) return "MARCHE D'AUJOURD'HUI";
    return `MARCHE DU ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).toUpperCase()}`;
  }

  constructor() {
    // Une nouvelle marche démarre (depuis la notification par exemple) : fin de l'état « fin de marche ».
    effect(() => {
      if (!this.store.status().walk) return;
      if (this.walkEnd.walkId()) this.walkEnd.clear();
      if (this.walkEnd.viewedId()) this.walkEnd.view(null);
    });
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
