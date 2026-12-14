import { Injectable, computed, signal } from '@angular/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { removedKey, type RemovedPiece } from './removed';

const PATH = 'removed-segments.json';
/** Déposé par l'import d'un zip (WalkZipImporter.java), fusionné puis effacé. */
const IMPORT_PATH = 'removed-segments.import.json';

/** Tronçons retirés à la main (removed.ts), gardés sur le téléphone. */
@Injectable({ providedIn: 'root' })
export class RemovedStore {
  readonly pieces = signal<RemovedPiece[]>([]);
  /** Tous les tronçons OSM retirés. */
  readonly ids = computed<ReadonlySet<string>>(() => new Set(this.pieces().flatMap((p) => p.segmentIds)));
  /** Empreinte de la liste (removedKey) : change à chaque retrait ou « Remettre ». */
  readonly key = computed(() => removedKey(this.ids()));
  /** Page « Tronçons retirés » ouverte (menu « … »). */
  readonly pageOpen = signal(false);
  /** Tronçons à montrer sur la carte depuis la page de gestion. */
  readonly preview = signal<string[] | null>(null);
  private loading?: Promise<void>;

  load(): Promise<void> {
    this.loading ??= Filesystem.readFile({ path: PATH, directory: Directory.Data, encoding: Encoding.UTF8 })
      .then(({ data }) => {
        const f = JSON.parse(data as string) as { pieces?: RemovedPiece[] };
        this.pieces.set(f.pieces ?? []);
      })
      .catch(() => undefined)
      .then(() => this.mergeImport());
    return this.loading;
  }

  /**
   * Après l'import d'un zip : ajoute ses tronçons retirés. Rien n'est remis : un tronçon déjà
   * retiré sur le téléphone (même en partie) garde son retrait d'ici.
   */
  async mergeImport(): Promise<void> {
    let data: string;
    try {
      data = (await Filesystem.readFile({ path: IMPORT_PATH, directory: Directory.Data, encoding: Encoding.UTF8 })).data as string;
    } catch {
      return; // rien à importer
    }
    try {
      const incoming = (JSON.parse(data) as { pieces?: RemovedPiece[] }).pieces ?? [];
      const ids = this.ids();
      const fresh = incoming.filter((p) => Array.isArray(p.segmentIds) && p.segmentIds.length && !p.segmentIds.some((id) => ids.has(id)));
      if (fresh.length) await this.add(fresh);
    } catch (e) {
      console.warn('Tronçons retirés importés illisibles', e);
    }
    await Filesystem.deleteFile({ path: IMPORT_PATH, directory: Directory.Data }).catch(() => undefined);
  }

  add(list: RemovedPiece[]): Promise<void> {
    const keys = new Set(list.map((p) => p.key));
    this.pieces.update((all) => [...all.filter((p) => !keys.has(p.key)), ...list]);
    return this.save();
  }

  restore(keys: readonly string[]): Promise<void> {
    const k = new Set(keys);
    this.pieces.update((all) => all.filter((p) => !k.has(p.key)));
    return this.save();
  }

  private async save(): Promise<void> {
    try {
      await Filesystem.writeFile({ path: PATH, directory: Directory.Data, encoding: Encoding.UTF8, data: JSON.stringify({ pieces: this.pieces() }) });
    } catch (e) {
      console.warn('Tronçons retirés : enregistrement impossible', e);
    }
  }
}
