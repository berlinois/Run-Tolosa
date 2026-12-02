import { DestroyRef, Injectable, inject } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

/** Ferme l'élément le plus « au-dessus » ; renvoie true s'il a fermé quelque chose. */
export type BackHandler = () => boolean;

/**
 * Bouton « retour » d'Android : l'appli n'a qu'une page, sans historique de navigation.
 * Chaque écran qui s'ouvre par-dessus (album, famille, fiche, pop-up, carte de stats…)
 * déclare comment se fermer ; un retour ferme le plus haut (priorité la plus forte).
 * Rien à fermer : l'appli passe en arrière-plan, comme sur l'écran d'accueil d'une appli.
 */
@Injectable({ providedIn: 'root' })
export class BackService {
  private readonly handlers: { priority: number; fn: BackHandler }[] = [];
  private started = false;

  /** Plus la priorité est haute, plus l'élément est au-dessus (pop-up > feuille > page > carte). */
  register(priority: number, fn: BackHandler): () => void {
    const h = { priority, fn };
    this.handlers.push(h);
    this.handlers.sort((a, b) => b.priority - a.priority);
    this.start();
    return () => {
      const i = this.handlers.indexOf(h);
      if (i >= 0) this.handlers.splice(i, 1);
    };
  }

  /** Un retour : renvoie true si quelque chose a été fermé. */
  back(): boolean {
    for (const h of this.handlers) if (h.fn()) return true;
    return false;
  }

  private start(): void {
    if (this.started || !Capacitor.isNativePlatform()) return;
    this.started = true;
    void App.addListener('backButton', () => {
      if (!this.back()) void App.minimizeApp();
    });
  }
}

/** À appeler dans un composant (contexte d'injection) : se désinscrit à sa destruction. */
export function onBack(priority: number, fn: BackHandler): void {
  const off = inject(BackService).register(priority, fn);
  inject(DestroyRef).onDestroy(off);
}
