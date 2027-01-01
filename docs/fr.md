# Thermopilote

> **En essai.** Thermopilote est récent : laisse-le observer plusieurs jours avant de le laisser commander, et
> signale tout problème dans les [tickets GitHub](https://github.com/UniversalOverrun/ThermoPilote/issues).

Thermopilote répartit la puissance entre tes chauffages et ton chauffe-eau. **Au départ, il observe
et explique, sans rien allumer ni éteindre.** Il ne commande que si tu coches « Commander les
appareils ».

- **Puissance** : le chauffe-eau passe en premier, puis chaque pièce à son tour, sous la limite choisie.
- **Pièces** : Confort, Nuit, Éco, Absence ou Hors-gel, selon les personnes et les activités. La chauffe
  démarre en avance pour être prête à l'heure.
- **Chauffe-eau** : à la fin des heures creuses, avec un temps par jour automatique ou choisi.
- **Absences** : dates et heures de départ et de retour, maison chaude au retour.
- **Maison en 3D** : tu la dessines, et chaque pièce montre sa température.
- **Capteur en panne** : signalé, puis remplacé par une estimation (« ≈ ») d'après les pièces voisines. La
  pièce reste chauffée. Sans aucune mesure voisine, elle chauffe 15 min par heure, avec une alerte.
- **Alertes** : radiateur à 0 W, contacteur collé, fenêtre ouverte.

## Mise en route

Sur chaque image, suis les numéros. La maison montrée est un exemple.

### 1. Ouvrir l'interface

![Page Gladys : onglet Configuration, adresse de l'interface](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/ouvrir.png)

1. Ouvre l'onglet **Configuration** de l'intégration.
2. L'adresse de l'interface est écrite en haut de cette page, dès l'installation. Ouvre-la depuis le réseau de la maison.

Si l'adresse complète n'y est pas, tape l'adresse IP de ta Gladys suivie du numéro indiqué. Tu la trouves dans Gladys :
**Paramètres**, **Système**, « IP Hôte ».

### 2. Se connecter avec ton compte Gladys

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

### 3. Dessiner la maison

![Onglet Plan : outils Pièce, Capteur et Chauffage, et panneau de réglages](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/plan.png)

1. Choisis **Pièce**, puis trace un rectangle. Pour une pièce en L, dessine-la en grand, puis pose la petite pièce
   sur son coin.
2. Choisis **Capteur**, puis touche l'endroit où il se trouve.
3. Fais pareil avec **Chauffage**, et avec les portes, fenêtres et escaliers.
4. Touche un élément du plan : ses réglages s'affichent ici.

### 4. Choisir les appareils

![Onglet Appareils : capteur et contacteur de chaque pièce](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/appareils.png)

1. Ouvre l'onglet **Appareils**.
2. Choisis le capteur de température de chaque pièce. Tape quelques lettres pour chercher.
3. Choisis le contacteur de chaque chauffage. Sa mesure de puissance est trouvée toute seule.

### 5. Ajouter les cartes au tableau de bord

![Trois cartes : Maison, une pièce, chauffe-eau, avec leurs boutons](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/cartes.png)

Ajoute les cartes Thermopilote à ton tableau de bord, comme les autres cartes de Gladys.

1. **Ouvrir l'interface** mène à l'interface, même depuis Gladys Plus, si tu as accès au réseau de la maison.
2. **+ 0,5 °C** et **− 0,5 °C** changent la température de la pièce.
3. **Changer de mode** choisit un mode et sa durée, ou l'arrêt forcé.
4. **Signaler un imprévu**, sur le chauffe-eau : « Plus d'eau chaude » chauffe tout de suite. « Beaucoup d'eau utilisée »
   recharge tout aux prochaines heures creuses. « Du monde ce soir » remplit le ballon avant 19 h, puis le recharge la
   nuit. L'imprévu finit seul quand l'eau est chaude, s'annule avec le même bouton, et ne change pas l'apprentissage.

## Passer à la commande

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
- Si Thermopilote ou Gladys s'arrête, ou si tu décoches, chaque appareil reste dans son dernier état.
  Garde donc le thermostat de chaque radiateur réglé à une température raisonnable.

## Les réglages

- **Retard du compteur** : une mesure peut arriver plusieurs minutes après l'allumage. Un
  nouveau chauffage attend que la place soit sûre. Un four allumé entre deux mesures reste
  invisible jusqu'à la suivante : garde une marge.
- **Fenêtre ouverte** : choisis le capteur en touchant la fenêtre sur le plan. Le chauffage est coupé après
  le délai choisi, 5 secondes au départ, et reprend après la fermeture, une fois passée sa durée minimale d'arrêt. Sans capteur,
  une chute rapide de température met la pièce en pause. Le seuil est calculé pour chaque pièce, ou choisi à la main. Coche « Cette fenêtre ne s'ouvre jamais » pour
  l'éviter.
- **Porte ouverte** : un capteur d'ouverture est facultatif, à choisir en touchant la porte sur le plan. Ouverte plus de
  5 minutes vers une pièce moins chauffée, la pièce ne chauffe pas plus que sa voisine, et jamais sous son Éco. Tu peux
  aussi choisir d'être seulement prévenu. Une porte vers dehors compte comme une fenêtre.
- **Radiateur qui se met en défaut** : certains radiateurs ne chauffent plus tant qu'on n'a pas coupé puis remis le
  courant. Coche la case de ce chauffage, onglet **Énergie** : allumé à 0 W depuis 30 min dans une pièce trop froide,
  il est coupé 1 min puis rallumé, 3 fois au plus, avant une alerte. Il faut un contacteur qui mesure la puissance.
  « Réarmer maintenant » le fait tout de suite. Un radiateur souvent en défaut doit être vérifié ou remplacé.
- **Puissance maximale** : la limite à ne jamais dépasser, marge comprise.
- **Contrat d'électricité** : heures creuses, prix unique, week-end moins cher (avec un jour choisi et des heures
  creuses si ton contrat en a), heures super creuses, Tempo ou EJP. L'écran ne montre que les champs de ton
  contrat.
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
  - **Tempo et EJP** : en **Automatique**, la couleur du jour est lue sur internet (selectra.info, sans rien envoyer sur ta maison). Si Gladys tient déjà ce calendrier, il est lu d'abord. En **Appareil**, choisis ceux d'une intégration déjà installée, comme Jour Tempo ou Calendrier Tempo EDF : un pour aujourd'hui, un pour demain. Si Thermopilote ne connaît pas le mot donné, il demande quel jour c'est. Les
    jours rouges et les pointes EJP, le chauffage baisse un peu, de 1 °C au départ. Si la lecture échoue,
    Thermopilote le signale et suit le reste du contrat.
- **Heures creuses** : par exemple `22:00-06:00`.
- **L'eau chaude sert plutôt** le matin, le soir ou les deux : avec plusieurs plages d'heures creuses,
  le ballon chauffe dans celle qui finit juste avant. « Matin et soir » partage le temps du jour. En
  automatique, ce sont les horaires « Se laver » choisis dans **Activités**, sinon la plus longue plage.
- **Temps de chauffe de l'eau** : en automatique, la chauffe part 3 h avant la fin des heures creuses pour commencer.
  Après 7 jours de chauffes complètes, elle suit tes besoins : la plus longue chauffe de 7 jours, avec un peu de marge.
  Les jours sont gardés un an. Dès que 7 jours ont eu autant de personnes que la veille, ce sont eux qui comptent,
  avec le froid dehors le plus proche. Le thermostat du ballon coupe quand l'eau est chaude.
  S'il y a d'autres heures creuses dans la journée, le ballon complète l'eau utilisée. Choisi à la main, c'est un
  maximum par jour, à la fin des heures creuses. Une chauffe interrompue est rattrapée dans la plage suivante. Une
  fois par semaine, le ballon chauffe jusqu'à la coupure de son thermostat.
- **Chauffe-eau** : automatique (l'intégration décide selon la présence et les
  absences prévues), heures creuses si présence, heures creuses même absent,
  marche forcée ou arrêt. En automatique, juste avant un départ prévu, il ne chauffe pas si une autre
  chauffe complète est prévue avant le retour, sauf s'il n'a pas chauffé depuis plus de 24 h.
- **Vitesse de chauffe** (onglet Températures) : mesurée toute seule quand la pièce a un capteur, ou
  choisie à la main. Sans mesure, 1 °C par heure. Elle sert avant une arrivée et un retour d'absence.
- **Roulement** : durée minimale de marche et d'arrêt, durée maximale avant de
  laisser son tour.

## Les cartes

- **Maison** : heures creuses ou pleines, mode et températures. Dans les réglages de la carte, choisis comment
  nommer les pièces sur le dessin : sur les côtés, avec des numéros, températures seules, ou en bulles. Les boutons de mode apparaissent en gestion
  manuelle.
- **Énergie et chauffe-eau** : consommation prévue avec les ordres du moment, puissance encore
  disponible sous ta limite, total lu au compteur, et l'état de chaque pièce. Dans les
  réglages de la carte, remplace la liste par un graphique avec une couleur par pièce : **Total de la maison** (tout ce que voit le compteur général, en
  heures creuses et pleines, avec le coût si tes prix sont saisis), **En direct** (watts
  de chaque pièce et du chauffe-eau en ce moment, « ≈ » quand c'est estimé), cadran 24 h,
  parts sur 7 jours, anneaux, barres sur 14 jours ou températures. Au-delà de huit, les dernières pièces
  sont réunies. La carte dit aussi si tu es en heures creuses ou pleines, et jusqu'à quelle heure.
- **Absence** : jour et heure de départ et de retour, choix du hors-gel.
- **Une pièce ou le chauffe-eau** : choisis la pièce dans les réglages de la carte. S'il y a
  plusieurs chambres ou toilettes, l'onglet **Réglages** de l'interface dit laquelle est
  « Chambre 1 », « Chambre 2 »… Ce nom ne change pas quand tu ajoutes ou renommes une pièce.
  Deux types de carte : **Consommation** (puissance en ce moment, aujourd'hui, hier, et un graphique au choix) et **État du chauffage** : un cadran de
  thermostat avec la consigne, la température mesurée, l'humidité (« ≈ » si elle est estimée d'après une pièce voisine), chauffe ou éteint,
  et le mode. La pile et le signal du capteur sont en haut à gauche, en rouge s'ils sont faibles ; « muet 25 j » signale un capteur qui ne répond plus. Une image ne réagit pas au toucher : utilise les boutons **− 0,5 °C**, **+ 0,5 °C** et
  **Changer de mode**. Un changement tient jusqu'au prochain changement de mode, ou le temps que tu
  choisis ; un arrêt a toujours une fin. Les autres graphiques restent au choix. Ajoute la carte deux fois
  pour avoir les deux.
- **Réglages rapides** : gestion automatique ou manuelle, puissance maximale,
  avance, défauts.

## Voir ce qui est appris

Chaque chauffe de 20 minutes ou plus est gardée un an, avec ce qui l'influence : froid dehors, soleil, vent, humidité,
puissance, pièces proches, personnes, heure et saison. Le vent, l'humidité et le soleil viennent de la météo de Gladys,
si elle les donne. Après 20 chauffes sur 10 jours, Thermopilote essaie ces informations et ne garde que celles qui
prévoient mieux l'heure où la pièce sera chaude. Sinon, il continue avec la moyenne des dernières chauffes.

L'onglet **Apprentissage** montre, pièce par pièce, ce que les capteurs ont appris. Ces habitudes servent à estimer la
température quand un capteur tombe en panne. L'apprentissage est complet après 7 jours de mesures.

On y voit aussi la vitesse de chauffe, la puissance, la baisse rapide qui fait croire à une fenêtre ouverte, puis les
chauffe-eau, les habitudes de présence et le retard du compteur. Chaque valeur dit si elle est apprise, par défaut ou
choisie à la main. Les réglages restent à leur place habituelle.

## Prévoir une absence

![Onglet Absences : case à cocher et dates](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/absence.png)

1. Ouvre l'onglet **Absences**, ou utilise la carte **Absence** du tableau de bord.
2. Coche **Une absence est prévue**.
3. Choisis le jour et l'heure du départ, puis du retour. La maison sera chaude au retour.

Une fois parti, **Changer le retour** sur la carte ne touche pas au départ. Pour un nouveau départ, annule l'absence et
prévois-en une autre.

### Éco ou Confort avant ton retour

Dans **Absences** ou **Réglages**, choisis la température de la maison à l'heure du retour. En **Éco (automatique)**,
la relance est plus courte et le Confort commence quand quelqu'un rentre. En **Confort**, la maison est déjà chaude.
Ce choix sert aussi pour les retours habituels. Une pièce en mode fixe garde le sien.

### Pourquoi le chauffage repart si tôt ?

Ce n'est pas une erreur. Thermopilote compare toutes les heures de départ possibles et garde la moins chère qui
arrive à l'heure. Chauffer pendant les heures creuses et garder la chaleur coûte souvent moins cher que tout
chauffer juste avant ton retour, au prix fort. La
carte et l'onglet Absences donnent la raison du moment : un prix plus bas, ou le temps qu'il faut pour réchauffer.

Pour une arrivée habituelle, le soir après le travail par exemple, le départ se fait juste à temps, 4 heures avant
au plus. Si une autre heure coûte au moins 5 % de moins et que la maison est chaude à l'arrivée, Thermopilote la
prend. Avec une avance choisie à la main, il garde la tienne. Il faut 28 jours d'observation pour connaître tes habitudes.

## Arrêter un appareil pour une maintenance

![Bouton Arrêt forcé dans l'onglet Énergie](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/arret-force.png)

Dans l'onglet **Énergie**, clique sur **Arrêt forcé (maintenance)** (1) sous l'appareil. **Ce n'est pas une sécurité
électrique : coupe toujours le disjoncteur avant d'intervenir.**

## Recevoir les alertes sur ton téléphone

![Scène Gladys : déclencheur Alerte Thermopilote, action Envoyer un message](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/alerte.png)

1. Dans Gladys, crée une scène et ajoute le déclencheur **Alerte Thermopilote**. Laisse le filtre vide
   pour tout recevoir, ou choisis « Urgentes ».
2. Ajoute l'action **Envoyer un message**, choisis la personne, et mets la variable « Texte de l'alerte ».
   Le message passe par le moyen déjà réglé dans ta Gladys, comme Telegram.
3. Dans l'interface, onglet **Réglages**, partie **Alertes sur ton téléphone**, clique sur **Envoyer une alerte d'essai**.

Une panne est envoyée après 5 minutes, une seule fois. Si elle est urgente et toujours là, elle revient
toutes les 24 h. Urgent : arrêt ou marche refusés, contacteur collé ou introuvable, puissance dépassée,
pièce sans aucune température.

## Le badge de connexion

Dans l'onglet **Découverte** de l'intégration, ajoute l'appareil **Thermopilote**.
Il donne la puissance prévue et la puissance restante, et un badge :

- **Local** : Gladys a été lue il y a moins de 5 minutes.
- **Local, avec un point orange** : la lecture marche, mais quelque chose est à
  vérifier (capteur muet, contacteur introuvable, radiateur à 0 W).
- **Injoignable** : pas encore relié, clé d'accès refusée ou Gladys muette. La
  raison s'affiche au survol.

Il n'y a jamais « Cloud » : tout passe par ton réseau.

## Adresse et port de l'interface

Gladys choisit elle-même le port de l'interface, parmi ceux qui sont libres. Une intégration ne peut pas le choisir ni
en demander un. Il ne change pas avec les mises à jour ni les redémarrages, seulement si tu désinstalles Thermopilote.
Le bouton « Ouvrir l'interface » des cartes et la page Configuration donnent toujours la bonne adresse.

## Exporter, importer, demander de l'aide

Dans **Réglages**, partie « Sauvegarde et aide » :

- **Exporter mes réglages** : un fichier avec le plan, les réglages, tout ce qui est appris, le journal, les relevés,
  les consommations, les coûts et les courbes. Coche ce que tu veux y mettre.
- **Importer** : tu vois d'abord ce qui va changer. Un appareil que ta Gladys ne connaît pas est à choisir de nouveau. Un
  fichier d'une autre maison décoche « Commander les appareils ». Dans la même maison, tu peux la remettre : une seule
  installation doit commander. Ce que le fichier ne contient pas reste comme avant. L'état d'avant est gardé : « Annuler
  l'import » le remet, sauf les consommations et les courbes, qui restent.
  Un pourcentage montre où en est l'import, puis la lecture des historiques dans Gladys. Tu peux quitter la page. Les
  consommations ne sont reprises que dans la même maison, et jamais depuis un fichier aux noms masqués.
- **Exporter pour un problème** : en plus, les décisions du moment, les versions et jusqu'à un an de mesures
  de Gladys. Sa préparation prend une à quelques minutes. Les noms des personnes,
  des pièces et des appareils sont remplacés. L'écran montre la taille et le contenu avant d'enregistrer.

Aucun de ces fichiers ne contient le mot de passe, la clé d'accès, une adresse ou ta position. **Ne publie aucun de ces
fichiers**, même sur GitHub : les heures de présence montrent quand la maison est vide. Ouvre un ticket sans le
fichier, et demande comment l'envoyer en privé.

Les relevés de Thermopilote commencent à la version 0.1.46, un tous les quarts d'heure, gardés un an. Pour la période
d'avant, le fichier contient les mesures que Gladys a gardées.

## Bon à savoir

- « ≈ » veut dire que la température est estimée à partir des pièces voisines : une pièce ouverte compte plus qu'un
  escalier, une porte ou un mur. Une pièce au-dessus ou en dessous compte un peu.
  L'interface montre la part de chacune et la confiance. Si son capteur de fenêtre signale une ouverture,
  l'estimation baisse, puis remonte après la fermeture. Coche « Bouche de VMC » pour les pièces qui en ont une :
  onglet **Plan**, puis touche la pièce.
- Les habitudes demandent quelques semaines avant de servir.
- L'interface ne s'ouvre pas à travers Gladys Plus. Les cartes, si.
- Une copie du plan, des appareils, des horaires et de ce qui est appris est gardée dans Gladys, donc dans ses
  sauvegardes. Après une restauration sur une autre machine, il reste à relier Gladys. Le journal et les
  températures changées pour quelques heures ne sont pas copiés.

## Réglages

Tous les réglages de la **Configuration** Gladys sont aussi dans l'onglet **Réglages** de l'interface, rangés par sujet : appuie sur une partie pour l'ouvrir.
Un changement d'un côté se retrouve de l'autre. Avant
d'enregistrer dans Gladys, quitte sa page Configuration puis rouvre-la depuis la liste des
intégrations. Ne l'actualise pas : Gladys 5.3.8 affiche alors des valeurs par défaut, et les
enregistrer remplace tes réglages. Si cela arrive, l'interface propose de les remettre.

## Températures, consommation et graphiques

- **Changer la température** : sur la carte « État du chauffage » d'une pièce ou dans l'onglet **Maison**, pour de bon,
  pendant quelques heures, ou jusqu'au prochain changement de mode. Une fenêtre ouverte ou le départ
  de tout le monde passe avant.
- **Été** : « Couper tous les chauffages » dans les réglages, ou « Été : tout couper » sur la carte **Réglages rapides**, passe
  avant tout le reste, hors-gel compris. Le chauffe-eau continue. Sans « Commander les
  appareils », coupe aussi les chauffages dans Gladys.
- **Arrêt forcé (maintenance)** : pour un chauffage ou un chauffe-eau, dans l'interface (**Énergie**, **Plan**
  ou **Réglages**) ou avec « Changer de mode » sur la carte d'une pièce et « Réglages » sur celle du
  chauffe-eau. Il passe avant tout, hors-gel et marche forcée compris, et dure jusqu'à « Réactiver »,
  même après une mise à jour. Si l'appareil est rallumé autrement, Thermopilote renvoie l'arrêt et te
  prévient. Des chauffages sur le même contacteur s'arrêtent ensemble. **Ce n'est pas une sécurité
  électrique : coupe toujours le disjoncteur avant d'intervenir.**
- **Mode fixe** : dans **Activités** ou sur le plan, une pièce peut rester en Confort, Nuit, Éco ou
  Hors-gel tant que quelqu'un est là. Sinon elle passe en Absence. Une fenêtre ouverte et la limite de
  puissance passent avant.
- **Horaires d'une activité** : estimés par défaut. « Horaires choisis » part de ces heures, que tu
  peux changer, avec jusqu'à 6 plages. Tu peux revenir à l'estimation quand tu veux.
- **Température d'un horaire** : dans **Activités**. Vide, celle du mode s'applique.
- **Consommation** : calculée avec la puissance mesurée par chaque contacteur. L'historique gardé par
  Gladys est relu une fois, sur 30 jours au plus.
- **Chauffe-eau** : ajoute une carte « Une pièce ou le chauffe-eau » et garde « Chauffe-eau »
  dans ses réglages. Le graphique s'y choisit aussi.
- **Plusieurs chauffe-eau** : onglet **Appareils**, « Ajouter un chauffe-eau », jusqu'à quatre. Chacun a son nom,
  son contacteur, ses réglages et ses mesures. Ils chauffent ensemble si la
  puissance maximale suffit pour eux et pour tous les chauffages ; sinon l'un après l'autre, le premier en
  dernier, à la fin des heures creuses. Si elles sont trop courtes, un seul passe avant les chauffages, et
  les autres prennent la puissance qui reste. Sur une carte, choisis « Chauffe-eau 2 », « 3 » ou « 4 ».
- **Style** : dans **Réglages**, avec un aperçu de ta maison.
