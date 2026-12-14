import { TestBed } from '@angular/core/testing';
import { StreetCard } from './street-card';
import type { StreetSelection } from './street-selection';

const selection: StreetSelection = {
  name: 'Rue de la Providence', district: 'Bonhoure / Guilheméry', status: 'pink', segmentIds: ['a', 'b', 'c'],
  lengthM: 440, bestM: 240, segmentsDone: 2, passages: 3,
  lastAt: new Date(new Date().getFullYear(), 10, 26).getTime(), // année en cours : pas affichée
  halo: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: [] } },
  parts: { type: 'FeatureCollection', features: [] },
};

describe('StreetCard', () => {
  it('affiche les stats de la rue', async () => {
    const fixture = TestBed.createComponent(StreetCard);
    fixture.componentRef.setInput('selection', selection);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Rue de la Providence');
    expect(text).toContain('En cours');
    const el = fixture.nativeElement as HTMLElement;
    const tiles = [...el.querySelectorAll('.tile')].map((t) => t.textContent!.replace(/\s+/g, ' ').trim());
    expect(tiles).toEqual(['55 %meilleure marche', '3👣 passages', '26 nov.🕒 dernière fois']); // 240 / 440 m
    expect(el.querySelectorAll('.pieces i').length).toBe(3);
    expect(el.querySelectorAll('.pieces i.on').length).toBe(2);
    expect(text).toContain('2 / 3 tronçons');
  });
});
