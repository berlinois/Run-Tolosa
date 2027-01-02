import { Injectable, signal } from '@angular/core';
import type { FeatureCollection, MultiLineString, MultiPolygon, Polygon } from 'geojson';
import type { QuartierShape } from './stats';
import { bigShapes, districtMembership, smallShapes, type DistrictMembership } from '../streets/district-membership';
import type { Streets } from '../streets/streets';

/**
 * Quartiers : contours (quel quartier sous mes pieds) et tronçons de chacun, par la règle unique de
 * district-membership.ts (milieu du tronçon dans le contour affiché), pour les petits et les grands.
 */
@Injectable({ providedIn: 'root' })
export class QuartiersStore {
  /** Petits quartiers. */
  readonly shapes = signal<QuartierShape[] | null>(null);
  /** Grands quartiers. */
  readonly bigShapes = signal<QuartierShape[] | null>(null);
  private loading?: Promise<void>;
  private readonly memo = new WeakMap<Streets, { small?: [QuartierShape[], DistrictMembership]; big?: [QuartierShape[], DistrictMembership] }>();

  load(): Promise<void> {
    this.loading ??= Promise.all([
      fetch('streets/petits-quartiers.geojson').then((r) => (r.ok ? r.json() : null)),
      fetch('streets/grands-quartiers.geojson').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([small, big]: [FeatureCollection<MultiLineString> | null, FeatureCollection<Polygon | MultiPolygon> | null]) => {
        this.shapes.set(smallShapes(small));
        this.bigShapes.set(bigShapes(big));
      })
      .catch(() => undefined);
    return this.loading;
  }

  /** Tronçons des petits quartiers (null tant que les contours ne sont pas chargés). Calculé une fois par référentiel. */
  small(streets: Streets): DistrictMembership | null {
    return this.membership(streets, 'small', this.shapes());
  }

  /** Tronçons des grands quartiers. */
  big(streets: Streets): DistrictMembership | null {
    return this.membership(streets, 'big', this.bigShapes());
  }

  private membership(streets: Streets, kind: 'small' | 'big', shapes: QuartierShape[] | null): DistrictMembership | null {
    if (!shapes) return null;
    const m = this.memo.get(streets) ?? this.memo.set(streets, {}).get(streets)!;
    const hit = m[kind];
    if (hit && hit[0] === shapes) return hit[1];
    const res = districtMembership(streets, shapes);
    m[kind] = [shapes, res];
    return res;
  }
}
