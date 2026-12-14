import { Injectable, signal } from '@angular/core';
import type { FeatureCollection, MultiLineString } from 'geojson';
import type { QuartierShape } from './stats';

/** Petits quartiers : contours (quel quartier sous mes pieds) et tronçons de chacun (leurs rues). */
@Injectable({ providedIn: 'root' })
export class QuartiersStore {
  readonly shapes = signal<QuartierShape[] | null>(null);
  readonly segments = signal<Record<string, string[]> | null>(null);
  private loading?: Promise<void>;

  load(): Promise<void> {
    this.loading ??= Promise.all([
      fetch('streets/petits-quartiers.geojson').then((r) => (r.ok ? r.json() : null)),
      fetch('streets/petits-quartiers-troncons.json').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([fc, segs]: [FeatureCollection<MultiLineString> | null, { quartiers: Record<string, string[]> } | null]) => {
        this.shapes.set(
          (fc?.features ?? []).map((f) => ({
            name: String(f.properties?.['name'] ?? ''),
            rings: f.geometry.coordinates,
          })),
        );
        this.segments.set(segs?.quartiers ?? {});
      })
      .catch(() => undefined);
    return this.loading;
  }
}
