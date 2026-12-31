# Thermopilote

Une intégration [Gladys Assistant](https://gladysassistant.com) qui répartit la
puissance entre les chauffages et le chauffe-eau, selon la présence, les heures
creuses et les habitudes de la maison.

> **Observation d'abord.** Au départ, Thermopilote lit Gladys et montre ce qu'elle ferait, avec la
> raison. Elle n'allume et n'éteint les appareils que si « Commander les appareils » est coché.

## Ce qu'elle fait

- Le chauffe-eau passe en premier, puis les pièces chacune à leur tour, sans
  dépasser la puissance maximale choisie.
- Elle apprend la puissance des chauffages, leur vitesse de chauffe et les
  habitudes de présence. Chaque valeur peut aussi être fixée à la main.
- Une absence se saisit avec ses dates et ses heures. Le chauffage repart à temps
  pour le retour.
- Un capteur muet est remplacé par une température estimée, affichée avec « ≈ ».
- Les pannes probables sont signalées : capteur muet, radiateur à 0 W, contacteur
  collé.

## Où sont les réglages

- **Configuration dans Gladys** (la même que l'onglet Réglages de l'interface) : puissance, heures creuses, chauffe-eau, mot de
  passe de l'interface.
- **Interface Thermopilote** (onglet Supervision, bouton « Ouvrir ») : plan de la
  maison, appareils de chaque pièce, personnes, absences, journal. Elle marche sur
  le réseau de la maison, pas à travers Gladys Plus.
- **Tableau de bord** : cinq cartes, avec les réglages courants.

La documentation complète est dans [docs/fr.md](docs/fr.md).

## Installer

Il faut Gladys 5.3 ou plus récent. Dans Gladys, page Intégrations, bouton
« Installer depuis GitHub », puis l'adresse de ce dépôt.

Thermopilote est en essai : il n'est volontairement pas dans le catalogue de
Gladys. Ne pas ajouter le sujet GitHub (topic) qui l'y ferait entrer.

## Accès à Gladys

Une intégration externe ne voit pas les appareils des autres intégrations.
Thermopilote demande donc une seule fois l'e-mail et le mot de passe d'un compte
Gladys, crée une clé d'accès, puis oublie le mot de passe. La clé reste dans son
dossier de données et n'est jamais envoyée au navigateur.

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
