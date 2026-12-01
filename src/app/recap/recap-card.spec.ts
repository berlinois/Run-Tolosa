import { TestBed } from '@angular/core/testing';
import { RecapCard } from './recap-card';
import type { WalkRecap } from './recap.model';

const recap: WalkRecap = {
  walkId: 'w', startedAt: 0, endedAt: 42 * 60_000, durationMs: 42 * 60_000, distanceM: 3400,
  noneToPink: 9, noneToGold: 4, pinkToGold: 2, quartiers: ['Guilheméry', 'Bonhoure', 'Côte Pavée'], newQuartiers: ['Côte Pavée'],
  steps: 4812, ascentM: 23.4, descentM: 18.9,
  toulouseBefore: 0.0213, toulouseAfter: 0.0231, trace: [[1.46, 43.6], [1.45, 43.605], [1.442, 43.608]],
  record: { id: 'record-longest', family: 'record', icon: '🏆', text: 'Ta plus longue marche jusqu\'ici : 3,4 km.' },
  fun: { id: 'pont-neuf', family: 'equivalence', icon: '🌉', text: 'Tu as marché 15 Pont-Neuf bout à bout.' },
  shown: false,
};

describe('RecapCard', () => {
  it('affiche durée, distance, transitions, record, stat rigolote et progression', async () => {
    const fixture = TestBed.createComponent(RecapCard);
    fixture.componentRef.setInput('recap', recap);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    // Niveau 1 : l'essentiel, puis « Toutes les stats ».
    const short = el.textContent!.replace(/\s+/g, ' ');
    expect(short).toContain('42 min · 3,4 km');
    expect(short).toContain('💎 0');
    expect(short).not.toContain('15 Pont-Neuf');
    [...el.querySelectorAll('button')].find((b) => b.textContent!.includes('Toutes les stats'))!.click();
    await fixture.whenStable();
    const text = el.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('42 min · 3,4 km');
    expect(text).toContain('Guilheméry → Bonhoure → Côte Pavée');
    expect(text).toContain('+9');
    expect(text).toContain('+4');
    expect(text).toContain('+2');
    expect(text).toContain('Record !');
    expect(text).toContain('15 Pont-Neuf');
    expect(text).toContain('Nouveau quartier : Côte Pavée');
    expect(text).toContain('+0,18 %');
    expect(text).toContain('de Toulouse (total 2,31 %)');
    expect(text).toMatch(/4,9\s*km\/h/);
    expect(text).toMatch(/4\s812\s*pas/);
    expect(text).toMatch(/\+23 m/);
  });
});
