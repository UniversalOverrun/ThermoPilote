# Thermopilote

> **En essai.** Thermopilote est récent : laisse-le observer plusieurs jours avant de le laisser commander, et
> signale tout problème dans les [tickets GitHub](https://github.com/UniversalOverrun/ThermoPilote/issues).

Ce mode d'emploi décrit la version 0.1.64. Sur chaque image, suis les numéros. La maison montrée est un exemple.

## 1. En bref

Thermopilote répartit la puissance entre tes chauffages et ton chauffe-eau. **Au départ, il observe
et explique, sans rien allumer ni éteindre.** Il ne commande que si tu coches « Commander les
appareils ».

- **Puissance** : le chauffe-eau passe en premier, puis chaque pièce à son tour, sous la limite choisie.
- **Pièces** : Confort, Nuit, Éco, Absence ou Hors-gel, selon les personnes et les activités. La chauffe
  démarre en avance pour être prête à l'heure.
- **Chauffe-eau** : à la fin des heures creuses, avec un temps par jour automatique ou choisi.
- **Absences** : dates et heures de départ et de retour.
- **Maison en 3D** : tu la dessines, et chaque pièce montre sa température et celle demandée.
- **Coûts** : en euros ou en centimes, si tu donnes tes prix.
- **Pannes** : un capteur muet est signalé, puis remplacé par une estimation (« ≈ »).
- **Alertes** : sur ton téléphone, avec une scène Gladys.

### Tes données restent chez toi

**Tout est calculé en local, sur ta machine Gladys. Thermopilote n'envoie tes données à aucun serveur** : ton plan, tes
appareils, tes présences, tes habitudes, tes horaires et ta consommation restent chez toi. Il n'a pas de serveur sur internet,
pas de compte à créer et pas de statistiques.

Une seule lecture sur internet est possible : avec un contrat **Tempo** ou **EJP** en couleur automatique, si Gladys n'a pas son
calendrier, il lit la couleur du jour sur selectra.info. Il n'envoie rien sur toi ni sur ta maison. Comme pour toute page web,
ce site voit ton adresse internet.

Ce qui dépend de Gladys, et pas de Thermopilote :

- **Gladys Plus**, si tu l'utilises : les cartes passent par lui quand tu es dehors, et sa sauvegarde contient la copie de tes
  réglages.
- **Tes appareils et tes autres intégrations** : certains passent par le cloud de leur marque.
- **Les alertes** : elles partent par le service choisi dans ta scène, comme Telegram.

Le bouton **Ouvrir l'interface** des cartes passe par une page du site GitHub, qui te renvoie chez toi. L'adresse de ta Gladys
n'est pas envoyée à ce site. Un fichier exporté ne part que si tu l'envoies toi-même.

**Sans internet**, ce bouton ne s'ouvre donc pas, mais l'interface marche toujours. Ouvre directement son adresse locale, écrite
dans l'onglet **Configuration** de Thermopilote, et garde-la en favori. La connexion se fait aussi sans internet : ta Gladys
vérifie elle-même ton compte.

## 2. Avant de commencer

Il te faut :

- Gladys 5.3 ou plus récent, et un **compte administrateur** de Gladys ;
- des chauffages et un chauffe-eau que Gladys sait déjà commander : contacteurs, prises, disjoncteurs, modules fil pilote ou
  thermostats connectés ;
- si possible, un capteur de température par pièce, et une mesure de la puissance. Sans mesure, tout marche, avec des
  consommations estimées : voir « Sans mesure de puissance ».

**Si Thermopilote ou Gladys s'arrête, chaque appareil reste dans son dernier état.** Un radiateur allumé reste allumé.
Garde donc le thermostat de chaque radiateur réglé à une température raisonnable. Thermopilote ne remplace pas la
protection de ton tableau électrique.

## 3. Mise en route

### Installer

Dans Gladys, page **Intégrations**, cherche « Thermopilote » et installe-le. La version proposée peut avoir quelques heures
de retard : l'onglet **Supervision**, bouton **Forcer la mise à jour**, prend la dernière.

### Ouvrir l'interface

![Page Gladys : onglet Configuration, adresse de l'interface](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/ouvrir.png)

1. Ouvre l'onglet **Configuration** de l'intégration.
2. L'adresse de l'interface est écrite en haut de cette page, dès l'installation. Ouvre-la depuis le réseau de la maison.

Si l'adresse complète n'y est pas, tape l'adresse IP de ta Gladys suivie du numéro indiqué. Tu la trouves dans Gladys :
**Paramètres**, **Système**, « IP Hôte ».

### Se connecter avec ton compte Gladys

![Connexion : e-mail, mot de passe, bouton Se connecter](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/connexion.png)

1. Tape l'e-mail de ton compte administrateur Gladys.
2. Tape son mot de passe. Il n'est pas gardé.
3. Clique sur **Se connecter**. La première fois, Gladys est reliée en même temps.

Chaque appareil reste connecté si tu reviens au moins une fois par mois, même après une mise à jour. Pour tout couper :
**Réglages**, **Connexion**, « Déconnecter tous les appareils ».

- **Un compte habitant est refusé**, comme pour les réglages d'une intégration dans Gladys. Les cartes du tableau de bord
  marchent pour tous.
- **Mot de passe oublié ?** Change-le dans Gladys. Thermopilote n'en a pas d'autre.
- **Gladys ne répond pas ?** Une nouvelle connexion est impossible. Un appareil déjà connecté ouvre encore l'interface.
- **Double authentification :** elle protège Gladys Plus, pas le compte local. Utilise l'e-mail et le mot de passe du compte
  local.

L'interface est en `http`, comme Gladys ouverte par son adresse locale : sur le réseau de la maison, le mot de passe n'est
pas chiffré pendant la connexion. Connecte-toi seulement depuis un réseau de confiance, jamais en ouvrant ce port sur
internet.

### Dessiner la maison

![Onglet Plan : outils Pièce, Tracer, Capteur et Chauffage, et panneau de réglages](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/plan.png)

1. **Pièce** : trace un rectangle.
2. **Tracer** : pour une pièce d'une autre forme, touche chaque coin, puis touche le premier pour la fermer.
3. **Capteur** : touche l'endroit où il se trouve.
4. **Chauffage** : pareil, comme pour les portes, les fenêtres et les escaliers.
5. Touche un élément du plan : sa place s'affiche ici. **Choisir et régler** ouvre ses réglages dans l'onglet **Appareils**.

« Annuler » revient en arrière.

#### Changer la forme d'une pièce

![Une cuisine avec un mur en biais : coins, murs et boutons pour changer sa forme](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/forme.png)

Touche la pièce. Si c'est un rectangle, les carrés orange l'agrandissent, et **Changer la forme** donne des coins et des murs à
déplacer. Tire alors :

- un **rond orange** pour déplacer un coin ;
- une **barre blanche** pour déplacer un mur entier ;
- le **rond bleu** pour tourner la pièce.

Les boutons :

1. **Ajouter un coin** : touche un mur à l'endroit du nouveau coin, puis tire-le. Pour en enlever un, touche-le, puis
   **Retirer ce coin**.
2. **N'importe quel angle** : les murs se placent normalement à angle droit ou à 45°. Ce bouton les libère.
3. **Retracer cette pièce** : refais son contour en entier. Elle garde ses appareils, ses réglages et ce qu'elle a appris. La
   supprimer les ferait perdre.
4. **Verrouiller** : sa place et sa forme ne bougent plus par accident. Ses réglages restent modifiables.

**Longueur d'un mur** : touche le mur. Il devient bleu et sa longueur s'affiche sous le plan. Tape la nouvelle, par exemple
1,80, puis **Valider** : elle est gardée au centimètre. Le bout entouré bouge ; **Bouger l'autre bout** choisit l'autre côté.

**Revenir à un rectangle** annule la forme libre. La maison en 3D suit la même forme, murs en biais compris.

#### Les bouches de VMC

Coche « Bouche de VMC » pour les pièces qui en ont une : la température estimée sera plus juste.

### Choisir les appareils

![Onglet Appareils : ouvrir une pièce (1), son chauffage (2), son capteur (3)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/appareils.png)

**Tout ce qui se règle sur un appareil est dans l'onglet Appareils.** L'onglet **Énergie** sert à regarder ce qu'il consomme.

1. Ouvre l'onglet **Appareils**, puis touche une pièce.
2. Choisis l'appareil qui commande le chauffage : contacteur, fil pilote, thermostat connecté, vanne, poêle ou clim.
3. Choisis le capteur de température. Tape quelques lettres pour chercher.

Chaque pièce se règle au même endroit : puissance, réarmement, arrêt forcé, capteurs de température, de fenêtre et de porte. Une
fenêtre ou une porte se pose d'abord sur le plan.

Sous les pièces, la partie **Maison** : le chauffe-eau et ses réglages, le compteur général, les appareils à mesurer seulement, et le
délai avant de signaler un capteur muet. Pour un autre chauffe-eau, clique sur **Ajouter un chauffe-eau**, jusqu'à quatre.

#### La mesure de puissance

![Onglet Appareils : le contacteur (1), et la pince qui mesure (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/mesure-separee.png)

1. Choisis d'abord l'appareil qui **commande** le chauffage.
2. Dans **Mesure de puissance**, choisis celui qui **mesure**. Laisse vide pour garder « Automatique ».

Sous chaque chauffage, **Mesure de puissance** est sur « Automatique » : si l'appareil qui commande mesure aussi, c'est
relié tout seul. Tu peux choisir autre chose :

- **un autre appareil**, quand ce n'est pas le contacteur qui mesure : une pince, un disjoncteur, un module séparé ;
- **Aucune mesure**, si la valeur donnée est fausse.

Une mesure ne sert qu'à un seul appareil, sinon la même puissance serait comptée deux fois.

#### Sans mesure de puissance

Un contacteur classique suffit. Donne alors la puissance du radiateur, écrite sur son étiquette, juste en
dessous. Ce qui change :

| Ce que Thermopilote sait faire  | Sans mesure                                                               |
| ------------------------------- | ------------------------------------------------------------------------- |
| Chauffer à la bonne température | Pareil : seul le capteur de température compte.                           |
| Partager la puissance           | Avec les watts que tu as donnés.                                          |
| Consommation et coût            | Estimés, avec « ≈ » : watts donnés × temps allumé.                        |
| Voir une panne                  | Plus lent : alerte si la pièce ne se réchauffe pas après 3 h de chauffe.  |
| Réarmer un radiateur en défaut  | Impossible.                                                               |
| Chauffe-eau                     | Chauffe pendant la durée prévue, sans savoir quand il est vraiment chaud. |

**Sans compteur général non plus**, le four ou les plaques restent invisibles. Thermopilote leur garde une place : 1 500 W, en
plus de la marge de sécurité. C'est moins avec un petit abonnement : le quart de ta puissance maximale au plus, et toujours
assez pour que ton appareil le plus puissant démarre. Pour choisir toi-même, mets « Puissance gardée pour le reste de la maison » sur
Manuel, dans **Réglages**. La limite n'est alors pas garantie : ton disjoncteur reste la vraie protection.

#### Mesurer un appareil sans le commander

![Appareils à mesurer seulement : nom (1), mesure (2), afficher dans les statistiques (3), ajouter (4)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/mesure-seulement.png)

1. Donne un nom à l'appareil.
2. Choisis la prise ou le disjoncteur qui le mesure.
3. **Afficher dans les statistiques de consommation** : décoche si tu ne veux pas le voir dans les graphiques et les bilans.
4. Recommence avec **Ajouter un appareil à mesurer**.

Onglet **Appareils**, partie **Appareils à mesurer seulement** : ordinateur, frigo, lave-linge, sur une prise ou un disjoncteur qui
mesure. Sa puissance et sa consommation se voient dans l'onglet **Énergie**, à part du reste de la maison. Thermopilote ne
l'allume et ne l'éteint jamais. Jusqu'à 20 appareils.

**Décoché**, il est toujours mesuré et compte toujours dans la limite de puissance. Avec un compteur général, sa consommation passe
dans « Autre consommation » : le total de la maison ne change pas. Sans compteur général, il n'est plus compté dans le total.
Recoche la case, et il revient avec son historique.

#### Un fil pilote

![Onglet Appareils, chauffage à fil pilote : qui règle la température (1), quand il ne doit pas chauffer (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/fil-pilote.png)

1. Choisis qui règle la température.
2. Choisis l'ordre envoyé quand il ne doit pas chauffer.

Choisis le module fil pilote à la place du contacteur, puis, juste en dessous, **qui règle la température** :

- **Thermopilote, avec le capteur de la pièce** (au départ). Il envoie « Confort » pour chauffer, et l'ordre d'arrêt dès que
  la pièce est assez chaude. Règle le Confort du radiateur 2 °C plus haut que la température voulue, sinon il s'arrête
  avant.
- **Le radiateur**. Thermopilote envoie Confort, Éco ou Hors-gel suivant le mode de la pièce, et chaque température se règle
  sur le radiateur. Il ne le coupe que si la puissance manque.

**Quand il ne doit pas chauffer** : Arrêt, Hors-gel ou Éco. En Éco, il peut encore chauffer : la puissance maximale est moins
sûre.

#### Un thermostat connecté

![Onglet Appareils, thermostat connecté : puissance Manuelle (1), watts (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/thermostat-connecte.png)

1. Sans mesure de puissance, mets **Puissance** sur Manuelle.
2. Tape les watts du radiateur, écrits sur son étiquette.

Choisis le thermostat à la place du contacteur. Thermopilote lui envoie la température de la pièce, au demi-degré, et la
baisse à 5 °C quand il ne doit pas chauffer.

- **Arrête sa propre programmation**, et toute autre commande dans Gladys : sinon les deux se contredisent.
- Une température changée sur le thermostat est gardée jusqu'au prochain changement de mode, comme avec − et +.
- Il mesure avec son propre capteur. Un capteur de la pièce, dans Gladys, aide Thermopilote à mieux choisir qui chauffe.
- Un climatiseur réglé sur « froid », vu par Gladys comme un simple thermostat, n'est pas touché.

> Fil pilote et thermostats connectés ont été essayés en simulation, avec le format commun de Gladys, pas encore sur de vrais
> appareils. Surveille les premiers jours, et écris-nous si quelque chose ne va pas.

#### Le type de chauffage

![Onglet Appareils : ouvrir la pièce (1), choisir le type (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/type-chauffage.png)

1. Dans l'onglet **Appareils**, ouvre la pièce.
2. Sous l'appareil, choisis le **Type de chauffage**.

C'est facultatif : sur « Je ne sais pas », tout marche comme avant. Le type donne un meilleur point de départ, puis
Thermopilote apprend.

| Type                          | Ce que ça change                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| Convecteur, panneau rayonnant | Chauffe vite, s'arrête tout de suite.                                                |
| Soufflant ou sèche-serviettes | Chauffe très vite, allumages courts.                                                 |
| Inertie sèche ou fluide       | S'arrête un peu avant la cible : il continue de chauffer après l'arrêt.              |
| Accumulation                  | Se charge pendant les heures creuses, puis rend sa chaleur dans la journée.          |
| Plancher chauffant            | Très lent : démarre plus tôt, s'arrête plus tôt, reste allumé plus longtemps.        |
| Radiateur à eau               | Une vanne : ni limite de puissance, ni coût en électricité.                          |
| Clim ou pompe à chaleur       | Pour une clim commandée par un simple contacteur. Une vraie clim est reconnue seule. |
| Poêle à granulés              | Peu d'allumages, et son courant n'est jamais coupé.                                  |

Thermopilote mesure de combien chaque pièce monte encore **après l'arrêt**, et coupe d'autant plus tôt. Il lui faut trois
arrêts. Le résultat est dans l'onglet **Apprentissage**, ligne « Coupe avant la cible ».

#### Un radiateur à eau

![Onglet Appareils : la vanne (1), le type Radiateur à eau (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/vanne-eau.png)

1. Choisis la vanne : une vanne électrique ou un contacteur (ouvert, fermé), ou une tête thermostatique connectée.
2. Mets **Type de chauffage** sur « Radiateur à eau ».

Pour une chaudière ou le chauffage commun d'un immeuble. La vanne ne compte ni dans la limite de puissance, ni dans les
coûts, et les heures creuses ne changent rien. Si plusieurs pièces ne se réchauffent pas en même temps, tu reçois un seul
message : l'eau est sans doute froide, comme hors saison dans un immeuble.

#### Un poêle à granulés

![Poêle : type (1), marche minimale (2), allumages par jour (3), pièces chauffées aussi (4)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/poele.png)

1. Choisis le poêle, puis le type « Poêle à granulés ».
2. Règle la **marche minimale** et l'**arrêt minimal** : 60 min au départ.
3. Règle le nombre d'**allumages par jour** : 3 au plus au départ.
4. Touche les pièces qu'il **chauffe aussi**. Leurs radiateurs attendent quand il est allumé, sauf s'il fait plus de 1 °C de
   moins que la température voulue.

Il faut un poêle relié à Gladys comme un thermostat, avec un mode arrêt et chauffe. Thermopilote l'allume et l'éteint par ce
mode, pour qu'il finisse son extinction. Arrête sa propre programmation.

![Poêle sur un contacteur : type (1), branché sur l'entrée thermostat (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/poele-contact.png)

**Sur une prise ou un contacteur**, Thermopilote n'y touche pas : couper le courant d'un poêle allumé peut l'abîmer ou enfumer
la pièce. Si ton contacteur est branché sur l'**entrée thermostat** du poêle, un contact prévu pour ça par le fabricant, coche la
case (2). Dans le doute, demande à ton installateur.

#### Une clim réversible

![Clim : l'appareil (1), sa puissance (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/clim.png)

1. Choisis la clim à la place du contacteur. Elle est reconnue si Gladys montre sa marche, son mode et sa température.
2. Sans mesure de puissance, mets **Puissance** sur Manuelle et tape ses watts.

L'intégration Gladys de ta clim doit déjà marcher. Thermopilote l'allume, l'éteint, choisit chaud ou froid, et envoie la
température. Arrête sa propre programmation.

![Onglet Réglages : Allumage des chauffages (1), Saison (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/saison.png)

1. Dans **Réglages**, ouvre **Allumage des chauffages**.
2. **Saison** : laisse « Automatique », ou choisis Hiver ou Été.

La saison vaut pour toute la maison : jamais du chaud dans une pièce et du froid dans une autre. En automatique, elle suit la
moyenne dehors sur 3 jours : été à partir de 20 °C, hiver à partir de 16 °C. Entre les deux, rien ne change. Ce réglage et les
températures d'été n'apparaissent qu'avec une clim.

![Onglet Températures : les températures d'été (1)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/temperatures-ete.png)

Dans **Températures**, règle celles de l'été (1) : 26 °C en Confort et la nuit, 28 °C en Éco au départ. En absence, la clim est
éteinte. Pendant qu'elle refroidit, le cadran de la pièce est bleu et dit « Refroidit ».

**Une clim mobile, ou un modèle à télécommande**, doit d'abord être reliée à Gladys, par exemple avec un boîtier infrarouge que
Gladys montre comme une clim. Sinon, Thermopilote ne peut rien lui demander.

> Types de chauffage, poêles, vannes et clims ont été essayés en simulation, avec le format commun de Gladys, pas encore sur de
> vrais appareils. Surveille les premiers jours, et écris-nous si quelque chose ne va pas.

### Dire qui est là

Onglet **Personnes** : ajoute chaque personne, puis choisis comment sa présence est connue. Le plus simple est la présence
de Gladys. Tu peux aussi donner des horaires, ou un bouton. Sans personne, la maison est considérée comme occupée.

## 4. Passer à la commande

1. Laisse-le observer quelques jours et vérifie que ses choix te conviennent.
2. Désactive les scènes et les automatismes qui commandent déjà les chauffages ou le chauffe-eau.
3. Coche **Commander les appareils**, dans l'onglet **Réglages**.

![Onglet Réglages (1), case Commander les appareils (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/commander.png)

- Il part de l'état réel de chaque contacteur et n'allume rien tant qu'un arrêt nécessaire n'est pas
  confirmé.
- Un ordre sans effet est renvoyé, puis signalé. Un contacteur changé plusieurs fois par une autre
  commande est signalé aussi.
- Une pièce sans aucune température, même estimée, chauffe 15 min par heure, avec une alerte : assez
  contre le gel, sans jamais rester allumée sans fin.
- Si tu décoches, chaque appareil reste dans son dernier état.

## 5. L'interface, onglet par onglet

### Maison

![Onglet Maison : la maison en 3D et la pièce choisie](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/maison.png)

C'est la même image que sur la carte **Maison** du tableau de bord. Touche une pièce ou son nom : tu vois sa température, son
mode, la raison et sa consommation. « Cible » est la température demandée.

Les symboles sont les mêmes ici, sur la carte Maison et sur la carte de la pièce :

| Symbole                  | Ce qu'il veut dire                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------ |
| Flamme orange            | Le radiateur chauffe vraiment.                                                       |
| Contour orange, vide     | Allumé, mais rien n'est consommé : la mesure n'est pas encore là, ou il s'est coupé. |
| Flamme grise, vide       | Le radiateur est éteint, ou son thermostat est en pause : il a assez chaud.          |
| Rond rouge, « ! »        | Chauffage à vérifier : regarde l'onglet **Journal**.                                 |
| Rond bleu, fenêtre       | Fenêtre ouverte : la pièce ne chauffe pas.                                           |
| Rond gris, marche/arrêt  | Arrêt forcé, jusqu'à « Réactiver ».                                                  |
| Rond orange foncé, « ? » | Capteur muet ou en panne. La température est alors estimée.                          |
| Rond orange foncé, pile  | Pile du capteur faible.                                                              |
| Rond violet, trois ondes | Autre chose chauffe la pièce : appoint, sèche-linge, soleil. L'apprentissage attend. |
| Rond orange, flèche      | Préchauffe avant une arrivée.                                                        |

Un radiateur sans aucune mesure de puissance garde la flamme pleine tant que son contacteur est allumé : c'est tout ce que
Thermopilote peut savoir.

Tu peux changer la température de trois façons :

- **Jusqu'au prochain changement de mode** ;
- **Pendant** le nombre d'heures que tu tapes ;
- **Définitif** : change pour de bon la température de ce mode dans cette pièce. Ce bouton n'existe que dans cette page : sur
  les cartes du tableau de bord, un changement a toujours une fin.

Une fenêtre ouverte ou le départ de tout le monde passe avant.

### Températures

![Onglet Températures : la journée (1), les températures (2), les horaires (3)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/temperatures.png)

Les températures et les horaires de chaque pièce, sur une seule page.

#### La journée (1)

L'image montre la journée de chaque pièce et du chauffe-eau : une couleur par mode, avec la température. Le trait blanc est
l'heure qu'il est. Avant lui, ce qui s'est passé ; après lui, ce qui est **prévu** avec tes horaires, tes habitudes et tes
absences. Les rayures sont la préchauffe. « Demain » montre le jour suivant. Un imprévu, une fenêtre ouverte ou un changement
à la main modifie la suite. Un vide dans le passé veut dire que Thermopilote était arrêté.

#### Les températures (2)

Un tableau : une ligne par pièce, une colonne par mode. Sur un téléphone, fais-le glisser sur le côté pour voir Absence et Hors-gel. Les
pièces sans chauffage n'y sont pas. Avec une clim, un second tableau donne les températures d'été.

#### Les horaires (3)

Ouvre **Nuit** pour les heures de nuit de toute la maison, ou une pièce pour dire à quoi elle sert : dormir, se laver, cuisiner,
travailler…

- Les **horaires** sont estimés, d'après la présence. Pour les choisir, voir juste en dessous.
- Une activité peut avoir **sa propre température**. Vide, celle du mode s'applique.
- **Mode fixe** : la pièce reste en Confort, Nuit, Éco ou Hors-gel tant que quelqu'un est là. Sinon elle passe en
  Absence.

#### Choisir les heures et le mode de chaque plage

![Une activité : Horaires choisis, mode de la plage, Ajouter une plage](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/plages.png)

1. Touche **Horaires choisis** : tu pars des heures estimées.
2. Change les heures, puis choisis le mode de cette plage : **Confort**, **Éco** ou **Nuit**.
3. **Ajouter une plage** en crée une autre, jusqu'à 6. Choisis aussi les jours : tous, la semaine ou le week-end.

Par exemple, un bureau en Confort de 8h30 à 18h, puis en Éco jusqu'à 22h. Si deux plages se recouvrent, le Confort passe
devant, puis la plus chaude. Si tu tapes une **Température** pour l'activité, elle passe avant celle du mode. **Reprendre les
heures estimées** efface tes choix.

### Énergie

![Onglet Énergie : puissance en ce moment et part de chaque pièce](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/energie.png)

En haut, ce que la maison consomme en ce moment, face à ta limite, avec une couleur par appareil. « Réservé en plus » :
la puissance gardée pour un chauffage qui démarre, ou qui fait une courte pause. Puis un graphique au choix pour toute la maison, et un autre pour chaque
pièce : watts en direct, cadran de 24 h, heures creuses et pleines, anneaux, 14 jours, températures, bilan du mois. Le coût s'affiche si
tes prix sont saisis.

Sur le **Cadran 24 h**, chaque pièce a son anneau. Le dernier, gris, est **Autre consommation** : tout ce que Thermopilote ne
commande pas, comme le four ou la télévision. Plus il est foncé, plus la consommation était forte, et l'heure la plus forte est
écrite dessous. Il lui faut un compteur général dans Gladys, et 24 heures pour se remplir.

Plus bas, ce que Thermopilote décide face à ce que fait chaque appareil, et le bouton **Arrêter** de chacun (arrêt forcé). « ≈ » devant
une valeur : elle est estimée, faute de mesure. Cet onglet sert à regarder : pour régler un appareil, ouvre **Appareils**.

La consommation est calculée avec la puissance mesurée de chaque appareil. L'historique gardé par Gladys est relu une
fois, sur 30 jours au plus.

**Bilan** (« 30 derniers jours », « Ce mois-ci » et « Mois dernier ») : les kWh et le coût de chaque pièce, du chauffe-eau et du reste de
la maison, face aux 30 jours ou au mois d'avant, ramenés au même nombre de jours. Pour les chauffages, le froid dehors est pris en compte :
il faut la météo dans Gladys. Un tiret remplace la comparaison quand elle tromperait : moins de 3 jours mesurés, moins
de 7 jours avant, météo inconnue, ou temps trop doux. Les totaux par mois sont gardés dix ans, et suivent dans un export.

### Personnes

![Onglet Personnes : choisir une personne, toucher une case, lire le détail](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/personnes.png)

Qui est là, tes habitudes de présence et l'avance de chauffe. Les habitudes s'apprennent en quatre semaines, ou se
remplacent par des **Horaires fixes**. Le **délai avant de croire à un départ** est juste sous la liste.

1. Choisis **Tout le monde**, ou une seule personne. Chacune a sa couleur.
2. Touche une case : un jour et une heure.
3. Lis le détail : la part du temps où la personne était là, et sur combien de semaines.

Une couleur vive veut dire « toujours là », une couleur sombre « jamais là », et une case grise « pas encore mesuré ».

La grille montre **une semaine type**, pas la dernière semaine : chaque case fait la moyenne de toutes les semaines pour ce
jour et cette heure, et les semaines récentes comptent plus.

### Absences

Voir la partie « Absences et retours ».

### Journal

![Onglet Journal : points à vérifier et décisions](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/journal.png)

En haut, **À vérifier** : ce qui demande ton attention, pièce par pièce. En dessous, chaque décision avec sa raison. Une
semaine est gardée, un mois pour les défauts.

### Apprentissage

![Onglet Apprentissage : ce que chaque pièce a appris](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/apprentissage.png)

L'onglet **Apprentissage** montre, pièce par pièce, ce que les capteurs ont appris. Ces habitudes servent à estimer la
température quand un capteur tombe en panne. L'apprentissage est complet après 7 jours de mesures.

On y voit aussi la vitesse de chauffe, la puissance, la baisse rapide qui fait croire à une fenêtre ouverte, puis les
chauffe-eau, les habitudes de présence et le retard du compteur. Chaque valeur dit si elle est apprise, par défaut ou
choisie à la main. La
**vitesse de chauffe** de chaque pièce peut aussi se choisir à la main, sur sa carte. Sans mesure, 1 °C par heure.

**Refroidissement** : mesuré chauffage éteint et fenêtre fermée. Il faut 2 h en tout, en plusieurs fois. Les 30 premières
minutes de chaque arrêt ne comptent pas, car l'air se refroidit alors plus vite que les murs, et un arrêt de moins d'une heure
ne dit rien. Une pièce ouverte sur une autre attend que les deux soient éteintes en même temps.

Chaque chauffe de 20 minutes ou plus est gardée un an, avec ce qui l'influence : froid dehors, soleil, vent, humidité,
puissance, pièces proches, personnes, heure et saison. Le vent, l'humidité et le soleil viennent de la météo de Gladys,
si elle les donne. Après 20 chauffes sur 10 jours, Thermopilote essaie ces informations et ne garde que celles qui
prévoient mieux l'heure où la pièce sera chaude. Sinon, il continue avec la moyenne des dernières chauffes.

#### Recommencer un apprentissage

Ce qui est appris se corrige tout seul, en quelques jours. Quand quelque chose change d'un coup, tu peux repartir de zéro
au lieu d'attendre. Les boutons sont dans l'onglet **Apprentissage**.

![Recommencer l'apprentissage d'une pièce : ce qui est oublié, ce qui est gardé](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/recommencer.png)

| Ce qui a changé                      | Où appuyer                                                                                   | Ce qui est oublié                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Capteur de température déplacé       | Carte de la pièce, **Capteur déplacé, chauffage changé ?**, puis **J'ai déplacé le capteur** | Écarts avec les autres pièces, refroidissement, vitesse de chauffe, chauffes gardées |
| Radiateur remplacé                   | Même bouton, puis **J'ai changé le chauffage**                                               | Puissance du chauffage, vitesse de chauffe, chauffes gardées                         |
| Travaux, isolation, nouvelle fenêtre | Même bouton, puis **Tout recommencer**                                                       | Tout ce que la pièce a appris                                                        |
| Une personne change d'horaires       | Carte **Habitudes de présence**, le nom de la personne                                       | Ses jours et ses heures de présence                                                  |
| Tout le monde change d'horaires      | Carte **Habitudes de présence**, **Toute la maison**                                         | Les habitudes de tout le monde                                                       |
| Nouveau ballon d'eau chaude          | Carte du chauffe-eau, **Recommencer**                                                        | Temps de chauffe par jour et puissance                                               |
| Déménagement                         | **Tout recommencer**, en bas de l'onglet                                                     | Pièces, personnes, chauffe-eau et compteur                                           |

- Rien n'est oublié au premier appui. Thermopilote écrit ce qu'il va oublier et ce qu'il garde, puis attend
  **Oui, recommencer**.
- Tes réglages, le plan, les consommations, les courbes et le journal restent toujours.
- Le chauffage continue de marcher avec les valeurs de départ. Il redevient plus précis au fil des jours.
- Après un capteur déplacé, la pièce n'apprend rien tant que sa température bouge encore : 1 à 3 h.
- Avec plusieurs personnes, les habitudes de toute la maison suivent peu à peu quand une seule recommence. Pour aller plus
  vite, choisis **Toute la maison**. Les habitudes servent de nouveau après quatre semaines.
- Une erreur ? **Remettre l'apprentissage d'avant** s'affiche au même endroit pendant 7 jours. Seul le dernier choix peut
  être annulé, et un import l'efface.

### Plan et Appareils

**Plan** dessine la maison, **Appareils** règle tout ce qui est branché. Ils servent à la mise en route, et à chaque changement dans la maison : voir plus haut.

### Réglages

![Onglet Réglages : les parties à ouvrir](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/reglages.png)

Ce qui vaut pour toute la maison : puissance maximale, ordre des pièces, contrat, alertes, style, sauvegarde, accès à Gladys. Appuie sur
une partie pour l'ouvrir. Chaque réglage est expliqué à la fin de ce mode d'emploi.

## 6. Les tableaux de bord

Les images de cette partie montrent les cartes dans Gladys, avec une maison d'exemple.

![Un tableau de bord Gladys avec les cinq cartes Thermopilote](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-maison.jpg)

Thermopilote ajoute cinq cartes à Gladys :

- **Maison** : le dessin de ta maison, la température de chaque pièce et celle demandée (« Cible »), heures creuses ou pleines,
  et le mode. Ou, au choix, le **programme du jour**.
- **Énergie et chauffe-eau** : puissance en ce moment, puissance encore disponible, et l'état de chaque pièce, un graphique
  ou le **bilan**.
- **Absence** : départ, retour, heure de relance et choix du hors-gel. Ou, au choix, les **personnes présentes**.
- **Une pièce ou le chauffe-eau** : son état, ou sa consommation.
- **Réglages** : réglages rapides, menus de la page Réglages, ou **toute l'interface**.

Chaque carte se règle avec sa roue dentée. « ≈ » devant une valeur veut dire qu'elle est estimée, par exemple dans une pièce
sans capteur.

### Ajouter une carte

![Le panneau « Nouveau widget » de Gladys, avec les cartes Thermopilote en bas](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-ajouter.jpg)

1. Ouvre le tableau de bord, touche le crayon en haut à droite, puis un **+** à l'endroit voulu.
2. Dans le panneau, descends jusqu'à **Widgets d'intégrations** et choisis une carte Thermopilote.
3. Règle la carte si elle a des réglages, puis touche **Sauvegarder**.

Pour créer une nouvelle page, utilise le **+** à côté du nom de tes tableaux de bord. Pour modifier une carte déjà
posée, touche sa roue dentée.

Tu peux poser la même carte plusieurs fois, avec des réglages différents. Le titre écrit en haut de la carte se change dans
**Nom du widget**.

### Choisir la pièce d'une carte

Il y a deux façons. La première demande une petite préparation, à faire une seule fois.

#### 1. Dans la liste : ajouter tes pièces dans Découverte

![Gladys, page de Thermopilote : onglet Découverte, bouton Ajouter à Gladys](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/decouverte.jpg)

Dessine d'abord tes pièces dans l'onglet **Plan** de l'interface. Ensuite, dans Gladys :

1. Page **Intégrations**, ouvre **Thermopilote Thermostat**, puis l'onglet **Découverte**, entre « Appareils » et
   « Configuration ». Tes pièces et ton chauffe-eau sont déjà dans la liste « Appareils découverts » : pas besoin de
   **Scanner**.
2. Appuie sur **Ajouter à Gladys** sous une pièce, et **attends le badge vert « Déjà ajouté »** avant de passer à la
   suivante. Trop vite, Gladys peut en oublier une sans le dire : appuie alors de nouveau sur son bouton.

Gladys crée un petit appareil au nom de la pièce. « Aucune fonctionnalité » est normal : il ne mesure rien et ne commande rien,
il sert seulement à remplir la liste des cartes.

Puis, sur ton tableau de bord :

![Les réglages de la carte : Pièce à afficher, Ou écris son nom](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-carte.jpg)

1. Touche le crayon, puis la roue dentée de la carte. Dans **Pièce à afficher** (1), choisis la pièce.
2. Choisis le **Type de carte** : État du chauffage, ou Consommation. Puis enregistre.

- **Ne supprime pas ces appareils dans Gladys** : les cartes s'en servent pour connaître leur pièce.
- Une pièce dessinée plus tard s'ajoute toute seule à la liste de Découverte : il reste à l'ajouter à Gladys de la même façon.

#### 2. En écrivant son nom

Dans **Ou écris son nom** (2), tape le nom de la pièce. Il n'y a rien à préparer, et les petites fautes sont acceptées :
« chanbre » trouve « Chambre ». Si une pièce est aussi choisie dans la liste, c'est la liste qui compte.

**Ancien choix (laisse vide)** sert seulement aux cartes posées avant la version 0.1.61. Elles continuent de marcher sans rien
changer.

### Exemple : une page par pièce

![La page d'une chambre : thermostat, cadran 24 h et barres sur 14 jours](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-piece.jpg)

Cette page contient trois fois la carte **Une pièce ou le chauffe-eau**, réglée sur la même chambre :

1. type **État du chauffage** : un thermostat avec la température demandée, la température mesurée, l'humidité et le
   mode. La pile et le signal du capteur sont en haut à gauche, en rouge s'ils sont faibles. « muet 3 j » signale un
   capteur qui ne répond plus ;
2. type **Consommation**, graphique **Cadran 24 h** : à quelles heures la pièce a chauffé ;
3. type **Consommation**, graphique **Barres sur 14 jours**.

Il y a aussi **Au fil du temps**, **Anneau heures creuses et pleines** et **Trois anneaux du jour**. Le coût s'affiche si
tes prix sont saisis.

### Les symboles d'une pièce

![Six cartes d'une chambre, avec des symboles différents](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-symboles.jpg)

Ils sont à droite du cadran, et les mêmes que sur la maison : flamme orange, contour orange, flamme grise, fenêtre ouverte, autre chaleur,
préchauffe, arrêt forcé, chauffage à vérifier, capteur muet, pile faible. Le tableau complet est dans la partie 5, onglet
**Maison**.

### Revoir les jours d'avant

![La consommation d'une chambre : un jour d'avant, 7 jours et 30 jours](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-jours.jpg)

Sous la carte **Consommation** d'une pièce :

- **‹ Jour précédent** et **Jour suivant ›** : un jour à la fois, jusqu'à 30 jours en arrière ;
- **7 jours** et **30 jours** : une barre par jour, avec le total et le coût ;
- **Aujourd'hui** : revient au jour même. La carte y revient aussi toute seule au bout d'une heure.

Ce choix ne vaut que pour la carte où tu appuies : les autres gardent leur jour et leur image. C'est pareil pour la période
d'un bilan.

Les jours d'avant la mise à jour 0.1.61 ont leur consommation, mais pas toujours leurs heures de chauffe : la carte écrit alors
« Heures de chauffe non gardées ».

### Exemple : une page de consommation

![Trois graphiques de toute la maison : total, parts sur 7 jours et températures](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-consommation.jpg)

Ici, c'est la carte **Énergie et chauffe-eau**, posée trois fois avec un graphique différent :

- **Total de la maison** : tout ce que voit le compteur général, en heures creuses et pleines, avec le coût ;
- **Part de chaque pièce**, sur 7 jours ;
- **Températures des pièces**, sur 24 h.

Les autres choix : la liste des pièces, **En direct** (les watts de chacun en ce moment), le cadran 24 h, les anneaux et
les barres sur 14 jours, et le bilan. Au-delà de huit pièces, les dernières sont réunies.

### Le bilan : 30 jours, mois et années

![Le bilan des 30 derniers jours, d'une année, et deux années comparées](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-bilan.jpg)

Carte **Énergie et chauffe-eau**, graphique **30 derniers jours, face aux 30 d'avant**. Elle montre les kWh et le coût de chaque
pièce, du chauffe-eau et du reste de la maison, avec la différence. Les boutons :

- **‹ Décembre**, par exemple : remonte les mois un par un ;
- **Choisir la période** : un mois, une année, ou les années côte à côte ;
- **30 derniers jours** : revient au départ.

Le calcul est expliqué dans la partie 5, onglet **Énergie**. Les totaux par mois sont gardés dix ans : les années se
remplissent donc petit à petit.

### Choisir comment nommer les pièces sur le dessin

![La carte Maison avec des numéros, avec les températures seules et avec des bulles](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-dessin.jpg)

Dans les réglages de la carte **Maison**, tu as quatre choix : les noms sur les côtés (première image de cette partie),
des numéros repris dans la liste, les températures seules, ou des bulles sur la maison.

### Le programme du jour

Carte **Maison**, réglage « Carte » :

- **Programme du jour, pièce par pièce** : la journée de chaque pièce et du chauffe-eau, puis les prochains changements écrits
  dessous. Un bouton montre demain ;
- **Programme du jour, très gros texte** : les mêmes lignes, écrites presque deux fois plus grand. Aucune pièce n'est retirée.

Les couleurs sont expliquées dans la partie 5, onglet **Températures**.

### Les personnes présentes

![Portraits, et journée de chacun](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-personnes.jpg)

Carte **Absence**, réglage « Carte » :

- **Portraits** : qui est là, et depuis quand ;
- **Journée de chacun** : de minuit à minuit, avec en rayures les heures prévues. Une partie vide veut dire « pas encore
  connu ».

La photo est celle du **compte Gladys** de la personne, retrouvée par le compte ou par le même prénom. Une nouvelle photo arrive
dans l'heure. Sans photo, c'est la première lettre du prénom.

### Toute l'interface dans une carte

![Programme en très gros texte, interface en gros texte, et interface en plusieurs cartes](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-gros-texte.jpg)

Carte **Réglages**, réglage « Menu à afficher » :

- **Réglages rapides** : gestion automatique ou manuelle, été, puissance maximale, avance, défauts ;
- **un menu fixe**, ou **Tous les menus** : le bouton **Changer de menu** passe de l'un à l'autre ;
- **Toute l'interface, très grande carte** : les 10 onglets de la page web en images, avec des boutons dessous pour changer
  d'onglet, avancer et modifier. Mets cette carte sur toute la largeur ;
- **Toute l'interface, gros texte** : pareil, écrit presque deux fois plus grand, sans rien enlever. La page est donc plus
  longue, et avance avec les boutons ;
- **Toute l'interface en plusieurs cartes** : pose les cartes n° 1, 2, 3… l'une sous l'autre, six au plus. La page s'y suit. La
  première a les boutons, et la dernière passe à la suite.

Les couleurs peuvent être sombres ou claires. Le plan s'y regarde mais ne s'y dessine pas ; le choix des appareils, l'export et
la connexion restent dans l'interface. **Toute personne qui voit ce tableau de bord peut utiliser ces boutons**, et un menu ou
un onglet changé l'est pour tout le monde.

### Commander depuis les cartes

![Les formulaires « Température ou mode » et « Prévoir une absence » ouverts dans les cartes](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-boutons.jpg)

Les dessins ne réagissent pas au toucher : utilise les boutons.

- **+ 0,5 °C** et **− 0,5 °C** changent la température de la pièce.
- **Température ou mode** : tape la température voulue, par exemple 20,5, et laisse « Garder le mode, changer la température ».
  Ou choisis un autre mode, ou l'arrêt forcé. Puis choisis la durée et touche **Envoyer**. Un changement tient jusqu'au prochain
  changement de mode, ou le temps choisi. L'arrêt forcé dure jusqu'à « Réactiver ».
- **Prévoir une absence** demande le départ et le retour.
- **Signaler un imprévu** et les réglages de l'eau chaude sont sur la carte du chauffe-eau : voir la partie 7.
- **Ouvrir l'interface** mène à l'interface, même depuis Gladys Plus, si tu as accès au réseau de la maison.

### Sur le téléphone

![Les mêmes pages sur un téléphone](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-telephone.jpg)

Les cartes se mettent les unes sous les autres et les pages passent en bas de l'écran. Mets en premier la carte que tu
regardes le plus.

## 7. Le chauffe-eau

Tu n'as rien à faire : en automatique, Thermopilote choisit quand et combien de temps.

- **Le premier jour**, il part 3 h avant la fin des heures creuses.
- **Après 7 jours de chauffes complètes**, le temps suit tes besoins : la plus longue chauffe de 7 jours, avec un peu de
  marge.
- **Ensuite**, il garde un an de jours. Dès que 7 jours ont eu autant de personnes que la veille, ce sont eux qui
  comptent, avec le froid dehors le plus proche.
- Le thermostat du ballon coupe quand l'eau est chaude. Une fois par semaine, le ballon chauffe jusqu'à cette coupure.
- S'il y a d'autres heures creuses dans la journée, le ballon complète l'eau utilisée.
- Une chauffe interrompue est rattrapée dans la plage suivante.

**Prochaine chauffe**, sur la carte, est l'heure où le ballon s'allumera vraiment.

### Ses réglages sur sa carte

![La carte du chauffe-eau, avec le formulaire Durée et puissance](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-eau.jpg)

Les boutons du chauffe-eau sont seulement sur **sa** carte : carte **Une pièce ou le chauffe-eau**, avec « Chauffe-eau » comme
pièce.

- **Signaler un imprévu** : voir plus bas.
- **Durée et puissance**, sur le type **Consommation** : « Automatique » ou « Manuel » pour le temps de chauffe de l'eau par jour
  et pour la puissance du chauffe-eau. Le temps peut aussi être « Sans limite ». Après avoir envoyé « Manuel », rouvre ce
  bouton : la valeur à taper est là.
- **Réglages** : le fonctionnement, les heures creuses et le moment où l'eau sert.

### Les cinq fonctionnements

- **Automatique** : selon la présence et les absences prévues. Juste avant un départ, il ne chauffe pas si une autre chauffe
  complète est prévue avant le retour, sauf s'il n'a pas chauffé depuis plus de 24 h.
- **Heures creuses, si quelqu'un est là**.
- **Heures creuses, même en absence**.
- **Marche forcée**.
- **Arrêt**.

### Un imprévu

Le bouton **Signaler un imprévu** de la carte propose :

- **Plus d'eau chaude** : chauffe tout de suite ;
- **Beaucoup d'eau utilisée** : recharge tout aux prochaines heures creuses ;
- **Du monde ce soir** : remplit le ballon avant 19 h, puis le recharge la nuit.

L'imprévu finit seul quand l'eau est chaude. Il s'annule avec le même bouton et ne change pas l'apprentissage.

### Plusieurs chauffe-eau

Onglet **Appareils**, « Ajouter un chauffe-eau », jusqu'à quatre. Chacun a son nom,
son contacteur, ses réglages et ses mesures. Ils chauffent ensemble si la
puissance maximale suffit pour eux et pour tous les chauffages ; sinon l'un après l'autre, le premier en
dernier, à la fin des heures creuses. Si elles sont trop courtes, un seul passe avant les chauffages, et
les autres prennent la puissance qui reste. Sur une carte, choisis « Chauffe-eau 2 », « 3 » ou « 4 ».

### Panneaux solaires

Quand tes panneaux produisent plus que la maison ne consomme, ce courant en trop peut chauffer l'eau ou une pièce au lieu de
partir sur le réseau. C'est toi qui choisis : **Réglages**, « Panneaux solaires », ou la Configuration dans Gladys.

| Choix                                    | Ce qui se passe                                                                        |
| ---------------------------------------- | -------------------------------------------------------------------------------------- |
| **À rien**                               | Au départ. Rien ne change.                                                             |
| **L'eau chaude**                         | Le ballon n'attend plus les heures creuses.                                            |
| **L'eau chaude, puis une pièce occupée** | Une fois l'eau chaude, ou s'il y a assez pour les deux, une pièce reçoit 1 °C de plus. |
| **Une pièce occupée seulement**          | Le ballon garde ses heures habituelles.                                                |

- **Il faut une mesure** de ce qui part sur le réseau, donnée par ton onduleur ou ton compteur dans Gladys. Elle est trouvée
  toute seule, et tu peux en choisir une autre. La production seule ne suffit pas.
- **Un appareil s'allume** quand le courant en trop couvre 80 % de sa puissance depuis 5 min. Il s'éteint quand le soleil en
  couvre moins de la moitié. Un petit nuage ne change rien : au moins 10 min entre deux changements.
- **Les heures creuses restent là** : si le soleil n'a pas suffi, l'eau chauffe comme d'habitude.
- Une pièce en mode fixe, ou réglée à la main, n'est pas concernée. Pendant une absence non plus.
- Les coûts affichés comptent ce courant au prix de ton contrat : ils sont donc un peu trop hauts.

Essayé en simulation seulement, pas encore avec de vrais panneaux.

## 8. Ton contrat et tes prix

Onglet **Réglages**, partie **Contrat d'électricité**. L'écran ne montre que les champs de ton contrat : prix unique,
heures creuses, week-end moins cher, heures super creuses, Tempo ou EJP.

- **Celui de Gladys** : si tu as créé ton contrat dans Gladys, page Suivi de l'énergie, Thermopilote suit ses prix,
  ses heures et ses jours spéciaux. Cela marche avec toute intégration qui fournit un contrat ou un calendrier à
  Gladys, comme EDF Zen Flex ou EDF Zen Week-End. Prix du marché : les huit heures les moins chères du jour comptent
  comme des heures creuses. Un contrat calculé par l'intégration elle-même ne peut pas être suivi : Thermopilote le
  signale et compte avec les heures creuses saisies.
- **Prix donnés par un appareil** : choisis **Appareil** sous « Prix », par exemple avec EDF Energy UK. Les heures
  creuses restent à saisir. Au Royaume-Uni, certains vieux compteurs Economy 7 gardent l'heure d'hiver : décale
  alors tes heures en été.
- **Prix** : facultatifs. Ils servent à choisir l'heure de relance la moins chère avant un retour. « Prévoir un
  changement de prix » garde les nouveaux prix et les applique seul à leur date.
- **Tempo et EJP** : en **Automatique**, la couleur du jour vient du calendrier de Gladys s'il existe, sinon d'internet
  (selectra.info, sans rien envoyer sur ta maison). En **Appareil**, choisis ceux d'une intégration déjà installée,
  comme Jour Tempo ou Calendrier Tempo EDF : un pour aujourd'hui, un pour demain. Si Thermopilote ne connaît pas le mot
  donné, il demande quel jour c'est.
- **Jours rouges et pointes EJP** : le chauffage baisse un peu, de 1 °C au départ. Si la couleur ne peut pas être lue,
  Thermopilote le signale et suit le reste du contrat.

## 9. Absences et retours

![Onglet Absences : case à cocher et dates](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/absence.png)

1. Ouvre l'onglet **Absences**, ou utilise la carte **Absence** du tableau de bord.
2. Coche **Une absence est prévue**.
3. Choisis le jour et l'heure du départ, puis du retour. La maison sera prête à l'heure du retour.

Une fois parti, **Changer le retour** sur la carte ne touche pas au départ. Pour un nouveau départ, annule l'absence et
prévois-en une autre.

### Éco ou Confort avant ton retour

Dans l'onglet **Absences**, choisis la température de la maison à l'heure du retour. En **Éco (automatique)**,
la relance est plus courte et le Confort commence quand quelqu'un rentre. En **Confort**, la maison est déjà chaude.
Ce choix sert aussi pour les retours habituels. Une pièce en mode fixe garde le sien.

### Pourquoi le chauffage repart si tôt ?

Ce n'est pas une erreur. Thermopilote compare toutes les heures de départ possibles et garde la moins chère qui
arrive à l'heure. Chauffer pendant les heures creuses et garder la chaleur coûte souvent moins cher que tout
chauffer juste avant ton retour, au prix fort. La carte et l'onglet Absences donnent la raison du moment : un prix plus bas, ou le temps qu'il faut pour réchauffer.

Pour une arrivée habituelle, le soir après le travail par exemple, le départ se fait juste à temps, 4 heures avant
au plus. Si une autre heure coûte au moins 5 % de moins et que la maison est chaude à l'arrivée, Thermopilote la
prend. Avec une avance choisie à la main, il garde la tienne. Il faut 28 jours d'observation pour connaître tes habitudes.

## 10. Pannes et imprévus

### Un capteur ne répond plus

Il est signalé, puis remplacé par une estimation, marquée « ≈ ». La pièce reste chauffée. Une pièce ouverte compte plus
qu'un escalier, une porte ou un mur ; une pièce au-dessus ou en dessous compte un peu. L'interface montre la part de
chacune et la confiance. Quand le capteur revient, sa vraie mesure reprend sa place.

Sans aucune mesure voisine, la pièce chauffe 15 min par heure, avec une alerte : assez contre le gel, sans jamais rester
allumée sans fin.

### Une fenêtre ou une porte reste ouverte

- **Fenêtre avec capteur** : choisis-le en touchant la fenêtre sur le plan. Le chauffage est coupé après 5 secondes au
  départ, et reprend après la fermeture, une fois passée sa durée minimale d'arrêt.
- **Fenêtre sans capteur** : une chute rapide de température, jusque sous la température demandée, met la pièce en pause.
  Elle doit aussi être plus froide que ses heures les plus fraîches des dernières 24 h : la fin d'une douche ou d'un
  appoint n'est donc pas prise pour une fenêtre. Une fenêtre entrouverte est rarement vue : pour être sûr, mets un
  capteur. Coche « Cette fenêtre ne s'ouvre jamais » pour l'éviter.
- **Porte** : un capteur d'ouverture est facultatif, à choisir en touchant la porte sur le plan. Ouverte plus de
  5 minutes vers une pièce moins chauffée, la pièce ne chauffe pas plus que sa voisine, et jamais sous son Éco. Tu peux
  choisir d'être seulement prévenu. Une porte vers dehors compte comme une fenêtre.

### Autre chose chauffe la pièce

Un chauffage d'appoint, un sèche-linge, un four ou le grand soleil : quand une pièce monte nettement alors que son
radiateur est éteint, Thermopilote n'apprend rien pendant ce temps, pour ne pas croire que la pièce chauffe plus vite.
Une pièce voisine moins chaude, derrière une porte ou en haut d'un escalier, n'apprend rien non plus. Si l'appoint
sert ainsi depuis deux semaines sans une seule chauffe ordinaire, ses chauffes comptent de nouveau. Un **rond violet à trois vagues** apparaît alors sur sa vignette, dans l'onglet Maison et
sur la carte Maison. Touche la pièce pour savoir depuis quand. L'onglet Apprentissage dit, pour chaque pièce, si
l'apprentissage est en pause, pourquoi, et la montée à partir de laquelle une autre chaleur est détectée : 1 °C en 1 h,
radiateur éteint depuis 30 min. Quand cette chaleur s'arrête, la pièce redescend vite : ce n'est pas pris pour une
fenêtre ouverte. Une douche met aussi l'apprentissage en pause, si le capteur donne l'humidité, et un capteur qui
revient après un long silence aussi, 1 à 3 h, le temps que sa température se stabilise.

Un appoint électrique compte dans la puissance de la maison, si Gladys connaît ton compteur.

### Un radiateur se met en défaut

Certains radiateurs ne chauffent plus tant qu'on n'a pas coupé puis remis le
courant. Coche la case de ce chauffage, onglet **Appareils** : allumé à 0 W depuis 30 min dans une pièce trop froide,
il est coupé 1 min puis rallumé, 3 fois au plus, avant une alerte. Il faut un contacteur et une mesure de puissance.
« Réarmer maintenant » le fait tout de suite. Un radiateur souvent en défaut doit être vérifié ou remplacé.

### Arrêter un appareil pour une maintenance

![Bouton Arrêt forcé dans l'onglet Énergie](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/arret-force.png)

Dans l'onglet **Énergie**, clique sur **Arrêter** (1) en face de l'appareil. Le même bouton est dans **Appareils**. **Ce n'est pas une sécurité
électrique : coupe toujours le disjoncteur avant d'intervenir.**

Le même arrêt existe sur les cartes : **Température ou mode** pour une pièce, **Réglages** pour le chauffe-eau. Il passe avant
tout, hors-gel et marche forcée compris, et dure jusqu'à « Réactiver », même après une mise à jour. Si l'appareil est
rallumé autrement, Thermopilote renvoie l'arrêt et te prévient. Des chauffages sur le même contacteur s'arrêtent ensemble.

### Couper tous les chauffages l'été

Coche **Été : couper tous les chauffages** dans les réglages, ou utilise la carte **Réglages**. Cela passe avant tout
le le reste, hors-gel compris. Le chauffe-eau continue. Une clim peut encore refroidir, jamais chauffer. Sans « Commander les appareils », coupe aussi les chauffages dans
Gladys.

### Recevoir les alertes sur ton téléphone

![Scène Gladys : déclencheur Alerte Thermopilote, action Envoyer un message](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/alerte.png)

1. Dans Gladys, crée une scène et ajoute le déclencheur **Alerte Thermopilote**. Laisse le filtre vide
   pour tout recevoir, ou choisis « Urgentes ».
2. Ajoute l'action **Envoyer un message**, choisis la personne, et mets la variable « Texte de l'alerte ».
   Le message passe par le moyen déjà réglé dans ta Gladys, comme Telegram.
3. Dans l'interface, onglet **Réglages**, partie **Alertes sur ton téléphone**, clique sur **Envoyer une alerte d'essai**.

Une panne est envoyée après 5 minutes, une seule fois. Si elle est urgente et toujours là, elle revient
toutes les 24 h. Urgent : arrêt ou marche refusés, contacteur collé ou introuvable, puissance dépassée,
pièce sans aucune température.

### Le badge de connexion

Dans l'onglet **Découverte** de l'intégration, ajoute l'appareil **Thermopilote**.
Il donne la puissance prévue et la puissance restante, et un badge :

- **Local** : Gladys a été lue il y a moins de 5 minutes.
- **Local, avec un point orange** : la lecture marche, mais quelque chose est à
  vérifier (capteur muet, contacteur introuvable, radiateur à 0 W).
- **Injoignable** : pas encore relié, clé d'accès refusée ou Gladys muette. La
  raison s'affiche au survol.

Il n'y a jamais « Cloud » : tout passe par ton réseau.

## 11. Sauvegarder, importer, réinstaller

Tout se passe dans **Réglages**, partie **Sauvegarde et aide**.

### Exporter

![Exporter : bouton Exporter mes réglages, puis Enregistrer le fichier](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/exporter.png)

Laisse tout coché pour garder une copie complète. Si « Historiques encore en lecture » est affiché, attends la fin : sinon
une partie des courbes manque dans le fichier.

1. Clique sur **Exporter mes réglages** et attends **Fichier prêt**.
2. Clique sur **Enregistrer le fichier**.

### Importer

![Importer : choisir le fichier, cocher Commander, bouton Importer](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/importer.png)

1. Choisis le fichier. Tu vois d'abord ce qui va changer.
2. Coche **Commander les appareils ici après l'import** si Thermopilote doit reprendre la main. Une seule installation doit
   commander.
3. Clique sur **Importer**.

Pendant l'import, l'onglet **Maison** dit « Import en cours ». Un pourcentage montre ensuite la lecture des historiques dans Gladys. Tu peux quitter la page, la lecture continue.

![Lecture des historiques de Gladys, avec son pourcentage](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/import-lecture.png)

- Ce que le fichier ne contient pas reste comme avant.
- « Annuler l'import » remet l'état d'avant, sauf les consommations et les courbes, qui restent.
- Un appareil que ta Gladys ne connaît pas est à choisir de nouveau.
- Un fichier d'une autre maison décoche « Commander les appareils », et ses consommations ne sont pas reprises.

### Réinstaller sans rien perdre

Une mise à jour garde tout : il n'y a rien à faire. Une **désinstallation** efface les données de Thermopilote. Si tu dois
réinstaller :

1. Exporte avec tout coché, attends **Fichier prêt**, puis enregistre le fichier.
2. Désinstalle Thermopilote. Les appareils gardent leur dernier état : vérifie qu'aucun radiateur ne reste allumé pour
   rien.
3. Réinstalle-le depuis la page Intégrations. Si la version est plus ancienne que la tienne, clique sur **Forcer la mise
   à jour** dans l'onglet **Supervision**.
4. Ouvre l'onglet **Configuration** : l'adresse de l'interface peut avoir changé.
5. Connecte-toi, puis importe ton fichier, en cochant « Commander les appareils ici après l'import ».
6. Attends que les historiques arrivent à 100 %.

Tes cartes restent sur le tableau de bord et remarchent toutes seules.

### Demander de l'aide

**Exporter pour un problème** ajoute les décisions du moment, les versions et jusqu'à un an de mesures. Sa préparation prend
une à quelques minutes. Les noms des personnes, des pièces et des appareils sont remplacés.

Aucun fichier ne contient le mot de passe, la clé d'accès, une adresse ou ta position. **Ne publie aucun de ces fichiers**,
même sur GitHub : les heures de présence montrent quand la maison est vide. Ouvre un ticket sans le fichier, et demande
comment l'envoyer en privé.

Les relevés de Thermopilote commencent à la version 0.1.46, un tous les quarts d'heure, gardés un an. Pour la période
d'avant, le fichier contient les mesures que Gladys a gardées.

### La copie dans Gladys

Une copie du plan, des appareils, des horaires et de ce qui est appris est gardée dans Gladys, donc dans ses
sauvegardes. Après une restauration sur une autre machine, il reste à te connecter. Le journal et les températures
changées pour quelques heures n'y sont pas.

## 12. Problèmes fréquents

- **Le bouton « Ouvrir l'interface » ne marche pas sans internet.** Il passe par une page de GitHub, car les cartes de Gladys
  n'acceptent que des liens `https`. Ouvre l'adresse locale, écrite dans l'onglet **Configuration**, et garde-la en favori.
- **L'interface ne s'ouvre pas.** Elle marche sur le réseau de la maison, pas à travers Gladys Plus. Reprends l'adresse de
  l'onglet **Configuration**.
- **L'adresse a changé.** Gladys choisit elle-même le port, parmi ceux qui sont libres. Il reste le même après une mise à
  jour ou un redémarrage, et peut changer après une désinstallation. Le bouton **Ouvrir l'interface** de la carte Maison
  donne toujours la bonne adresse.
- **Mon compte est refusé.** Il faut un compte administrateur de Gladys. Après 8 essais ratés, attends 5 minutes.
- **La page Configuration de Gladys montre d'anciennes valeurs, ou celles par défaut.** Quitte-la, puis rouvre-la depuis la
  liste des intégrations avant d'enregistrer. Ne l'actualise pas : Gladys 5.3.8 affiche alors des valeurs par défaut, et les
  enregistrer remplace tes réglages. Si cela arrive, l'interface propose de les remettre.
- **Le chauffage est parti alors que personne n'est là.** Regarde la raison dans le **Journal** : souvent une relance au
  prix bas avant un retour.
- **Les courbes sont vides.** Après une installation ou un import, la lecture des historiques prend du temps. Le
  pourcentage est dans **Réglages**, « Exporter ou importer les réglages ».

## 13. Tous les réglages

Les réglages généraux sont à deux endroits : l'onglet **Configuration** dans Gladys et l'onglet **Réglages** de l'interface.
Un changement d'un côté se retrouve de l'autre. Ceux d'une pièce ou d'un appareil sont seulement dans l'interface.

Dans l'interface, quelques réglages sont là où tu en as besoin : la nuit dans **Températures**, le chauffe-eau et les capteurs muets dans
**Appareils**, le départ dans **Personnes**, le retour dans **Absences**. L'**ordre des pièces** décide quand la puissance manque et que
tout le reste est égal : onglet **Réglages**.

**En haut**

- **Commander les appareils** : décoché au départ. Thermopilote observe seulement.
- **Gestion automatique** : décochée, tu choisis toi-même le mode de la maison.
- **Été : couper tous les chauffages**.

**Chauffage**

- **Saison** : Automatique, Hiver ou Été. Sert seulement avec une clim réversible.
- **Marche minimale** et **arrêt minimal** : 5 min. Ils évitent les allumages trop courts. Un plancher, un poêle ou une clim
  garde au moins le temps de son type.
- **Marche maximale** : 30 min avant de laisser son tour, quand la puissance manque.
- **Hystérésis** : 0,2 °C. Pour 17 °C demandés, le chauffage repart à 16,8 °C et s'arrête à 17,2 °C.
- **Avant un retour** : maison en Éco (automatique) ou en Confort.
- **Nuit** : `22:30-06:30` au départ. Plusieurs plages possibles.
- **Fenêtres** : délai avant de couper, 5 secondes. Sans capteur, baisse de température calculée pour chaque pièce ou
  choisie, et pause de 30 min au plus.
- **Porte intérieure restée ouverte** : chauffer moins, ou prévenir seulement.
- **Présence et capteurs** : un départ est cru après 10 min. Un capteur est muet après 12 h.

**Électricité et eau chaude**

- **Puissance maximale** : 6 000 W au départ, à mettre selon ton abonnement. **Marge de sécurité** : 200 W.
- **Puissance gardée pour le reste de la maison** : sert seulement sans compteur général. Automatique : 1 500 W, moins
  avec un petit abonnement.
- **Retard du compteur** : automatique. Un nouveau chauffage attend que la place soit sûre : 5 min au moins, ou 1 à 2 min
  si ton compteur envoie une vraie mesure toutes les quelques secondes. S'il ralentit, l'attente remonte toute seule.
  Il est lu toutes les 5 à 10 secondes : si un four fait dépasser la puissance, un chauffage est coupé dès que le
  compteur l'a envoyé. Entre deux mesures, le four reste invisible : garde une marge.
- **Contrat d'électricité** : voir la partie 8. Heures creuses, par exemple `22:00-06:00`.
- **Chauffer 1 °C de plus avant la fin des heures creuses** : coché au départ.
- **Chauffe-eau** : fonctionnement, temps par jour (automatique, choisi, ou sans limite), puissance mesurée ou donnée,
  arrêt quand la maison est vide depuis 24 h.
- **L'eau chaude sert plutôt** : le matin, le soir ou les deux. Avec plusieurs plages d'heures creuses, le ballon chauffe
  dans celle qui finit juste avant. « Matin et soir » partage le temps du jour. En automatique, ce sont les horaires « Se
  laver » choisis dans **Températures**, sinon la plus longue plage.
- **Panneaux solaires** : à quoi sert le courant en trop. Rien au départ, voir la partie 7.

**Affichage et alertes**

- **Style** : Maquette, Épuré, Néon ou Plan d'architecte, avec un aperçu. Étages superposés ou décalés.
- **Noms des pièces sur les cartes** : dit laquelle est « Chambre 1 », « Chambre 2 »…
- **Alertes sur ton téléphone** : envoyées ou non, avec un essai.

**Accès**

- **Connexion** : « Déconnecter tous les appareils ».

## 14. Bon à savoir

- Les habitudes demandent quelques semaines avant de servir.
- L'interface ne s'ouvre pas à travers Gladys Plus. Les cartes, si.
- L'interface est en français.
