# Holter connecté : mesure de l'ECG sur LoRaWAN

Projet de l'UCE « Application IoT » du Master Informatique d'Avignon Université.

Un holter mesure le rythme cardiaque, détecte les anomalies sur place et envoie un résumé par minute sur le réseau LoRaWAN (The Things Network). Un serveur Node-RED enregistre les mesures, prévient le médecin sur Telegram et sert deux pages web : l'espace du médecin (tous ses patients, réglage des seuils à distance) et l'espace du patient (ses seules données).

![Architecture du système](docs/diagrammes/02-architecture.svg)

| Espace médecin | Espace patient (téléphone) |
|---|---|
| ![Espace médecin](docs/captures/page-medecin.png) | ![Espace patient](docs/captures/page-patient-telephone.png) |

## Fonctionnalités

| Partie | Ce qui est fait |
|---|---|
| Holter (Arduino) | Lecture de l'ECG à 250 Hz, détection des battements (seuil adaptatif à 60 %, période réfractaire de 250 ms), BPM sur 8 intervalles, alarmes graduées (vigilance, alerte, critique), trame LoRa de 6 octets par minute, seuils reçus à distance et gardés en EEPROM |
| Réseau | The Things Network v3 (cluster eu1), activation OTAA, décodage de la trame par un formatter, relais MQTT TLS vers le serveur |
| Serveur (Node-RED) | Ingestion et rattachement au patient, base SQLite, alertes Telegram (anti-spam, holter muet, retour à la normale), API avec contrôle d'accès sur chaque route |
| Page médecin `/medecin` | Cartes des patients triées par gravité avec cœur animé, fiche détaillée, graphiques avec zones de seuils, épisodes d'alerte, messages envoyés, réglage des seuils (« envoyé » puis « appliqué »), création de l'accès du patient |
| Page patient `/patient` | Son cœur animé, ses dernières valeurs, son historique, ses alertes et la qualité de sa liaison radio, en lecture seule |
| Démonstration | Générateur de patients virtuels (désactivé par défaut) : faux uplinks au format TTN, qui suivent exactement le chemin des vrais |
| Recette | Script automatique `tests/recette.js` (36 tests) et checklist [RECETTE.md](RECETTE.md) |

## Contenu du dépôt

```
arduino/holter_ecg/      Sketch du holter (+ secrets.example.h à copier en secrets.h)
ttn/                     Formatter de la trame à coller dans la console TTN
node-red/flows.json      Tous les flows (9 onglets) : à importer dans Node-RED
node-red/pages/          Copie lisible des deux pages web (la référence est dans flows.json)
tests/recette.js         Recette automatique de l'API et des droits d'accès
docs/cahier-des-charges.md   Cahier des charges de l'application (exigences C, M, P, A, D, T, S, N)
docs/guide-de-realisation.md Guide de réalisation du projet et pistes d'amélioration
docs/diagrammes/         Diagrammes UML et d'architecture (PNG et SVG)
docs/captures/           Captures des pages médecin, patient et connexion (bureau et téléphone)
docs/schema-3d/          Schéma 3D interactif (index.html) et ses captures étape par étape
docs/LEGENDES.txt        Légendes proposées pour les figures du rapport
docs/sujet/              Sujet et documentation du PicoECG-Sim (gardés en local, non publiés)
RECETTE.md               Checklist de la recette (cahier des charges, section 9)
```

## Matériel

- The Things Uno (Arduino Leonardo + module LoRa RN2483)
- PicoECG-Sim (simulateur d'ECG) à la place du capteur AD8232, branché sur A0
- Une passerelle LoRaWAN à portée, enregistrée sur The Things Network
- Un PC qui fait tourner Node-RED (Windows, Node.js 18 ou plus récent)

## Installation

### 1. The Things Network

1. Créer une application et un appareil en OTAA (LoRaWAN 1.0.x, plan EU868).
2. Coller le contenu de `ttn/formatter-uplink.js` dans *Payload formatters > Uplink* (type *Custom Javascript formatter*).
3. Créer une clé d'API avec les droits de lecture des uplinks et d'écriture des downlinks. Elle se saisit dans Node-RED (étape 3) et n'est jamais écrite dans un fichier du dépôt.

### 2. Holter

1. Dans l'IDE Arduino, installer la bibliothèque **TheThingsNetwork**.
2. Copier `arduino/holter_ecg/secrets.example.h` en `secrets.h` et y mettre l'AppEUI et l'AppKey de l'appareil.
3. Téléverser `holter_ecg.ino` sur la carte (type de carte : Arduino Leonardo).

### 3. Node-RED

Dans une invite de commandes (cmd) :

```bat
npm install -g --unsafe-perm node-red
cd %USERPROFILE%\.node-red
npm install node-red-node-sqlite
setx TELEGRAM_TOKEN "jeton-donné-par-BotFather"
setx TELEGRAM_CHAT_ID "identifiant-de-la-discussion"
setx HOLTER_PERIODE_S 60
setx MEDECIN_IDENTIFIANT medecin
setx MEDECIN_NOM "Dr Nom"
setx MEDECIN_MDP "un-mot-de-passe-de-10-caractères-ou-plus"
```

Puis fermer la fenêtre, en ouvrir une nouvelle et lancer `node-red`.

1. Importer `node-red/flows.json` (menu > Importer), puis déployer.
2. Dans le nœud de configuration *SQLite*, vérifier le chemin de la base (`holter.db`).
3. Dans le nœud de configuration *MQTT*, saisir l'utilisateur `<application>@ttn` et la clé d'API TTN : elle est stockée chiffrée dans `flows_cred.json`, qui n'est pas versionné.
4. Onglet *4 Authentification* : cliquer sur « Créer / mettre à jour le compte médecin », puis supprimer la variable `MEDECIN_MDP` (`reg delete HKCU\Environment /v MEDECIN_MDP /f`).
5. Protéger l'éditeur Node-RED par un mot de passe (`adminAuth` dans `settings.js`, hachage obtenu avec `node-red admin hash-pw`).

Pages : `http://localhost:1880/login`, puis `/medecin` ou `/patient` selon le compte.

### Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID` | Bot et discussion qui reçoivent les alertes | aucun |
| `HOLTER_PERIODE_S` | Période d'envoi du holter en secondes (60 en démo, 900 en usage réel) | 60 |
| `MEDECIN_IDENTIFIANT`, `MEDECIN_NOM`, `MEDECIN_MDP` | Compte médecin créé au premier lancement | medecin |
| `HOLTER_VIRTUELS` | `1` : le générateur de patients virtuels démarre avec Node-RED | désactivé |
| `HOLTER_TELEGRAM_VIRTUELS` | `1` : les patients virtuels envoient aussi des messages Telegram | désactivé |

## Démonstration avec des patients virtuels

Onglet *9 Patients virtuels* :

1. « Créer 4 patients virtuels » : Mme Martin (rythme stable), M. Durand (épisodes de tachycardie jusqu'au niveau critique), Mme Petit (bradycardie autour du seuil bas), M. Bernard (holter qui se tait 6 min toutes les 30 min). Chacun reçoit 24 h d'historique.
2. « Démarrer le générateur » : une mesure par minute et par patient virtuel, injectée au début de l'ingestion (onglet 2), comme un vrai uplink.
3. « Créer 20 patients virtuels » sert au test de charge (exigence N6).
4. « Supprimer les patients virtuels » efface leurs mesures, leurs messages et leurs comptes.

Pour l'accès patient : sur la fiche d'un patient, le médecin clique « Créer l'accès du patient ». L'identifiant et un mot de passe provisoire s'affichent une seule fois ; seul le hachage scrypt est conservé.

## Recette

```bat
set MEDECIN_MDP=le-mot-de-passe-du-médecin
node tests\recette.js
```

Le script vérifie la connexion, les sessions, les droits d'accès (un patient ne voit que sa fiche et reçoit 403 sur les autres), la validation des seuils, le blocage après 5 échecs, les performances (historique de 24 h, liste de patients) et le délai d'arrivée d'une mesure. Il écrit `tests/recette-resultats.md`. Le détail et les tests manuels sont dans [RECETTE.md](RECETTE.md).

## Sécurité

- Mots de passe hachés en scrypt avec un sel unique ; comparaison à temps constant ; compte bloqué 5 min après 5 échecs.
- Session : jeton aléatoire de 32 octets, cookie HttpOnly et SameSite=Strict, expiration après 8 h d'inactivité.
- Contrôle d'accès sur chaque route de l'API (sous-flow commun), requêtes SQL paramétrées, affichage par `textContent`.
- Seuils validés côté serveur et sur l'Arduino (30 ≤ critique bas < vigilance bas < vigilance haut < critique haut ≤ 220).
- Aucun secret dans le dépôt : clé TTN dans les identifiants chiffrés de Node-RED, jeton Telegram et mots de passe dans des variables d'environnement, clé du holter dans `secrets.h` (ignoré par Git).

## Limites et perspectives

- En local, l'application tourne en HTTP : en démonstration distante, il faudrait HTTPS devant Node-RED (proxy inverse Caddy).
- Les alarmes n'ont pas d'hystérésis : un BPM qui oscille autour d'un seuil fait changer le niveau à chaque passage.
- Le signal vient d'un simulateur ; il reste à valider la détection avec un vrai capteur AD8232.
- L'interface locale sur Raspberry Pi n'est pas encore réalisée.
- Pistes : déploiement par Docker, acquittement des alertes depuis Telegram, export de l'historique, estimation de l'autonomie sur batterie.

## Diagrammes

| | |
|---|---|
| ![Cas d'utilisation](docs/diagrammes/01-cas-utilisation.svg) | ![Séquence mesure et alerte](docs/diagrammes/03-sequence-mesure-alerte.svg) |
| ![Séquence des seuils](docs/diagrammes/04-sequence-seuils.svg) | ![États des alarmes](docs/diagrammes/05-etats-alarme.svg) |
| ![Activité de détection](docs/diagrammes/06-activite-detection.svg) | ![Modèle de données](docs/diagrammes/07-donnees.svg) |

---

Enzo Bonnin, Master Informatique, Avignon Université, 2026.
