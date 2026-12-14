import { Injectable, signal } from '@angular/core';

/** Une durée mesurée sur le téléphone. */
export interface PerfEntry {
  label: string;
  ms: number;
  at: number;
}

const KEY = 'run-tolosa.mesures';
const MAX = 40;

/**
 * Mesures de vitesse (14/12/2026) : durée des calculs lourds sur le vrai téléphone (démarrage,
 * retrait de tronçons), gardées dans localStorage et affichées dans le menu « ⋯ » (PerfSheet),
 * pour décider s'il faut garder ces calculs en cache.
 */
@Injectable({ providedIn: 'root' })
export class PerfStore {
  readonly entries = signal<PerfEntry[]>(read());

  /** Enregistre une durée. Appelable depuis un `computed` : l'écriture est différée (microtâche). */
  record(label: string, ms: number): void {
    const entry = { label, ms: Math.round(ms), at: Date.now() };
    queueMicrotask(() => {
      this.entries.update((list) => [...list, entry].slice(-MAX));
      try {
        localStorage.setItem(KEY, JSON.stringify(this.entries()));
      } catch {
        // Stockage indisponible : la mesure reste pour cette session.
      }
    });
  }

  /** Enregistre le temps écoulé depuis `t0` jusqu'à l'écran redessiné (image suivante). */
  untilPainted(label: string, t0: number): void {
    requestAnimationFrame(() => setTimeout(() => this.record(label, performance.now() - t0)));
  }

  /** Texte à copier-coller : une ligne par mesure. */
  asText(version: string | null): string {
    const head = `Run Tolosa v${version ?? '?'} · ${navigator.userAgent}`;
    const lines = this.entries().map((e) => `${new Date(e.at).toLocaleString('fr-FR')} | ${e.label} | ${e.ms} ms`);
    return [head, ...lines].join('\n');
  }

  /** Exécute `f` et enregistre sa durée. */
  time<T>(label: string, f: () => T): T {
    const t = performance.now();
    const out = f();
    this.record(label, performance.now() - t);
    return out;
  }

  clear(): void {
    this.entries.set([]);
    try {
      localStorage.removeItem(KEY);
    } catch {
      // rien à effacer
    }
  }
}

function read(): PerfEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
