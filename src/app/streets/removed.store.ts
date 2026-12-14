import { Injectable, computed, signal } from '@angular/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { RemovedPiece } from './removed';

const PATH = 'removed-segments.json';

/** Tronçons retirés à la main (removed.ts), gardés sur le téléphone. */
@Injectable({ providedIn: 'root' })
export class RemovedStore {
  readonly pieces = signal<RemovedPiece[]>([]);
  /** Tous les tronçons OSM retirés. */
  readonly ids = computed<ReadonlySet<string>>(() => new Set(this.pieces().flatMap((p) => p.segmentIds)));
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
      .catch(() => undefined);
    return this.loading;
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
