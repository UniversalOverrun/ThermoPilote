# Thermopilote

![Thermopilote : une maison en 3D avec la température de chaque pièce](docs/images/cover.png)

**Tes chauffages et ton chauffe-eau se partagent la puissance de la maison, sans la dépasser.**
Thermopilote est une intégration [Gladys Assistant](https://gladysassistant.com). Elle chauffe chaque
pièce au bon moment, selon qui est là, les heures creuses et les habitudes, et dit toujours pourquoi.

_English: Thermopilote shares the power of your home between electric heaters and the water heater,
based on presence, off-peak hours and habits. See [docs/en.md](docs/en.md). The interface is in French._

> **Elle observe d'abord.** Au départ, Thermopilote lit Gladys et montre ce qu'elle ferait. Elle
> n'allume et n'éteint les appareils que si tu coches « Commander les appareils ».

## Pour qui ?

Pour une maison avec des radiateurs électriques et un chauffe-eau, chacun sur un contacteur, une prise
ou un disjoncteur que Gladys sait déjà allumer et éteindre. Si tout s'allume en même temps, le
compteur saute. Thermopilote fait passer chacun à son tour.

## Ce qu'elle fait

### Puissance

- Ne prévoit jamais plus que la puissance maximale choisie, marge de sécurité comprise.
- Fait passer le chauffe-eau en premier, puis les pièces selon leur besoin et leur priorité.
- Compte aussi le reste de la maison, si Gladys connaît ton compteur.
- Apprend la puissance de chaque radiateur, ou garde celle que tu donnes.
- Évite les allumages trop courts : durée minimale de marche et d'arrêt, durée maximale avant de
  laisser son tour.

### Chauffage pièce par pièce

- Cinq modes : Confort, Nuit, Éco, Absence et Hors-gel, avec une température par pièce et par mode.
- Suit les activités de chaque pièce : dormir, se laver, travailler, cuisiner… Les horaires sont
  estimés, ou choisis par toi.
- Une pièce peut rester toujours dans le même mode tant que quelqu'un est là.
- Apprend la vitesse de chauffe et démarre en avance pour être prête à l'heure.
- Change une température pour de bon, pour quelques heures ou jusqu'au prochain changement.
- « Été » coupe tous les chauffages d'un coup. Le chauffe-eau continue.
- « Arrêt forcé » bloque un chauffage ou un chauffe-eau pendant une maintenance. Le disjoncteur reste
  obligatoire avant toute intervention.
- Jusqu'à quatre chauffe-eau, chacun avec ses réglages.

### Chauffe-eau

- Chauffe à la fin des heures creuses, pour une eau chaude au bon moment.
- Limite le temps de chauffe par jour. En automatique, ce temps suit les dernières chauffes et le
  froid dehors. Une fois par semaine, le ballon chauffe complètement.
- Choisit la plage d'heures creuses selon l'eau utilisée le matin, le soir ou les deux.
- Cinq fonctionnements : automatique, heures creuses si quelqu'un est là, heures creuses même absent,
  marche forcée et arrêt.

### Présence et absences

- Suit plusieurs personnes, avec la présence de Gladys ou des horaires.
- Apprend les heures de retour après quelques semaines.
- Une absence se saisit avec ses dates et ses heures. La maison est chaude au retour.

### Maison dessinée

- Tu dessines tes étages, pièces, portes, fenêtres, escaliers, capteurs et radiateurs.
- La maison s'affiche en 3D avec la température de chaque pièce, sur la page web et sur le tableau de
  bord, dans quatre styles.
- Une pièce sans capteur a une température estimée d'après les pièces voisines, marquée « ≈ ».

### Capteur en panne ? La pièce reste chauffée

- Pile vide ou capteur muet : Thermopilote le signale et prend le relais avec le capteur d'une pièce
  voisine.
- Tant que le capteur marche, elle apprend l'écart habituel entre les deux pièces. Elle tient compte
  aussi des portes, des ouvertures, des escaliers et du chauffage récent.
- La température estimée est marquée « ≈ », avec la pièce qui a servi et un indice de confiance. Le
  chauffage de la pièce continue de fonctionner avec elle.
- Quand le capteur revient, sa vraie mesure reprend sa place toute seule.
- **La limite :** une estimation est moins précise qu'un capteur. Si aucune pièce voisine n'a de mesure
  valide, la pièce chauffe 15 minutes par heure, avec une alerte.

### Autres pannes et imprévus

- Signale un radiateur à 0 W, un contacteur qui ne répond pas ou reste collé.
- Met une pièce en pause quand sa fenêtre est ouverte, avec un capteur ou sur une chute rapide de
  température.
- Renvoie un ordre resté sans effet et ne compte la place comme libre qu'une fois l'arrêt confirmé.
- Prévient sur ton téléphone, avec une scène Gladys et le déclencheur « Alerte Thermopilote ».
- Garde un journal de ses décisions, avec leur raison.

## En images

| La maison                                                | Le plan                                                |
| -------------------------------------------------------- | ------------------------------------------------------ |
| ![Page web : la maison en 3D](docs/images/interface.png) | ![Page web : le plan à dessiner](docs/images/plan.png) |

Consommation du chauffe-eau, en heures creuses et pleines :

![Cadran de 24 heures et barres sur 14 jours](docs/images/graphiques.png)

Quatre styles au choix :

![Maquette, Épuré, Néon et Plan d'architecte](docs/images/styles.png)

_Images d'une maison d'essai._

## Sur le tableau de bord

Cinq cartes, avec leurs boutons : **Maison**, **Énergie et chauffe-eau**, **Absence**, **Une pièce ou
le chauffe-eau** et **Réglages rapides**. La carte Énergie
peut montrer toute la maison, avec une couleur par pièce. La carte d'une pièce propose une courbe, un cadran de 24 h, un
anneau, trois anneaux ou des barres. Elle peut aussi montrer l'état du chauffage : allumé ou éteint, température,
consigne, fenêtre, et les moments où il a chauffé depuis 24 h.

## Installer

Il faut Gladys 5.3 ou plus récent.

1. Dans Gladys, page Intégrations, cherche « Thermopilote » et installe-le.
2. Ouvre l'interface depuis le réseau de la maison. Son adresse est dans l'onglet Configuration.
3. Connecte-toi avec ton compte administrateur Gladys, dessine ta maison et choisis l'appareil de chaque radiateur et de chaque capteur.
4. Laisse-la observer quelques jours.
5. Désactive tes anciennes scènes de chauffage, puis coche « Commander les appareils ».

Le mode d’emploi en images, avec des flèches, est dans [docs/fr.md](docs/fr.md) ([English](docs/en.md)).

> **Thermopilote est en essai.** Il commande de vrais chauffages depuis le 31 décembre 2026, dans une seule maison.
> Laisse-le observer plusieurs jours avant de le laisser commander, et signale tout problème dans les
> [tickets GitHub](https://github.com/UniversalOverrun/ThermoPilote/issues).

## À savoir avant de commencer

- **Si Thermopilote ou Gladys s'arrête, chaque appareil garde son dernier état.** Un radiateur allumé
  reste allumé. Garde le thermostat de chaque radiateur réglé à une température raisonnable.
- Elle ne remplace pas la protection de ton tableau électrique. Un four allumé entre deux mesures du
  compteur reste invisible jusqu'à la suivante : garde une marge.
- Elle allume et éteint. Elle ne règle ni le fil pilote, ni la température d'un thermostat connecté.
- L'interface marche sur le réseau de la maison, pas à travers Gladys Plus. Les cartes, si.
- L'interface est en français.
- Le plan, les appareils et les horaires sont copiés dans la sauvegarde de Gladys. Après une restauration sur
  une autre machine, il faut relier Gladys de nouveau.

## Accès à Gladys

Une intégration externe ne voit pas les appareils des autres intégrations.
On se connecte à l'interface avec un compte administrateur de Gladys. Le mot de passe est vérifié par Gladys et n'est
gardé nulle part. La première connexion crée une clé d'accès. Elle reste dans le dossier de données de Thermopilote et n'est
jamais envoyée au navigateur. Pour qu'elle soit au nom d'un autre compte, non administrateur : onglet Appareils,
« Couper l'accès », puis « Relier Gladys ».

L'interface est en `http` sur le réseau de la maison, comme Gladys par son adresse locale : n'ouvre jamais ce port sur
internet.

Gladys ne propose pas de clé en lecture seule. La seule commande que le code sait
envoyer est d'allumer ou d'éteindre un contacteur choisi dans l'interface, et des
tests vérifient que rien ne part tant que « Commander les appareils » est décoché.

## Développement

```bash
npm ci
npm test
npm run lint
npm run format:check
```

Le dossier `src/` contient un fichier par sujet. `src/decision.js` ne fait que
calculer : mêmes entrées, même décision.

## Licence

[Apache 2.0](LICENSE)
