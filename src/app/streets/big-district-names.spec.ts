import { BIG_DISTRICT_SHORT_NAMES, bigDistrictLabel, shortBigDistrict } from './big-district-names';

describe('bigDistrictLabel', () => {
  it('nom court des 20 grands quartiers, nom officiel à défaut', () => {
    expect(Object.keys(BIG_DISTRICT_SHORT_NAMES)).toHaveLength(20);
    expect(bigDistrictLabel({ ref: '11', name: "Bonhoure / Guilheméry / Château de l'Hers / Limayrac / Côte Pavée" })).toBe('Guilheméry');
    expect(bigDistrictLabel({ ref: '99', name: 'Ailleurs' })).toBe('Ailleurs');
  });

  it('nom court depuis le nom officiel des tronçons', () => {
    expect(shortBigDistrict('Saint-Cyprien')).toBe('Saint-Cyprien');
    expect(shortBigDistrict('Lapujade / Bonnefoy / Périole / Marengo / La Colonne')).toBe('Marengo');
    expect(shortBigDistrict('Inconnu')).toBe('Inconnu');
  });
});
