import { TestBed } from '@angular/core/testing';
import { DistrictCard } from './district-card';
import type { DistrictStats } from './district-stats';

const stats: DistrictStats = {
  name: 'Guilheméry', kind: 'small', totalM: 12_000, goldM: 1_500, doneM: 2_000,
  streets: 40, goldStreets: 6, pinkStreets: 3, segments: { gold: 20, pink: 5, none: 94 },
  walks: 4, lastAt: new Date(2026, 10, 27).getTime(),
};

describe('DistrictCard', () => {
  it('affiche les stats du quartier', async () => {
    const fixture = TestBed.createComponent(DistrictCard);
    fixture.componentRef.setInput('stats', stats);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Guilheméry');
    expect(text).toContain('15 % validé'); // 6 / 40 rues
    expect(text).toContain('23 % parcouru'); // 9 / 40 rues
    expect(text).toContain('40 rues · 12,0 km');
    expect(text).toContain('6 / 40'); // rues dorées
    expect(text).toContain('9 / 40'); // rues parcourues
    expect(text).toContain('20 dorés · 5 roses · 94 non faits');
  });

  it('les boutons Tout / Faites / À faire changent le filtre', async () => {
    const fixture = TestBed.createComponent(DistrictCard);
    fixture.componentRef.setInput('stats', stats);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.seg button')];
    expect(buttons.map((b) => b.textContent!.trim())).toEqual(['Tout', '✓ Faites', '○ À faire']);
    expect(fixture.componentInstance.filter()).toBe('all');
    buttons[2].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.filter()).toBe('todo');
    expect(buttons[2].classList).toContain('on');
    expect(buttons[2].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[0].classList).not.toContain('on');
  });
});
