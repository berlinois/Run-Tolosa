import type { TrackPoint } from './model';

/**
 * Dénivelé à partir de la pression brute enregistrée sur chaque point (baromètre).
 *
 * Le capteur fait des sauts de ±10 à 30 m d'un point à l'autre (téléphone en poche,
 * courants d'air) : additionner chaque variation donnait des centaines de mètres sur
 * une marche plate. On prend donc la MÉDIANE de l'altitude sur une fenêtre glissante
 * de 30 s, puis on ne compte un changement qu'au-delà de 3 m (hystérésis).
 * Réglage validé sur deux marches réelles contre l'altitude IGN (RGE ALTI) :
 * 29/11 : IGN +21/−17 m, calcul +20/−13 m ; 30/11 : IGN +40/−40 m, calcul +41/−44 m.
 */
export const ELEVATION_WINDOW_MS = 30_000;
export const ELEVATION_STEP_M = 3;
/** Version du calcul (stockée dans les récaps, pour recalculer les anciens). */
export const ELEVATION_VERSION = 2;

/** Altitude barométrique (atmosphère standard), en mètres. Seules les variations comptent. */
export function pressureAltitude(hPa: number): number {
  return 44_330 * (1 - Math.pow(hPa / 1013.25, 0.1903));
}

export function elevationFromPressure(points: readonly TrackPoint[]): { ascentM: number; descentM: number } | null {
  const samples = points.filter((p) => p.hPa !== undefined && p.hPa > 0).map((p) => ({ t: p.t, z: pressureAltitude(p.hPa!) }));
  if (samples.length < 2) return null;
  const half = ELEVATION_WINDOW_MS / 2;
  const smooth: number[] = [];
  let lo = 0, hi = 0;
  for (let i = 0; i < samples.length; i++) {
    while (samples[lo].t < samples[i].t - half) lo++;
    while (hi + 1 < samples.length && samples[hi + 1].t <= samples[i].t + half) hi++;
    smooth.push(median(samples.slice(lo, hi + 1).map((s) => s.z)));
  }
  let ascentM = 0, descentM = 0, ref = smooth[0];
  for (const z of smooth) {
    const d = z - ref;
    if (d >= ELEVATION_STEP_M) { ascentM += d; ref = z; }
    else if (d <= -ELEVATION_STEP_M) { descentM -= d; ref = z; }
  }
  return { ascentM: Math.round(ascentM), descentM: Math.round(descentM) };
}

function median(v: number[]): number {
  v.sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
