import { Injectable, computed, inject, signal } from '@angular/core';
import { RecapStore } from './recap.store';

const KEY = 'run-tolosa.walkEnd';

function load(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * État « fin de marche » : une fois le récap vu (ou remis à plus tard), la marche reste
 * affichée sur la carte (trace bleue, rues gagnées en valeur, le reste estompé) et
 * « Démarrer une marche » est remplacé par la barre de fin de marche, jusqu'à « Terminer ».
 * Gardé d'un lancement à l'autre de l'appli.
 */
@Injectable({ providedIn: 'root' })
export class WalkEndService {
  private readonly recaps = inject(RecapStore);
  private readonly id = signal<string | null>(load());

  readonly walkId = this.id.asReadonly();
  /** Récap de la marche en fin de marche (null : pas d'état fin de marche, ou marche supprimée). */
  readonly recap = computed(() => {
    const id = this.id();
    return id ? (this.recaps.all().find((r) => r.walkId === id) ?? null) : null;
  });

  set(walkId: string): void {
    this.id.set(walkId);
    this.save(walkId);
  }

  /** « Terminer » : retour à la carte normale, prête pour la prochaine marche. */
  clear(): void {
    this.id.set(null);
    this.save(null);
  }

  private save(id: string | null): void {
    try {
      if (id) localStorage.setItem(KEY, id);
      else localStorage.removeItem(KEY);
    } catch {
      // Stockage indisponible : l'état ne survivra pas à un redémarrage, sans gravité.
    }
  }
}
