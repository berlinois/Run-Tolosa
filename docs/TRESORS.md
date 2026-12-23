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
- **Mémoriaux** : gardés. Jusqu'ici, le périmètre de l'appli était la commune entière, et le Mémorial AZF (Oncopole) en faisait partie. **Depuis le 23/12/2026**, l'appli ne couvre que l'intérieur du périphérique : `scripts/periph.py` retire les trésors du dehors (le Mémorial AZF en sort).
- **Badge « Monument historique »** : validé.
- **Lieux de même nom** (23/12/2026) : deux objets OSM de même nom ne sont regroupés en un trésor (un pont en tronçons) que s'ils sont à moins de **300 m**. Avant, les deux « Église Saint-Joseph » (Lespinet et Balma) donnaient un seul trésor à mi-chemin, là où il n'y a rien ; de même pour les Fontaines Wallace, les Monuments aux morts, etc.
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

## Street art : sources (sonde du 30/11/2026)

Script `scripts/probe-street-art.mjs`, résultat brut dans `docs/street-art-sonde.json`.

| Source | Œuvres | Licence | Ce qu'on en tire |
|---|---|---|---|
| OpenStreetMap | **25** géolocalisées, dont 10 nommées | ODbL, libre | Base de départ : Justice Wall (Snake), Taroe, Mademoiselle Kat, 100taur, TKO, Pyquet (Beatles « Rain »)… |
| Wikimedia Commons | ~100 photos de graffitis, presque toutes **sans position** et rarement des œuvres (graffitis sur des maisons, friches) | Libre | Peu exploitable comme liste. Quelques photos pour illustrer |
| Mairie, page « Art urbain » | Grandes fresques des festivals Rose Béton 2016 et 2019 (Aryz, Miss Van, Reso, Mondé, Hense, Mademoiselle Kat, Rero, ECB…) | Faits publics | À saisir à la main, avec les adresses des blogs, puis à géocoder (Base Adresse Nationale) |
| Blogs (Lucky Sophie 2023, Le Bout du Monde, Mordue de voyages) | Adresses précises : Miss Van (5 rue du Pont de Tounis), Hense (6 rue Sainte-Anne), Taroe (20 rue des Bûchers), Mademoiselle Kat (5 rue Sainte-Ursule), Aryz (Pont des Demoiselles), ECB (Empalot), Chimères des Anges (Minimes)… | Faits publics | Idem. Certaines œuvres ont disparu : à vérifier sur place |
| **Street Art Cities** | **345 œuvres** avec position, photo et artiste | **Accord écrit obligatoire** hors recherche universitaire | La meilleure source. Leur demander l'autorisation pour un usage personnel non commercial |
| Carnet de spots (feature à venir) | Celles que tu trouves | À toi | Un spot de catégorie « street art » devient un trésor perso. Possibilité de l'ajouter à OSM |

**Plan proposé** : OSM (25) + saisie des fresques connues (~40) dès maintenant, soit environ 60 œuvres. On passe à ~345 si Street Art Cities donne son accord, et la famille grossit avec tes propres spots.

## Street Art Cities : données récupérées (export du 30/11/2026)

Leur accord écrit couvre un usage personnel non commercial, **vignettes comprises**. L'import se fait avec `node scripts/import-street-art-cities.mjs <export.json> <date>`. Le script garde les entrées situées dans la commune (contours des grands quartiers) et écrit `docs/street-art-cities-toulouse.json` : identifiant, type, statut, titre, position, adresse, grand quartier, vignette (`thumb`) et lien vers la fiche (`href`).

- **L'export complet** contient 2 659 entrées, dont tout le Sud de la France. **356 sont dans la commune** : 353 œuvres et 3 lieux (le mur de la rue Gramat, le mur libre des Ponts-Jumeaux, le pont de l'Oncopole).
- **239 œuvres sont visibles**, toutes avec une vignette. Environ 185 ont un vrai titre (pas « Untitled », « Unknown » ni « Portrait »). Les 114 autres sont « retirées » (effacées ou recouvertes) : on les écarte.
- **195 lieux physiques distincts** : les œuvres à moins de 25 m l'une de l'autre sont regroupées.
- **Sous-collections possibles** (affichage seulement : le street art reste une seule famille, au même niveau que les autres) :
  - séries d'artistes : 28 « Petits clowns », 14 mosaïques Quetzalcoatl / Alien, 9 de la série numérotée « N°3xx », 4 « TLS_ / DEAF », 3 « Moot Moot » ;
  - grands murs : avenue des États-Unis, rue de Fenouillet, rue Gramat, pont de l'Oncopole, place du Peyrou.
- **Recoupement avec OSM** : 9 des 25 œuvres OSM sont déjà dans Street Art Cities. Les 16 autres s'ajoutent.

**Mises à jour** : Street Art Cities enverra régulièrement de nouveaux exports. Relancer le script avec le nouveau fichier affiche trois listes : les œuvres ajoutées, celles disparues de l'export et les changements de statut (active ↔ retirée). Le fichier est ensuite remplacé. Une œuvre déjà débloquée qui disparaît de l'export reste dans l'album, avec la mention « effacée » (décision du 30/11/2026).

**Sur la fiche d'un trésor street art** : la vignette, un titre de remplacement pour les œuvres sans titre (par exemple « Fresque du 9 rue du Canard »), un bouton « Voir sur Street Art Cities » et la mention « Source : Street Art Cities ».

**Version** : la feature Trésors ouvrira la **version 1.0** de l'appli.

## Expérience dans l'appli (décisions du 01/12/2026, maquettes)

- **Sur la carte** : un trésor à trouver est discret. En vue ville, c'est un point gris presque invisible. En zoom quartier, c'est la silhouette noire, très pâle, de l'icône de sa famille. Un trésor trouvé est un médaillon blanc cerclé d'or. Un bouton « 💎 Trésors » sous Parcs ouvre l'album.
- **En approche, pendant une marche** : la silhouette se marque de plus en plus. Tout près, un halo doré apparaît sur les rues autour, avec un bandeau « Un trésor tout près ».
- **Frôlé, pas débloqué** : passer à **moins de 50 m** d'un trésor ne le débloque pas. Il devient « frôlé » et une icône 💎 brillante apparaît à l'écran (pas sur la carte), avec un compteur s'il y en a plusieurs. Un tap affiche le trésor :
  - « Je l'ai vu » : il est débloqué (pop-up « Trésor trouvé ») ;
  - « Pas vu » : il reste à trouver, pour le chercher une autre fois ;
  - sans réponse : on peut l'ignorer (marche sans chercher de trésor).
- **Fin de marche** : avant le récap, l'appli redemande « vu / pas vu » pour chaque trésor frôlé sans réponse. Sans réponse, il reste « frôlé » et on pourra répondre depuis l'album.
- **Récap à deux niveaux** : une feuille compacte en bas avec l'essentiel (rues, trésors, record). Elle s'agrandit en plein écran pour toutes les stats par section : rues, trésors, records et stat rigolote, quartiers, effort.
- **Icônes des familles** : à valider famille par famille (proposition pré-remplie).
