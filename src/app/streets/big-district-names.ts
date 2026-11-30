/**
 * Nom court de chacun des 20 grands quartiers (numéro officiel → nom le plus connu).
 * Le nom officiel aligne jusqu'à 8 quartiers (« Fontaine-Lestang / Arènes / Bagatelle… »)
 * et donnait des étiquettes énormes qui se chevauchaient. Choisis ensemble (validés).
 */
export const BIG_DISTRICT_SHORT_NAMES: Readonly<Record<string, string>> = {
  '1': 'Capitole',
  '2': 'Compans-Caffarelli',
  '3': 'Les Chalets',
  '4': 'Marengo',
  '5': 'Saint-Michel',
  '6': 'Saint-Cyprien',
  '7': 'Sept Deniers',
  '8': 'Minimes',
  '9': 'Borderouge',
  '10': 'Jolimont',
  '11': 'Guilheméry',
  '12': 'Montaudran',
  '13': 'Rangueil',
  '14': 'Saint-Simon',
  '15': 'Croix-de-Pierre',
  '16': 'Arènes',
  '17': 'Mirail',
  '18': 'Lardenne',
  '19': 'Cartoucherie',
  '20': 'Purpan',
};

/** Nom affiché d'un grand quartier : le nom court, ou le nom officiel à défaut. */
export function bigDistrictLabel(props: { name?: unknown; ref?: unknown } | null | undefined): string {
  return BIG_DISTRICT_SHORT_NAMES[String(props?.ref ?? '')] ?? String(props?.name ?? '');
}

/** Nom officiel (propriété `district` des tronçons) → numéro du grand quartier. */
const REF_BY_OFFICIAL: Readonly<Record<string, string>> = {
  "Capitole / Arnaud Bernard / Carmes": '1',
  "Amidonniers / Compans-Caffarelli / Brouardel": '2',
  "Les Chalets / Bayard / Belfort / Saint-Aubin / Dupuy": '3',
  "Lapujade / Bonnefoy / Périole / Marengo / La Colonne": '4',
  "Saint-Michel / Saint-Agne / Empalot / Le Busca / Île du Ramier / Montplaisir": '5',
  "Saint-Cyprien": '6',
  "Sept Deniers / Ginestous-Sesquières / Lalande": '7',
  "Minimes / Barrière de Paris / Ponts-Jumeaux / La Vache / Raisin / Fondeyre": '8',
  "Trois Cocus / Borderouge / Croix-Daurade / Paleficat / Grand Selve": '9',
  "Jolimont / Soupetard / Roseraie / Gloire / Gramont / Amouroux": '10',
  "Bonhoure / Guilheméry / Château de l'Hers / Limayrac / Côte Pavée": '11',
  "Pont des Demoiselles / Ormeau/ Montaudran / La Terrasse / Malepère": '12',
  "Rangueil / Sauzelong / Jules-Julien / Pech-David / Pouvourville": '13',
  "Saint-Simon / Lafourguette / Oncopole - Campus Santé du Futur": '14',
  "Croix-de-Pierre / Route d'Espagne": '15',
  "Fontaine-Lestang / Arènes / Bagatelle / Papus / Tabar / Bordelongue / Mermoz / La Faourette": '16',
  "Mirail-Université / Reynerie / Bellefontaine": '17',
  "Lardenne / Pradettes / Basso-Cambo": '18',
  "Casselardit / Fontaine-Bayonne / Cartoucherie": '19',
  "Arènes Romaines / Ancely / Saint-Martin du Touch / Purpan": '20',
};

/** Nom court à partir du nom officiel (carte de détail d'une rue). */
export function shortBigDistrict(official: string): string {
  return BIG_DISTRICT_SHORT_NAMES[REF_BY_OFFICIAL[official] ?? ''] ?? official;
}
