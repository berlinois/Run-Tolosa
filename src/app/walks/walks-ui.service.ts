import { Injectable, signal } from '@angular/core';

/** État partagé de la feature « Mes marches » (page ouverte, marche affichée seule sur la carte). */
@Injectable({ providedIn: 'root' })
export class WalksUiService {
  readonly pageOpen = signal(false);
  /** Trace d'une marche à montrer seule sur la carte (« Voir sur la carte »). */
  readonly focus = signal<{ walkId: string; trace: [number, number][] } | null>(null);
  /** Petit quartier à ouvrir sur la carte (bloc Toulouse), consommé par la carte. */
  readonly quartier = signal<string | null>(null);
  /** Marche à revivre sur la carte (« ✨ Revivre la marche »), consommée par la carte. */
  readonly replay = signal<{ walkId: string; trace: [number, number][] } | null>(null);
  /** Animation « Revivre la marche » en cours (les boutons du bas s'effacent). */
  readonly replaying = signal(false);
  /** Trace de la dernière marche revécue (« ✨ Revoir » d'une ancienne marche sans récap). */
  readonly lastReplayTrace = signal<[number, number][] | null>(null);
}
