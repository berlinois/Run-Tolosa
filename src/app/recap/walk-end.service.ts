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
  /**
   * Marche revécue depuis Mes marches : elle reste en valeur, comme en fin de marche, jusqu'à
   * « ✕ Fermer ». Pas gardée d'un lancement à l'autre (décision du 02/12/2026).
   */
  private readonly viewed = signal<string | null>(null);
  readonly viewedId = this.viewed.asReadonly();
  /** Récap de la marche en fin de marche (null : pas d'état fin de marche, ou marche supprimée). */
  readonly recap = computed(() => {
    const id = this.id();
    return id ? (this.recaps.all().find((r) => r.walkId === id) ?? null) : null;
  });

  /**
   * Barre du bas : la marche revécue d'abord, sinon la fin de marche. recap peut manquer
   * (ancienne marche sans récap) : la barre n'a alors que ses boutons.
   */
  readonly bar = computed(() => {
    const viewed = this.viewed();
    const mode: 'view' | 'end' | null = viewed ? 'view' : this.recap() ? 'end' : null;
    if (!mode) return null;
    const recap = mode === 'view' ? (this.recaps.all().find((r) => r.walkId === viewed) ?? null) : this.recap();
    return { mode, walkId: (mode === 'view' ? viewed : this.id())!, recap };
  });

  /** Marche revécue depuis Mes marches (null : on la ferme). */
  view(walkId: string | null): void {
    this.viewed.set(walkId);
  }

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
