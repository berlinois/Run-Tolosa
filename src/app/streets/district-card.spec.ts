import { TestBed } from '@angular/core/testing';
import { DistrictCard } from './district-card';
import type { DistrictStats } from './district-stats';

const stats: DistrictStats = {
  name: 'Guilheméry', kind: 'small', totalM: 12_000, goldM: 1_500, doneM: 2_000,
  streets: 40, goldStreets: 6, pinkStreets: 3, segments: { gold: 20, pink: 5, none: 94 },
  walks: 4, lastAt: new Date(2026, 10, 27).getTime(), finishedAt: null,
};

describe('DistrictCard', () => {
  it('affiche les stats du quartier', async () => {
    const fixture = TestBed.createComponent(DistrictCard);
    fixture.componentRef.setInput('stats', stats);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Guilheméry');
    const tiles = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.tile')].map((t) => t.textContent!.replace(/\s+/g, ' ').trim());
    expect(tiles).toEqual(['6★ dorées', '3● roses', '31○ à faire']);
    expect(text).toContain('23 % des 40 rues'); // 9 / 40 rues parcourues
    expect(text).toContain('👟 4 marches');
    expect(text).toContain('📏 2,0 / 12,0 km');
    expect(text).not.toContain('Tronçons');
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

  it('quartier fini : « ★ Quartier fini le … » à la place de la barre', async () => {
    const fixture = TestBed.createComponent(DistrictCard);
    fixture.componentRef.setInput('stats', { ...stats, goldStreets: 40, pinkStreets: 0, finishedAt: new Date(new Date().getFullYear(), 0, 2).getTime() });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.finished')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('★ Quartier fini le 2 janv. · 40 rues');
    expect(el.querySelector('.bar')).toBeNull();
  });
});
