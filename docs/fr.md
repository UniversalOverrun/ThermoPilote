# Thermopilote

> **En essai.** Thermopilote est récent : laisse-le observer plusieurs jours avant de le laisser commander, et
> signale tout problème dans les [tickets GitHub](https://github.com/UniversalOverrun/ThermoPilote/issues).

Ce mode d'emploi décrit la version 0.1.60. Sur chaque image, suis les numéros. La maison montrée est un exemple.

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

## 2. Avant de commencer

Il te faut :

- Gladys 5.3 ou plus récent, et un **compte administrateur** de Gladys ;
- des chauffages et un chauffe-eau que Gladys sait déjà allumer et éteindre : contacteurs, prises ou disjoncteurs ;
- si possible, un capteur de température par pièce, et des contacteurs qui mesurent la puissance.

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

![Onglet Plan : outils Pièce, Capteur et Chauffage, et panneau de réglages](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/plan.png)

1. Choisis **Pièce**, puis trace un rectangle. Pour une pièce d'une autre forme, choisis **Tracer**, puis touche chaque
   coin ; touche le premier point pour la fermer.
2. Choisis **Capteur**, puis touche l'endroit où il se trouve.
3. Fais pareil avec **Chauffage**, et avec les portes, fenêtres et escaliers.
4. Touche un élément du plan : ses réglages s'affichent ici.

Pour corriger une pièce, touche-la :

- les carrés orange l'agrandissent, à chaque coin ;
- **Changer la forme** : tire un coin ou un mur, ajoute un coin, ou tourne la pièce avec le rond bleu. Les murs se placent
  à angle droit ou à 45° ; « N'importe quel angle » les libère ;
- **Retracer cette pièce** refait son contour. Elle garde ses appareils, ses réglages et ce qu'elle a appris, alors que la
  supprimer les ferait perdre ;
- **Verrouiller**, à côté de son nom, évite de la déplacer ou de la redimensionner par accident.

Coche « Bouche de VMC » pour les pièces qui en ont une : la température estimée sera plus juste. « Annuler » revient en
arrière.

### Choisir les appareils

![Onglet Appareils : capteur et contacteur de chaque pièce](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/appareils.png)

1. Ouvre l'onglet **Appareils**.
2. Choisis le capteur de température de chaque pièce. Tape quelques lettres pour chercher.
3. Choisis le contacteur de chaque chauffage. Sa mesure de puissance est trouvée toute seule.

Un appareil sans mesure de puissance marche aussi : donne sa puissance dans l'onglet **Énergie**. Pour un autre
chauffe-eau, clique sur **Ajouter un chauffe-eau**, jusqu'à quatre.

### Dire qui est là

![Onglet Personnes : présence, habitudes et avance](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/personnes.png)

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

C'est la même image que sur la carte **Maison** du tableau de bord. Touche une pièce ou son nom : tu vois sa température, son mode, la raison et sa consommation. « Cible » est la température
demandée. Une flamme pleine veut dire que le radiateur chauffe vraiment, une flamme grise qu'il est éteint. Une pastille s'ajoute par
état : **bleue**, fenêtre ouverte ; **violette**, chauffée par autre chose ; **rouge**, chauffage à vérifier ; **grise**,
arrêt forcé ; **orange foncé**, capteur muet (?) ou pile faible ; **flèche orange**, préchauffe avant une arrivée. Les mêmes
symboles sont sur la carte de la pièce.

Tu peux changer la température **jusqu'au prochain changement de mode**, **pendant** quelques heures, ou pour de bon avec
**Définitif**. Sur les cartes du tableau de bord, un changement a toujours une fin : « Définitif » n'est que dans cette
page. Une fenêtre ouverte ou le départ de tout le monde passe avant.

### Plan et Appareils

Ils servent à la mise en route, et à chaque changement dans la maison : voir plus haut.

### Énergie

![Onglet Énergie : puissance en ce moment et part de chaque pièce](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/energie.png)

En haut, ce que la maison consomme en ce moment, face à ta limite, avec une couleur par appareil. « Réservé en plus » :
la puissance gardée pour un chauffage qui démarre, ou qui fait une courte pause. Puis un graphique au choix pour toute la maison, et un autre pour chaque
pièce : watts en direct, cadran de 24 h, heures creuses et pleines, anneaux, 14 jours, températures, bilan du mois. Le coût s'affiche si
tes prix sont saisis.

Plus bas, les réglages de chaque appareil : puissance mesurée ou donnée, priorité, arrêt forcé, radiateur à réarmer.

La consommation est calculée avec la puissance mesurée par chaque contacteur. L'historique gardé par Gladys est relu une
fois, sur 30 jours au plus.

**Bilan** (« 30 derniers jours », « Ce mois-ci » et « Mois dernier ») : les kWh et le coût de chaque pièce, du chauffe-eau et du reste de
la maison, face aux 30 jours ou au mois d'avant, ramenés au même nombre de jours. Pour les chauffages, le froid dehors est pris en compte :
il faut la météo dans Gladys. Un tiret remplace la comparaison quand elle tromperait : moins de 3 jours mesurés, moins
de 7 jours avant, météo inconnue, ou temps trop doux. Les totaux par mois sont gardés dix ans, et suivent dans un export.

### Personnes

Qui est là, tes habitudes de présence et l'avance de chauffe. Les habitudes s'apprennent en quatre semaines, ou se
remplacent par des horaires fixes. La grille est une semaine type : chaque case fait la moyenne de toutes les semaines, et les récentes comptent plus. Au-dessus, choisis tout le monde ou une seule personne. Touche une case pour lire son détail.

### Programme

![Onglet Programme : la journée de chaque pièce, minuit à minuit](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/programme.png)

L'image montre la journée de chaque pièce et du chauffe-eau : une couleur par mode, avec la température. Le trait blanc est
l'heure qu'il est. Avant lui, ce qui s'est passé ; après lui, ce qui est **prévu** avec tes horaires, tes habitudes et tes
absences. Les rayures sont la préchauffe. « Demain » montre le jour suivant. Un imprévu, une fenêtre ouverte ou un changement
à la main modifie la suite. Un vide dans le passé veut dire que Thermopilote était arrêté.

En dessous, dis à quoi sert chaque pièce : dormir, se laver, cuisiner, travailler…

- Les **horaires** sont estimés. « Horaires choisis » part de ces heures, que tu peux changer, avec jusqu'à 6 plages. Chaque
  plage a son mode : Confort, Éco ou Nuit. Si deux plages se recouvrent, le Confort passe devant, puis la plus chaude.
- Une activité peut avoir **sa propre température**. Vide, celle du mode s'applique.
- **Mode fixe** : la pièce reste en Confort, Nuit, Éco ou Hors-gel tant que quelqu'un est là. Sinon elle passe en
  Absence.

### Températures

Un tableau : une ligne par pièce, une colonne par mode. En dessous, la **vitesse de chauffe**, mesurée toute seule quand
la pièce a un capteur, ou choisie à la main. Sans mesure, 1 °C par heure.

### Apprentissage

![Onglet Apprentissage : ce que chaque pièce a appris](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/apprentissage.png)

L'onglet **Apprentissage** montre, pièce par pièce, ce que les capteurs ont appris. Ces habitudes servent à estimer la
température quand un capteur tombe en panne. L'apprentissage est complet après 7 jours de mesures.

On y voit aussi la vitesse de chauffe, la puissance, la baisse rapide qui fait croire à une fenêtre ouverte, puis les
chauffe-eau, les habitudes de présence et le retard du compteur. Chaque valeur dit si elle est apprise, par défaut ou
choisie à la main. Les réglages restent à leur place habituelle.

**Refroidissement** : mesuré chauffage éteint et fenêtre fermée. Il faut 2 h en tout, en plusieurs fois. Les 30 premières
minutes de chaque arrêt ne comptent pas, car l'air se refroidit alors plus vite que les murs, et un arrêt de moins d'une heure
ne dit rien. Une pièce ouverte sur une autre attend que les deux soient éteintes en même temps.

Chaque chauffe de 20 minutes ou plus est gardée un an, avec ce qui l'influence : froid dehors, soleil, vent, humidité,
puissance, pièces proches, personnes, heure et saison. Le vent, l'humidité et le soleil viennent de la météo de Gladys,
si elle les donne. Après 20 chauffes sur 10 jours, Thermopilote essaie ces informations et ne garde que celles qui
prévoient mieux l'heure où la pièce sera chaude. Sinon, il continue avec la moyenne des dernières chauffes.

### Absences

Voir la partie « Absences et retours ».

### Journal

![Onglet Journal : points à vérifier et décisions](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/journal.png)

En haut, **À vérifier** : ce qui demande ton attention, pièce par pièce. En dessous, chaque décision avec sa raison. Une
semaine est gardée, un mois pour les défauts.

### Réglages

![Onglet Réglages : les parties à ouvrir](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/reglages.png)

Appuie sur une partie pour l'ouvrir. Chaque réglage est expliqué à la fin de ce mode d'emploi.

## 6. Les tableaux de bord

Les images de cette partie viennent d'un vrai tableau de bord Gladys, rempli avec une maison d'exemple.

![Un tableau de bord Gladys avec les cinq cartes Thermopilote](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-maison.jpg)

Thermopilote ajoute cinq cartes à Gladys :

- **Maison** : le dessin de ta maison, la température de chaque pièce et la température demandée (« Cible »), heures
  creuses ou pleines, et le mode. Les boutons de mode apparaissent en gestion manuelle. Dans les réglages de la carte,
  « Programme du jour » montre à la place la journée de chaque pièce et les prochains changements. « Très gros texte »
  garde toutes les lignes, pour un téléphone.
- **Énergie et chauffe-eau** : puissance en ce moment, puissance encore disponible, et l'état de chaque
  pièce ou un graphique. Le bilan s'ouvre sur les 30 derniers jours : ses boutons remontent les mois un par un, et
  « Choisir la période » montre un mois, une année, ou compare les années.
- **Absence** : départ, retour, heure de relance et choix du hors-gel. Dans les réglages de la carte, « Personnes présentes »
  montre à la place qui est à la maison et depuis quand : un **portrait** par personne, ou la **journée de chacun**, de
  minuit à minuit, avec en rayures les heures prévues. Une partie vide veut dire « pas encore connu ».
  La photo est celle du compte Gladys, retrouvée par le compte ou le même prénom ; sans photo, c'est la première lettre.
- **Une pièce ou le chauffe-eau** : tu choisis laquelle dans les réglages de la carte.
- **Réglages** : réglages rapides (gestion automatique ou manuelle, été, puissance maximale, avance, défauts), ou les menus
  de la page Réglages. Dans les réglages de la carte, choisis un menu fixe, ou « Tous les menus » : le bouton **Changer de
  menu** passe de l'un à l'autre, pour tout le monde. Une personne qui voit ce tableau de bord peut changer ces réglages.
  Le plan, le choix des appareils, l'export et la connexion restent dans l'interface.
  « Toute l'interface » montre les 11 onglets de la page web en images, avec des boutons dessous pour changer d'onglet,
  avancer et modifier. Mets cette carte sur toute la largeur. Sur un
  téléphone, choisis « gros texte », ou « en plusieurs cartes » : pose les cartes n° 1, 2, 3… l'une sous l'autre, six au plus. La
  page s'y suit, la première a les boutons et la dernière passe à la suite. Le plan s'y regarde mais ne s'y dessine pas. Toute personne qui
  voit le tableau de bord peut utiliser ces boutons.

« ≈ » devant une valeur veut dire qu'elle est estimée, par exemple dans une pièce sans capteur.

### Ajouter une carte

![Le panneau « Nouveau widget » de Gladys, avec les cartes Thermopilote en bas](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-ajouter.jpg)

1. Ouvre le tableau de bord, touche le crayon en haut à droite, puis un **+** à l'endroit voulu.
2. Dans le panneau, descends jusqu'à **Widgets d'intégrations** et choisis une carte Thermopilote.
3. Règle la carte si elle a des réglages, puis touche **Sauvegarder**.

Pour créer une nouvelle page, utilise le **+** à côté du nom de tes tableaux de bord. Pour modifier une carte déjà
posée, touche sa roue dentée.

![Les réglages de la carte d'une pièce](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-carte.jpg)

Tu peux poser la même carte plusieurs fois, avec des réglages différents.

### Exemple : une page par pièce

![La page d'une chambre : thermostat, cadran 24 h et barres sur 14 jours](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-piece.jpg)

Cette page contient trois fois la carte **Une pièce ou le chauffe-eau**, réglée sur la même chambre :

1. type **État du chauffage** : un thermostat avec la température demandée, la température mesurée, l'humidité et le
   mode. La pile et le signal du capteur sont en haut à gauche, en rouge s'ils sont faibles. « muet 3 j » signale un
   capteur qui ne répond plus ;
2. type **Consommation**, graphique **Cadran 24 h** : à quelles heures la pièce a chauffé. Les boutons
   remontent les jours un par un, sur 30 jours, ou montrent les 7 ou 30 derniers jours ;
3. type **Consommation**, graphique **Barres sur 14 jours**.

Il y a aussi **Au fil du temps**, **Anneau heures creuses et pleines** et **Trois anneaux du jour**. Le coût s'affiche si
tes prix sont saisis.

Pour choisir la pièce, deux façons au choix dans la roue dentée de la carte :

- **Pièce à afficher** : la liste de tes vraies pièces. À faire une fois avant : dans Gladys, ouvre Thermopilote, page **Découverte**, et ajoute chaque pièce. Elle devient un petit appareil sans mesure, à son nom ;
- **Ou écris son nom** : rien à préparer, et les petites fautes sont acceptées.

Les cartes posées avant la version 0.1.61 continuent de marcher sans rien changer.

### Exemple : une page de consommation

![Trois graphiques de toute la maison : total, parts sur 7 jours et températures](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-consommation.jpg)

Ici, c'est la carte **Énergie et chauffe-eau**, posée trois fois avec un graphique différent :

- **Total de la maison** : tout ce que voit le compteur général, en heures creuses et pleines, avec le coût ;
- **Part de chaque pièce**, sur 7 jours ;
- **Températures des pièces**, sur 24 h.

Les autres choix : la liste des pièces, **En direct** (les watts de chacun en ce moment), le cadran 24 h, les anneaux et
les barres sur 14 jours, et le bilan du mois face au mois d'avant. Au-delà de huit pièces, les dernières sont réunies.

### Choisir comment nommer les pièces sur le dessin

![La carte Maison avec des numéros, avec les températures seules et avec des bulles](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-dessin.jpg)

Dans les réglages de la carte **Maison**, tu as quatre choix : les noms sur les côtés (première image de cette partie),
des numéros repris dans la liste, les températures seules, ou des bulles sur la maison.

### Commander depuis les cartes

![Les formulaires « Température ou mode » et « Prévoir une absence » ouverts dans les cartes](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-boutons.jpg)

Les dessins ne réagissent pas au toucher : utilise les boutons.

- **+ 0,5 °C** et **− 0,5 °C** changent la température de la pièce.
- **Température ou mode** : tape la température voulue, ou choisis un mode ou l'arrêt forcé, avec sa durée. Un changement tient jusqu'au prochain changement de
  mode, ou le temps que tu choisis. L'arrêt forcé dure jusqu'à « Réactiver ».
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

Sur sa carte, **Durée et puissance** propose « Automatique » ou « Manuel » pour le temps de chauffe de l'eau par jour et pour la
puissance du chauffe-eau. Après avoir enregistré « Manuel », rouvre ce bouton : la valeur à saisir est là.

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

Dans **Absences** ou **Réglages**, choisis la température de la maison à l'heure du retour. En **Éco (automatique)**,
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
courant. Coche la case de ce chauffage, onglet **Énergie** : allumé à 0 W depuis 30 min dans une pièce trop froide,
il est coupé 1 min puis rallumé, 3 fois au plus, avant une alerte. Il faut un contacteur qui mesure la puissance.
« Réarmer maintenant » le fait tout de suite. Un radiateur souvent en défaut doit être vérifié ou remplacé.

### Arrêter un appareil pour une maintenance

![Bouton Arrêt forcé dans l'onglet Énergie](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/arret-force.png)

Dans l'onglet **Énergie**, clique sur **Arrêt forcé (maintenance)** (1) sous l'appareil. **Ce n'est pas une sécurité
électrique : coupe toujours le disjoncteur avant d'intervenir.**

Le même arrêt existe sur les cartes : **Température ou mode** pour une pièce, **Réglages** pour le chauffe-eau. Il passe avant
tout, hors-gel et marche forcée compris, et dure jusqu'à « Réactiver », même après une mise à jour. Si l'appareil est
rallumé autrement, Thermopilote renvoie l'arrêt et te prévient. Des chauffages sur le même contacteur s'arrêtent ensemble.

### Couper tous les chauffages l'été

Coche **Été : couper tous les chauffages** dans les réglages, ou utilise la carte **Réglages**. Cela passe avant tout
le reste, hors-gel compris. Le chauffe-eau continue. Sans « Commander les appareils », coupe aussi les chauffages dans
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

**En haut**

- **Commander les appareils** : décoché au départ. Thermopilote observe seulement.
- **Gestion automatique** : décochée, tu choisis toi-même le mode de la maison.
- **Été : couper tous les chauffages**.

**Chauffage**

- **Marche minimale** et **arrêt minimal** : 5 min. Ils évitent les allumages trop courts.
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
  laver » choisis dans **Programme**, sinon la plus longue plage.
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
- Thermopilote allume et éteint. Il ne règle ni le fil pilote, ni la température d'un thermostat connecté.
- L'interface est en français.
