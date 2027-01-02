# Changelog

Les changements visibles de Thermopilote. Le format suit
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) et les versions suivent
[semantic versioning](https://semver.org/).

## [Unreleased]

### Added

- Type de chauffage, facultatif, pour chaque appareil : convecteur, panneau rayonnant, inertie, accumulation, soufflant, plancher,
  radiateur à eau, clim, poêle à granulés. Il donne un meilleur point de départ à l'apprentissage.
- Clims réversibles au format commun de Gladys : chaud l'hiver, froid l'été, avec leurs températures d'été. Une seule saison pour
  toute la maison, automatique ou choisie. Cadran bleu quand la pièce se refroidit.
- Poêles à granulés : marche et arrêt minimaux, allumages par jour limités, pièces qu'ils chauffent aussi. Ils s'éteignent par leur
  mode, jamais en coupant leur courant.
- Radiateurs à eau : leur vanne ne compte ni dans la limite de puissance, ni dans les coûts. Un seul message si l'eau est froide.
- Appareils à mesurer seulement : une case « Afficher dans les statistiques de consommation ». Décochée, l'appareil reste mesuré et
  passe dans « Autre consommation ».
- Chaque pièce apprend de combien elle monte encore après l'arrêt du chauffage, et coupe d'autant plus tôt.

### Changed

- Interface : les menus sont rangés, 10 onglets au lieu de 11. « Programme » et « Températures » sont réunis dans **Températures**.
  Tout ce qui se règle sur un appareil est dans **Appareils** (chauffage, chauffe-eau, capteurs, fenêtres et portes), et **Énergie**
  sert à regarder. Tes réglages sont gardés.
- Nouvelles places : nuit dans Températures, vitesse de chauffe dans Apprentissage, délai de départ dans Personnes, température
  avant un retour dans Absences, ordre des pièces et accès à Gladys dans Réglages. Le Plan ne garde que le dessin.
- Carte « Toute l'interface » : les parties de Températures et d'Appareils s'ouvrent aussi avec un bouton.
- Présentation dans le catalogue de Gladys : tout est calculé en local, et tes données ne sont envoyées à aucun serveur.

### Fixed

- Graphiques de consommation : deux appareils pouvaient avoir la même couleur, et un appareil à 0 kWh n'affichait pas « 0 ct ».
- Carte « Toute l'interface » étalée sur plusieurs cartes : une image identique n'est plus rechargée quand un texte s'ajoute plus haut.
- L'image d'un thermostat pouvait rester vide une dizaine de secondes après − ou +. L'actualisation des autres cartes attend
  maintenant que la carte touchée soit affichée.
- Dessin de la maison : un chauffage qui s'allume ou s'éteint se voit aussitôt, et non jusqu'à 5 minutes après la carte de la
  pièce. Une température qui a changé d'un quart de degré se voit aussi tout de suite. La liste dit « allumé », comme la pièce.

## [0.1.64] - 2027-01-02

### Added

- Fil pilote : Thermopilote envoie Confort, Éco, Hors-gel ou Arrêt, en réglant lui-même la température ou en laissant faire le
  radiateur.
- Thermostat connecté : Thermopilote lui envoie la température de la pièce. Une température changée sur le thermostat est
  gardée jusqu'au prochain changement de mode.
- Mesure de puissance au choix pour chaque appareil : automatique, donnée par un autre appareil, ou aucune.
- Maison sans aucune mesure : consommations et coûts marqués « ≈ », alerte quand une pièce ne se réchauffe pas après 3 h de
  chauffe, et puissance gardée pour le reste de la maison : 1 500 W, moins avec un petit
  abonnement, ou ton choix.
- Appareils à mesurer seulement, comme un ordinateur : puissance et consommation, jamais commandés.

### Changed

- Troisième flamme, seulement le contour en orange : le chauffage est allumé, mais aucune consommation n'est encore mesurée.
  Avant, la flamme restait grise, comme éteinte. Même symbole sur le cadran et sur la maison.

### Fixed

- Boutons et températures des cartes : la réponse part tout de suite, sans attendre la lecture de Gladys ni l'ordre au
  contacteur, qui suit aussitôt.
- Une image refusée par Gladys revient toute seule en quelques secondes, quelle que soit la cause. Avant, le cadre
  restait vide jusqu'au prochain changement.
- Boutons « − 0,5 °C » et « + 0,5 °C » : des appuis rapprochés s'ajoutent, à partir de la dernière température demandée.
  Un appui pouvait enlever 1 °C, ou ne rien changer.

## [0.1.63] - 2027-01-02

### Added

- Onglet Apprentissage : recommencer un apprentissage. Par pièce (« J'ai déplacé le capteur », « J'ai changé le chauffage »
  ou tout), par personne, pour toutes les habitudes, pour un chauffe-eau, ou pour toute la maison. Chaque choix dit ce qui
  est oublié et ce qui est gardé, demande confirmation, et s'annule pendant 7 jours.

### Changed

- Cartes : la période, le jour ou la page choisis avec un bouton ne valent que pour cette carte. Deux bilans, ou deux
  consommations, peuvent donc montrer deux périodes. « Toute l'interface » étalée sur plusieurs cartes se suit toujours.

### Fixed

- Cartes : un bouton rechargeait aussi l'image des autres cartes de la même sorte, qui pouvaient rester vides de longues
  secondes, ou une minute après plusieurs appuis. Seule une image dont le dessin a changé est maintenant rechargée, et
  Thermopilote ne fait plus relire des cartes où rien n'a changé.
- Chauffe-eau : pendant les dix minutes après la coupure de son thermostat, sa carte annonçait une petite chauffe la nuit
  suivante. Elle donne maintenant toujours la même heure que « Programme du jour », et la fin de la chauffe passée n'est
  plus annoncée.
- Chauffe-eau : une coupure du thermostat juste avant la fin des heures creuses ne fait plus chauffer l'eau de nouveau la nuit.

## [0.1.62] - 2027-01-02

### Added

- Plan : toucher un mur affiche sa longueur, et une case pour taper la dimension exacte, au centimètre. Les longueurs
  s'affichent aussi pendant qu'on trace une pièce ou qu'on change sa forme.
- Plan : une dimension tapée n'est plus arrondie à 0,25 m quand on déplace la pièce.

### Fixed

- Absence prévue, pas encore commencée : « Prochaine chauffe de l'eau » donnait celle du retour, alors que l'eau chauffe aussi
  avant le départ. La ligne s'appelle maintenant « Eau chaude pour le retour ».
- Après « Envoyer » sur la carte Absence, la carte attend moins : le programme de la journée se calcule plus vite, et un calcul
  devenu inutile s'arrête aussitôt.

## [0.1.61] - 2027-01-02

### Added

- Plan : pièces de toutes formes. « Tracer » pose les coins un par un ; « Changer la forme » tire les coins et les murs, ajoute
  un coin et tourne la pièce. Murs à 45° ou à n'importe quel angle, aussi sur la maison en 3D, avec leurs portes et fenêtres.
- Plan : « Retracer cette pièce » refait le contour d'une pièce sans perdre ses appareils, ses réglages ni ce qu'elle a appris.
- Plan : un carré orange à chaque coin d'une pièce, et une case « Verrouiller » à côté de son nom.
- « Programme du jour, très gros texte » : toutes les pièces et l'eau chaude, écrites presque deux fois plus grand.
- « Toute l'interface, gros texte » : texte presque deux fois plus grand, sans rien retirer.
- « Toute l'interface en plusieurs cartes » : la page se suit sur deux à six cartes posées l'une sous l'autre.

- Bilan des 30 derniers jours, face aux 30 d'avant. Sur la carte : remonter les mois, voir une année, comparer les années. Les
  totaux par mois sont gardés dix ans au lieu d'un.
- Mêmes symboles sur la maison et sur la carte d'une pièce : flamme, fenêtre ouverte, autre chaleur, chauffage à vérifier, et
  trois nouveaux : arrêt forcé, capteur muet ou pile faible, préchauffe.
- « Personnes présentes » : photo du compte Gladys à la place de la lettre.

- Carte d'une pièce : température à taper, avec le bouton « Température ou mode ».
- Consommation d'une pièce : boutons « Jour précédent », « Jour suivant », « 7 jours » et « 30 jours ». La carte revient seule
  à aujourd'hui au bout d'une heure.
- Activités d'une pièce : Confort, Éco ou Nuit pour chaque plage horaire. Sans choix, rien ne change.
- Cercle « Cadran 24 h par pièce » : un anneau « Autre consommation », plus foncé quand elle est plus forte, et l'heure où elle
  l'est le plus. Il se remplit en 24 heures.
- Habitudes de présence : la grille de toute la maison ou celle d'une seule personne, chacune avec sa couleur. Toucher une
  case donne son détail, et une légende explique les couleurs.

### Changed

- Carte d'une pièce : la liste « Chambre 1, Chambre 2… » laisse la place à tes vraies pièces, ajoutées une fois dans la page
  Découverte, ou à leur nom écrit à la main. Les cartes déjà posées ne changent pas.

- Chauffe-eau : ses phrases, « Signaler un imprévu » et ses réglages ne sont plus que sur sa carte.
- Chauffe-eau : « Automatique » ou « Manuel » pour le temps de chauffe et la puissance, à la place de « 0 = automatique ». La
  valeur n'est proposée qu'en manuel, dans tous les menus.
- « Programme du jour » : pendant une chauffe de l'eau, sa ligne reste dans la liste, avec l'heure de la fin.
- « Programme du jour » : températures, heures et noms des pièces plus gros.

### Removed

- Durée « Définitif » sur les cartes du tableau de bord. Elle reste dans la page web, et les réglages définitifs déjà faits ne
  changent pas.
- Ancien « gros texte (mobile) », trop zoomé : remplacé par les choix ci-dessus.

### Fixed

- Longue absence : l'enregistrer bloquait tout Thermopilote, plusieurs secondes ou plus. Le calcul est bien plus court, et la
  commande des appareils continue pendant ce temps.
- Image vide après un bouton, par exemple « − 0,5 °C » : Gladys refusait l'image quand la carte était actualisée au même
  moment, et l'écran ne la redemandait pas.
- « Personnes présentes : journée de chacun » : la journée déjà passée est remplie dès l'installation, au quart d'heure près
  quand elle est connue, et l'image suit l'heure toutes les 5 minutes.
- « Toute l'interface » : certains écrans pouvaient rester sans image.
- « Prochaine chauffe » de l'eau : dans la minute avant les heures creuses, leur début était sauté et la chauffe suivante
  annoncée à la place.
- « Programme du jour » : l'heure de chauffe de l'eau est la même, à la minute près, que sur la carte « Eau chaude ».
- « Prochaine chauffe » n'annonce plus une heure où la maison sera vide depuis trop longtemps pour chauffer l'eau.

## [0.1.60] - 2027-01-02

### Added

- Carte « Programme du jour », choix « gros texte (mobile) » : trois pièces à la fois, lisibles sur un téléphone.
- Carte « Personnes présentes », redessinée : un portrait par personne, ou un nouveau choix, la journée de chacun de minuit à
  minuit, avec les heures prévues.

### Changed

- Carte « Toute l'interface », choix « gros texte (mobile) » : texte presque deux fois plus grand, avec le nom et le numéro de
  l'onglet ouvert à la place de la ligne d'onglets, coupée sur un téléphone.
- Carte « Toute l'interface » : les dessins sont sombres dans une carte sombre et clairs dans une carte claire, même avec un
  style d'images contraire.

### Fixed

- Carte sans nom : elle retrouve son titre d'avant, « Maison » ou « Absence ».
- Image vide ou lente en changeant d'onglet : les autres cartes ne sont plus redessinées pour rien, et les images se
  fabriquent à part, sans bloquer le reste.

## [0.1.59] - 2027-01-02

### Added

- Carte « Réglages » : les menus de la page Réglages de l'interface, modifiables depuis le tableau de bord. Un menu fixe par
  carte, ou « Tous les menus » avec un bouton pour passer de l'un à l'autre. Une carte déjà posée ne change pas.
- Carte « Personnes présentes » : qui est à la maison et depuis quand. C'est un choix de la carte Absence.
- Carte « Réglages », choix « Toute l'interface » : les 11 onglets de l'interface en images, au même endroit que sur la page
  web. Les boutons changent d'onglet, font défiler et modifient. À mettre en très grand ; un choix « gros texte » existe
  pour le téléphone.

- Carte « Programme du jour » : la journée de chaque pièce et du chauffe-eau, minuit à minuit, une couleur par mode, et les
  prochains changements. Le bouton « Voir demain » montre le jour suivant. C'est un choix de la carte Maison.

### Changed

- L'onglet « Activités » s'appelle « Programme » : la même image remplace le texte et les heures écrites pièce par pièce. Les
  réglages de chaque pièce restent en dessous. Les heures estimées se lisent toujours dans l'onglet Plan.

### Fixed

- Onglet Énergie : « W » manquait après la puissance saisie d'un chauffage.

## [0.1.58] - 2027-01-01

### Changed

- Capteur de température de retour après un long silence (pile changée) : rien n'est appris dans la pièce tant qu'il se
  stabilise, entre 1 h et 3 h.

### Fixed

- Pièce voisine d'un appoint : en pause aussi quand aucune de ses chauffes n'a encore été apprise.

## [0.1.57] - 2027-01-01

### Changed

- Douche ou vapeur : l'apprentissage de la pièce est en pause, 2 h au plus, si son capteur donne aussi l'humidité (10 points
  gagnés en une demi-heure).
- Onglet Apprentissage : quand une montée de température n'est pas prise pour une autre chaleur, il dit pourquoi.

### Fixed

- Deuxième séchage de la soirée : vu, même si la pièce avait déjà cette température un peu plus tôt. Il faut qu'elle soit
  1 °C au-dessus de sa moyenne du jour et de la température demandée.
- Pièce voisine d'un appoint : en pause aussi quand elle est presque aussi chaude que lui.
- Un appoint en haut d'un escalier ne met plus en pause l'apprentissage de la pièce du bas.

## [0.1.56] - 2027-01-01

### Added

- Panneaux solaires, au choix : le courant en trop chauffe l'eau, puis une pièce occupée (1 °C de plus), ou l'un des deux
  seulement. Éteint au départ. Il faut une mesure de ce qui part sur le réseau, lue dans Gladys.
- Bilan du mois, dans l'onglet Énergie et sur la carte Énergie : kWh et coût par pièce, face au mois d'avant, sur autant
  de jours et avec le même froid dehors. Il dit ce qui ne peut pas être comparé.
- Onglet Apprentissage : en pause ou en cours pour chaque pièce, pourquoi et depuis quand, et la montée à partir de
  laquelle une autre chaleur est détectée.
- Pièce chauffée par autre chose que son radiateur (appoint, sèche-linge, soleil) : un rond violet à trois vagues sur sa
  vignette, dans l'interface et sur la carte Maison, et une phrase dans la fiche de la pièce et dans l'apprentissage.

### Changed

- Onglet Maison de l'interface : même image que sur la carte Maison du tableau de bord, avec les noms et les températures
  sur les côtés, reliés à leur pièce. Sur un téléphone, ils sont au-dessus et au-dessous de la maison.
- Refroidissement d'une pièce : plusieurs arrêts du chauffage s'additionnent, 2 h en tout. Avant, il fallait 3 h de suite,
  rares quand il fait froid. Un redémarrage garde ce qui est déjà compté.
- Onglet Énergie : la marge de sécurité déjà retirée est écrite sous « Encore libre ».

### Fixed

- Une chauffe n'est plus apprise quand une pièce voisine plus chaude, derrière une porte ou un escalier, est chauffée par
  autre chose.
- Onglet Énergie : un nom de pièce long ne passe plus sur deux lignes au moment où son chauffage s'allume.
- Capteurs sans réponse un instant : la dernière température connue sert encore 15 minutes, au lieu d'annoncer tout de
  suite une pièce sans température.
- Pièce sans capteur : si sa voisine est aérée ou chauffée par un appoint et qu'aucune autre n'est assez proche, cette
  voisine sert quand même à l'estimation.

## [0.1.55] - 2027-01-01

### Changed

- Retard du compteur, en automatique : il descend à 1 ou 2 minutes quand le compteur envoie une vraie mesure toutes les
  quelques secondes, et remonte en deux minutes environ s'il ralentit. Avant, jamais moins de 5 minutes.
- Le compteur est lu aussi souvent que les fenêtres, toutes les 5 secondes au départ. Si un four fait dépasser la
  puissance, un chauffage est coupé sans attendre la lecture suivante, même si un autre vient de changer.
- Onglet Énergie : la grande valeur est la vraie consommation de la maison. La puissance réservée est écrite à part.
  Pareil sur la carte Énergie du tableau de bord.

### Fixed

- Barre de puissance : chaque appareil a sa couleur et son nom, même quand son morceau est étroit.
- L'interface ne monte et ne descend plus quand les valeurs changent, et les lignes gardent leur ordre.

## [0.1.54] - 2027-01-01

### Fixed

- Une pièce chauffée en avance ne s'arrête plus en route quand elle monte plus vite que prévu : elle va jusqu'à la
  température demandée, sans allumages et arrêts répétés. Pareil pour la maison avant un retour habituel.

## [0.1.53] - 2027-01-01

### Fixed

- Fenêtre sans capteur : la pièce doit aussi être plus froide que ses heures les plus fraîches des dernières 24 h. La fin
  d'une douche, d'un appoint ou une porte ouverte sur une pièce froide ne donne presque plus de fausse alerte.

## [0.1.52] - 2027-01-01

### Fixed

- Fenêtre sans capteur : elle n'est annoncée que si la température chute vite et passe sous la température demandée. Un
  appoint ou un sèche-linge qui s'arrête donne bien moins de fausses alertes.
- Page Configuration de Gladys affichée avec des valeurs par défaut : si elle est enregistrée, Thermopilote propose de
  remettre tes réglages, même si « Commander les appareils » a été recoché à la main.

### Documentation

- Les tableaux de bord expliqués avec de vrais écrans de Gladys.

## [0.1.51] - 2027-01-01

### Fixed

- Chauffage d'appoint, sèche-linge, poêle ou grand soleil : une pièce qui monte sans son radiateur n'apprend plus rien de
  faux. Le journal le dit. Une pièce sans capteur ne se croit plus chaude à cause de lui.
- La fin d'un sèche-linge, d'une douche ou d'un appoint ne passe plus pour une fenêtre ouverte.
- Import : pendant qu'il travaille, l'onglet Maison dit « Import en cours » au lieu de « Dessine d'abord tes pièces ». Un
  graphique pas encore prêt dit « Chargement… » au lieu de rester vide.
- Import d'un fichier de plus d'une heure : une alerte déjà envoyée ne repart plus sur le téléphone, et n'est plus écrite
  deux fois dans le journal. Un redémarrage ne la réécrit plus non plus.

## [0.1.50] - 2027-01-01

### Changed

- Connexion à l'interface : toujours avec ton compte administrateur Gladys. Le mot de passe de l'interface n'existe plus.
  Après cette mise à jour, il faut se reconnecter une fois sur chaque appareil.
- Un appareil reste connecté après une mise à jour, et tant qu'il revient au moins une fois par mois.
- Réglages, Connexion : bouton pour déconnecter tous les appareils.

### Removed

- Onglet Supervision : plus de bouton « Ouvrir Interface Thermopilote ». Gladys le construit avec l'adresse de la page
  ouverte, fausse depuis Gladys Plus. Le port reste affiché, et la bonne adresse est dans l'onglet Configuration.

## [0.1.49] - 2027-01-01

### Added

- Première ouverture de l'interface : une seule connexion, avec un compte Gladys. Elle ouvre l'interface et relie Gladys.
  Le mot de passe de l'interface sert ensuite, par exemple sur un autre téléphone.
- Case « Mot de passe de l'interface » : dit quoi faire quand elle est vide.
- Export : prévient quand les historiques sont encore en lecture dans Gladys.

### Fixed

- Écran de connexion : plus de « Observation : aucune commande » quand les appareils sont commandés.
- Import sur une installation déjà en marche : courbes complètes, et heure d'origine gardée pour une alerte et une absence.

## [0.1.48] - 2027-01-01

### Added

- Exports : les consommations, les coûts et les courbes des dernières 24 heures sont dans le fichier, avec leur case.
- Import : ils sont repris dans la même maison, aussi depuis un fichier « pour un problème » plus ancien avec les vrais noms.
  Rien n'est compté deux fois. Gladys complète ce qui manque entre le fichier et maintenant.
- Import après une réinstallation : ce qui était en cours reprend aussi. Température choisie pour un temps, arrêt forcé,
  absence, essais de réarmement, alertes déjà envoyées, couleurs des jours.
- Import : pourcentage pendant l'import, puis pendant la lecture des historiques dans Gladys. Il reste visible si on quitte
  la page. Une mesure que Gladys n'a pas est nommée, et ne bloque pas le reste.

### Changed

- Historiques relus plus vite dans Gladys, aujourd'hui d'abord, avec une pause après chaque lecture. Un total pas encore
  complet affiche « Lecture en cours » au lieu d'un chiffre trop petit. Une mesure qui ne répond pas n'arrête plus
  les autres.

- L'adresse de l'interface est écrite en haut de la Configuration dès l'installation, avant de relier Gladys. Pour la
  trouver, l'intégration demande à Gladys de chercher sur le réseau local (autorisation affichée à l'installation). Sans
  réponse, la page dit quoi taper.

### Fixed

- Import : l'eau déjà chauffée le jour même n'est plus chauffée une deuxième fois.
- Import dans la même maison : une température choisie pour un temps n'est plus oubliée.
- Après une réinstallation, les anciens fichiers de cette maison sont toujours reconnus comme les siens.
- Relevés : un par quart d'heure, même quand des réglages sont changés entre-temps.

## [0.1.47] - 2027-01-01

### Added

- Exports : cases à cocher pour choisir ce que contient le fichier. Le journal et les relevés sont maintenant aussi dans
  l'export des réglages.
- Import : le journal et les relevés sont repris sans doublon, aussi depuis un fichier « pour un problème » de la 0.1.46.
  Une partie absente du fichier ne change rien. « Commander les appareils » est repris dans la même maison, avec une
  confirmation.
- Préparation d'un fichier : avancement visible, bouton grisé, puis « Fichier prêt » ou l'erreur. Elle continue si la page
  est rechargée.
- Fichier « pour un problème » : versions de Gladys et de Thermopilote, machine, démarrages, réglages changés, erreurs
  passées, et les chiffres de chaque ordre (température, consigne, consommation, limite).

### Fixed

- Fichier « pour un problème » : les mesures récentes manquaient pour certains appareils. Deux jours sont complets, sept
  en détail, puis un résumé. Ce qui est réduit ou manquant est écrit dans le fichier. Gladys est lue plus doucement.
- Noms remplacés : les personnes gardent « Personne 1 », les mots courants ne sont plus pris pour un appareil, et les noms
  d'appareils sont remplacés en entier.
- Relevés : la température visée y était toujours vide.
- Eau utilisée depuis la dernière chauffe : le complément de l'après-midi passe de nouveau avant les chauffages, jusqu'à
  ce que le ballon soit chaud.
- Écarts entre trois pièces ou plus : ils ne se contredisent plus dans l'onglet Apprentissage. Chaque pièce a un seul
  niveau sans chauffer, et tous les écarts en découlent. Avec d'anciennes mesures, l'estimation suit aussi.
- Le degré ajouté avant la fin des heures creuses est expliqué sur la carte de la pièce.

## [0.1.46] - 2027-01-01

### Added

- Réglages, « Exporter ou importer les réglages » : un fichier avec le plan, les réglages et tout ce qui est appris.
  L'import montre d'abord ce qui change, garde l'état d'avant et peut être annulé. Un appareil inconnu est à choisir de
  nouveau. Un fichier d'une autre installation décoche « Commander les appareils ».
- Réglages, « Exporter pour un problème » : en plus, les décisions, le journal et jusqu'à un an de mesures. Les noms sont
  remplacés par défaut. Jamais de mot de passe, de clé d'accès, d'adresse ni de position.
- Un relevé tous les quarts d'heure est gardé un an : températures, consignes, appareils allumés, puissance.
- Capteur d'ouverture facultatif sur une porte. L'estimation suit son état et les écarts sont appris porte ouverte et
  porte fermée. Ouverte plus de 5 minutes vers une pièce moins chauffée, la pièce chauffe moins, jamais sous son Éco, ou
  Thermopilote prévient seulement. Une porte vers dehors compte comme une fenêtre.
- Journal : une semaine gardée au lieu de 300 lignes, un mois pour les défauts, et un filtre « Défauts ».

### Fixed

- Chauffe-eau en automatique : il reste prêt à compléter jusqu'à la fin des heures creuses, même une fois l'eau chaude,
  tant que les chauffages laissent assez de puissance.
- Absence : elle se termine seule quand quelqu'un rentre, sauf pour un simple passage.
- « Prochaine chauffe au retour » ne s'affiche plus quand quelqu'un est déjà rentré.
- Contacteur dont la puissance arrive avant l'état : plus de fausse alerte « peut-être collé » ou « ne répond pas ».
- Écarts entre deux pièces : chacune ne peut plus sembler plus froide que l'autre.
- Vitesse de chauffe : trop peu de mesures ne donnent plus une valeur extrême.
- Moyenne par jour : seulement les jours mesurés.
- Textes en double dans le journal et la liste « Puissance des appareils ».

## [0.1.45] - 2027-01-01

### Added

- Carte « Maison » : la température cible de chaque pièce est écrite sous sa température. La liste dit seulement
  « chauffe » ou « éteint », sans répéter un chiffre.

## [0.1.44] - 2027-01-01

### Added

- Chauffage : chaque chauffe est gardée un an, avec le froid dehors, le soleil, le vent, l'humidité, la puissance, les
  pièces proches, les personnes, l'heure et la saison. Seul ce qui améliore vraiment la prévision sert à choisir l'heure
  de départ. L'onglet « Apprentissage » dit ce qui sert et l'erreur avant et après.

## [0.1.43] - 2027-01-01

### Added

- Cartes du chauffe-eau : « Signaler un imprévu » remplace « Chauffer l'eau ». Plus d'eau chaude, beaucoup d'eau
  utilisée, ou du monde ce soir. Il finit seul quand l'eau est chaude et ne change pas l'apprentissage. Chaque choix dit s'il démarre tout
  de suite ou aux prochaines heures creuses.
- Onglet « Apprentissage », chauffe-eau : jours appris, plus longue chauffe retenue, marge, et dernière fois que l'eau
  était chaude.

- Cadran du chauffe-eau : « Prochaine chauffe » dit l'heure où il s'allumera vraiment, et non le début des heures
  creuses.
- Onglet « Apprentissage » : il dit pourquoi le refroidissement d'une pièce n'est pas encore appris.

### Changed

- Cartes du chauffe-eau et de l'énergie : plus de phrase quand l'image ou les cases disent déjà la même chose.
- Chauffe-eau, temps automatique : 3 h pour commencer, puis appris d'après une semaine de chauffes complètes, en plus ou
  en moins. Une seule chauffe ne suffit plus à le faire baisser. La chauffe va jusqu'à ce que le thermostat du ballon
  coupe.
- Chauffe-eau, temps automatique : les jours appris sont gardés un an. Il compare avec les jours où il y avait autant de
  personnes à la maison et où il faisait aussi froid dehors.
- Chauffe-eau, temps automatique : les autres heures creuses de la journée complètent l'eau utilisée, sans rien faire.

### Fixed

- Refroidissement d'une pièce : un redémarrage ou une mise à jour ne fait plus recommencer la mesure. Elle ne compte
  plus la première heure après l'arrêt du chauffage, ni les moments où une pièce ouverte sur celle-ci chauffe.
- Écart habituel entre deux pièces : il tient compte du chauffage des deux. Chaque pièce donne maintenant la même
  valeur, et la température d'une pièce sans capteur est mieux estimée.

## [0.1.42] - 2027-01-01

### Fixed

- Chauffe-eau pendant une absence : il ne s'éteint plus quelques minutes quand le temps appris devient plus court en
  pleine chauffe.

## [0.1.41] - 2027-01-01

### Added

- Réglage « Chauffer la maison avant un retour » : en Éco (automatique) ou en Confort. En Éco, choisi au départ,
  l'heure de relance est recalculée et le Confort commence quand quelqu'un rentre. Avant, c'était toujours Confort. Pour les absences prévues et les retours habituels.

### Fixed

- Absence : si le retour est repoussé en route, « Prochaine chauffe de l'eau » n'affiche plus une heure déjà passée.
- Chauffe-eau en automatique : une petite chauffe de quelques minutes, faite par son thermostat pour garder l'eau chaude,
  ne raccourcit plus le temps prévu par jour.

### Changed

- Absence : la phrase sur l'économie nomme le hors-gel (« Hors-gel inutile : il n'économiserait rien. »).

## [0.1.40] - 2027-01-01

### Changed

- Carte « En direct » : « Reste maison » devient « Autres usages ».
- Carte Énergie, graphiques : ligne « Autre consommation », le reste de la maison d'après le compteur général. Le total
  est alors celui de toute la maison, comme sur « Total de la maison ».

### Fixed

- Total de la maison : l'historique relu a son coût tout de suite. Il pouvait manquer jusqu'à 10 minutes.

## [0.1.39] - 2027-01-01

### Added

- Coût de l'électricité à côté des kWh, en euros ou en centimes, sur les cartes et dans l'interface : chaque heure à son
  prix, hors abonnement. Rien n'est affiché sans prix saisis. Après un changement de prix prévu, les jours passés
  gardent l'ancien prix.
- Carte « Énergie et chauffe-eau », graphique « Total de la maison » : aujourd'hui, hier et 7 derniers jours d'après le
  compteur général, heures creuses et pleines à part, en kWh et en coût.
- Chauffe-eau : pendant une chauffe, « En cours depuis » et « Arrêt prévu ».

### Changed

- Cartes : ce que l'image montre déjà n'est plus répété à côté.
- Une même consommation a la même valeur dans l'image, les cases et le texte, et d'une carte à l'autre.

## [0.1.38] - 2027-01-01

### Added

- Carte « Énergie et chauffe-eau », graphique « En direct » : ce que chaque pièce et le chauffe-eau consomment en ce
  moment, en watts. Aussi dans l'onglet Énergie de l'interface.

### Changed

- « Attend que le compteur soit à jour » devient « Attend quelques minutes, le temps de mesurer la puissance libre ».
- Toutes les cartes : une info par ligne.
- Carte d'une pièce : pas de ligne « Fenêtre » sans capteur.
- Carte Énergie avec un graphique : moins de texte dessous. Il reste l'heure creuse ou pleine, le chauffe-eau, et un
  arrêt forcé ou un dépassement s'il y en a.

## [0.1.37] - 2027-01-01

### Added

- Radiateur qui se met en défaut : si c'est coché pour ce chauffage, Thermopilote coupe puis remet le courant quand il
  est allumé sans rien consommer depuis 30 min et que la pièce est trop froide. Durée de coupure et nombre d'essais
  réglables, puis une alerte. Bouton « Réarmer maintenant ».

### Fixed

- Tempo : plus de « couleur du jour pas encore connue » avant 6 h, quand seule la couleur de la veille manque.

## [0.1.36] - 2027-01-01

### Added

- Contrat « Celui de Gladys » : prix, heures et jours spéciaux viennent du contrat enregistré dans Gladys, page Suivi
  de l'énergie. Le format commun de Gladys est lu, pas celui d'une intégration : EDF Zen Flex, EDF Zen Week-End et
  toute intégration future qui fournit un contrat. Un contrat illisible est signalé, sans gêner le chauffage.
- Prix donnés par des appareils de Gladys, comme ceux d'EDF Energy UK, et choix de la monnaie (€, £, $, CHF).
- Couleur du jour : un mot inconnu de Thermopilote se relie à un jour depuis l'interface.

### Changed

- Tempo et EJP en automatique : le calendrier de Gladys est lu d'abord, s'il existe, puis internet.

## [0.1.35] - 2027-01-01

### Added

- Contrat d'électricité : heures creuses, prix unique, week-end, week-end avec heures creuses, super creuses, Tempo et
  EJP. Seuls les champs du contrat choisi sont affichés.
- Couleur du jour (Tempo, EJP) : lue automatiquement sur internet, ou donnée par un appareil de Gladys, comme ceux des
  intégrations Jour Tempo et Calendrier Tempo EDF.
- Prix du kWh facultatifs, pour choisir la relance la moins chère, et nouveaux prix appliqués seuls à leur date.
- Jours rouges Tempo et pointes EJP : chauffage un peu moins chaud, baisse réglable.
- Retour habituel (le soir après le travail, par exemple) : Thermopilote compare les heures de départ et choisit la
  moins chère, seulement si elle fait gagner au moins 5 % et que la maison est chaude à l'heure. Sinon, rien ne change.
- « 1 °C de plus avant la fin des heures creuses » : marche aussi avant une arrivée, et s'abstient quand la maison va
  rester vide trop longtemps pour en profiter.
- Relance avant un retour : la carte et l'onglet Absences disent pourquoi elle part à cette heure, et en Confort.

### Changed

- Nom affiché « Thermopilote Thermostat » et nouvelle description, pour trouver l'intégration en cherchant
  « thermostat ».
- Une arrivée prévue pendant l'horaire de nuit prépare la température de nuit, plus le Confort.

## [0.1.34] - 2027-01-01

### Changed

- Interface : la page Réglages est rangée par sujet. Chaque partie montre sa valeur du moment et s'ouvre d'un appui ; les
  « réglages fins » sont rangés avec leur sujet. Aucun réglage ne disparaît.

## [0.1.33] - 2027-01-01

### Added

- Onglet « Apprentissage » : baisse rapide qui fait croire à une fenêtre ouverte, chauffe-eau, habitudes de présence et
  retard du compteur. Chaque valeur dit si elle est apprise, par défaut ou choisie à la main.

### Changed

- Réglages : la détection d'une fenêtre sans capteur dit clairement que la valeur est une limite, et si elle est apprise.
- Plusieurs chauffe-eau : ils chauffent ensemble si la puissance maximale suffit pour eux et pour tous les chauffages.
  Sinon ils passent l'un après l'autre, pour que la maison ne se refroidisse pas. Si les heures creuses sont trop courtes,
  un seul passe avant les chauffages. Rien ne change avec un seul chauffe-eau.

## [0.1.32] - 2027-01-01

### Added

- Interface : un onglet « Apprentissage » montre ce que chaque pièce a appris (écarts avec les autres pièces, effet du
  chauffage, refroidissement) et si cela suffit déjà pour remplacer son capteur en panne.

## [0.1.31] - 2027-01-01

### Changed

- Température estimée d'une pièce ouverte sur une autre, ou reliée par un escalier : la puissance de ses chauffages et
  sa taille comptent. Si la pièce d'à côté garde sa température presque sans chauffer pendant que celle-ci chauffe,
  l'estimation monte aussi.
- Ce que les capteurs apprennent quand ils marchent remplace ce calcul peu à peu, entièrement après 7 jours de mesures.
  Avant, quelques minutes de mesures suffisaient à le remplacer, et pouvaient tromper l'estimation.

## [0.1.30] - 2027-01-01

### Added

- Hystérésis réglable de 0 à 1 °C, 0,2 par défaut : l'écart, de chaque côté de la température demandée, qui allume et
  éteint un chauffage.

### Changed

- Carte Maison : la liste dit à quelle température chaque chauffage s'arrêtera ou repartira, au lieu de « assez chaud »
  et « chauffe vers ». La panne d'un capteur est écrite juste au-dessus de la liste, et non plus en haut de la carte.

### Fixed

- Absence commencée : la carte propose « Changer le retour » et garde le vrai départ. Avant, changer les dates remettait
  le départ à aujourd'hui avec l'ancienne heure, et l'absence pouvait s'arrêter jusque-là.
- Carte Absence : une nouvelle absence dont l'heure de départ est déjà passée commence à l'heure de la validation.
- Carte Absence : une heure choisie dans l'interface, comme 16h15, n'est plus remplacée par une autre.
- Chauffe-eau : l'image suit tout de suite un changement d'absence. Elle gardait l'ancienne date de prochaine chauffe
  jusqu'à 15 minutes, alors que la phrase donnait déjà la nouvelle.

## [0.1.29] - 2026-12-31

### Changed

- Carte Maison : une flamme à côté de chaque température dit si le chauffage est allumé (orange) ou éteint (grise). Les
  alertes sont une pastille sur le coin de la bulle : elles ne couvrent plus la température.
- Carte Maison : l'état du chauffage reste écrit quand un capteur est en panne ; la panne est signalée sous la liste.
  Une pièce sans chauffage garde sa bulle mais n'est plus dans la liste, sauf avec les numéros.

## [0.1.28] - 2026-12-31

### Changed

- Fenêtre ouverte sans capteur : le seuil de baisse est calculé pour chaque pièce, d'après sa façon de refroidir, ou
  choisi à la main. Un seuil déjà changé à la main est gardé.
- Interface : l'unité est écrite à côté de chaque valeur.

## [0.1.27] - 2026-12-31

### Changed

- Une pièce sans capteur est estimée d'après toutes ses voisines mesurées, et plus une seule. Une pièce ouverte compte
  plus qu'un escalier, une porte ou un mur. La confiance monte quand les voisines sont d'accord et baisse sinon. Une
  voisine dont la fenêtre est ouverte est écartée s'il y en a une autre. Même principe pour l'humidité.
- Escalier et pièces superposées : le calcul tient compte du sens, car la chaleur monte, et de la surface commune.
- Plusieurs capteurs en panne à la fois : des pièces mesurées plus loin servent aussi, avec moins de poids.
  Elles sont calculées ensemble : le radiateur de l'une réchauffe un peu les autres.
- Un radiateur qui marche par petits coups compte mieux dans la température estimée. Avant, la pièce semblait trop
  froide et chauffait trop.
- Chauffe-eau : après un arrêt, il attend lui aussi l'arrêt minimal réglé (5 min) avant de se rallumer.
- Fenêtre ouverte dans une pièce sans capteur de température : l'estimation baisse vers la température dehors, puis
  remonte peu à peu après la fermeture. Il faut un capteur de fenêtre.
- Thermopilote apprend à part ce que le chauffage ajoute dans chaque pièce, tant que son capteur marche.

### Added

- Réglage « Fenêtre ouverte : couper le chauffage après (secondes) », 5 par défaut (1 minute avant). Les capteurs de
  fenêtre, et eux seuls, sont lus à ce rythme (2 à 120 secondes). Après une coupure, le radiateur garde son temps de repos : une
  porte-fenêtre qu'on traverse ne le fait pas clignoter.
- Case « Bouche de VMC dans cette pièce » : sa perte de chaleur compte dans la température estimée.

## [0.1.26] - 2026-12-31

### Added

- Humidité de chaque pièce sur les cartes et dans l'interface. Sans capteur d'humidité, elle est estimée (« ≈ »)
  d'après une pièce voisine, à titre d'indication : elle ne commande rien.
- Pile et signal du capteur en haut à gauche du cadran « Thermostat », si le capteur les donne. En rouge quand la
  pile est sous 20 % ou le signal très faible.
  Un capteur qui ne répond plus est signalé au même endroit, avec sa durée (« muet 3 j »).

## [0.1.25] - 2026-12-31

### Changed

- Modes d'emploi en images, avec des flèches numérotées.
- Page « Relier Gladys » : elle ne dit plus que Thermopilote n'envoie jamais de commande.

### Fixed

- Bouton « Ouvrir l'interface » de la carte Maison : son lien menait à une page introuvable.

## [0.1.24] - 2026-12-31

### Added

- Copie du plan, des appareils choisis, des horaires et de ce qui est appris dans la base de Gladys, donc dans ses
  sauvegardes. Après une restauration sur une autre machine, tout revient seul : il reste à relier Gladys.
- Bouton « Ouvrir l'interface » sur la carte Maison : il mène à la vraie adresse, même depuis Gladys Plus, si le
  téléphone ou l'ordinateur a accès au réseau de la maison.
- La vraie adresse de l'interface est écrite en haut de la Configuration et dans la Supervision. Elle sert surtout
  depuis Gladys Plus, où le bouton « Ouvrir » de Gladys mène à une mauvaise adresse.

### Changed

- Carte « Maison » : les noms et les températures passent sur les côtés et ne cachent plus la maison. Un réglage de la
  carte propose aussi des numéros, les températures seules, ou les bulles d'avant.
- Carte « Maison » : l'état de chaque pièce est écrit en mots (assez chaud, chauffe, capteur en panne…).
- Chauffe-eau : nouveau dessin « En ce moment » (chauffe du jour, temps prévu, prochaine chauffe) et frise des
  dernières 24 h plus lisible, avec l'heure de chaque chauffe.
- Choix du graphique : chaque nom donne maintenant un dessin différent, aussi pour le chauffe-eau.
- « Pour commencer » ne cite plus d'adresse d'exemple.

## [0.1.23] - 2026-12-31

### Changed

- Carte « Énergie et chauffe-eau » : quand le compteur est en retard, elle montre la puissance disponible estimée
  (≈) au lieu de « Attente ». Thermopilote attend toujours la mesure avant d'allumer autre chose.
- Libellés plus courts, pour ne plus être coupés sur un téléphone.

## [0.1.22] - 2026-12-31

### Changed

- Carte « Consommation » d'une pièce : seulement la consommation. Trois cases, « En ce moment », « Aujourd'hui »
  et « Hier », le graphique, puis 7 jours, 30 jours et la moyenne par jour. La température et ses boutons
  restent sur « État du chauffage ». Même logique pour le chauffe-eau. Une mesure ancienne est signalée.
- Juste après un allumage ou un arrêt, « En ce moment » montre une puissance estimée (≈), jusqu'à la
  première mesure du disjoncteur. Elle ne compte ni dans les kWh, ni dans les alertes.

## [0.1.21] - 2026-12-31

### Added

- « Arrêt forcé » (maintenance) pour chaque chauffage et chaque chauffe-eau, sur les cartes et dans
  l'interface. Il passe avant tout, hors-gel et marche forcée compris, et dure jusqu'à « Réactiver », même
  après un redémarrage ou une mise à jour. Le disjoncteur reste obligatoire avant toute intervention.
- Jusqu'à quatre chauffe-eau, chacun avec son nom, son contacteur, ses réglages, ses mesures et ses cartes.
  Le premier garde tous ses réglages actuels et reste prioritaire.

### Fixed

- Chauffe-eau avant un départ : la chauffe de la nuit est retrouvée dans l'historique, même juste après une
  mise à jour. Il s'arrête donc tout de suite, au lieu de chauffer encore jusqu'à une heure.

## [0.1.20] - 2026-12-31

### Changed

- Chauffe-eau en automatique : juste avant un départ prévu, il ne chauffe plus si une autre chauffe complète
  est prévue avant le retour, même pour une absence de moins d'un jour. S'il n'a pas chauffé depuis plus de
  24 h, il chauffe quand même : tu ne pars pas sans eau chaude.

## [0.1.19] - 2026-12-31

### Added

- Carte « État du chauffage » d'une pièce : un vrai cadran de thermostat, avec la consigne, la température
  mesurée, l'humidité si le capteur la donne, chauffe ou éteint, et le mode en cours. Boutons « − 0,5 °C »,
  « + 0,5 °C » et « Changer de mode ». Les autres graphiques restent au choix. Le cadran est aussi dans
  l'interface.
- Plan : une fenêtre sans capteur peut être marquée « ne s'ouvre jamais ». Une baisse de température ne met
  alors plus le chauffage de la pièce en pause.

### Fixed

- Fausse fenêtre ouverte : quand une pièce revient d'un pic de chaleur, ou dans l'heure qui suit l'arrêt du
  radiateur, il faut maintenant une chute deux fois plus forte pour croire à une fenêtre.

## [0.1.18] - 2026-12-31

### Added

- Carte « État du chauffage » : le choix du graphique y marche aussi (cadran 24 h, anneau, anneaux ou barres,
  en heures de chauffe). Sa courbe de température reprend les 24 dernières heures gardées par Gladys.

### Changed

- Carte « Énergie et chauffe-eau » : mots plus clairs (« Consommation prévue », « Encore disponible »,
  « Lu au compteur »). Quand le compteur est en retard, la carte dit « Attente » au lieu de 0 W.
- Carte « Énergie et chauffe-eau » : le chauffe-eau est en première ligne de la liste, avec sa vraie puissance.
- Interface, onglet Énergie : les textes changent quand Thermopilote commande les appareils.

## [0.1.17] - 2026-12-31

### Added

- Déclencheur de scène « Alerte Thermopilote » : une scène peut envoyer les pannes sur ton téléphone. Une
  fois par panne, avec un rappel toutes les 24 h pour les urgentes. Bouton d'essai dans l'interface.
- Carte « Énergie et chauffe-eau » : cadran 24 h, parts, anneaux, barres ou températures, avec une couleur
  par pièce. Les mêmes graphiques sont dans l'onglet Énergie. La liste des pièces reste le choix de départ.
- Carte « Une pièce ou le chauffe-eau » : nouveau type « État du chauffage ». Allumé ou éteint en vrai,
  température mesurée, consigne, fenêtre, puissance et mode, avec un graphique des 24 dernières heures qui
  montre quand le chauffage a chauffé. Les cartes déjà posées restent sur « Consommation ».
- Vitesse de chauffe de chaque pièce : automatique, avec la valeur mesurée affichée, ou choisie à la main.
  Les 14 derniers jours d'historique de Gladys sont relus une fois, pour la connaître dès l'installation.
- Cartes « Maison » et « Énergie et chauffe-eau » : heures creuses ou pleines en ce moment, avec l'heure du
  prochain changement.
- Image de couverture, description complète dans la Configuration de Gladys et présentation en images
  sur GitHub.

### Fixed

- Absence prévue : le calcul utilise enfin tes consignes, les vitesses de chauffe et de refroidissement
  apprises, la puissance des chauffages et la météo de Gladys, au lieu d'une maison moyenne.
- Absence prévue : l'heure de relance est la moins chère qui arrive à l'heure, maintien au chaud compris.
  Avant, elle pouvait démarrer la veille et annuler l'économie.
- Relance avant un retour : une pièce en mode fixe revient à son mode, sans passer en Confort.
- L'heure d'une activité à venir ne glisse plus de minute en minute dans le journal.

### Changed

- Cadran 24 h : ce qui vient après l'aiguille date d'hier, c'est maintenant dessiné en trait fin et écrit.
- Un chauffage gardé allumé pour finir sa durée minimale le dit (« Assez chaud, marche minimale »).
- Pièce sans aucune température, même estimée : chauffe courte de 15 min par heure et alerte, au lieu de
  laisser le radiateur dans son dernier état.
- Chauffe-eau en automatique : si un départ d'un jour ou plus est prévu pendant les heures creuses, l'eau
  n'est pas chauffée juste avant.

## [0.1.16] - 2026-12-31

### Added

- Carte « Une pièce ou le chauffe-eau » : la pièce se choisit dans les réglages de la carte (Chambre 1,
  Chambre 2, Toilettes 1…). L'onglet Réglages de l'interface dit quelle pièce porte chaque nom.

### Changed

- Le bouton « Choisir quoi afficher » disparaît de la carte. Les cartes déjà posées gardent leur pièce.

### Fixed

- Maison en 3D : les bulles des pièces ne se cachent plus entre elles et le nom des pièces est entier.

## [0.1.15] - 2026-12-31

### Added

- Chauffe-eau : temps de chauffe maximum par jour, placé à la fin des heures creuses. Automatique,
  d'après les dernières chauffes complètes et le froid dehors (météo de Gladys si elle existe), ou
  choisi à la main. Une fois par semaine, le ballon chauffe complètement.
- Chauffe-eau : eau utilisée plutôt le matin, le soir ou les deux, pour choisir la plage d'heures creuses.
- Une pièce en mode fixe garde ses activités et leurs horaires visibles : ils servent au chauffe-eau.

## [0.1.14] - 2026-12-31

### Fixed

- Pièce sans capteur valide : l'effet du chauffage sur la température estimée monte peu à peu. Ajouté
  d'un coup, il coupait le radiateur au bout de 5 minutes.
- Un capteur muet depuis plusieurs semaines ne fait plus passer sa pièce en protection contre le gel :
  la température estimée continue de servir.

## [0.1.13] - 2026-12-31

### Added

- « Commander les appareils » : décoché au départ. Coché, Thermopilote allume et éteint les chauffages
  et le chauffe-eau. Il part de l'état réel, attend qu'un arrêt soit confirmé avant d'allumer autre
  chose, réessaie un ordre perdu et signale un contacteur qui ne répond pas ou qu'une autre
  commande change.
- La carte du chauffe-eau règle aussi les heures creuses, la puissance et l'arrêt sans personne.

## [0.1.12] - 2026-12-31

### Fixed

- Page web : les vignettes de style ne clignotent plus à chaque actualisation.

## [0.1.11] - 2026-12-31

### Fixed

- Deux réglages changés à moins de 10 secondes d'écart : les cartes du tableau de bord suivent aussi
  le second. Elles pouvaient rester sur le premier pendant une minute, ou plus.

## [0.1.10] - 2026-12-31

### Added

- Réglage « Été : couper tous les chauffages » : il passe avant tout le reste, hors-gel compris, sans
  toucher au chauffe-eau. Un chauffage encore allumé dans Gladys est signalé.
- Une pièce peut garder le même mode, par exemple Éco, tant que quelqu'un est là : ni les activités
  ni la nuit ne le changent. Quand tout le monde est absent, elle passe en Absence.

## [0.1.9] - 2026-12-31

### Added

- Les horaires choisis d'une activité partent des heures estimées et acceptent plusieurs plages.
  Les horaires estimés restent disponibles, et ceux déjà enregistrés sont gardés.

## [0.1.8] - 2026-12-31

### Fixed

- Les images des cartes ne disparaissent plus à chaque actualisation du tableau de bord : elles ne
  changent que pour un vrai changement, et sont prêtes avant d'être annoncées à Gladys.
- Un radiateur en courte pause à 0 W garde sa flamme sur le dessin.

## [0.1.7] - 2026-12-31

### Changed

- La carte « Une pièce » n'oblige plus à taper un nom : la pièce se choisit dans une liste,
  directement sur la carte.
- La Configuration donne un exemple avec plusieurs plages pour les heures creuses et la nuit.

### Added

- Les activités estimées d'une pièce sont visibles dans l'onglet « Activités » et règlent
  automatiquement son mode. Un couloir, un palier ou des toilettes restent en Éco en journée.
- Consommation et temps de chauffe de chaque pièce et du chauffe-eau, avec l'historique déjà gardé
  par Gladys (30 jours au plus). La carte « Une pièce » peut afficher le chauffe-eau.
- Graphiques au choix, carte par carte : courbe, cadran 24 h, anneau heures creuses et pleines, trois
  anneaux du jour, barres sur 14 jours.
- Quatre styles pour la maison et les graphiques : Maquette, Épuré, Néon, Plan d'architecte.
- Les étages de la maison se dessinent superposés, ou décalés comme avant.
- « Inverser ouvert et fermé » change le dessin et le texte dès le clic. Les autres choix
  s'affichent dès leur enregistrement, sans attendre la prochaine lecture de Gladys.
- Moins de travail pour Gladys : entre deux lectures complètes (10 min), seuls les appareils utilisés
  sont relus. La mémoire est plafonnée bien plus bas et la carte SD est trois fois moins sollicitée.
- Si la page Configuration de Gladys remplace tes réglages par les valeurs par défaut, l'interface
  propose de les remettre. Pour revoir tes réglages dans Gladys, rouvre la page sans l'actualiser.
- Une température facultative pour chaque horaire d'une pièce.
- Changer la température d'une pièce tout de suite, depuis la carte ou l'interface : pour de bon,
  pendant quelques heures, ou jusqu'au prochain changement de mode. Si tout le monde part, la
  pièce passe quand même en Absence.
- Nouvel onglet « Maison » : la maison vue de biais, étage par étage, avec la température, la
  consigne, le chauffage en marche, la fenêtre ouverte et les alertes de chaque pièce. La même vue
  est sur la carte « Maison » du tableau de bord.
- L'étage du dessous se voit en transparence dans le plan, pour aligner les murs et l'escalier.
- Les réglages automatiques montrent la valeur calculée : seuil de présence, prochaine arrivée,
  avance de chaque pièce, retard du compteur, puissance du chauffe-eau.
- Nouvel onglet « Réglages » dans l'interface : toute la Configuration de Gladys, avec des champs
  d'heure pour les plages. Un changement d'un côté se retrouve de l'autre.
- Les activités se remplissent aussi sur le plan, dans la fiche de chaque pièce.

### Fixed

- Les courtes pauses d'un radiateur ne sont plus prises pour une panne : l'alerte attend
  30 minutes à 0 W dans une pièce sous sa température Éco. Sa puissance reste réservée pendant la pause, et
  la vitesse de chauffe s'apprend malgré les pauses.
- La Configuration n'affiche plus une adresse fausse quand on passe par Gladys Plus.
- Gladys est lue toutes les 30 secondes, au lieu d'une minute.

## [0.1.6] - 2026-12-31

### Fixed

- Un élément retiré pendant un enregistrement ne revient plus, dans tous les onglets et
  sur le plan. Un clic n'est plus perdu quand la page se met à jour au même moment.

## [0.1.5] - 2026-12-31

### Added

- Le type de chaque pièce se choisit dans une liste, un ou plusieurs par pièce. Le nom
  devient libre : il ne sert qu'à préremplir un type évident.
- Un nom non reconnu déclenche une question. Le type le plus proche est proposé, et la
  réponse est retenue pour les pièces suivantes, dans cette maison seulement.

## [0.1.4] - 2026-12-31

### Added

- Un mode par pièce : qui l'utilise, pour quoi, et à quelles heures (estimées ou
  choisies). Une chambre passe en absence quand ses occupants sont absents.
- La pièce où chacun est sans doute (travail en journée, cuisine à midi) passe d'abord
  quand la puissance manque. Cette estimation ne change pas les modes.
- Fenêtre ouverte : le chauffage de la pièce se met en pause, hors-gel gardé. La
  fenêtre est suivie par son capteur d'ouverture. Sans capteur, avec une pile vide ou
  un capteur en panne, une chute rapide de température prend le relais.
- Une fenêtre ouverte n'a plus le même dessin qu'une fenêtre fermée sur le plan.
- Retard du compteur de la maison, automatique (5 minutes au moins) ou choisi.

### Fixed

- Une mesure en retard ne fait plus partir ni couper un chauffage : un nouveau départ
  attend que la place soit sûre, et le ballon garde sa puissance réservée.
- Toucher le plan sans rien déplacer n'enregistre plus rien, et une page restée
  ouverte ne peut plus remplacer un plan plus récent.
- Une mesure basse pendant un arrêt du thermostat ne fausse plus la puissance apprise.
- Les heures et les dates se tapent au clavier : « 15 » ne devient plus « 05 ».
- Un bouton touché juste après une saisie réagit du premier coup.

## [0.1.3] - 2026-12-31

### Added

- L'escalier compte comme passage de chaleur entre deux étages. La pièce reliée est
  trouvée toute seule ou choisie dans « Mène à ».
- Une ouverture sans porte échange plus de chaleur qu'une porte, et la fiche le dit.

### Fixed

- Une pièce posée sur une autre est bien gérée : la petite passe devant, et la grande
  prend une forme en L (surface, appareils, murs communs et portes).

## [0.1.2] - 2026-12-31

### Added

- Les chauffages et les escaliers se tournent sur le plan. Un chauffage posé près
  d'un mur prend tout de suite le bon sens.

### Fixed

- Plusieurs chauffages sur le même contacteur sont décidés ensemble, et leur
  puissance mesurée n'est comptée qu'une fois.

## [0.1.1] - 2026-12-31

### Added

- Première version, en observation : elle lit Gladys et explique ses décisions,
  sans commander aucun appareil.
- Interface à part : plan de la maison, appareils, énergie, personnes,
  températures, absences et journal.
- Cinq cartes pour le tableau de bord : maison, énergie et chauffe-eau, absence,
  une pièce, réglages rapides.
- Connexion locale déclarée, pour les filtres « Local » et « Cloud » de Gladys.
- Appareil « Thermopilote » à ajouter depuis la page Découverte : puissance
  prévue, puissance restante et badge de connexion (Local, Dégradé, Injoignable).

### Changed

- Les listes d'appareils affichent la valeur actuelle, et les contacteurs qui
  mesurent leur puissance passent en premier.
- Recherche au clavier dans les listes d'appareils, sans tenir compte des accents.
- Textes plus clairs quand personne n'est déclaré.

[Unreleased]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.64...HEAD
[0.1.64]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.63...v0.1.64
[0.1.63]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.62...v0.1.63
[0.1.62]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.61...v0.1.62
[0.1.61]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.60...v0.1.61
[0.1.60]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.59...v0.1.60
[0.1.59]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.58...v0.1.59
[0.1.58]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.57...v0.1.58
[0.1.57]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.56...v0.1.57
[0.1.56]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.55...v0.1.56
[0.1.55]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.54...v0.1.55
[0.1.54]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.53...v0.1.54
[0.1.53]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.52...v0.1.53
[0.1.52]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.51...v0.1.52
[0.1.51]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.50...v0.1.51
[0.1.50]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.49...v0.1.50
[0.1.49]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.48...v0.1.49
[0.1.48]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.47...v0.1.48
[0.1.47]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.46...v0.1.47
[0.1.46]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.45...v0.1.46
[0.1.45]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.44...v0.1.45
[0.1.44]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.43...v0.1.44
[0.1.43]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.42...v0.1.43
[0.1.42]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.41...v0.1.42
[0.1.41]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.40...v0.1.41
[0.1.40]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.39...v0.1.40
[0.1.39]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.38...v0.1.39
[0.1.38]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.37...v0.1.38
[0.1.37]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.36...v0.1.37
[0.1.36]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.35...v0.1.36
[0.1.35]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.34...v0.1.35
[0.1.34]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.33...v0.1.34
[0.1.33]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.32...v0.1.33
[0.1.32]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.31...v0.1.32
[0.1.31]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.30...v0.1.31
[0.1.30]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.29...v0.1.30
[0.1.29]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.28...v0.1.29
[0.1.28]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.27...v0.1.28
[0.1.27]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.26...v0.1.27
[0.1.26]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.25...v0.1.26
[0.1.25]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.24...v0.1.25
[0.1.24]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.23...v0.1.24
[0.1.23]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.22...v0.1.23
[0.1.22]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.21...v0.1.22
[0.1.21]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.20...v0.1.21
[0.1.20]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.19...v0.1.20
[0.1.19]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.18...v0.1.19
[0.1.18]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.17...v0.1.18
[0.1.17]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.16...v0.1.17
[0.1.16]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.15...v0.1.16
[0.1.15]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.14...v0.1.15
[0.1.14]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.13...v0.1.14
[0.1.13]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.12...v0.1.13
[0.1.12]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.11...v0.1.12
[0.1.11]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.10...v0.1.11
[0.1.10]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.9...v0.1.10
[0.1.9]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.8...v0.1.9
[0.1.8]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.7...v0.1.8
[0.1.7]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.6...v0.1.7
[0.1.6]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/UniversalOverrun/ThermoPilote/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/UniversalOverrun/ThermoPilote/releases/tag/v0.1.1
