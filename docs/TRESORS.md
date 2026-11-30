# Trésors de Toulouse : inventaire des familles possibles

Sonde OpenStreetMap du 30/11/2026 sur la commune de Toulouse (`scripts/probe-treasures.mjs`,
workflow d'extraction, option `tresors`). Liste brute complète : `docs/tresors-sonde.json`.

Colonne « fiche » : lieux qui ont une fiche Wikidata ou Wikipédia. C'est la source de la **description** du trésor.

## Familles proposées

| Famille | Lieux | Fiche | Qualité des données | Exemples |
|---|---|---|---|---|
| 🌉 Ponts et passerelles | ~50 (64 bruts) | 13 | Bonne. Écarter les ponts autoroutiers et ferroviaires | Pont Neuf, Saint-Pierre, Saint-Michel, des Catalans, Ponts-Jumeaux, Passerelle des Soupirs |
| 🏛️ Hôtels particuliers | ~45 | 35 | Très bonne. Écarter Hôtel de Ville, de Région, de Police… | Hôtel d'Assézat, de Bernuy, du Vieux-Raisin, Dumay, de Pierre |
| ⛪ Églises, chapelles et couvents | ~60 historiques (109 bruts) | 71 | Bonne. Dédoublonner, garder le patrimoine | Saint-Sernin, Jacobins, Daurade, Dalbade, Taur, Gésu |
| 🗿 Statues et sculptures | 91 nommées (+ 68 sans nom) | 9 | Moyenne. Description à tirer du nom et de l'artiste | Héraklès archer, Jean Jaurès, Riquet, Nougaro, Saint-Exupéry |
| 🕯️ Monuments et mémoriaux | ~43 (dont 8 plaques) | 8 | Moyenne | Colonne du 10 avril 1814, Mémorial AZF, Monument à la Résistance |
| ⛲ Fontaines | 11 nommées (+ 67 sans nom) | 3 | Bonne pour les nommées | Griffoul, Trinité, Clémence Isaure, Boulbonne, Wallace |
| 🖼️ Musées | ~22 | 16 | Très bonne | Augustins, Saint-Raymond, Labit, Bemberg, Vieux-Toulouse |
| 🏰 Châteaux et vestiges | ~20 | 11 | Bonne | Château de la Reynerie, Castel-Gesta, Amphithéâtre de Purpan, Rempart gallo-romain, Barbacane |
| ⚓ Canal du Midi et de Brienne | ~10 (écluses, ports, pont-canal) | 3 | Faible dans OSM, à compléter | Écluse Saint-Pierre, Saint-Michel, Port de l'Embouchure, Pont-canal des Herbettes |
| 🎨 Street art | 9 nommés (+ 15 sans nom) | 1 | **Faible** dans OSM : il faut une autre source | Ponts-Jumeaux, Arnaud-Bernard, rue Gramat |
| ⬜ Grandes places | 271 noms bruts | 17 | À trier à la main (~30 vraies places) | Capitole, Saint-Georges, Wilson, Dupuy, Daurade |

**Monuments historiques** : 163 lieux, dont 156 avec une fiche. Ce n'est pas une famille à part : ils recoupent les autres (églises, hôtels, châteaux…). On les affiche plutôt comme un **badge « Monument historique »** sur le trésor. Les rares qui ne tombent dans aucune famille (Bassin de Radoub, Collège de Foix, Greniers du Chapitre…) forment une petite famille « Patrimoine classé ».

## Décisions (30/11/2026)

- **Familles retirées** : Marchés, Cimetières.
- **Mémoriaux** : gardés. Le périmètre de l'appli est la commune entière, pas seulement l'intérieur du périphérique : le Mémorial AZF (Oncopole) en fait partie.
- **Badge « Monument historique »** : validé.
- **Street art** : famille **prioritaire**. OSM est trop pauvre, il faut chercher toutes les sources possibles (voir ci-dessous).

## Écartés

- Arbres remarquables : seulement 3 dans OSM.
- Kiosques et lavoirs : 4 lieux, dont des commerces.
- Pièces de la Cité de l'espace : site payant, on ne « passe » pas devant.
- Marchés et cimetières (décision du 30/11).

## À refaire

Les **places** (271 au premier passage) et les **points de vue** ont échoué au second passage, à cause d'Overpass saturé. Il faut relancer la sonde.

## Total

Entre **450 et 550 trésors** selon le tri, sur toute la commune. Environ la moitié ont une fiche pour leur description. Les autres auront une description courte construite à partir des données OSM (artiste, date, type).
