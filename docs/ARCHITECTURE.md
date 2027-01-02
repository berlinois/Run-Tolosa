# Architecture de Run Tolosa

## Vue d'ensemble

```
┌──────────────────────────── Téléphone Android ────────────────────────────┐
│                                                                            │
│  ┌─ Natif (Java) ───────────────────┐     ┌─ WebView (Angular) ─────────┐  │
│  │ TrackingPlugin                   │     │                             │  │
│  │  └ TrackingService               │     │ TrackImportService          │  │
│  │    (foreground service, notif)   │     │   lit les traces terminées  │  │
│  │    GPS fused toutes les 2 s      │     │            │                │  │
│  │            │                     │     │            ▼                │  │
│  │            ▼                     │     │ MatchingService             │  │
│  │  tracks/2026-11-27_0712.jsonl ───┼────▶│   point GPS → tronçon       │  │
│  │  (1 ligne JSON par point)        │     │   (index spatial rbush)     │  │
│  └──────────────────────────────────┘     │            │                │  │
│                                           │            ▼                │  │
│  Assets embarqués (lecture seule)         │ CoverageStore               │  │
│   streets/toulouse.geojson ──────────────▶│   coverage.json             │  │
│                                           │   {segmentId: passages,…}   │  │
│  Fond de carte en ligne (OpenFreeMap,     │            │                │  │
│   IGN) ──────────────────────────────────▶│ MapView (MapLibre GL JS)    │  │
│                                           │   fond en ligne + calque    │  │
│                                           │   rues colorié              │  │
│                                           └─────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────────┘
```

**Principe clé : le natif enregistre, le web calcule.**
- La partie Java fait le strict minimum : elle écrit des points GPS dans un
  fichier, en continu, même écran éteint. Elle ne dépend pas de la WebView, donc
  aucun point n'est perdu si Android met l'interface en pause.
- Tout le reste (association aux rues, couverture, affichage) est en TypeScript.
  Ça se teste facilement et se développe dans le navigateur.

## Modèle de données

**Principe : les traces GPS brutes sont la seule vérité.** Elles ne sont jamais
modifiées ni supprimées. Tout le reste (couverture, stats) est un calcul dérivé,
qu'on peut refaire à tout moment : nouvel algo, données OSM plus récentes,
nouvelles features.

### Référentiel, en lecture seule, embarqué dans l'appli

**`StreetSegment`** : un tronçon de rue, d'une intersection à la suivante.
Toulouse en compte environ 30 000 à 50 000, dans `streets/toulouse.geojson`.

| Champ | Exemple | Rôle |
|---|---|---|
| `id` | `"w12345:3"` | Stable : rue OSM et numéro du tronçon |
| `osmWayId` | `12345` | Lien vers OpenStreetMap |
| `name` | `"Rue du Taur"` | Affichage, regroupement par rue |
| `highway` | `"residential"` | Type de voie (filtres) |
| `district` | `"Capitole"` | Quartier (stats) |
| `lengthM` | `84.2` | km et % parcourus |
| `geometry` | LineString | Tracé |

### Données de l'utilisateur, sur le téléphone

**`Walk`** : une marche, dans `walks/<id>.json`.

| Champ | Exemple | Rôle |
|---|---|---|
| `id` | `"2026-11-27T07-12-05"` | Date et heure locales du départ |
| `startedAt` / `endedAt` | ms epoch | Durée |
| `status` | `recording` → `finished` → `processed` | Cycle de vie |
| `distanceM` | `5240` | Distance, calculée sur les points dont la précision est ≤ 25 m |
| `pointCount` | `1730` | Contrôle qualité |
| `processedWith` | `"matcher-v1/osm-2026-11"` | Savoir quoi recalculer |
| `interrupted` | `true` | Optionnel : marche clôturée sans « Arrêter » |
| `steps` | `4812` | Pas de la marche (podomètre matériel), si disponible |
| `ascentM`, `descentM` | `23.4`, `18.9` | Dénivelé positif et négatif (baromètre, lissé, seuil anti-bruit de 1,5 m) |
| `sensors` | `{ "steps": true, "pressure": true }` | Capteurs disponibles pendant la marche |

**`TrackPoint`** : un point GPS brut, dans `walks/<id>.jsonl`, une ligne JSON par
point. Il est écrit et flushé dès réception, puis jamais modifié.

| Champ | Exemple | Rôle |
|---|---|---|
| `t` | `1795849925000` | Horodatage (ms) |
| `lat`, `lon` | `43.6045`, `1.4442` | Position (7 décimales) |
| `acc` | `8` | Précision (m). Au-delà de 25 m, le point est ignoré pour la distance, l'affichage et l'association aux rues |
| `alt`, `spd` | `146.2`, `1.38` | Altitude GPS (m) et vitesse (m/s), si disponibles |
| `steps` | `1250` | Cumul de pas depuis le début de la marche (podomètre), si disponible |
| `hPa` | `1004.37` | Pression atmosphérique brute (baromètre), si disponible : l'altitude et le dénivelé pourront être recalculés plus finement |

Les pas et la pression sont enregistrés **dès maintenant**, en vue de futures
features de dépense énergétique : calories, effort, optimisation du dénivelé
d'un parcours. Le podomètre demande la permission « activité physique »
(facultative) ; le baromètre n'en demande aucune.

**`coverage.json`** : la couverture **brute**, **dérivée** des traces et
recalculable à tout moment. Il contient :
- `processedWith` : la version de l'algo et des rues ;
- `walkIds` : les marches déjà comptées ;
- `walkDates` : la date de chaque marche ;
- `segments` : `{ idTronçon: { idMarche: [part parcourue, masque] } }`. Le
  masque note les mètres parcourus, un caractère tous les ~4 m.

Le statut et les stats de chaque rue et de chaque quartier sont **calculés à
la volée** à partir de ce fichier. Si l'algo ou les rues changent, ou si une
marche est supprimée, tout est recalculé depuis les traces.

### Sur le disque

```
files/
  walks/<id>.json     Walk
  walks/<id>.jsonl    TrackPoints (bruts, immuables)
  coverage.json       couverture brute par tronçon et par marche (voir ci-dessus)
  recaps.json         récaps de fin de marche, figés, et historique des stats rigolotes
```

Les récaps sont figés, avec une exception : un récap dont la stat rigolote répétait
les pas comptés par le podomètre (stat retirée du catalogue) est écarté au chargement
et recalculé, marqué « déjà vu », à l'ouverture de Mes marches (`withoutStaleFacts`).

Une heure de marche fait environ 1 800 points, soit environ 100 Ko. Une marche
par jour pendant un an fait environ 35 Mo. Pour sauvegarder, il suffit de zipper
le dossier.

## L'association des points GPS aux rues

Le code est dans `src/app/streets/matcher.ts`, avec ses tests. Les seuils ont été
réglés sur une vraie marche : un point par seconde, précision médiane de 4,5 m.

1. **Le référentiel** : `scripts/extract-streets.mjs` interroge Overpass sur la
   commune de Toulouse (INSEE 31555).
   - **Gardé** : rues, avenues, voies piétonnes, chemins, pistes cyclables,
     escaliers et chemins de halage (bords de Garonne, canal du Midi).
   - **Exclu** : autoroutes, voies rapides, accès privés, trottoirs et passages
     piétons, et les voies de service (`highway=service`) sauf celles qui ont un
     nom (règle du 04/12/2026). Même nommées, restent exclues : `service=parking_aisle`,
     `driveway`, `drive-through`, `emergency_access`, et les noms « Contour… » (Mirail)
     et « Gare Bus… ».
   - Chaque voie est coupée aux intersections, et le résultat va dans
     `public/streets/toulouse.json`.
   - Chaque tronçon est rattaché à l'un des **20 quartiers officiels**
     (OSM `admin_level=10`), pour les futures stats par quartier.
   - Volume : environ 38 760 tronçons, 1 980 km, 4,3 Mo pour la commune ; **23 000 tronçons,
     1 100 km, 2,5 Mo** une fois coupé au périph (voir « Périmètre intra-périphérique »).
   - Les règles de tri des voies (`HIGHWAYS`, `keep`) sont dans `scripts/street-rules.mjs`,
     partagées avec `scripts/extract-hors-jeu.mjs`.
   - Les petits quartiers sont construits à partir des IRIS par
     `scripts/build-neighbourhoods.mjs`.
   - **Appartenance des tronçons aux quartiers : règle unique** (02/01/2027,
     `src/app/streets/district-membership.ts`) : un tronçon appartient au quartier dont le
     contour affiché contient son milieu (sommet central, ou milieu des deux sommets centraux),
     avec le même test que « le quartier sous mes pieds » (`shapeContains` / `quartierAt`).
     Petits et grands quartiers, calculé dans l'appli au chargement (`QuartiersStore.small` /
     `.big`, ~60 ms chacun, une fois par référentiel) et utilisé partout : stats et fiche du
     quartier, filtres Faites / À faire, mini-barres, médaille, coin des stats, carte Toulouse,
     quartiers traversés du récap. Il n'y a plus de liste précalculée
     (`petits-quartiers-troncons.json`, supprimé) : elle datait du référentiel du 27/11, n'avait
     pas été refaite avec celui du 04/12, et 673 tronçons (34 km) n'étaient dans aucun quartier.
     Le champ `district` de `toulouse.json` ne sert plus qu'à nommer le grand quartier dans la
     fiche d'une rue et à reconnaître les tronçons retirés.
   - L'extraction tourne dans GitHub Actions (workflow « Extraction des rues
     OSM », lancé à la main), qui commite le fichier.
2. **Les points de la trace** : on garde les points dont la précision est
   inférieure ou égale à 25 m, et on comble les trous de moins de 40 m (un point
   tous les 3 m).
3. **La couverture d'un tronçon** : on l'échantillonne tous les 4 m. Un
   échantillon est couvert si un point de la trace se trouve à moins de **12 m**
   sur le côté et à moins de **5 m** dans le sens de la rue. Grâce à cette
   tolérance de 5 m, une rue simplement croisée, ou faite à moitié, n'est pas
   « étirée » par le rayon.
4. **La rue** : les tronçons voisins de même nom forment une rue
   (`street-index.ts`). Deux rues homonymes non reliées restent distinctes
   (deux chaussées séparées sont deux rues). Les chemins sans nom (réglages
   validés le 01/12/2026, `STREET_INDEX_DEFAULTS`) :
   - les tronçons sans nom qui se suivent (extrémité partagée par eux deux
     seulement) forment un seul chemin : berges, canal ;
   - un chemin sans nom de **50 m** ou plus est une rue ;
   - plus court, s'il prolonge le bout d'une rue nommée (dans son axe à
     **± 40°**, à moins de **12 m** de son bout, écart compris dans l'axe), il
     est **rattaché** à cette rue (traversée d'une esplanade, petit passage) ;
   - sinon il est **retiré** (`minor`) : escaliers et trottoirs d'une bouche de
     métro, bouts de pistes autour d'un pont… Ni coloré, ni compté dans le %
     de Toulouse, ni dans les stats de quartier. Ses tronçons servent encore
     aux allées des parcs.
   Ce regroupement se calcule à l'ouverture depuis la couverture brute : le
   changer ne demande ni nouvelle extraction ni nouvelle association GPS.
   **Voies d'accompagnement** (validé le 02/12/2026, `side-paths.ts`, 30 m / 30° / 60 %) :
   un trottoir ou une piste (footway, cycleway, path…) sans nom, ou du même nom que la rue, dont
   au moins 60 % des échantillons sont à 30 m au plus d'un échantillon d'une rue nommée (primary
   à residential) et parallèles à 30° près, est une voie d'accompagnement : hors des rues (`minor`),
   et chacun de ses échantillons parcourus marque l'échantillon de la rue le plus proche (première
   étape de `fillGaps`). Précalculé par `scripts/build-side-paths.ts` dans
   `public/streets/trottoirs.json` (paires [tronçon de la rue, échantillon] par trottoir, ~660 Ko) ;
   si le fichier ne correspond pas à la version de `toulouse.json` ou aux réglages, l'appli le
   recalcule (~1 s). À relancer après chaque nouvelle extraction des rues.
   **Chaussées jumelles** (validé le 29/12/2026, `twins.ts`, `MATCHER_ID` `matcher-v5`) : deux voies
   OSM différentes de même nom, grands axes (primary, secondary, tertiary et leurs _link),
   parallèles à 30° près et écartées de 6 à 25 m sur le côté, sont les deux chaussées d'un même
   boulevard. Un tronçon dont au moins 50 % des échantillons ont une jumelle est jumeau
   (`index.twins`, même format que `sides`, recalculé avec l'index, ~100 ms). Deux effets :
   le matcher lui applique `TWIN_MATCH_RADIUS_M` = 18 m au lieu de 12 (trottoirs larges), et
   `fillGaps` (étape 0 bis, après les trottoirs) recopie chaque échantillon parcouru sur
   l'échantillon le plus proche de la jumelle, à partir des masques propres à chaque chaussée.
   Limité aux grands axes : avec les rues résidentielles, des rues en L ou en U (Riguepels,
   Sainte-Anne…) passaient pour des chaussées doubles. Deux chaussées qui ne se touchent nulle
   part restent deux rues du même nom (boulevard de Strasbourg) ; les fusionner est une idée.
   **Voies de service nommées** (validé le 04/12/2026, `street-index.ts`) : une voie de service
   dont le nom n'est porté par aucune autre voie est une rue ordinaire. Si le nom est celui d'une
   rue existante, c'est un morceau de cette rue (`isServicePiece`) : isolé, jamais regroupé, et
   `minor`. Quand il la longe, `side-paths.ts` en fait une voie d'accompagnement (même nom exigé) :
   le marcher compte pour la rue. Sinon il ne compte pas (bout de voie loin de la rue).
   **Trous bouchés** (validé le 02/12/2026, `fillGaps` dans `street-coverage.ts`, `GAP_FILL_M` = 20 m) :
   pendant une même marche, un morceau non compté de 20 m au plus, entouré de parties faites, compte
   comme fait : trou dans un tronçon, trou à cheval sur une jonction (fin d'un tronçon + début du
   suivant), ou petit tronçon entier coincé entre deux tronçons faits de la même rue. Jamais entre
   deux marches. Appliqué à la volée sur la couverture brute (rien à recalculer depuis les traces) ;
   le « contournement parallèle » (rue longée à plus de 12 m) a été écarté, trop risqué.
5. **Le statut**, calculé sur **la rue entière et la meilleure marche**, sans
   cumul entre marches (`street-coverage.ts`) :
   - **doré** (rue validée) : sur une même marche, la partie non parcourue de
     la rue fait au plus **10 m + 3 % de sa longueur**, avec au moins 50 %
     parcourus ;
   - **rose** (rue parcourue) : au moins **30 %** de la rue, **ou au moins
     300 m**, sur une marche. Le plancher de 300 m sert aux longues avenues ;
   - sinon, pas de statut.

   Tous les tronçons d'une rue prennent sa couleur. Un passage, c'est une
   marche qui atteint ce seuil du rose sur la rue.

Si on change un seuil, on change `MATCHER_ID` : tout est alors recalculé
automatiquement à partir des traces brutes.

## Structure du code

```
src/app/
  core/
    location.service.ts    position ponctuelle                   ✅ Phase 0
    back.service.ts        bouton retour d'Android : ferme l'écran du dessus ✅
  streets/
    streets.ts             format du référentiel des tronçons    ✅ Phase 2
    matcher.ts             points GPS → tronçons validés         ✅ Phase 2
    coverage.store.ts      coverage.json, rues dorées, stats     ✅ Phase 2
    street-index.ts        tronçons → rues (même nom, reliés)    ✅
    street-coverage.ts     statut et stats par rue               ✅
    street-selection.ts    rue entière, stats, parties faites    ✅
    street-card.ts         carte « détail d'une rue »            ✅
    street-pick.ts         tap : rue qui compte sous le doigt, ou le parc d'une allée 🧪
    street-counts.ts       fonctions racines des compteurs (voie, rue, statut, totaux) 🧪
    district-stats.ts      stats d'un quartier                   ✅
    district-card.ts       carte « stats d'un quartier »         ✅
    district-mask.ts       voile autour du quartier filtré       ✅
    side-paths.ts          trottoirs et pistes le long d'une rue ✅
    big-district-names.ts  nom court des 20 grands quartiers     ✅
  stats/
    stats.ts               compteurs en rues : 7 jours, Toulouse, quartier sous un point 🧪
    corner-stats.ts        coin en haut à gauche : 7 jours / quartier en marche 🧪
    city-card.ts           bloc Toulouse en tête de Mes marches  🧪
    quartiers.store.ts     contours et tronçons des petits quartiers 🧪
  parks/
    park-progress.ts       avancement d'un parc (cumul), allées  ✅ (exception des parcs 🧪)
    park-card.ts           carte « avancement d'un parc »        ✅
  map/map.ts               carte MapLibre + calques de l'appli   ✅
  map/basemaps.ts          fonds : OpenFreeMap + IGN (WMTS)      ✅
  tracking/
    model.ts               Walk, TrackPoint                      ✅ Phase 1
    tracking.plugin.ts     pont vers le plugin Java              ✅ Phase 1
    tracking.store.ts      état des marches (signals)            ✅ Phase 1
    track-geo.ts           traces → GeoJSON, formats             ✅ Phase 1
    walk-controls.ts       Démarrer / Arrêter, chrono            ✅ Phase 1
  recap/
    recap-builder.ts       récap : rues avant / après la marche  ✅
    fun-facts.ts           catalogue des stats rigolotes, records ✅
    recap.store.ts         recaps.json                           ✅
    recap-card.ts          carte récap « trophée »               ✅
    recap-format.ts        durée et distance façon récap          ✅
    walk-end.service.ts    état « fin de marche » (jusqu'à Terminer) 🧪
  replay/
    replay-plan.ts         Revivre la marche : avant / après, ordre des pops ✅
    replay-overlay.ts      animation sur canevas (comète, pops, compteurs)   ✅
  walks/
    walks-page.ts          Mes marches : liste, détail, suppression ✅
    walks-ui.service.ts    page ouverte, marche affichée seule    ✅
  treasures/
    treasures.ts           liste, frôlés (< 50 m), réponses, fusion d'import ✅
    treasure.store.ts      tresors.json + treasures-state.json   ✅
    treasure-layer.ts      calques carte : points, silhouettes, médaillons, halo ✅
    treasure-card.ts       fiche d'un trésor / « Trésor mystère »  ✅
    treasure-live.ts       en marche : bandeau, icône 💎, vu / pas vu, pop-up ✅
    treasure-ask.ts        fin de marche : frôlés sans réponse    ✅
    treasure-album.ts      album : familles, grille d'une famille ✅
  export/
    export-button.ts       bouton ⤓ + popup d'extraction         ✅ Phase 1
android/app/src/main/java/fr/runtolosa/app/
  export/ExportPlugin.java zip → Téléchargements ou sélecteur    ✅ Phase 1
  export/WalkZipImporter.java  import d'un zip d'export : seules les entrées
                           walks/<id>.json|.jsonl, jamais d'écrasement,
                           écriture .tmp puis renommage              ✅
android/app/src/main/java/fr/runtolosa/app/tracking/
  TrackingPlugin.java      API exposée à Angular                 ✅ Phase 1
  TrackingService.java     foreground service GPS                ✅ Phase 1
  TreasureProximity.java   trésor frôlé (< 50 m) → vibration, écran éteint compris ✅
  WalkStore.java           fichiers walks/*.json(l)              ✅ Phase 1
scripts/
  extract-streets.mjs      OSM (Overpass) → tronçons             ✅ Phase 2
  generate-icons.mjs       design/icon.svg → icônes Android      ✅
  build-splash.mjs         données → écran d'accueil (splash.svg) ✅
  extract-water.mjs        Garonne et canaux (OSM) → eau.geojson  ✅
  extract-treasures.mjs    trésors : familles OSM, street art, Wikipédia ✅
  build-side-paths.ts      trottoirs précalculés → trottoirs.json ✅
  overpass.mjs             appel Overpass partagé (essais, miroirs) : parcs, terrains ✅
  probe-service-roads.mjs  sonde des voies de service nommées → docs/services-sonde.json
```

### Parcs

`scripts/extract-parks.mjs` (workflow d'extraction, option `parcs`) récupère les `leisure=park` de la commune. Il garde ceux qui contiennent au moins 150 m de tronçons du référentiel : un tronçon appartient au parc si son milieu est dans le contour. Le fichier produit, `public/streets/parcs.geojson`, contient le contour, la longueur des allées (`pathM`) et la liste `segmentIds`.

**Allées** d'un parc (`parkAllees`) : ses tronçons de voies piétonnes (`PATHS` de `side-paths.ts` : footway, path, cycleway, pedestrian, steps…), nommés ou non. Une vraie rue qui traverse le parc n'en fait pas partie.

**Exception des parcs** (02/12/2026) : `CoverageStore` charge `parcs.geojson` avec les rues et passe les allées à `buildStreetIndex`. Les allées de chaque parc y forment **une seule « rue »** (`StreetInfo.park` = id du parc), à part de tout le reste : ni regroupement avec d'autres tronçons, ni minimum `minPathM`, ni rattachement, ni voie d'accompagnement (elles sont retirées de `sides`). `computeStreetCoverage` juge cette « rue » sur le **cumul** des marches (`unionMask`) : rose dès 30 %, doré dès 80 % (`parkStatus`). Comme pour une rue, tous ses tronçons prennent sa couleur.

Ces « rues » de parc sont exclues de tout ce qui compte des rues : compteurs du récap (comptés à part dans `WalkRecap.parks`), % des quartiers (`district-stats.ts`), part de Toulouse, records et stats rigolotes, noms écrits sur la carte. Dans « Revivre la marche », elles ont leurs propres compteurs (`ReplayPlan.parkCounts`, montrés seulement s'ils valent au moins 1) et s'allument au dernier passage de la trace dans le parc.

Les mètres faits d'un parc ont **une seule source** depuis le 15/12/2026 : `cumulativeDoneM` (`street-coverage.ts`), appelée par `computeStreetCoverage` pour l'entrée « parc » de l'index. `parksProgress` (`parks/park-progress.ts`) **lit** cette entrée (longueur, mètres faits, statut, passages, dernière date, tronçons) pour la fiche du parc, ses étiquettes et le mode Parcs ; avant, il refaisait le calcul à part, sur les allées de `parcs.geojson`, sans retirer les tronçons retirés à la main. `parkPaths` dessine les allées de cette même entrée. Le parc est teinté en vert dès qu'il est rose ou doré.

Le cumul entre marches est un choix délibéré : un grand parc (9 km d'allées aux Argoulets) se fait en plusieurs sorties.

### Périmètre intra-périphérique

Décidé le 23/12/2026 : l'appli ne couvre que l'intérieur du périphérique (A620, A61, A62), pas toute la commune. `scripts/periph.py` (Python + shapely, idempotent) l'applique **en place** au référentiel, après les extractions (étape « Périmètre intra-périphérique » du workflow, option `periph` pour la rejouer seule) :

- `periph.geojson` : l'intérieur du périph. Les autoroutes ne se touchent pas aux échangeurs : chaque chaussée est élargie de `CLOSE_DEG` (0,002°), le plus grand trou de leur union est l'intérieur, rélargi d'autant pour revenir au milieu des chaussées. `--trace` redemande les autoroutes à Overpass, `--autoroutes fichier.json` part d'une réponse déjà obtenue ; sinon le fichier existant est repris ;
- `toulouse.json` : seuls restent les tronçons dont le **milieu** est dedans (une rue qui traverse ne garde que sa partie intérieure). La version prend le suffixe `-periph` : la couverture est recalculée depuis les traces ;
- `terrains.json`, `parcs.geojson` (parcs dont le point intérieur est dehors retirés) : alignés sur les tronçons gardés ; `trottoirs.json` : réindexé (les paires désignent un tronçon par son rang) ;
- petits quartiers : IRIS regroupés, coupés au périph ; ceux qui sont dehors disparaissent, un quartier à moins de `SLIVER_SHARE` (10 %) dedans **rejoint le voisin** avec qui il partage la plus longue frontière (ses IRIS et ses tronçons aussi). Les contours restent des anneaux fermés (`quartierAt`), le nom reste à sa place s'il est bien dedans, sinon au centre visuel (`polylabel`). Grands quartiers coupés de même ; contours (`*-contours.geojson`) sans le bord du périph ;
- `tresors.json` : trésors du dehors retirés, quartier recalculé sur les contours coupés.

Carte : calque `periph-veil` (monde moins l'intérieur, `districtMask`), `MASK_COLOR` à `PERIPH_VEIL_OPACITY` (0,22), sous les rues colorées.

### Voies hors jeu estompées

Option C, validée le 23/12/2026 : sur le fond de carte, une rue à faire et une voie qui ne compte pas se ressemblent. `outOfPlayLines` (`streets/out-of-play.ts`) assemble, en un seul `MultiLineString` :

- `public/streets/hors-jeu.json` (`scripts/extract-hors-jeu.mjs`, après le périmètre) : les voies que l'extraction écarte (`keep` faux), dans le périph, sauf trottoirs, passages piétons, surfaces et intérieurs (collés aux rues, les estomper effacerait le bord de la rue) ; ~6 700 voies, ~590 Ko ;
- les entrées `minor` de l'index (terrains fermés, tronçons retirés à la main, petits bouts de chemin), sauf les allées de parc et les voies d'accompagnement (marcher dessus compte pour la rue).

Calques `out-of-play-wash` (couleur du fond de carte, dès le zoom 13) et `out-of-play-dots` (fin pointillé, dès le zoom 15), sous les rues colorées ; masqués sur les fonds Photo et IGN. Recalculé quand l'index change (tronçon retiré ou remis).

### Terrains fermés au public

`scripts/extract-closed-grounds.mjs` (workflow d'extraction, option `terrains`, après les rues et les parcs) liste les tronçons du référentiel qui ne comptent pas comme des rues : `public/streets/terrains.json` = `{ version, categories, segments: { idTronçon: indiceCatégorie } }`. Un tronçon est dans un terrain si son milieu est dans le contour OSM. Deux sortes de catégories :

- **sites fermés** (`ferme`) : écoles, grandes écoles (`amenity=college`), militaire, prisons, sites d'entreprises (`landuse=industrial` nommé hors « Zone / Parc d'activités… », ou `man_made=works`), aéroport, zones `access=private|no`. Tous les chemins, et les rues internes : une rue n'est gardée que si c'est une grande route (primary à tertiary) ou si un tronçon du même nom est hors du terrain ;
- **chemins seulement** (`chemins`) : hôpitaux, cimetières, emprises ferroviaires, zones d'activité, stades et centres sportifs. Les chemins sans nom seulement.

Les campus universitaires (`amenity=university`) ne sont pas retirés, ni les allées des parcs (exception des parcs).

`CoverageStore` lit le fichier (ignoré si sa `version` n'est pas celle de `toulouse.json`) et le passe à `buildStreetIndex` : ces tronçons sont isolés (jamais regroupés) et `minor`, donc ni colorés ni comptés. Ils restent dans `sides` : un chemin retiré qui longe une rue compte toujours pour elle.

### Comète de position

Ma position est dessinée en comète (`map.ts`) : source `me` (point, calques `me-glow` halo violet et `me` tête blanche) et source `me-tail` (`lineMetrics`, calques `me-tail-glow` et `me-tail` en `line-gradient` le long de `line-progress`). Pendant une marche, la tête est le dernier point de `liveTrack` et la queue ses 45 derniers mètres (`cometTail`, `COMET_TAIL_M`) ; hors marche, la tête est la position de « me localiser », sans queue. La trace bleue (`live`) reste dessous.

### Mode Focus

Bouton `.fab.focus` de `map.ts`, affiché seulement pendant une marche (`walkId`), à 156 px du bas, ou 224 px quand le 💎 est là (`TreasureUiService.fabShown`, tenu par `TreasureLive`). L'id de la marche est mémorisé (`run-tolosa.focus` dans `localStorage`) : `focusActive` vaut vrai tant que c'est la marche en cours, ce qui survit à un redémarrage ; la fin de la marche l'efface.

La logique pure est dans `streets/focus.ts` :
- `focusTargetAt` : la voie qui compte (`!minor`, ou allée de parc) la plus proche, à moins de `FOCUS_SNAP_M` (20 m) ; une allée donne le parc entier ; sans voie proche mais dans un parc, le parc ; sinon `null` ;
- `stepFocus` : la première cible est adoptée tout de suite ; une autre ne l'est qu'après `FOCUS_SWITCH_M` (20 m) dessus ; `null` ne change rien (carrefour, place) ;
- `farEnd` : le bout de la rue le plus loin de ma position au moment du changement.

À chaque point GPS, `map.ts` avance l'état et dessine la cible dans la source `focus-halo` (vert léger `FOCUS_COLOR` #A6E3B5, opacité 0,85, pour la distinguer du halo bleu de la sélection ; le bouton allumé est vert #2E9E57). Nouvelle cible : `cameraForBounds` ; si le zoom obtenu est au moins `FOCUS_MIN_ZOOM` (15), `fitBounds`, sinon `easeTo` sur ma position au zoom 15 et suivi (`focusFollowTo`) jusqu'à ce que `farEnd` soit dans la zone dégagée (`focusPadding` : sous le coin des stats, au-dessus de la barre de marche, à gauche des boutons). Ensuite, la caméra ne bouge que si ma position sort de cette zone (`keepInView`). Un glisser ou un zoom au doigt (`dragstart`, `zoomstart` avec `originalEvent`) met `focusPaused` jusqu'au prochain changement de cible.

Les points sont tous passés à `stepFocus`, depuis le dernier traité (`focusDone`, au plus `FOCUS_CATCH_UP` = 500 d'un coup) : au retour dans l'appli, la marche relue d'un coup compte bien les mètres faits sur la nouvelle rue. Le retour (`tracking.resumed`) recadre alors la cible du mode Focus au lieu de recentrer au zoom 16.

### Question des trésors en fin de marche

Pendant une marche, un tap sur un trésor de la feuille « Trésors frôlés » (`TreasureLive`) ouvre sa fiche (`ui.sheet`, rendue par `TreasureAlbum` au-dessus de la feuille ; le retour ferme la fiche d'abord). La fiche d'un trésor frôlé (`state.pending`) montre la description, le lien Wikipédia ou Street Art Cities et la recherche web, comme un trésor trouvé.

Le 💎 (`TreasureLive`) ne montre que les frôlés de la marche encore à moins de `RECENT_GRAZE_M` (200 m) du dernier point, triés par `graze.at` décroissant ; les autres vont dans « Plus tôt dans la marche » (`showEarlier`, remis à faux à chaque ouverture).

**Passages** (`grazesOf`) : un passage commence à moins de `GRAZE_M` (50 m) et finit au-delà de `GRAZE_EXIT_M` (120 m depuis le 16/12/2026, 80 m avant ; `TreasureProximity.EXIT_M` côté Android). `grazesOf` rend le dernier passage de chaque trésor (`enter`, plus petite distance et son moment). `answer` note `answeredAt` ; dans la même marche, `applyGrazes` remet en attente un trésor répondu « pas vu » dont le dernier passage a commencé après la réponse. Pendant la marche, les points arrivent un par un (`TreasureStore.live`) : la carte des zones `inside` de `grazesOf` est gardée d'un point au suivant (`liveZones`, recalculée depuis toute la trace au retour dans l'appli). Avant le 16/12/2026, elle repartait de zéro à chaque point : chaque point proche passait pour une nouvelle entrée, et un « pas vu » revenait en rafale (puis en fin de marche). Côté Android, `TreasureProximity` garde l'ensemble `inside` (zones où l'on est) : un trésor vibre à chaque entrée, plus jamais une fois trouvé (`TrackingService` relit `treasures-state.json` à chaque frôlement).

`TreasureAsk` se passe à tout moment : « Plus tard » (en-tête), « Voir mon récap → » (pied collant, `position: sticky`), « Passer » (feuille réduite) et le bouton retour d'Android appellent `finish()`. Les trésors sans réponse restent « frôlés », à confirmer dans l'album.

### Menu des modes et retour dans l'appli

Les modes de la carte (`districtMode`, `parkMode`, exclusifs) et les écrans Trésors et Fond de carte s'ouvrent depuis un seul bouton (`menuOpen`, `pickMode` dans `map.ts`). Le bouton replié montre le mode allumé (`activeMode`). Le bouton retour d'Android replie d'abord le menu.

Retour dans l'appli : `TrackingStore` écoute `App` « resume », relit la marche (`refresh`, protégé contre les relectures qui se croisent par `refreshSeq`), puis incrémente `resumed`. Pendant une marche, la carte se recentre alors sur le dernier point de `liveTrack` (zoom 16), seulement si rien n'est ouvert (`nothingOpen`).

### Coin des stats et bloc Toulouse

La légende a disparu le 14/12/2026. À sa place, `CornerStats` (`stats/corner-stats.ts`) : une pilule qui se déplie au tap (`run-tolosa.coin-ouvert` dans `localStorage`).

- **Compter en rues** : toutes les règles viennent de `streets/street-counts.ts` (voir « Compteurs : les fonctions racines »). La fiche d'un quartier et les mini-barres des étiquettes comptent aussi en rues.
- **Hors marche, 7 jours glissants** (`weekSummary`) : aujourd'hui et les 6 jours d'avant, de minuit à minuit. Les km par jour viennent des marches (`startedAt`, sans faux départs). Les rues gagnées comparent la couverture réduite aux marches finies avant la période (`rawUntil`, sur `walkDates`) à la couverture actuelle (`changesBetween` : dorées = rien → doré + rose → doré, roses = rien → rose). Même calcul pour les 7 jours d'avant. Recalculé quand la couverture change ou au changement de jour (`dayKey`).
- **En marche, le quartier sous mes pieds** (`quartierAt` : contours fermés de `petits-quartiers.geojson`, règle pair/impair). « Avant » = `districtStats` sur la couverture des marches finies. « Avec la marche » = `CoverageStore.withLive` : les points de la marche en cours sont associés aux rues (`matchWalk`, environ 10 ms pour 2 h de marche sur PC), puis `fillGaps` et `computeStreetCoverage`. Ce calcul n'a lieu qu'appli visible : au retour (`resumed`), quand la rue sous le dernier point change (`focusTargetAt`), quand le quartier change, et au moins tous les `LIVE_REFRESH_M` (150 m).
- **Bloc Toulouse** (`stats/city-card.ts`, en tête de Mes marches) : `citySummary` part de `totalsOf` (rues et parcs), et passe `quartierProgress` sur les 104 petits quartiers. Le plus avancé : plus grande part de rues parcourues, puis le plus de rues. Un tap passe son nom à `WalksUiService.quartier`, que `map.ts` consomme pour ouvrir sa fiche (`selectDistrict`).
- `QuartiersStore` (`stats/quartiers.store.ts`) lit une fois les contours et les tronçons des petits quartiers.
- La version installée est en bas du menu « ⋯ » (`ExportButton`, `App.getInfo`).

### Compteurs : les fonctions racines

`streets/street-counts.ts` est la seule source des règles de comptage (14/12/2026). Personne d'autre ne teste `minor`, `park` ou `name` pour compter, ni ne compare deux statuts à la main.

- `countsOnMap` : la voie compte sur la carte (colorée, touchable, Focus) : rue, chemin d'au moins 50 m ou allée de parc. Utilisée par `computeStreetCoverage`, `fillGaps`, `pickWay`, `focusTargetAt`, `streetPieces`.
- `isRoadWay` : voie de la ville hors parc, nommée ou non ; ses mètres comptent dans les km (`districtStats`, « À faire »).
- `isStreet` : une **rue** des compteurs, soit une voie de la ville avec un nom. Utilisée par tous les compteurs de rues, les noms écrits sur les rues, le quartier principal et les rues citées du récap.
- `statusChange` (rien → rose `np`, rien → doré `ng`, rose → doré `pg`) et `changesBetween` (rues et parcs qui changent entre deux couvertures) : récap, animation « Revivre », 7 jours.
- `totalsOf` (rues, dorées, roses, parcs, parcs faits) et `streetShare` (part de 0 à 1) : bloc Toulouse, total de Mes marches, part de Toulouse du récap.
- `streetsLeft` (rues ni dorées ni roses) : tuile « à faire » de la fiche quartier, coin des stats, bloc Toulouse. La fiche quartier prend aussi son % dans `streetShare`.
- `rawUntil` : couverture réduite aux marches finies avant une date.

Les compteurs d'un récap viennent tous de `recapCounts` (`recap-builder.ts`), avec `countV = COUNT_VERSION` (2). `CoverageStore.backfillRecaps` rejoue les marches dans l'ordre, et recalcule les compteurs des récaps d'une ancienne règle (`countV` absent : toutes les voies comptées, part de Toulouse en mètres), sans toucher à leur stat rigolote ni à leur record. Même chose quand la liste des tronçons retirés change : chaque récap garde l'empreinte de cette liste au moment du calcul (`removedKey`, dans `removed.ts` ; `RemovedStore.key`), et Mes marches relance le rattrapage à son ouverture si l'empreinte a changé. Le rejeu s'arrête à la dernière marche à traiter et réutilise l'état d'après une marche comme état d'avant la suivante : une couverture par marche, environ 16 ms chacune sur PC.

### Tap sur une voie

Il n'y a plus de mode Rues (retiré le 14/12/2026) : hors mode Parcs et hors trésor, tout tap passe par `pickWay` (`streets/street-pick.ts`), qui cherche la voie sous le doigt dans **tout le référentiel**. Le rayon vaut 14 px convertis en mètres au zoom courant (4 m au moins). Le calcul est un balayage des 38 760 tronçons, filtré par leur boîte englobante, et prend environ 1 ms.

- Seule une voie **qui compte** est prise : une rue non `minor`, ou une allée de parc. `pickWay` renvoie `{ street }` ou `{ park }`. Une rue donne `selectStreet`, la même sélection que pour une rue colorée, avec halo bleu, fiche et `status` null (« À découvrir »). Une allée donne **son parc** (15/12/2026) : `map.ts` appelle `selectPark`, comme un tap en mode Parcs (fiche du parc, allées vert / gris, cadrage sur tout le parc ; pas de recadrage si ce parc est déjà ouvert). La sélection « allée seule » (`selectAllee`) a disparu : une allée prend la couleur de tout le parc, son % seul n'avait pas de sens.
- Sinon `null` : la fiche ouverte se ferme, sans aucun message.
- En mode Parcs, le tap ouvre la fiche du parc touché.

### Tronçons retirés à la main

Depuis la fiche d'une rue (bouton barrière, pas sur une allée, `StreetCard.removable`), `map.ts` passe en mode `trim` : `streetPieces` (`streets/removed.ts`) découpe la rue en tronçons de carrefour à carrefour. Deux tronçons OSM sont recollés si leur extrémité commune n'est touchée par aucune autre voie qui compte (degré calculé une fois par index, `countedDegree`). Ensuite, un tronçon de moins de `PIECE_MIN_M` (25 m) est fondu dans le voisin le plus court qui partage un carrefour. La clé d'un tronçon est le plus petit id de ses tronçons OSM.

Calques `trim-veil`, `trim-case`, `trim-pieces` (rouge pointillé si choisi), `trim-ends` et `trim-labels` (longueur). Pendant ce mode, un tap ne fait que choisir ou enlever un tronçon (`trimSel`), le coin des stats et les boutons ronds sont masqués (`:host(.trimming)`), et le retour Android annule.

`RemovedStore` (`streets/removed.store.ts`) garde les `RemovedPiece` (clé, ids OSM, nom et quartier de la rue, longueur, date) dans `removed-segments.json` (`Directory.Data`), lu avant le premier calcul de couverture. `CoverageStore.index` ajoute leurs ids aux terrains fermés (`closed`), les retire des trottoirs (`sides`) et des allées de parc : ils deviennent `minor`, donc ni colorés, ni comptés, ni dans « À faire », ni pris par le mode Focus. `pickWay` ne prend jamais une voie `minor`, donc ne les voit plus. Les mètres déjà marchés dessus restent dans `coverage.json` mais ne comptent plus, et reviennent si on remet le tronçon.

**Export / import** : `ExportPlugin` met `removed-segments.json` dans le zip. À l'import, `WalkZipImporter` le dépose en `removed-segments.import.json`, et `RemovedStore.mergeImport` (à l'import et au démarrage) ajoute les tronçons dont aucun tronçon OSM n'est déjà retiré sur le téléphone : rien n'est remis ni écrasé.

Page `RemovedPage` (« … » › Tronçons retirés) : une carte par rue (même nom, même quartier), « Remettre » pour toute la rue ou par tronçon, et « Voir sur la carte » (`RemovedStore.preview`, dessiné dans `trim-pieces` jusqu'au prochain tap).

### Menu « ⋯ » et fiches de la carte

Le menu « ⋯ » (`ExportButton`, hors de `map.ts`) passait derrière les fiches de la carte. Depuis le 15/12/2026, l'ouvrir pose `WalksUiService.closeMapCards` ; un effet de `map.ts` le consomme et ferme tout comme un tap en dehors (`closeTapCards`, partagé avec `onMapClick`), plus la fiche d'une rue, d'un parc ou d'un trésor. Rien ne se ferme pendant le retrait de tronçons.

### Mesures de vitesse

Ajoutées le 14/12/2026 pour savoir, sur le vrai téléphone, combien coûtent les calculs refaits à chaque démarrage et à chaque retrait de tronçon, avant de décider d'un cache de l'index des rues. `PerfStore` (`core/perf.store.ts`) garde les 40 dernières durées dans `localStorage` (`run-tolosa.mesures`). `record` est différé d'une microtâche, pour pouvoir être appelé depuis un `computed`.

Points mesurés :
- `CoverageStore.loadStreets` : lecture et décodage de `toulouse.json`, `trottoirs.json`, `parcs.geojson` et `terrains.json`.
- `CoverageStore.index` : `buildStreetIndex`, étiqueté « Démarrage » jusqu'aux premières rues colorées, puis « Recalcul », avec le nombre de tronçons retirés.
- `CoverageStore.context` : la première couverture (`fillGaps` + `computeStreetCoverage`) et le temps total depuis le lancement (`performance.now()`). Les recalculs suivants, de quelques ms, ne sont pas gardés.
- `map.ts` `applyTrim` : le calcul synchrone du retrait, puis le total jusqu'à l'image suivante (`untilPainted`, qui inclut les effets : mini-barres des quartiers, coin des stats).
- `RemovedPage.restore` : le total de « Remettre » jusqu'à l'image suivante.

Menu « ⋯ » › Mesures de vitesse : les mesures en texte (version, appareil, date, étiquette, ms), avec « Copier » (presse-papiers, sinon `execCommand`) et « Effacer ».

### Quartier filtré (Faites / À faire)

La fiche d'une rue (`street-card.ts`) a la même présentation depuis le 15/12/2026 : trois tuiles (%, passages, dernière fois), la première à la couleur de la rue (`tone`), puis la barre à paliers. La fiche d'un parc (`park-card.ts`) suit le même modèle (%, passages, dernière fois, lus dans `parksProgress`), plus une ligne 🌳 mètres faits / longueur des allées sous la barre. Son fond est un dégradé vert (les tuiles neutres en blanc translucide, le fond de la barre via `--palier-track`), pour la distinguer d'une fiche de rue.

**Barre à paliers** (`streets/palier-bar.ts`), commune aux deux fiches : la part faite, une pastille rose et une dorée aux paliers, le % au-dessus (gardé dans la fiche aux deux bouts, la flèche pointe la vraie position), puis « 🎯 encore X m » vers le prochain palier, ou « ✓ Validée ». Les paliers viennent de `streetPaliers(lengthM)` (`matcher.ts` : rose à 30 % ou 300 m, doré quand il manque au plus 10 m + 3 % et au moins la moitié) et de `parkPaliers(pathM)` (`street-coverage.ts` : 30 % et 80 %), tirés des mêmes constantes que `statusFor` et `parkStatus` ; `nextPalier` donne le reste. `street-counts.spec` vérifie que chaque palier tombe exactement là où la couleur change.

La carte de stats d'un quartier (`district-card.ts`, version « tuiles » du 14/12/2026 : trois tuiles dorées / roses / à faire, puis une ligne d'icônes et les trésors en pastilles) porte un filtre `DistrictFilter` (`all` · `done` · `todo`), lié au signal `districtFilter` de `map.ts` et remis à `all` à chaque sélection. La sélection garde la liste des tronçons du quartier (`ids`).

- calques `district-mask` (le monde moins le quartier, gris `#37474F` à 45 %) et `district-mask-edge` (trait large et flou, décalé vers l'extérieur, pour adoucir le bord), sous le contour violet (le bleu est réservé à la marche en cours) : ils assombrissent tout autour du quartier en Faites / À faire. `district-mask.ts` recolle les morceaux de contour des petits quartiers en anneaux fermés et les oriente : le quartier en sens horaire (trou du voile), une enclave en sens anti-horaire (voilée) ;
- calque `district-veil` (type `background`, gris semi-opaque) juste sous `streets-casing` : il grise le fond et les parcs, pas nos rues ni les frontières ;
- **Faites** : dans `streets` et `streets-casing`, les tronçons du quartier passent à 1,6 fois leur épaisseur (`lineWidth(…, { ids, factor: DONE_SCALE })`, expression `case` sur l'id du tronçon) ; les autres ne bougent pas ;
- **À faire** (règle unique du 02/01/2027, qui remplace le seuil de 60 % du 07/12/2026) : `districtTodoLines()` (`district-stats.ts`) donne les tronçons du quartier dont la rue n'est pas dorée : rues pas parcourues (`status` none, même règle que le compteur « à faire ») et rues roses à finir, allées des parcs roses comprises (`status` pink). Ils vont dans les calques `district-todo-casing` / `district-todo`, juste au-dessus des rues colorées : gris clair `#B0BEC5` liseré `#37474F`, ou rose, épaisseur ×1,6. `districtGoldIds` donne les tronçons dorés du quartier, allées des parcs dorés comprises : dans `streets` et `streets-casing`, ils passent à la moitié de leur épaisseur (`lineWidth(…, { ids, factor: TODO_GOLD_SCALE })`), gardés comme repères. « Faites » et « À faire » passent par le même paramètre `ScaledIds` de `lineWidth`.

### Trésors

**Liste** : `scripts/extract-treasures.mjs` (workflow d'extraction, option `tresors-liste`) écrit `public/tresors/tresors.json`.

- familles OSM avec les règles de `docs/TRESORS.md` (ponts sans autoroute ni voie ferrée, hôtels particuliers sans les bâtiments administratifs, églises du patrimoine…), un lieu découpé en plusieurs objets regroupé par nom ;
- street art : les œuvres visibles de `docs/street-art-cities-toulouse.json` (titre de remplacement « Fresque du 9 rue du Canard » pour les sans-titre, série d'artiste ou grand mur), plus les fresques OSM à plus de 25 m d'une œuvre déjà connue ;
- un lieu n'est que dans une famille ; « Patrimoine classé » ne garde que les monuments historiques absents des autres familles (sinon : badge `mh`) ;
- résumé Wikipédia (fr) via Wikidata, petit quartier par les IRIS.
- sans fiche liée : recherche « Toulouse + nom » sur Wikipédia (fr, hors street art). L'article n'est gardé que s'il partage un mot significatif avec le nom et s'il est géolocalisé à moins de `SEARCH_MAX_M` (300 m, validé le 02/12/2026) du trésor ; la distance est gardée dans le cache (`search`) pour pouvoir changer le seuil sans tout redemander.

**Rapidité** (02/12/2026) : une seule requête Overpass pour toutes les familles, dans le rectangle de Toulouse (le tri par famille et par commune se fait dans le script) ; Wikipédia par lots (50 fiches Wikidata, 20 résumés par requête) et recherches 4 en parallèle ; 120 s au plus par requête Overpass, 20 s par requête Wikipédia, 25 min de budget total, et 45 min au plus pour le job GitHub.

**Cache des réponses** (`docs/tresors-cache.json`, commité même si l'extraction échoue) : pour ne jamais repartir de zéro quand Overpass ou Wikipédia sont saturés.

- `osm.all` : la requête unique, sa date et les objets reçus (position, tags utiles). Réutilisé 7 jours si la requête n'a pas changé, et en secours au-delà si Overpass ne répond pas ; sans cache, les familles OSM de la liste précédente sont gardées.
- `wiki.<fiche>` : le résumé et le lien, ou « pas d'article en français ». Gardé ; seules les fiches jamais obtenues (échec réseau) sont redemandées.
- `--frais` ignore le cache.

**État de l'utilisateur** : `treasures-state.json` (données de l'utilisateur, à ne pas perdre) : par trésor, `found` (date, marche), `graze` (dernier passage à moins de 50 m : date, marche, distance), `pending` (frôlé sans réponse), `liked` (coup de cœur, seulement sur un trésor trouvé ; image `medh-<famille>` sur la carte), `snap` (copie du trésor trouvé : il reste dans l'album s'il disparaît de la liste, « effacée »). `walkIds` : marches déjà examinées.

**Frôlé** : `grazesOf()` cherche, pour chaque point GPS précis (≤ 25 m), les trésors à moins de 50 m (index par cases d'environ 500 m). En direct, chaque point reçu est testé ; une marche terminée est réexaminée en entier (`TreasureStore.sync`, avant le calcul des rues). Un trésor frôlé et pas trouvé passe `pending` ; « Je l'ai vu » le débloque, « Pas vu » le laisse à trouver (une prochaine marche le reposera).

**Approche et vibration** : à moins de 80 m pendant une marche, le bandeau et la fiche donnent le nom du trésor. La vibration d'un trésor frôlé est faite par le **service GPS** (`TreasureProximity.java` appelé par `TrackingService.java` à chaque point), donc aussi écran éteint ou appli fermée : il lit la liste embarquée (`assets/public/tresors/tresors.json`) et `treasures-state.json` (trésors déjà trouvés ou déjà frôlés pendant cette marche), applique la même règle (point ≤ 25 m de précision, trésor à moins de 50 m), et vibre deux fois (250 ms). Les trésors déjà signalés pendant la marche sont gardés dans les préférences du service, pour ne pas revibrer après un redémarrage. L'appli, elle, enregistre le frôlement et pose la question « vu / pas vu ».

**« Où est-il ? »** (question de fin de marche) : un tap sur un trésor réduit la feuille (`TreasureAsk`, mode compact) et la carte (`locateTreasure`) affiche le trésor en clair (repère HTML, styles globaux `.ask-pin`), la trace du récap (source `ask-trace`) et cadre le trésor avec le point de passage le plus proche, au-dessus de la feuille. « près de la rue … » : rue nommée la plus proche à moins de 80 m (`nearestStreetName`, avec l'article : `withArticle`, `nearPhrase`), ou l'adresse Street Art Cities.

**Récap** : la carte n'affiche le récap d'une marche qu'une fois ses trésors examinés, et après la question « vu / pas vu » (`TreasureAsk`) s'il reste des frôlés sans réponse.

**Carte** : source `treasures` (propriétés `f`, `found`, `near`). `near` (1 : moins de 250 m, 2 : moins de 80 m) vient de la dernière position pendant une marche.

- `treasure-dots` (zoom < 15) : des ronds pour tous les trésors ;
- `treasure-icons` (zoom ≥ 15, à trouver, loin) : silhouette seulement si elle ne chevauche pas une autre icône (collision MapLibre, `icon-padding` 4) ; `treasure-dots-rest`, dessous, donne un rond à ceux qui n'ont pas la place ;
- `treasure-found` (zoom ≥ 15) et `treasure-near` (tout zoom) : toujours affichés, par-dessus ;
- `treasure-glow` : halo doré autour d'un trésor à moins de 80 m.

Les icônes sont dessinées au chargement depuis les emojis des familles : silhouettes **opaques** en trois teintes (loin, 250 m, 80 m), pour qu'un rond dessous ne se voie pas au travers, et médaillon blanc cerclé d'or. Pas de `symbol-sort-key` : avec des icônes qui se chevauchent, il force un dessin par icône (lent sur téléphone) ; l'ordre des features suffit (trouvés et proches en dernier).

**Export / import** : le zip contient `treasures-state.json`. À l'import, il est déposé en `treasures-state.import.json` puis fusionné (`mergeStates` : un trésor trouvé d'un côté l'est dans le résultat, date la plus ancienne).

**Version** : `VERSION` contient « majeur.mineur » (0.2 pendant le test des trésors). Le nom de version est `majeur.mineur.N`, N = nombre de Releases déjà publiées pour cette version mineure ; le `versionCode` reste le numéro de run.

### Dénivelé

Le cumul fait par le service Android (`ascentM` / `descentM` de la marche) est faux : le baromètre fait des sauts de ±10 à 30 m d'une seconde à l'autre, et chaque variation de plus de 1,5 m était comptée (+390 m, voire +1 824 m sur des marches plates). Il n'est plus affiché.

`tracking/elevation.ts` recalcule le dénivelé depuis le `hPa` brut de chaque point :

1. altitude barométrique (atmosphère standard) ;
2. médiane glissante sur 30 s ;
3. hystérésis de 3 m.

Le réglage a été validé contre l'altitude IGN (RGE ALTI, API altimétrie de la Géoplateforme) le long de deux marches réelles. Le 29/11 : IGN +21/−17 m, calcul +21/−13 m. Le 30/11 : IGN +40/−40 m, calcul +41/−43 m.

Le résultat est stocké dans le récap avec `elevationV`. Les récaps sans la version courante sont recalculés à l'ouverture de Mes marches.

### Noms des rues colorées

Les noms du fond de carte sont dessinés au-dessus de nos traits et deviennent illisibles sur le rose et le doré. Pour ces rues, l'appli écrit elle-même le nom :

- calque `street-names` alimenté par `CoverageStore.namedLines` : un trait par rue (tronçons recollés), avec son nom et son statut ;
- police `Noto Sans Bold` d'OpenFreeMap, ajoutée aussi (`glyphs`) aux styles IGN ;
- sur le fond, les calques `transportation_name` (placement le long de la ligne) reçoivent une `text-opacity` à 0 pour ces noms. Le masquage se fait par nom : une rue homonyme non parcourue ailleurs perd aussi son nom du fond.

### Revivre la marche

`replay-plan.ts` calcule, sans toucher à `coverage.json` :

- l'état **avant** la marche : couverture limitée aux marches de date antérieure ;
- l'état **après** : les mêmes, plus cette marche. Une marche plus récente n'influence donc pas le revivre d'une ancienne ;
- les rues qui changent (rien → rose, rose → doré, rien → doré) ;
- le **moment** où chaque rue s'allume. Pour chaque point des morceaux parcourus pendant cette marche (masque), on cherche le premier passage de la trace à moins de 20 m. La rue s'allume quand 80 % de ces points sont passés.

Durée du parcours : 0,45 s par rue, entre 3 et 8 s. Deux pops sont espacés d'au moins 0,14 s, réduit si les rues sont nombreuses. Une rafale de rues s'étale sur 2 s au plus.

`replay-overlay.ts` dessine sur un canevas au-dessus de la carte, qui reste immobile (projection faite une seule fois). Le calque de rues de la carte montre l'état « avant » pendant l'animation, puis revient à l'état courant.

La trace bleue derrière la comète est dessinée par morceaux sur un calque fixe (chaque morceau une seule fois), puis recopiée à chaque image. À la fin, le calque `walk-trace` de la carte prend le relais.

Pendant l'animation et tant que des rues sont mises en valeur, la carte estompe le reste : calque `walk-veil` (fond voilé, sous les rues), rues `streets` / `streets-casing` à 18 % d'opacité (`DIM_OPACITY`), noms des rues masqués.

### Fin de marche

`WalkEndService` garde l'identifiant de la marche en « fin de marche » (`localStorage`, clé `run-tolosa.walkEnd`), posé à la fermeture du récap (« Voir sur la carte » ou fermeture simple). Tant qu'il est posé et que le récap existe :

- la carte construit le plan de la marche (`buildReplayPlan`) et l'affiche comme après « Revivre » : rues gagnées (`walk-highlight*`) et trace bleue (`walk-trace`). Un tap ou un déplacement de la carte ne les retire pas (`highlightPinned`) ;
- `WalkControls` remplace « Démarrer une marche » par la barre de fin de marche (« ✨ Revoir » passe par `WalksUiService.replay`, « ✓ Terminer » vide l'état) ;
- une marche qui démarre (depuis la notification) vide l'état.

Une marche revécue depuis Mes marches suit le même principe, sans persistance : `WalkEndService.view(walkId)` (posé par la carte quand elle consomme `WalksUiService.replay` pour une autre marche que celle de la fin de marche). La barre (`WalkEndService.bar`) montre en priorité la marche revécue (« ✕ Fermer »), sinon la fin de marche (« ✓ Terminer »). Après « Fermer », la fin de marche éventuelle revient à l'écran.

## Feuille de route

| Phase | Contenu | « C'est fini quand… » |
|---|---|---|
| **0. Pipeline** ✅ | Squelette Angular + Capacitor + MapLibre, 3 rues de démo coloriées, bouton « me localiser », CI qui produit l'APK et la Release | L'APK de la Release s'installe sur le téléphone, la carte s'affiche, le point GPS apparaît |
| **1. Enregistrer** ✅ | Plugin Java : démarrer/arrêter une marche, foreground service, écriture `.jsonl`, liste des marches, tracé brut sur la carte | Une marche de 30 min poche, écran éteint, donne une trace complète sans trou |
| **2. Rues** 🧪 | Script d'extraction OSM, association des points aux rues, `coverage.json`, coloriage réel | Les rues réellement parcourues sont vertes, les autres grises |
| **3. Hors ligne** ❌ abandonnée | Fond de carte embarqué | Inutile : il y a toujours du réseau à Toulouse, et l'appli prendrait 20 à 50 Mo de plus |
| **4. Plaisir** | Stats (% de Toulouse, km), couleurs par ancienneté, filtres par quartier, export et sauvegarde | — |

## Quartier fini

Validé le 31/12/2026. `districtFinished` (`district-stats.ts`) : toutes les rues du quartier
dorées, même règle que « 100 % des N rues » de sa fiche. `DistrictStats.finishedAt` : pour chaque
rue, la première marche qui l'a dorée à elle seule (`statusFor` sur `perWalkM`) ; le quartier est
fini à la plus tardive de ces dates. La carte ajoute la classe `finished` à l'étiquette (style
« médaille » dans `styles.scss`, « QUARTIER FINI » à la place de la mini-barre) ; la fiche remplace
la barre par « ★ Quartier fini le … ».

## Fiche de rue pendant une marche

Validé le 31/12/2026. `MapComponent.streetView` remplace la sélection figée au tap :
- pendant l'enregistrement, un effet recalcule `CoverageStore.withLive` (marche en cours comptée)
  quand une fiche de rue est ouverte, au plus tous les `LIVE_STREET_REFRESH_M` (20 m), à chaque
  changement de rue ouverte et au retour dans l'appli ; rien écran éteint ;
- `selectStreet(…, walkId)` ajoute `today` : mètres de la rue faits par la marche du jour et
  meilleur des autres marches (`perWalkM`). Hors marche, `walkId` est celui de la fin de marche
  (`WalkEndService.walkId`) : la marche est déjà comptée, seule la part gagnée s'affiche ;
- « EN DIRECT » : seulement si `focusTargetAt` (20 m) place la dernière position dans la rue ouverte ;
- `PalierBar.beforeM` : niveau d'avant, la suite jusqu'au % est hachurée, avec « +X % aujourd'hui ».
  Seulement quand la marche du jour est la meilleure ; sinon la tuile dit « aujourd'hui : X % ».

## Points d'attention Android

- **Permissions de localisation** : il faut « Pendant l'utilisation de l'appli »
  plus la notification du foreground service. Avec un foreground service de type
  `location`, il n'y a pas besoin de la permission « Toujours autoriser ».
- **Économie de batterie** : certains constructeurs (Xiaomi, Samsung, Huawei…)
  tuent les services. Depuis le 21/12/2026, au démarrage de la première marche
  (`TrackingStore.askBatteryOnce`, une seule fois, clé `run-tolosa.batterie-demandee`),
  `TrackingPlugin.requestBatteryExemption` ouvre la fenêtre système
  `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` (permission
  `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`), sauf si l'appli en est déjà sortie.
- **Fermer l'appli pendant une marche** : `TrackingService` est déclaré
  `stopWithTask="false"` (le défaut, écrit pour qu'il ne change pas) : balayer l'appli des
  applis récentes ferme l'écran, pas l'enregistrement. Si Android tue le service, `START_STICKY`
  le relance et la marche reprend (`PREF_CURRENT_WALK`). « Forcer l'arrêt » et le bouton
  « Arrêter » du gestionnaire des applis actives (Android 14+) arrêtent tout : aucune appli ne
  peut l'empêcher.
- **Retour au point de départ** (29/12/2026) : `HomeReturn` (Java pur, testé par
  `HomeReturnTest`) tourne dans `TrackingService.onLocation`, donc même écran éteint ou
  appli fermée. Le départ est le premier point précis à 25 m ; s'en éloigner de 300 m
  « arme » la détection ; armé, revenir à moins de 30 m après 10 min de marche déclenche, une
  fois, la notification du canal `home-return` (importance haute, vibration) avec
  « Oui, arrêter » (`ACTION_HOME_STOP`) et « Non, je continue » (`ACTION_HOME_DISMISS`).
  Repartir à 300 m réarme et retire une proposition restée sans réponse. Le départ et l'état
  armé sont gardés dans le meta (`homeLat`, `homeLon`, `homeArmed`) pour survivre à un
  redémarrage du service. « Oui » arrête la marche comme le bouton « Arrêter » et laisse
  « ✓ Marche arrêtée » ; le récap, pas encore vu, s'affiche à la prochaine ouverture
  (`CoverageStore` le crée pour toute marche finie depuis moins de 24 h).
- **Signature** : depuis le 30/11/2026, une clé privée (PKCS12, alias `runtolosa`,
  valable 100 ans) qui n'est pas dans le dépôt, car celui-ci est public. La CI la décode
  depuis le secret `RUN_TOLOSA_KEYSTORE_BASE64`, avec le mot de passe
  `RUN_TOLOSA_KEYSTORE_PASSWORD`, puis vérifie l'empreinte de l'APK
  (SHA-256 `C5:DB:18:F9:…:D0:E7`). Tous les APK publiés ont la même signature, donc les
  mises à jour s'installent par-dessus. Cette empreinte est celle déclarée à Google pour
  la vérification des développeurs (compte gratuit « distribution limitée »),
  avec le nom d'appli `fr.runtolosa.run`. Ce compte n'accepte que des noms jamais vus sur
  Android, d'où l'abandon de `fr.runtolosa.app`. Le namespace du code Java reste
  `fr.runtolosa.app`. L'ancienne
  clé de debug, publique, a été retirée. Changer de clé impose une désinstallation, donc
  une perte de données sans export préalable : la clé et son mot de passe sont sauvegardés
  hors du dépôt. En local sans la clé, Gradle signe avec la clé de debug par défaut
  d'Android (APK de test uniquement).
