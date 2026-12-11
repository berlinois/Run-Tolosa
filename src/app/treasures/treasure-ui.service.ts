import { Injectable, signal } from '@angular/core';
import type { TreasureView } from './treasure.store';

/** État partagé de l'interface des trésors. */
@Injectable({ providedIn: 'root' })
export class TreasureUiService {
  /** Album ouvert, et famille affichée (null = liste des familles). */
  readonly albumOpen = signal(false);
  readonly family = signal<string | null>(null);
  /** Fiche d'un trésor ouverte depuis l'album, un récap ou Mes marches. */
  readonly sheet = signal<string | null>(null);
  /** Trésor sélectionné sur la carte (tap sur son icône). */
  readonly mapSelection = signal<string | null>(null);
  /** Pop-up « Trésor trouvé » (après « Je l'ai vu »). */
  readonly found = signal<TreasureView | null>(null);
  /** Bouton 💎 des trésors frôlés affiché : le bouton Focus se place au-dessus. */
  readonly fabShown = signal(false);
}
