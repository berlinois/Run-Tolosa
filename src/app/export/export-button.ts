import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PerfStore } from '../core/perf.store';
import { App } from '@capacitor/app';
import { onBack } from '../core/back.service';
import { TreasureStore } from '../treasures/treasure.store';
import { TrackingStore } from '../tracking/tracking.store';
import { WalksUiService } from '../walks/walks-ui.service';
import { RemovedStore } from '../streets/removed.store';
import { Export, type ExportResult, type ImportResult } from './export.plugin';

type Destination = 'downloads' | 'picker';

@Component({
  selector: 'app-export-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (tracking.available) {
      <button type="button" class="fab" [class.on]="menuOpen()" (click)="toggleMenu()" aria-label="Plus d'options" [attr.aria-expanded]="menuOpen()">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <circle cx="5.5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="18.5" cy="12" r="1.9" />
        </svg>
      </button>
      @if (menuOpen()) {
        <div class="menu-catcher" (click)="menuOpen.set(false)"></div>
        <div class="menu" role="menu">
          <button type="button" role="menuitem" class="item main" (click)="openWalks()">
            <span class="emo">📋</span><span>Mes marches<small>liste, détail, suppression</small></span>
          </button>
          <button type="button" role="menuitem" class="item" (click)="menuOpen.set(false); open()">
            <span class="emo">⤓</span><span>Exporter les données<small>marches, trésors, tronçons retirés (zip)</small></span>
          </button>
          <button type="button" role="menuitem" class="item" (click)="menuOpen.set(false); importZip()">
            <span class="emo">⤒</span><span>Importer les données<small>remettre les données d'un zip</small></span>
          </button>
          <button type="button" role="menuitem" class="item" (click)="menuOpen.set(false); removed.pageOpen.set(true)">
            <span class="emo">🚧</span><span>Tronçons retirés<small>les voir, les remettre sur la carte</small></span>
          </button>
          <button type="button" role="menuitem" class="item" (click)="menuOpen.set(false); perfOpen.set(true)">
            <span class="emo">⏱</span><span>Mesures de vitesse<small>temps de calcul, à copier</small></span>
          </button>
          @if (version(); as v) {
            <p class="version">Run Tolosa v{{ v }}</p>
          }
        </div>
      }
    }

    @if (dialogOpen()) {
      <div class="backdrop" (click)="close()"></div>
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <h2 id="export-title">Voulez-vous exporter vos données ?</h2>
        <p class="muted">
          {{ walkCount() }} marche{{ walkCount() > 1 ? 's' : '' }} (traces GPS brutes), trésors trouvés et tronçons retirés, dans un fichier zip.
        </p>

        <fieldset [disabled]="exporting()">
          <label>
            <input type="radio" name="dest" [checked]="destination() === 'downloads'" (change)="destination.set('downloads')" />
            <span>
              <strong>Téléchargements</strong>
              <small>{{ fileName() }}</small>
            </span>
          </label>
          <label>
            <input type="radio" name="dest" [checked]="destination() === 'picker'" (change)="destination.set('picker')" />
            <span>
              <strong>Choisir un autre emplacement…</strong>
              <small>Drive, carte SD, autre dossier</small>
            </span>
          </label>
        </fieldset>

        @if (error(); as err) {
          <p class="error">{{ err }}</p>
        }

        <div class="actions">
          <button type="button" class="secondary" (click)="close()" [disabled]="exporting()">Annuler</button>
          <button type="button" class="primary" (click)="confirm()" [disabled]="exporting()">
            {{ exporting() ? 'Export…' : 'Exporter' }}
          </button>
        </div>
      </div>
    }

    @if (perfOpen()) {
      <div class="backdrop" (click)="perfOpen.set(false)"></div>
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="perf-title">
        <h2 id="perf-title">Mesures de vitesse</h2>
        <p class="muted">{{ perf.entries().length }} mesure{{ perf.entries().length > 1 ? 's' : '' }} (les 40 dernières). « Copier », puis coller dans la conversation.</p>
        <textarea class="perf" readonly [value]="perfText()"></textarea>
        @if (copied()) {
          <p class="ok">✓ Copié</p>
        }
        <div class="actions">
          <button type="button" class="secondary" (click)="perf.clear()">Effacer</button>
          <button type="button" class="secondary" (click)="perfOpen.set(false)">Fermer</button>
          <button type="button" class="primary" (click)="copyPerf()">Copier</button>
        </div>
      </div>
    }

    @if (importing()) {
      <div class="toast">Import des données…</div>
    }
    @if (importMsg(); as m) {
      <div class="toast" [class.ko]="m.error" (click)="importMsg.set(null)">{{ m.text }}</div>
    }

    @if (done(); as d) {
      <div class="toast" (click)="done.set(null)">
        ✓ {{ d.walkCount }} marche{{ d.walkCount > 1 ? 's' : '' }} extraite{{ d.walkCount > 1 ? 's' : '' }}
        dans {{ d.location }} : {{ d.fileName }}
      </div>
    }
  `,
  styles: `
    .fab {
      position: absolute; z-index: 5; right: 12px;
      bottom: calc(env(safe-area-inset-bottom) + 88px);
      width: 56px; height: 56px; border: 0; border-radius: 50%;
      display: grid; place-items: center;
      background: #fff; color: #37474f; box-shadow: 0 2px 6px #0004;
    }
    .fab svg { fill: currentColor; }
    .fab.on { background: #B8505E; color: #fff; }
    .menu-catcher { position: fixed; inset: 0; z-index: 6; }
    .menu {
      position: absolute; z-index: 7; right: 76px; bottom: calc(env(safe-area-inset-bottom) + 88px);
      width: 220px; padding: 6px; border-radius: 16px; background: #fff; box-shadow: 0 8px 24px #0005;
    }
    .version { margin: 4px 12px 2px; font-size: 11px; color: #90a4ae; text-align: right; }
    .item { display: flex; align-items: center; gap: 12px; width: 100%; padding: 11px 12px; border: 0; border-radius: 10px;
      background: none; text-align: left; font-size: 15px; font-weight: 600; color: #263238; }
    .item.main { background: #fbeaec; color: #8e2f40; }
    .item small { display: block; font-size: 12px; font-weight: 400; color: #78909c; }
    .emo { font-size: 18px; width: 22px; text-align: center; }
    .backdrop { position: fixed; inset: 0; z-index: 20; background: #0007; }
    .dialog {
      position: fixed; z-index: 21; left: 16px; right: 16px; top: 50%; transform: translateY(-50%);
      max-width: 420px; margin: 0 auto; padding: 20px; border-radius: 16px;
      background: #fff; color: #212121; box-shadow: 0 8px 24px #0005;
    }
    h2 { margin: 0 0 4px; font-size: 18px; }
    .muted { margin: 0 0 14px; color: #757575; font-size: 14px; }
    fieldset { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    label {
      display: flex; gap: 12px; align-items: center; padding: 10px 12px;
      border: 1px solid #e0e0e0; border-radius: 10px;
    }
    label:has(input:checked) { border-color: #B8505E; background: #FBEAEC; }
    label span { display: flex; flex-direction: column; min-width: 0; }
    small { color: #757575; font-size: 12px; overflow-wrap: anywhere; }
    input { width: 18px; height: 18px; accent-color: #B8505E; flex: none; }
    .error { margin: 12px 0 0; color: #c62828; font-size: 14px; }
    .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
    .actions button { border: 0; border-radius: 20px; padding: 10px 18px; font-size: 15px; font-weight: 600; }
    .secondary { background: transparent; color: #B8505E; }
    .primary { background: #B8505E; color: #fff; }
    .toast {
      position: absolute; z-index: 15; left: 12px; right: 12px;
      top: calc(env(safe-area-inset-top) + 100px);
      padding: 10px 12px; border-radius: 10px; font-size: 14px;
      background: #2e7d32; color: #fff; box-shadow: 0 2px 8px #0004; overflow-wrap: anywhere;
    }
    .toast.ko { background: #c62828; }
    .perf { width: 100%; height: 45vh; box-sizing: border-box; font: 11px/1.4 monospace; white-space: pre; border: 1px solid #e0e0e0; border-radius: 8px; padding: 8px; }
    .ok { margin: 6px 0 0; color: #2e7d32; font-size: 14px; }
  `,
})
export class ExportButton {
  /** Retour : la fenêtre d'export, puis le menu ⋯. */
  private readonly backDialog = onBack(46, () => (this.dialogOpen() ? (this.dialogOpen.set(false), true) : false));
  private readonly backPerf = onBack(47, () => (this.perfOpen() ? (this.perfOpen.set(false), true) : false));
  private readonly backMenu = onBack(45, () => (this.menuOpen() ? (this.menuOpen.set(false), true) : false));

  protected readonly tracking = inject(TrackingStore);
  private readonly treasures = inject(TreasureStore);

  protected readonly dialogOpen = signal(false);
  protected readonly menuOpen = signal(false);
  private readonly walksUi = inject(WalksUiService);
  protected readonly removed = inject(RemovedStore);
  protected readonly perf = inject(PerfStore);
  protected readonly perfOpen = signal(false);
  protected readonly copied = signal(false);
  protected readonly perfText = computed(() => this.perf.asText(this.version()));

  /** Copie les mesures (presse-papiers, sinon sélection + execCommand). */
  protected async copyPerf(): Promise<void> {
    const text = this.perfText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.querySelector<HTMLTextAreaElement>('textarea.perf');
      ta?.select();
      document.execCommand('copy');
    }
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2500);
  }
  /** Version installée, en petit en bas du menu (elle était dans la légende jusqu'au 14/12/2026). */
  protected readonly version = signal<string | null>(null);

  constructor() {
    if (this.tracking.available) void App.getInfo().then((info) => this.version.set(info.version)).catch(() => undefined);
  }

  /** Ouvrir le menu vaut un tap en dehors : les fiches ouvertes sur la carte se ferment. */
  protected toggleMenu(): void {
    const open = !this.menuOpen();
    if (open) this.walksUi.closeMapCards.set(true);
    this.menuOpen.set(open);
  }

  protected openWalks(): void {
    this.menuOpen.set(false);
    this.walksUi.pageOpen.set(true);
  }
  protected readonly destination = signal<Destination>('downloads');
  protected readonly fileName = signal('');
  protected readonly exporting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal<ExportResult | null>(null);

  protected readonly importing = signal(false);
  protected readonly importMsg = signal<{ text: string; error: boolean } | null>(null);

  /** Sélecteur de fichiers → marches du zip ajoutées → la carte recalcule les rues. */
  protected async importZip(): Promise<void> {
    this.importMsg.set(null);
    this.importing.set(true);
    try {
      const r = await Export.importFromPicker();
      await this.treasures.mergeImport();
      await this.removed.mergeImport();
      await this.tracking.refresh();
      this.importMsg.set({ text: importMessage(r), error: false });
      setTimeout(() => this.importMsg.set(null), 6000);
    } catch (e) {
      const err = e as { code?: string; message: string };
      if (err.code !== 'CANCELLED') this.importMsg.set({ text: err.message, error: true });
    } finally {
      this.importing.set(false);
    }
  }

  protected walkCount(): number {
    return this.tracking.walks().length;
  }

  protected async open(): Promise<void> {
    this.destination.set('downloads');
    this.error.set(null);
    this.done.set(null);
    this.dialogOpen.set(true);
    try {
      this.fileName.set((await Export.suggestedFileName()).fileName);
    } catch {
      this.fileName.set('run-tolosa-donnees.zip');
    }
  }

  protected close(): void {
    if (!this.exporting()) this.dialogOpen.set(false);
  }

  protected async confirm(): Promise<void> {
    this.exporting.set(true);
    this.error.set(null);
    try {
      const result =
        this.destination() === 'downloads' ? await Export.exportToDownloads() : await Export.exportToPicker();
      this.dialogOpen.set(false);
      this.done.set(result);
      setTimeout(() => this.done.set(null), 6000);
    } catch (e) {
      const err = e as { code?: string; message: string };
      if (err.code === 'CANCELLED') {
        // sélecteur fermé sans choisir : on reste sur la popup
      } else if (err.code === 'UNSUPPORTED') {
        this.destination.set('picker');
        this.error.set(err.message);
      } else {
        this.error.set(err.message);
      }
    } finally {
      this.exporting.set(false);
    }
  }
}

export function importMessage({ imported, skipped }: ImportResult): string {
  const s = (n: number) => (n > 1 ? 's' : '');
  const added = imported === 0 ? 'Aucune nouvelle marche' : `✓ ${imported} marche${s(imported)} importée${s(imported)}`;
  return skipped === 0 ? added : `${added} (${skipped} déjà présente${s(skipped)}, gardée${s(skipped)} telle${s(skipped)} quelle${s(skipped)})`;
}
