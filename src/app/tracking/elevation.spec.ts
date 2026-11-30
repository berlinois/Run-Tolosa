import { elevationFromPressure, pressureAltitude } from './elevation';
import type { TrackPoint } from './model';

/** hPa correspondant à une altitude (inverse de pressureAltitude). */
const hPaAt = (z: number) => 1013.25 * Math.pow(1 - z / 44_330, 1 / 0.1903);
/** Une mesure par seconde, altitude donnée par `z(t en s)`, avec des sauts de capteur. */
const walk = (seconds: number, z: (s: number) => number, spikes = 0): TrackPoint[] =>
  Array.from({ length: seconds }, (_, s) => {
    const spike = spikes && s % 7 === 0 ? (s % 14 === 0 ? spikes : -spikes) : 0;
    return { t: s * 1000, lat: 43.6, lon: 1.44, acc: 5, hPa: hPaAt(z(s) + spike) };
  });

describe('elevationFromPressure', () => {
  it('altitude barométrique cohérente', () => {
    expect(pressureAltitude(1013.25)).toBeCloseTo(0, 5);
    expect(pressureAltitude(hPaAt(150))).toBeCloseTo(150, 1);
  });

  it('marche plate avec des sauts de capteur de ±25 m : quasiment pas de dénivelé', () => {
    const e = elevationFromPressure(walk(1800, () => 150, 25))!;
    expect(e.ascentM).toBeLessThanOrEqual(3);
    expect(e.descentM).toBeLessThanOrEqual(3);
  });

  it('montée de 20 m puis descente de 20 m, malgré le bruit', () => {
    const z = (s: number) => (s < 600 ? 150 : s < 1200 ? 150 + ((s - 600) / 600) * 20 : 170 - ((s - 1200) / 600) * 20);
    const e = elevationFromPressure(walk(1800, z, 20))!;
    // Le seuil de 3 m peut « manger » jusqu'à un pas au sommet et en bas.
    expect(e.ascentM).toBeGreaterThanOrEqual(14);
    expect(e.ascentM).toBeLessThanOrEqual(23);
    expect(e.descentM).toBeGreaterThanOrEqual(14);
    expect(e.descentM).toBeLessThanOrEqual(23);
  });

  it('sans baromètre : pas de dénivelé', () => {
    expect(elevationFromPressure([{ t: 0, lat: 43.6, lon: 1.44, acc: 5 }])).toBeNull();
  });
});
