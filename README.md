# Run Tolosa

Appli Android perso pour colorier, sur la carte de Toulouse, toutes les rues
dans lesquelles je suis passé en marchant. Tout reste sur le téléphone : pas
de serveur, pas de compte, pas d'abonnement. **Coût : 0 €.**

## Features

Légende : ✅ fait · 🧪 en test · ⏳ prévu · 💡 idée

- ✅ **Carte de Toulouse**
  - Fond de carte OpenFreeMap affiché avec MapLibre, sans clé d'API
  - 🧪 **Intérieur du périphérique seulement** (23/12/2026) : le jeu s'arrête au périph (A620, A61, A62), et plus à la limite de la commune
    - au-delà, un **voile gris** léger (comme le filtre d'un quartier) : ni rues, ni frontières, ni noms de quartiers, ni trésors
    - une rue qui traverse le périph ne compte que pour sa **partie intérieure** (son % et son or se jugent sur cette longueur)
    - quartiers **coupés au périph** : 82 petits quartiers sur 104 et 16 grands sur 20 ; un petit quartier presque tout dehors (moins de 10 % dedans) rejoint son voisin
    - environ **1 100 km** de tronçons au lieu de 1 980, 86 parcs sur 117, 688 trésors sur 786
    - une marche qui sort du périph s'enregistre normalement (trace, km), mais rien ne compte dehors
  - 🧪 **Voies hors jeu estompées** (23/12/2026) : les voies du fond de carte qui ne comptent pas (accès privés, voies de service sans nom, parkings, allées d'école, tronçons retirés, petits bouts de chemin) sont recouvertes de la couleur du fond, avec un fin pointillé. Une rue à faire reste blanche : on ne les confond plus. Pas sur les fonds Photo et IGN
  - 🧪 **Menu des modes** (03/12/2026) : un seul bouton rond en haut à droite (icône carte pliée) au lieu de cinq. Un tap déplie vers la gauche une rangée **🗺 Quartiers · 🌳 Parcs · 💎 Trésors · Fond**
    - un choix active ou désactive le mode (Trésors ouvre l'album, Fond le choix du fond de carte), puis la rangée se replie ; un tap ailleurs ou le bouton retour la replient aussi
    - le mode allumé est coloré dans la rangée, et le bouton replié prend son icône et sa couleur (Quartiers brique, Parcs vert sapin)
  - **Fonds de carte** : « Fond » dans le menu des modes, puis un panneau avec **Clair** (par défaut), **Plan**, **Sombre** (OpenFreeMap), **Plan IGN** et **Photo aérienne** (IGN Géoplateforme). Tous sont gratuits et sans clé, et le choix est retenu
  - **Me localiser** : la carte se centre sur ta position à l'ouverture. Le bouton rond 📍 affiche ta position et la précision du GPS pendant 4 s
  - 🧪 **Coin des stats** (14/12/2026), en haut à gauche, à la place de la légende : une **pilule** discrète, qui se déplie au tap (l'appli s'en souvient)
    - **hors marche, les 7 derniers jours** (glissants) : « 7 jours ●+22 ●+11 », soit les rues devenues dorées et les nouvelles roses. Dépliée : une barre de km par jour, les marches et les km, les rues gagnées, les 7 jours d'avant pour comparer, et **Tout voir ›** (Mes marches)
    - **en marche, le petit quartier où tu marches**, en rues : « Dupuy 44 % +22 ». Déplié : une barre (la part gagnée par la marche est hachurée) et **●9 +5 · ●3 +1 · ○15 −6** (dorées, roses, restantes), qui bougent pendant la marche
    - ce récap n'est calculé que **l'appli à l'écran** : au retour dans l'appli, à chaque changement de rue ou de quartier, et au moins tous les 150 m. Écran éteint, rien n'est calculé
    - tout se compte **en rues** : une voie qui compte, avec un nom, hors allées de parc. 🧪 **Une seule règle et un seul calcul pour toute l'appli** (14/12/2026) : coin, fiche du quartier, bloc Toulouse, Mes marches, bilan de fin de marche, records et stats rigolotes, animation « Revivre ». Les chemins sans nom restent colorés et comptent dans les km, pas dans les rues
    - la **version installée** est passée en bas du menu « ⋯ »
- ✅ **Enregistrer une marche**
  - Bouton « Démarrer / Arrêter ». 🧪 Style **brique** (03/12/2026) : barre de 56 px alignée sur le bouton 📍, avec le nombre de marches enregistrées dedans ; en marche, une **barre sombre** réunit le chrono, la distance, les pas et le bouton ■ d'arrêt. Le GPS est lu toutes les 2 s, **même écran éteint**, avec une notification qui affiche la distance, 🧪 le **temps de marche** (chronomètre qui avance à la seconde, 07/12/2026) et un bouton Arrêter
  - **Suivi en direct** : chrono, distance, pas, trace en cours en **bleu**
  - 🧪 **Marche protégée** (21/12/2026) : fermer l'appli en la balayant des applis récentes ne ferme que l'écran, la marche continue de s'enregistrer. Au démarrage de la première marche, l'appli demande **une fois** de la sortir de l'économie de batterie, pour qu'Android ne coupe pas une longue marche écran éteint (réversible : Paramètres → Applis → Run Tolosa → Batterie). Seuls « Forcer l'arrêt » et le bouton « Arrêter » des applis actives d'Android peuvent encore l'arrêter : aucune appli ne peut l'empêcher
  - 🧪 **Comète de position** (06/12/2026) : ta position est une **comète violette** (tête blanche, halo, queue sur les 45 derniers mètres), toujours sur le dernier point GPS, avec la trace bleue derrière. Elle remplace le point rouge, aussi hors marche (position du bouton 📍, sans queue)
  - 🧪 **Mode Focus** (11/12/2026) : bouton rond à droite (icône cadrage), seulement pendant une marche, au-dessus du 💎 quand il est là
    - la **rue où tu marches** (une rue qui compte) a un **halo vert léger** (#A6E3B5, 14/12/2026), le bleu restant pour la rue sélectionnée au doigt ; le bouton devient **vert** quand le Focus est allumé ; et la carte la **cadre en entier**, sans jamais dézoomer au-delà du zoom 15
    - **rue trop longue** pour l'écran : la carte reste centrée sur toi au zoom 15 jusqu'à voir l'autre bout de la rue, puis ne bouge plus
    - **changement de rue après 20 m** dessus : au carrefour, on garde la rue précédente et son cadrage
    - **dans un parc**, c'est le parc entier qui est cadré
    - hors d'une rue qui compte (place, parvis), la rue reste cadrée, mais la carte se recentre sur toi si tu sors de l'écran
    - tu **bouges la carte** au doigt : elle reste là jusqu'à la rue suivante
    - s'éteint à la fin de la marche ; reste allumé si l'appli redémarre pendant la marche
    - au **retour dans l'appli**, tous les points reçus entre-temps sont pris en compte : la nouvelle rue prend le halo, et la carte la recadre (au lieu du zoom du bouton 📍)
  - 🧪 **Retour dans l'appli pendant une marche** (déverrouillage, autre appli) : la carte se **recentre sur ta position**, au zoom du bouton 📍. Rien ne bouge si quelque chose est ouvert (fiche, récap, animation, fin de marche, menu, Mes marches). Hors marche, la carte reste où elle était
  - **Confirmation d'arrêt** : le tap sur « Arrêter » ouvre « Terminer la marche ? », avec la durée et la distance. Le bouton vert **Oui, arrêter la marche** arrête, le bouton **Continuer à marcher** ne coupe rien
  - 🧪 **Retour au point de départ** (29/12/2026) : revenu là où la marche a commencé, le téléphone vibre et une notification propose de l'arrêter, même écran éteint ou appli fermée
    - elle part quand tu es à **moins de 30 m** du départ, après t'en être éloigné d'au moins **300 m**, et après au moins **10 min** de marche (GPS précis à 25 m) ;
    - **Oui, arrêter** : la marche s'arrête sans ouvrir l'appli, la notification devient « ✓ Marche arrêtée », un tap ouvre le récap ;
    - **Non, je continue** : elle disparaît, et ne revient qu'après t'être à nouveau éloigné de 300 m (boucle en huit) ;
    - le récap pas encore vu s'affiche à la prochaine ouverture, même si l'appli a été fermée entre-temps
  - **Récap de fin de marche** (style « trophée ») :
    - le bandeau montre ta trace dorée, la durée, la distance et les quartiers traversés ;
    - 3 tuiles : rues passées **de rien à rose**, **de rien à doré**, **de rose à doré** ;
    - la part de Toulouse gagnée (🧪 en rues depuis le 14/12/2026), l'allure, les pas, le dénivelé et les nouveaux quartiers ;
    - un **record** quand il y en a un (première marche, plus longue marche, record de rues dorées ou ajoutées, sortie la plus matinale) ;
    - **une stat rigolote**, toujours différente : environ 25 stats en 5 familles (équivalences toulousaines, défis, cumuls, clins d'œil aux rues du jour, records). Aucune ne se répète avant que toutes les autres soient passées (historique dans `recaps.json`). Pas de stat qui répète une info déjà affichée (les pas comptés par le podomètre) ;
    - si la marche a été arrêtée depuis la notification, le récap s'affiche à la prochaine ouverture
  - 🧪 **Fin de marche** : une fois le récap vu (ou fermé), l'appli reste en « fin de marche » jusqu'à ce que tu appuies sur **✓ Terminer**
    - la marche reste en avant sur la carte : trace bleue, rues gagnées plus épaisses ; un tap ou un déplacement de la carte ne les efface pas
    - « Démarrer une marche » est remplacé par la barre **FIN DE MARCHE** : durée, distance, trésors trouvés, et les **3 mêmes compteurs que pendant l'animation** (gris › rose « parcourues », rose › or « passées à l'or », gris › or « validées d'un coup »)
    - **✨ Revoir** rejoue l'animation de la marche
    - **✓ Terminer** rend la carte normale, prête pour la prochaine marche. Le bouton retour d'Android ne termine pas, pour éviter de fermer par accident
    - l'état est gardé si l'appli est fermée puis rouverte
  - **Marche trop courte** : à l'arrêt d'une marche de moins de 5 min, une popup propose **Supprimer** (rouge, définitif) ou **Sauvegarder quand même**
  - **Données brutes conservées** : chaque point GPS est écrit dès sa réception et n'est jamais modifié
  - **Pas et dénivelé** : le podomètre du téléphone compte tes vrais pas, et le baromètre mesure le dénivelé, même écran éteint. Ils sont enregistrés sur chaque point (cumul de pas, pression brute) et sur la marche (total de pas, D+ / D−), en vue de futures features de dépense calorique. Ils s'affichent pendant la marche (les pas) et dans le récap. Le **dénivelé** est recalculé par l'appli depuis la pression brute : médiane de l'altitude sur 30 s, puis seuil de 3 m (le capteur fait des sauts de ±10 à 30 m). Réglage validé contre l'altitude IGN sur deux marches réelles (+20 m pour +21 m réels, +41 m pour +40 m). Les anciennes marches sont corrigées à l'ouverture de Mes marches
- ✅ **Rues parcourues**
  - Chaque **rue entière** (tronçons voisins de même nom) est jugée sur ta **meilleure marche**, sans cumul entre marches
  - **Trottoirs et pistes le long d'une rue** : un trottoir ou une piste qui longe une rue (parallèle, à 30 m au plus, sans nom ou du même nom) n'est plus une rue à part ni coloré ; le marcher compte comme marcher la rue. Le tour du Grand Rond par le trottoir extérieur valide le Boulingrin, sans arcs dorés à trous. Précalculé une fois pour toutes (`public/streets/trottoirs.json`)
  - 🧪 **Boulevards à deux chaussées** (29/12/2026) : un grand axe dessiné avec une chaussée par sens (boulevard Lazare Carnot, de la Gare, de Strasbourg…) se fait par **un seul trottoir**, comme une rue ordinaire
    - chaque morceau marché d'une chaussée compte pour la chaussée d'en face ;
    - ces chaussées ont **18 m** de tolérance GPS au lieu de 12, pour les trottoirs larges ;
    - seulement les grands axes (primary, secondary, tertiary), chaussées parallèles à 30° près et écartées de 6 à 25 m : une petite rue en L ou en U n'est pas concernée ;
    - toutes les marches sont recalculées à la première ouverture (sur tes 20 marches : Lazare Carnot 45 % → doré, boulevard de la Gare 87 % → doré, un morceau de Port Saint-Étienne → doré)
  - **Petits trous bouchés** : pendant une même marche, un morceau non compté de 20 m au plus, avec du fait juste avant et juste après (GPS un peu à côté, trottoir éloigné, détour de travaux), compte comme fait, y compris à cheval sur une jonction ou un petit tronçon entier coincé entre deux tronçons faits
  - 🧪 **Terrains fermés au public** (02/12/2026) : les voies où l'on n'entre pas ne sont plus des rues (ni colorées, ni comptées). Calcul fait une fois pour toutes (`scripts/extract-closed-grounds.mjs` → `public/streets/terrains.json`) ; une voie est dans un terrain si son milieu est dans le contour :
    - **sites fermés** (on retire les chemins **et** les rues internes ; une rue qui ressort du terrain, ou une grande route, reste) : écoles, maternelles et crèches, **grandes écoles** (INSA, ENVT, ISAE-Supaéro, ENAC…), sites militaires, prisons, **sites d'entreprises** (CNES, Thales, Airbus…), aéroport, zones marquées « accès privé » ;
    - **chemins seulement** (on retire les chemins sans nom ; les vraies rues et les chemins nommés, passerelles, promenades, chemin de halage, restent) : hôpitaux et maisons de retraite, cimetières, emprises ferroviaires, zones d'activité, stades et centres sportifs ;
    - **gardés** pour l'instant : les campus universitaires (Paul Sabatier, Jean Jaurès, Capitole) ;
    - un chemin retiré qui longe une rue reste son **trottoir** : le marcher compte toujours pour la rue ;
    - les allées des parcs gardent leur propre règle
  - 🧪 **Voies de service nommées** (04/12/2026) : une voie classée « service » dans OSM mais qui porte un nom de rue (rue Madeleine Malraux, place Dupuy) compte maintenant :
    - un nom qu'aucune vraie rue ne porte : c'est une **rue à part entière** (colorée, comptée) ;
    - le nom d'une rue existante : si elle la longe, c'est sa **contre-allée**, comptée comme un trottoir (la marcher compte pour la rue, jamais exigée) ; loin d'elle, elle ne compte pas ;
    - restent exclus : allées de parking, accès privés à une maison, drives, accès d'urgence, la voie « Contour » du Mirail et les voies de la gare routière ;
  - 🧪 **Retirer des tronçons à la main** (14/12/2026) : pour une fausse rue (barrière de résidence, parking privé)
    - bouton **🚧 barrière** sur la fiche de n'importe quelle rue (pas sur une allée de parc) : la carte zoome sur la rue, découpée en **tronçons de carrefour à carrefour** (un bout de moins de 25 m est fondu dans son voisin : pas de mini-tronçon), avec leur longueur
    - un tap choisit un tronçon (rouge pointillé), un second tap l'enlève du choix ; l'interrupteur **Toute la rue** choisit tout, et coupé, revient à rien de choisi
    - en bas, **Annuler** ou **Retirer N tronçons**
    - un tronçon retiré disparaît partout : ni doré, ni rose, ni gris dans « À faire », plus touchable sur la carte, et ses mètres déjà marchés ne comptent plus. Si toute la rue est retirée, elle disparaît complètement
    - les bouts de chemin rattachés à une rue se retirent avec elle, par le même écran
    - 🧪 après un retrait ou un « Remettre », les **rues gagnées de chaque marche** (Mes marches) sont recalculées une fois, à la prochaine ouverture de Mes marches : leur somme reste égale aux rues dorées du bloc Toulouse (14/12/2026)
    - **« … » › Tronçons retirés** : la liste par rue (quartier, tronçons, mètres, date), **Remettre** toute la rue ou tronçon par tronçon, et **Voir sur la carte**
    - ils sont dans l'**export des données** (zip), et reviennent à l'import
  - **Petits chemins sans nom** : un chemin sans nom compte à partir de 50 m. Plus court, il est rattaché à la rue qu'il prolonge (dans son axe, à moins de 12 m de son bout), sinon il est retiré : plus d'amas jaunes autour des bouches de métro et des ponts
  - **Doré** (validée) : la partie manquante fait au plus 10 m + 3 % de la longueur de la rue
  - **Rose** (parcourue) : au moins 30 % de la rue, ou au moins 300 m
  - Les traits passent au-dessus du fond de carte et sous les noms de rues. Les rues jamais parcourues n'ont pas de trait, et la trace des marches terminées n'est pas affichée
  - ✅ **Noms de rues lisibles** :
    - sur une rue rose ou dorée, le nom est écrit par l'appli **en blanc**, avec un liseré de la couleur foncée de la rue (bordeaux sur le rose, brun sur le doré), et masqué sur le fond de carte pour ne pas apparaître deux fois ;
    - les rues non parcourues gardent les noms du fond, avec un **liseré blanc plus épais** (fonds clairs) ;
    - les noms des rues colorées s'affichent aussi sur les fonds **IGN** et **Photo** (dès le zoom 14)
  - Bords de Garonne et canal du Midi compris. Parkings, allées privées, voies de service sans nom, voies rapides et trottoirs exclus
  - **Détail d'une rue** : un tap sur une rue rose ou dorée sélectionne **toute la rue**, avec un **halo bleu** continu. La couleur ne reste que sur les **mètres réellement parcourus**. Une frontière de quartier qui suit la rue s'efface presque sous la sélection. Une carte en bas affiche, 🧪 en **tuiles** comme la fiche quartier (15/12/2026), le % parcouru lors de la meilleure marche (tuile à la couleur de la rue), 👣 les passages et 🕒 le dernier passage, puis la **barre à paliers** : une pastille rose et une dorée là où la rue change de couleur (rose à 30 % ou 300 m, doré quand il manque au plus 10 m + 3 %), ton % au-dessus, et 🎯 « encore X m pour passer à l'or » (ou au rose). Les tronçons ne sont plus affichés. La carte se recadre pour montrer toute la rue entre le coin des stats et la carte de stats. Un tap ailleurs ferme tout
    - 🧪 **Pendant une marche** (31/12/2026) : la fiche compte la marche en cours
      - la rue où tu marches en ce moment porte **« EN DIRECT »** : sa fiche ouverte se met à jour tous les ~20 m (%, barre, « encore X m ») ;
      - une rue marchée plus tôt dans la marche : pas de « EN DIRECT », mais ses chiffres comptent la marche du jour ;
      - la grande tuile reste la **meilleure marche** : si celle du jour est en dessous, « aujourd'hui : X % » s'affiche en petit ; au-dessus, la tuile monte avec toi (« c'est celle-ci ») ;
      - la part gagnée aujourd'hui est **hachurée** sur la barre, au-dessus de l'ancien niveau, avec « +X % aujourd'hui » ;
      - pareil en fin de marche, jusqu'à ✓ Terminer ; « dernière fois » affiche « aujourd'hui »
  - 🧪 **Tap sur n'importe quelle voie** (14/12/2026), sans mode à allumer : remplace l'ancien mode « 🔍 Rues »
    - un tap sur **une voie qui compte**, même jamais parcourue, la montre **en entier** avec le halo bleu et sa fiche (badge gris « À découvrir », 0 m sur la longueur totale). La carte se recadre sur la rue
    - 🧪 dans un parc (15/12/2026), un tap sur une allée ouvre **le parc entier**, même hors mode Parcs : sa fiche, ses allées en vert (faites) et gris (à faire), et la carte cadre tout le parc. Une allée prend la couleur de tout son parc, son % seul (presque toujours 0 ou 100 %) ne voulait rien dire
    - une voie qui ne compte pas (trottoir, terrain fermé, petit chemin) ou un tap dans le vide ne fait rien, sans message ; une fiche ouverte se ferme d'un tap à côté
    - en mode Parcs, le tap garde sa règle : il ouvre la fiche du parc
- ✅ **Quartiers**
  - **104 petits quartiers** (Guilheméry, Bonhoure, Côte Pavée…), avec leur nom au centre de la zone à partir du zoom 13,5.
  - **Frontières** en pointillés **bordeaux foncé** (rose clair sur les fonds sombres) : elles restent visibles même posées sur une rue rose ou dorée. 🧪 Trait **fin et sans liseré blanc** (21/12/2026) : une rue qui sert de frontière (avenue Raymond Naves…) reste bien dorée sous le pointillé
  - **Étiquettes de quartiers** : fond rose brique plein et texte blanc, avec une **mini-barre d'avancement** sous le nom (doré = validé, rose = parcouru), mise à jour à chaque marche. 🧪 Rail **sombre** et rose plus vif (21/12/2026) : la part rose se voyait à peine. Même style pour les 20 grands quartiers
    - 🧪 **Une seule règle pour dire qu'une rue est dans un quartier** (02/01/2027) : le milieu de chaque tronçon dans le contour dessiné du quartier, pour tout (stats, filtres Faites / À faire, mini-barres, médaille, récap). Avant, une liste précalculée et périmée oubliait 673 tronçons (34 km) : une rue dorée restait affichée en mode « À faire » (Rue de l'Aqueduc à Guilheméry)
    - 🧪 **Quartier fini** (31/12/2026) : quand toutes ses rues sont dorées, l'étiquette devient une **« médaille »** (fond brun foncé, ★ et nom dorés, liseré doré, « QUARTIER FINI » à la place de la mini-barre) : le foncé ressort sur les rues dorées. Sa fiche affiche **« ★ Quartier fini le 31 déc. »** à la place de la barre à 100 %, date de la marche qui a doré la dernière rue
  - Les contours des petits quartiers viennent des IRIS (INSEE/IGN), avec les noms de quartiers OSM. Un nom de rue est remplacé par le quartier qui se trouve dans la zone, ou le plus proche (`scripts/build-neighbourhoods.mjs`)
  - **Mode « 🗺 Quartiers »** (menu des modes). **Activé** : dézoom sur tout Toulouse, avec les **20 grands quartiers** teintés, en pointillés plus épais et nommés par leur **nom le plus connu** (Capitole, Minimes, Guilheméry, Rangueil…), au lieu du nom officiel qui en aligne jusqu'à 8. Même nom court dans les cartes de stats. **Désactivé** : retour aux petits quartiers, sans bouger la carte
  - ✅ **Stats d'un quartier** : un tap sur le **nom** d'un quartier met un halo **violet** sur son contour (le bleu est réservé à la marche en cours) et ouvre une carte de stats. 🧪 Version **tuiles** (14/12/2026), avec des icônes plutôt que des libellés : trois tuiles aux couleurs de la carte (**★ dorées**, **● roses**, **○ à faire**, en rues), la barre et le % des rues du quartier, puis 👟 marches, 📏 km parcourus sur le total, 🕒 dernier passage, et les trésors en pastilles (💎 et une par famille). Les km validés et le détail des tronçons ont disparu. La carte se recadre pour montrer tout le quartier entre le coin des stats et la carte de stats
    - ✅ **Faites / À faire** : trois boutons dans la carte de stats, **Tout · ✓ Faites · ○ À faire**. Retour à « Tout » à chaque nouveau quartier
      - En **Faites** et **À faire**, tout ce qui entoure le quartier est assombri (voile semi-transparent, bord adouci) : seul le quartier ressort. Pas de voile en **Tout**
      - **Faites** : le fond de carte est grisé, les rues dorées et roses du quartier sont 1,6 fois plus épaisses
      - **À faire** : le fond est grisé, les rues restantes du quartier sont dessinées en gris (liseré foncé), 1,6 fois plus épaisses. Les rues dorées et roses restent visibles
      - 🧪 **À faire, une seule règle quel que soit l'avancement** (02/01/2027, remplace la règle des 60 % du 07/12/2026) : les **rues pas parcourues** en gris épais, les **rues roses** à finir en rose épais, et les **rues dorées** du quartier **affinées** (moitié de l'épaisseur normale), gardées comme repères pour voir par où passer. Les **parcs** suivent la même règle : allées d'un parc rose en rose épais, d'un parc doré affinées
- ✅ **Parcs**
  - **117 parcs** de Toulouse qui ont des allées (OpenStreetMap, `scripts/extract-parks.mjs` → `public/streets/parcs.geojson`)
  - 🧪 **Exception des parcs** (02/12/2026) : à l'intérieur d'un parc, ses **allées** (toutes les voies piétonnes, nommées ou non) ne sont pas des rues :
    - toutes les allées du parc forment **un seul ensemble**, jugé sur **toutes tes marches cumulées** (contrairement aux rues) : **rose** dès **30 %** de la longueur des allées, **doré** dès **80 %** (parc validé en entier). Pas de plancher en mètres ;
    - **toutes les allées du parc prennent la couleur du parc**, y compris celles pas encore faites ;
    - ni minimum de 50 m, ni rattachement à une rue, ni règle des trottoirs : une allée qui longe une rue ne compte plus pour cette rue ;
    - une **vraie rue** qui traverse un parc reste une rue ;
    - les allées ne comptent **jamais comme des rues** : ni dans les compteurs de rues, ni dans le % des quartiers et de Toulouse, ni dans les records et stats rigolotes. Elles restent dans les **km validés et parcourus** de la fiche du quartier ;
    - **compteur des parcs** (🌳, avec l'icône du passage gris › rose, rose › or ou gris › or) dans le récap, l'animation et la barre de fin de marche, **seulement** si la marche a fait changer la couleur d'un parc ;
    - pendant l'animation, un parc s'allume **à la fin du passage de la comète dans le parc**, toutes ses allées d'un coup ;
    - un tap sur une allée ouvre la **fiche du parc** ;
    - les anciens récaps restent figés
  - **Mode « 🌳 Parcs »** (menu des modes) : dézoom sur Toulouse, tous les parcs en vert (**vert sapin** = allées roses ou dorées, vert clair = à faire), noms des quartiers masqués, frontières gardées
  - **Nom de chaque parc** au-dessus de lui : « ✓ » si doré, sinon le % fait. En vue d'ensemble, seuls les parcs avec au moins 2 km d'allées ; tous à partir du zoom 14
  - **Tap sur un parc** (ou son nom) : zoom dessus, ses allées tronçon par tronçon (**vert** = fait, **gris** = à faire) et une carte d'avancement (badge « ✓ Doré » ou « En cours »), 🧪 en tuiles depuis le 15/12/2026, comme la fiche d'une rue (% toutes marches, 👣 passages = marches passées sur au moins une allée, 🕒 dernière fois), avec la même **barre à paliers** que les rues (30 % et 80 %), 🎯 ce qu'il reste pour le prochain palier, et 🌳 les mètres faits sur la longueur des allées. 🧪 Fond en **dégradé de verdure** (15/12/2026) : on sent qu'on regarde un parc, pas une rue
  - Hors mode Parcs, les parcs aux allées roses ou dorées restent visibles, en vert sapin discret
- ✅ **Mes marches**
  - **Menu « ⋯ »** (bouton rond de la colonne de droite) : **Mes marches** et **Exporter**. 🧪 L'ouvrir vaut un tap en dehors : la fiche ouverte sur la carte (rue, quartier, parc, trésor) se ferme au lieu de passer devant le menu
  - 🧪 **Bloc Toulouse** (14/12/2026) en tête de la page : le % de Toulouse **en rues** (4 153 rues), une barre et ●dorées · ●roses · ○restantes, puis les **quartiers commencés**, les **parcs parcourus**, les **trésors**, et le **quartier le plus avancé** (plus grande part de rues parcourues ; à égalité, celui qui a le plus de rues). Un tap dessus ouvre sa fiche sur la carte
  - **Liste des marches** : totaux (🧪 en icônes le 15/12/2026 : 📏 km, ⏱ temps, 👟 nombre de marches sans les faux départs ; les « rues parcourues » sont parties, elles répétaient le bloc Toulouse), puis un tableau par mois avec la **date**, la **durée** (⏱), la **distance** (📏) et les **rues gagnées** (✨ rose / doré). Les **faux départs** sont signalés
  - **Détail d'une marche** (tap sur la ligne) : trace, 🧪 une ligne d'icônes 👣 pas · ⛰️ dénivelé · ⚡ allure, les rues gagnées en tuiles (○→● rose, ○→● doré, ●→● rose passée à l'or), quartiers, record (encadré doré) et stat rigolote (encadré violet), comme sur la carte de récap. Le bouton **✨ Revivre la marche** rejoue l'animation de la marche sur la carte
  - **Suppression** (🗑 en fin de ligne ou dans le détail), toujours confirmée. Elle est définitive et la couverture est recalculée
  - Les rues gagnées des **anciennes marches** sont recalculées une fois, à la première ouverture de la liste
  - 🧪 Les **anciens bilans** comptés avec l'ancienne règle (toutes les voies, part de Toulouse en mètres) voient leurs compteurs recalculés une fois en rues, à l'ouverture de Mes marches ; leur stat rigolote et leur record ne changent pas
- ✅ **Revivre la marche** (animation sur la carte)
  - Se lance avec le gros bouton doré **✨ Revivre ma marche** du récap de fin de marche (« Plus tard » reste possible), avec **✨ Revoir** en fin de marche, et avec **✨ Revivre la marche** dans le détail d'une marche (y compris une ancienne)
  - 🧪 **Tout le reste s'estompe**, pendant l'animation et après : voile clair sur le fond, autres rues roses et dorées très pâles, noms des rues masqués. Seules la comète, la trace et les rues gagnées ressortent
  - 🧪 La comète laisse derrière elle **le trajet réellement fait, en bleu**, qui reste affiché à la fin
  - 🧪 **Après l'animation, la marche reste en valeur** : déplacer, zoomer ou toucher la carte ne la retire plus. On en sort avec le bouton du bas :
    - après le récap : la barre **FIN DE MARCHE** et **✓ Terminer** ;
    - depuis Mes marches : la même barre, titrée « MARCHE DU 28 NOV. » (ou « MARCHE D'AUJOURD'HUI »), avec **✨ Revoir** et **✕ Fermer**. Cet état n'est pas gardé si l'appli est fermée
  - La carte se **cadre sur toute la marche**, avec les rues dans leur état **d'avant** la marche
  - Une **comète** (tête blanche, halo et queue violets) parcourt la trace
  - Chaque rue gagnée **s'allume quand la comète y passe**, directement dans sa couleur finale : effet ressort et halo lumineux. Une rue rose qui passe à l'or se transforme sur place
  - Chaque rue gagnée se pose **50 % plus épaisse**, avec une **ombre légère** (sombre, floue, un peu décalée vers le bas), et **le reste à la fin** de l'animation pour mettre la marche en valeur. Seules les rues qui **changent de statut** grossissent : une rue déjà rose ou dorée, reparcourue, ne bouge pas
  - **3 compteurs** côte à côte (gris › rose « parcourues », rose › or « passées à l'or », gris › or « validées d'un coup ») avancent au fil de la marche, avec un petit bond à chaque rue
  - Durée de 3 à 8 s selon le nombre de rues. Aucune vibration, et **rien ne l'interrompt** : un tap fortuit est ignoré. Les boutons du bas s'effacent pendant l'animation
- ✅ **Mes données**
  - **Exporter les données** : menu « ⋯ », puis Exporter les données et une popup de confirmation. Le zip (traces brutes des marches, réponses des trésors, 🧪 **tronçons retirés à la main**, 14/12/2026) va dans **Téléchargements** par défaut, ou à un autre emplacement au choix
  - **Importer les données** : menu « ⋯ », puis Importer les données et le choix d'un zip créé par l'export. Les marches absentes du téléphone sont ajoutées, celles déjà présentes ne sont jamais écrasées, et les rues se recalculent toutes seules. Les trésors et les tronçons retirés du zip s'ajoutent à ceux du téléphone, sans rien écraser
- ✅ **Appli**
  - **Écran d'accueil animé** pendant la localisation. Sur un fond bordeaux, cadré sur le cœur de Toulouse, s'affichent le réseau des rues, la Garonne, le canal du Midi et le canal de Brienne (**tracés réels** OSM), et 8 monuments **dessinés au trait doré** : Saint-Sernin, Capitole, Matabiau, Pont-Neuf, la Grave, Stadium, Ernest-Wallon et Cité de l'espace. Une **marche dorée se dessine sur les vraies rues**, de Guilheméry au Grand Rond puis à Saint-Sernin, et un point lumineux s'allume à l'arrivée. Pendant l'animation, l'appli ne fait aucun travail lourd, pour qu'elle reste fluide : seul le GPS cherche ta position. La carte et tes données se chargent ensuite, derrière l'écran, qui **glisse vers le haut** une fois la carte prête et centrée sur toi (au plus tard après 9 s). Source : `scripts/build-splash.mjs` → `public/splash.svg`, avec les tracés de l'eau extraits par `scripts/extract-water.mjs`
  - 🧪 **Logo « Ville rose »** (07/12/2026) : un mur de briques toulousaines dont les joints sont les rues ; une marche dorée y monte en escalier, avec une rue rose en branche et la comète violette au bout. Contrastes revus le 08/12/2026 : liseré bordeaux autour de l'or, du rose et de la comète (comme les rues de la carte), briques plus homogènes, rose et or plus lumineux. Icône adaptative et ronde, et écran de démarrage. Source : `design/icon.svg`, régénération : `node scripts/generate-icons.mjs`
  - **Mises à jour en un tap** via Obtainium, à chaque Release produite par la CI
  - 🧪 **Mesures de vitesse** (14/12/2026) : menu « ⋯ » › Mesures de vitesse. Le téléphone note la durée des gros calculs : au démarrage (lecture des fichiers de rues, liste des rues, couverture, temps total jusqu'aux rues colorées), au retrait d'un tronçon et à « Remettre ». Bouton **Copier** pour les envoyer, **Effacer** pour repartir de zéro
  - **Bouton retour** d'Android : il ferme l'écran du dessus (pop-up, fiche, famille, album, détail d'une marche, Mes marches, menu, sélection sur la carte), un par un ; sur la carte seule, l'appli passe en arrière-plan
  - 🧪 **Boutons ✕ plus faciles à taper** (21/12/2026) : la croix des fiches (rue, quartier, parc, trésor) et du récap de fin de marche est un peu plus grande, avec une zone de tap de 44 × 44 px qui déborde sans se voir ; le bouton 🚧 garde son rond mais sa zone de tap passe aussi à 44 px
- 💡 **À venir** (détail des idées validées : [docs/IDEES.md](docs/IDEES.md))
  - 🧪 **Trésors de Toulouse** : des lieux à découvrir en marchant, rangés en **11 familles** (street art, ponts et passerelles, hôtels particuliers, églises, statues, monuments et mémoriaux, fontaines, musées, châteaux et vestiges, canal du Midi et de Brienne, grandes places, plus le patrimoine classé). En test en **0.2.x**, ouvrira la **version 1.0**
    - **Sur la carte** : jusqu'au zoom 15, seulement des **petits ronds**, gris presque invisibles (à trouver) ou dorés (trouvés). Plus près, la **silhouette** pâle de l'icône de la famille là où elle a la place (sinon un rond, jamais de paquet d'icônes empilées), et un **médaillon cerclé d'or** pour un trésor trouvé. Un tap : la fiche du trésor, ou « Trésor mystère » (famille, quartier, indices, sans le nom)
    - **Pendant une marche** : la silhouette se marque à moins de 250 m ; à moins de 80 m, **halo doré** sur les rues autour, et le **nom du trésor est révélé** (bandeau et fiche) pour aider à le trouver
    - **Frôlé, pas débloqué** : passer à moins de **50 m** fait **vibrer** le téléphone (deux impulsions, même écran éteint ou appli fermée) et briller une **icône 💎** (avec un compteur) à l'écran. Un tap : « Tu l'as vu ? » → **Je l'ai vu** (pop-up « Trésor trouvé », progression de la famille et de la série), **Pas vu** (il reste à trouver) ou **Plus tard**. On peut tout ignorer. 🧪 **Voir la fiche** (07/12/2026) : un tap sur un trésor frôlé ouvre sa fiche, avec sa description, le lien Wikipédia ou Street Art Cities et une **recherche web**, pour savoir ce que c'est avant de répondre. 🧪 **Seulement les trésors autour de toi** (07/12/2026) : le 💎 ne compte et ne liste que les frôlés encore à moins de **200 m**, le plus récent en haut ; les autres sont dans une ligne **« Plus tôt dans la marche (N) »**, repliée à chaque ouverture (et redemandés en fin de marche). 🧪 **Repasser devant un trésor** : s'éloigner à plus de **120 m** (80 m jusqu'au 16/12/2026) puis revenir à moins de 50 m le refait frôler (nouvelle vibration), et un « Pas vu » donné avant est redemandé. 🧪 **Pas de rafale** (16/12/2026) : tant qu'on reste à côté, un « Pas vu » n'est plus redemandé à chaque point GPS. Pour chaque trésor, seul le **dernier passage** compte : « vu » le débloque, « pas vu » n'est pas reproposé en fin de marche, et un passage sans réponse l'est
    - **Fin de marche** : avant le récap, la question « vu / pas vu » revient pour les trésors frôlés sans réponse. Un tap sur un trésor (« 📍 Où est-il ? ») réduit la feuille en bas et centre la carte sur lui, avec ta trace et « près de la rue … » (rue nommée la plus proche, ou l'adresse pour le street art), sans quitter cette étape. Sans réponse, ils attendent dans l'album (« Frôlés, à confirmer »). 🧪 **Passer la question** (06/12/2026) : bouton **Plus tard** en haut, **Voir mon récap →** toujours visible en bas, **Passer** dans la feuille réduite, et le bouton retour d'Android passe aussi
    - **Coups de cœur** : « ♡ J'ai aimé » sur la pop-up « Trésor trouvé » et sur la fiche (se met ou s'enlève à tout moment). Rangée « ❤️ Mes coups de cœur » en haut de l'album, petit cœur sur le médaillon de la carte
    - **Album** (« 💎 Trésors » dans le menu des modes) : les familles et leur progression, puis chaque famille en grille (trouvés, effacés, silhouettes « ??? » avec leur quartier)
    - **Fiche** : vignette, adresse et quartier, date de découverte, série, badge **Monument historique**, résumé Wikipédia et lien, ou bouton « Voir sur Street Art Cities ». Un trésor sans lien Wikipédia est cherché par « Toulouse + nom » (article gardé s'il est situé près du trésor). Bouton « 🔎 Rechercher sur le web » (Google, « Toulouse + nom »)
    - **Ailleurs** : bloc Toulouse de Mes marches (💎 N / M), carte de quartier (ligne « Trésors » par famille), détail d'une marche dans Mes marches, export et import (les réponses « vu / pas vu » sont dans le zip)
    - **Street art** : 239 œuvres visibles fournies par Street Art Cities (avec leur accord, vignettes comprises), plus les œuvres d'OpenStreetMap. Sous-collections par série (Petits clowns, Quetzalcoatl…) et grands murs. Une œuvre trouvée puis effacée reste dans l'album avec la mention « effacée ». Les nouveaux exports seront comparés à l'ancien : ajouts, œuvres disparues, statuts
  - ✅ **Récap à deux niveaux** : une feuille compacte en bas (rues gagnées, trésors trouvés, record), qui s'agrandit en plein écran (« Toutes les stats » ou en la tirant vers le haut) avec toutes les stats par section : rues, trésors, records et stat rigolote, quartiers, effort
  - ⏳ **Partir à la chasse** : une idée de marche propose **5 trésors mystères** (cartes floutées), chacun avec sa **distance à pied** depuis ta position. On en choisit un, l'appli propose 2 trajets :
    - un trajet **direct** ;
    - un trajet par des **rues nouvelles** autour ;
    - plus tard, un 3e trajet qui passe par tes **spots**
  - ⏳ **Carnet de spots** : un bouton ＋ pendant la marche pour noter un endroit stylé (catégorie, note, photo, sur le téléphone), avec son calque sur la carte, pour pouvoir y repasser
    - 💡 **Mes points d'intérêt** (noté le 16/12/2026, important) : noter moi-même un **point** stylé (mécanisme à définir) ou une **rue** cool, avec un mécanisme proche du retrait de tronçons (bouton sur la fiche d'une rue) mais pour la marquer au lieu de la retirer. À voir ensemble
  - ⏳ **Balade générée** : une durée ou une distance, et l'appli trace une boucle depuis ta position (en option par un parc, un spot ou un trésor), selon 2 modes :
    - un **maximum de rues jamais faites** ;
    - **avancer ou finir un quartier** choisi
  - 💡 **Gestion des notifications** (noté le 14/12/2026, à voir plus tard) :
    - **vibrations des trésors frôlés** : les régler, car dans un coin très dense (centre-ville) ça vibre sans arrêt. Pistes à étudier : regrouper, limiter la fréquence, réglage on/off ;
    - ~~retour près du point de départ~~ : fait le 29/12/2026 (« Retour au point de départ »)
  - 💡 **Petites idées** :
    - **un boulevard, une fiche** : les deux chaussées d'un boulevard qui ne se touchent nulle part (boulevard de Strasbourg) sont encore deux rues du même nom ; les fusionner en une seule ;
    - **carte de chaleur**, ou « brouillard » sur les zones jamais vues, à activer depuis le menu « ⋯ » (pas besoin de l'avoir sous la main) ;
    - bilan « Ton année à Toulouse » (gardé, pas prioritaire)
  - ⏳ **Stats globales** (Phase 4) : % de Toulouse parcouru, couleurs selon l'ancienneté

## Stack retenue

| Brique | Choix | Pourquoi |
|---|---|---|
| Interface | **Angular** | Techno déjà maîtrisée |
| Emballage Android | **Capacitor** | Transforme l'appli Angular en vrai APK et donne accès au natif |
| Carte | **MapLibre GL JS** | Open source, sans clé, coloriage des rues selon les données (*data-driven styling*) |
| Fond de carte | **OpenFreeMap** et **IGN Géoplateforme**, en ligne | Gratuit, sans clé. Pas de carte hors ligne : il y a toujours du réseau à Toulouse, et elle alourdirait l'appli de 20 à 50 Mo |
| Rues | Extrait **OpenStreetMap** de Toulouse | Gratuit, découpé en tronçons d'une intersection à l'autre |
| GPS écran éteint | **Plugin Capacitor maison en Java** (*foreground service*) | Le web peut être mis en pause par Android, le service Java non : les points sont écrits dans un fichier |
| Stockage | Fichiers JSON locaux (puis SQLite si besoin) | Simple et lisible |
| CI/CD | **GitHub Actions** | Tests, build, APK et Release à chaque push |

Le détail est dans [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) : découpage,
flux de données et feuille de route.

## Installer l'appli et recevoir les mises à jour

Les mises à jour passent par **[Obtainium](https://github.com/ImranR98/Obtainium)**,
une appli open source qui surveille les Releases GitHub. Elle n'est pas sur le
Play Store.

1. Installer Obtainium depuis ses Releases GitHub, en prenant le fichier
   `app-arm64-v8a-release.apk`.
2. Le repo est privé : créer un token GitHub en lecture seule.
   - Le créer sur https://github.com/settings/personal-access-tokens/new, en
     type « fine-grained ».
   - Le limiter au repo `Run-Tolosa`, avec la permission **Contents: Read-only**.
   - Dans Obtainium : Réglages → Source GitHub → Personal Access Token, coller
     le token.
3. Dans Obtainium : Ajouter une appli → `https://github.com/berlinois/Run-Tolosa`
   → Installer.
4. Activer la vérification des mises à jour en arrière-plan dans les réglages
   d'Obtainium.

À chaque push, la CI publie une Release. Obtainium envoie alors une notification,
et un tap installe la nouvelle version. Les APK sont toujours signés avec la même
clé, donc la mise à jour s'installe par-dessus sans perdre les données. La version
installée est affichée en bas du menu « ⋯ ».

> Pas d'auto-update intégrée à l'appli : la permission `REQUEST_INSTALL_PACKAGES`
> faisait bloquer l'APK par Google Play Protect.

## Pipeline

À **chaque push**, `.github/workflows/android.yml` fait :
`npm ci` → tests (Vitest) → `ng build` → `cap sync android` → `gradlew assembleDebug`
→ APK en artefact.
Sur la **branche par défaut**, il crée en plus une Release `v0.1.<n°run>` avec l'APK.

## Dev en local

```bash
npm install
npm start                 # appli dans le navigateur, http://localhost:4200
npm test                  # tests unitaires
npm run build && npx cap sync android   # puis ouvrir android/ dans Android Studio
```
