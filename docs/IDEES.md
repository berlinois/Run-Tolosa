# Idées de features validées (à faire plus tard)

Issues d'une recherche du 30/11/2026 : applis du même genre (CityStrides, Wandrer,
TRACE Walks, Daily Wander), balades de la Mairie, office de tourisme, open data de
Toulouse Métropole et d'OpenStreetMap. Contraintes de l'appli : tout en local, 0 €,
**pas de notifications**. Chaque feature visuelle passe par des maquettes avant le code.

## 1. Trésors de Toulouse (grosse feature centrale)

Des lieux à **débloquer** en passant à moins de ~30 m pendant une marche.

- **Familles** de trésors, chacune avec un album et sa progression (« Ponts : 3 / 9 ») :
  - hôtels particuliers (142 recensés dans le Site Patrimonial Remarquable, balades patrimoniales de la Mairie) ;
  - monuments historiques (base Mérimée) ;
  - street art et fresques (Arnaud-Bernard, rue Gramat…) ;
  - sculptures (portail UrbanHist+), fontaines, portes remarquables ;
  - ponts sur la Garonne et le canal, grandes places…

  Les anciennes « quêtes » (les ponts, les places) deviennent des familles.
- **Description** de chaque trésor, tirée de Wikipédia et Wikidata. Elle reprend l'intérêt de l'idée « histoire des noms » (non retenue pour les rues), mais appliquée aux trésors : on découvre l'histoire du lieu qu'on vient de trouver.
- **Carte** : les trésors pas encore trouvés apparaissent en silhouette. Ligne dans le récap de fin de marche : « 2 trésors débloqués ».
- **Données** à vérifier et à extraire en CI, comme les rues :
  - OSM : `historic=*`, `tourism=artwork`, `amenity=fountain`, ponts, places ;
  - liens `wikidata` / `wikipedia` pour les descriptions ;
  - open data de Toulouse Métropole.

## 2. Partir à la chasse (s'appuie sur les Trésors)

- Une **popup « idée de marche »** propose **5 trésors mystères** : cartes floutées, sans dévoiler ce que c'est.
- Sous chaque carte, la **distance à pied** depuis ta position, calculée sur le réseau des rues et pas à vol d'oiseau, pour savoir si c'est faisable.
- On en choisit un. L'appli propose des trajets :
  1. **direct** ;
  2. par des **rues nouvelles** autour ;
  3. plus tard, par des **spots** du carnet (feature 3).

## 3. Carnet de spots

- Un bouton **＋** pendant la marche pour noter un endroit stylé : catégorie (vue, café, street art, architecture, banc, cour cachée…), note courte, photo. Le tout reste stocké sur le téléphone.
- Un **calque des spots** sur la carte, pour y repasser.
- **Pas** d'encart « 3 spots à moins de 800 m » à l'ouverture : avec un départ toujours depuis chez soi, ce seraient toujours les mêmes.
- **Noté le 16/12/2026, important, oublié jusque-là** : je note moi-même mes **points d'intérêt**, pour y revenir. Deux sortes :
  - un **point** (un endroit stylé) : le mécanisme reste **à définir** (où et comment le poser, ce qu'on y note) ;
  - une **rue** (parce qu'elle est cool) : un mécanisme **proche du retrait de tronçons** (bouton 🚧 barrière sur la fiche d'une rue, tronçons choisis, liste dans le menu « ⋯ », export / import), mais pour **marquer** la rue au lieu de la retirer.
  - À voir ensemble avant de faire des maquettes.

## 4. Balade générée vers des rues nouvelles

- On choisit une durée ou une distance. L'appli trace une **boucle** depuis la position actuelle, éventuellement via un parc, un spot ou un trésor.
- Deux modes :
  - **maximum de rues nouvelles** : le plus de rues jamais faites ;
  - **avancer ou finir un quartier** : on choisit un quartier (petit ou grand), et la boucle y passe par le plus de rues non validées.
- Le calcul se fait dans l'appli, sur le graphe des ~37 000 tronçons du référentiel, sans service extérieur.

## Périmètre : l'intérieur du périphérique (décidé le 23/12/2026, codé le même jour)

L'appli ne couvre plus que l'**intérieur du périphérique**, et non toute la commune de Toulouse.
Ce qui est au-delà sort de la carte et des totaux : rues, petits quartiers (dont certains sans nom,
au sud de l'A620) et trésors (Mémorial AZF, Oncopole…).

Tranché le 23/12/2026 :

- **tracé** : le périph lui-même (A620, A61, A62), voir `scripts/periph.py` ;
- **affichage** : un voile gris au-delà (maquette B), sans frontières ni noms ;
- **quartiers à cheval** : coupés au périph ; moins de 10 % dedans, ils rejoignent leur voisin ;
- **rues qui traversent** : seule leur partie intérieure compte ;
- **marche qui sort** : enregistrée normalement, rien ne compte dehors ;
- **trésors** dehors : retirés.

## Petites idées

- **Carte de chaleur**, ou « brouillard » sur les zones jamais vues. À activer depuis le menu « ⋯ » : pas besoin de l'avoir sous la main.
- Bilan « Ton année à Toulouse » : gardé, pas prioritaire.
- **Gestion des notifications** (14/12/2026, à voir plus tard) :
  - les **vibrations des trésors frôlés** deviennent pénibles dans un coin très dense comme le centre-ville. Il faudra les gérer : regrouper, limiter la fréquence ou permettre de les couper. Rien n'est décidé ;
  - une **notification au retour près du point de départ**, qui propose d'arrêter la marche.

## Non retenu

- Histoire des noms de rues dans la carte d'une rue (jamais regardée en marchant). Son principe est repris pour la description des trésors.
- Notifications de tout genre.
- Fontaines à boire, affiche de mes rues.
