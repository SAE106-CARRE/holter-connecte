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
| Holter (Arduino) | Lecture de l'ECG à 250 Hz, détection des battements (seuil adaptatif à 60 %, période réfractaire de 250 ms), BPM sur 8 intervalles, alarmes graduées (vigilance, alerte, critique) avec hystérésis au retour, trame LoRa de 6 octets par minute, seuils reçus à distance et gardés en EEPROM |
| Réseau | The Things Network v3 (cluster eu1), activation OTAA, décodage de la trame par un formatter, relais MQTT TLS vers le serveur |
| Serveur (Node-RED) | Ingestion et rattachement au patient, base SQLite, alertes Telegram sans le nom du patient (anti-spam, holter muet, retour à la normale), **bouton « Je prends en charge »**, rappels, commande `/statut`, sauvegarde chiffrée chaque nuit, API avec contrôle d'accès sur chaque route |
| Page médecin `/medecin` | Cartes des patients triées par gravité avec cœur animé, fiche détaillée, graphiques avec zones de seuils, épisodes d'alerte, messages envoyés, réglage des seuils (« envoyé » puis « appliqué »), prise en charge des alertes, création de l'accès du patient, **export CSV** et **rapport PDF** de la période affichée |
| Page patient `/patient` | Son cœur animé, ses dernières valeurs, son historique, ses alertes et la qualité de sa liaison radio, en lecture seule ; export de ses propres données (CSV, rapport) |
| ECG du patient (interface locale) | Sur la fiche, sous le cœur animé : ECG complet du holter branché en USB sur la Raspberry Pi, en direct ou enregistré sur une période choisie (7 jours conservés) ; ECG simulé pour les patients virtuels |
| Administration `/admin` | Comptes médecins, patients et leur holter, affectation du médecin référent, réinitialisation, déblocage et désactivation des comptes, journal d'audit (qui a fait quoi, exports compris) |
| Rapport `/rapport` | Rapport imprimable d'une période (synthèse, courbe, temps par niveau, épisodes d'alerte, résumé par jour), à enregistrer en PDF pour le dossier médical |
| Démonstration | Générateur de patients virtuels (désactivé par défaut) : faux uplinks au format TTN, qui suivent exactement le chemin des vrais |
| Comptes | Chacun change son mot de passe (bouton « Mot de passe ») ; les mots de passe provisoires sont générés par le serveur, affichés une seule fois et à changer à la première connexion |
| Recette | Script automatique `tests/recette.js` (94 tests avec `ADMIN_MDP`, 77 sans ; un de moins avec `--rapide`, cinq de moins si aucun holter n'est branché en USB), test du bot `tests/telegram.js` (17 tests, avec un faux serveur Telegram) et checklist [RECETTE.md](RECETTE.md) |

## Mise en œuvre rapide

Le détail de chaque étape, avec ce que l'on doit voir, est dans le dossier ([rapport/rapport.pdf](rapport/rapport.pdf), section 5).

1. **Câbler** : sortie ECG du PicoECG-Sim sur `A0` de la The Things Uno, masses reliées, tension entre 0 et 3,3 V.
2. **Passerelle LoRa** : vérifier dans la console TTN qu'elle est *Connected* (plan EU868).
3. **TTN** : créer l'application et l'appareil (OTAA), coller `ttn/formatter-uplink.js`, créer une clé d'API.
4. **Carte** : copier `secrets.example.h` en `secrets.h`, y mettre les clés, téléverser `holter_ecg.ino` (carte Arduino Leonardo).
5. **Serveur** : `cp .env.example .env`, remplir le fichier, puis `docker compose up -d --build` (Raspberry Pi 32 bits : [image à préparer sur le PC](#raspberry-pi-32-bits-raspberry-pi-2)).
6. **Vérifier** : ouvrir `https://<adresse>/login`, puis lancer `node tests/recette.js`.

Sans matériel : `HOLTER_VIRTUELS=1` et `HOLTER_USB=simulation` dans `.env`. Sans Docker : importer `node-red/flows.json` dans Node-RED ([étape 3](#3-node-red)).

## Contenu du dépôt

```
arduino/holter_ecg/      Sketch du holter (+ secrets.example.h à copier en secrets.h)
ttn/                     Formatter de la trame à coller dans la console TTN
node-red/flows.json      Tous les flows (13 onglets) : à importer dans Node-RED
node-red/pages/          Copie lisible des pages web (la référence est dans flows.json)
local/                   Interface locale : lecteur.js (lit l'ECG par USB et l'enregistre), holter-simule.js (faux holter)
docker-compose.yml       Serveur complet en une commande (Node-RED + SQLite dans un volume, HTTPS par Caddy)
docker/                  Image Docker : Dockerfile, réglages de Node-RED, script de démarrage, Caddyfile
.env.example             Modèle du fichier .env (secrets, jamais versionné)
recuperer-sauvegarde.cmd Copie sur le PC les sauvegardes chiffrées de la Raspberry Pi
outils/                  restaurer-sauvegarde.js : déchiffre et contrôle une sauvegarde
tests/recette.js         Recette automatique de l'API et des droits d'accès
tests/banc-reel.py       Mesures sur la vraie carte : BPM, alarmes, ECG complet (pyserial)
docs/mesures/            Relevés du matériel réel : LoRa du 15/12 (RSSI, SNR), banc du 27/12
tests/telegram.js        Test du bot Telegram avec un faux serveur Telegram
tests/banc-bpm.js        Précision du BPM : détecteur du holter rejoué sur les enregistrements du simulateur
docs/cahier-des-charges.md   Cahier des charges de l'application (exigences C, M, P, A, D, T, S, N)
docs/guide-de-realisation.md Guide de réalisation du projet et pistes d'amélioration
docs/diagrammes/         Diagrammes UML et d'architecture (PNG et SVG)
docs/captures/           Captures des pages médecin, patient et connexion (bureau et téléphone)
docs/schema-3d/          Schéma 3D interactif (index.html) et ses captures étape par étape
rapport/                 Dossier du projet (LaTeX et PDF)
soutenance/              Diaporama de la soutenance (LaTeX et PDF)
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

Pages : `http://localhost:1880/login`, puis `/medecin`, `/patient` ou `/admin` selon le compte.

### Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID` | Bot et discussion qui reçoivent les alertes | aucun |
| `HOLTER_PERIODE_S` | Période d'envoi du holter en secondes (60 en démo, 900 en usage réel) | 60 |
| `MEDECIN_IDENTIFIANT`, `MEDECIN_NOM`, `MEDECIN_MDP` | Compte médecin (bouton de l'onglet 4 ; avec Docker, créé au démarrage si `MEDECIN_MDP` est rempli) | medecin |
| `ADMIN_IDENTIFIANT`, `ADMIN_NOM`, `ADMIN_MDP` | Compte administrateur, page `/admin` (bouton de l'onglet 10 ; avec Docker, créé au démarrage si `ADMIN_MDP` est rempli, 12 caractères minimum) | admin |
| `HOLTER_VIRTUELS` | `1` : le générateur de patients virtuels démarre avec Node-RED | désactivé |
| `HOLTER_TELEGRAM_VIRTUELS` | `1` : les patients virtuels envoient aussi des messages Telegram | désactivé |
| `HOLTER_RAPPEL_S` | Délai avant de rappeler une alerte critique que personne n'a prise en charge, en secondes | 300 |
| `TELEGRAM_API` | Adresse de l'API Telegram ; à changer seulement pour les tests | `https://api.telegram.org` |
| `SAUVEGARDE_MDP` | Phrase secrète des sauvegardes (16 caractères minimum), à noter ailleurs que sur le serveur | aucune : pas de sauvegarde |
| `HOLTER_PROXY`, `HOLTER_SAUVEGARDES` | Posées par `docker-compose.yml` : serveur derrière Caddy, dossier des sauvegardes | sans Docker : absentes |

## Installation avec Docker

Le serveur entier (Node-RED, module SQLite, flows, base) s'installe en une commande, de la même façon sur un PC et sur une Raspberry Pi en 64 bits. Une Raspberry Pi 2 (32 bits), celle du projet, demande une image préparée sur le PC : voir [plus bas](#raspberry-pi-32-bits-raspberry-pi-2). Il faut Docker : Docker Desktop sous Windows (qui demande WSL 2), `curl -fsSL https://get.docker.com | sh` sur la Pi.

```
copy .env.example .env
notepad .env
docker compose up -d --build
```

- `.env` reçoit les secrets (clé d'API TTN, jeton Telegram, mot de passe médecin) ; il est ignoré par Git et par l'image Docker.
- La base SQLite est dans le volume `holter-data` : elle survit aux mises à jour et aux redémarrages.
- `restart: unless-stopped` : le serveur redémarre tout seul après une panne ou un redémarrage de la machine.
- Au démarrage, `docker/demarrer.js` copie `node-red/flows.json` dans le volume en remplaçant le chemin Windows de la base, et écrit les identifiants TTN depuis `.env`. La référence des flows reste `node-red/flows.json` : une modification faite dans l'éditeur du conteneur est perdue au redémarrage.
- L'éditeur Node-RED est désactivé tant que `NODE_RED_ADMIN_HASH` est vide ; les pages et l'API restent servies.

| Commande | Effet |
|---|---|
| `docker compose up -d --build` | Construit l'image et démarre le serveur (à relancer après une modification des flows) |
| `docker compose ps` | État du conteneur (`healthy` quand `/login` répond) |
| `docker compose logs -f` | Journal de Node-RED |
| `docker compose down` | Arrête le serveur (la base reste dans le volume) |
| `docker compose run --rm --entrypoint npx nodered node-red admin hash-pw` | Empreinte du mot de passe de l'éditeur, à mettre entre apostrophes dans `NODE_RED_ADMIN_HASH` |

### HTTPS (proxy inverse Caddy)

Le service `caddy` du même `docker-compose.yml` place HTTPS devant Node-RED : mots de passe, cookie de session et données de santé ne circulent plus en clair sur le réseau.

- Pages : **https://localhost/login** sur la machine ; depuis le téléphone, **https://&lt;IP de la Pi&gt;/login** après avoir mis cette adresse dans `HOLTER_IP` (fichier `.env`). `http://` redirige vers `https://`.
- Pas de nom de domaine public en réseau local : Caddy crée sa propre autorité de certification (`tls internal`), conservée dans le volume `caddy-data`. La première fois, le navigateur affiche un avertissement ; pour qu'il fasse confiance au certificat (cmd, dans le dossier du projet) :

```
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt root.crt
certutil -user -addstore Root root.crt
del root.crt
```

  Windows demande de confirmer l'ajout du certificat ; redémarrer ensuite le navigateur. Sur un téléphone, on peut aussi accepter l'avertissement une fois.
- Node-RED en clair (`http://localhost:1880`) n'est plus ouvert qu'à la machine elle-même (`127.0.0.1`) : recette, éditeur, dépannage.
- Le cookie de session reçoit l'attribut `Secure` quand la page arrive par Caddy (en-tête `X-Forwarded-Proto: https`) : le navigateur ne le renvoie jamais en clair.
- Caddy ajoute `X-Content-Type-Options`, `X-Frame-Options` et `Referrer-Policy`. Pas de HSTS : sur `localhost`, il forcerait aussi `http://localhost:1880`.
- Recette en HTTPS : `set HOLTER_URL=https://localhost` et `set NODE_EXTRA_CA_CERTS=root.crt` (racine copiée comme ci-dessus), puis `node tests\recette.js`.

Reprendre la base existante du PC (après avoir arrêté le Node-RED de Windows) :

```
docker compose up -d --build
docker compose stop
docker cp %USERPROFILE%\.node-red\holter.db holter-nodered:/data/holter.db
docker compose run --rm --user root --entrypoint sh nodered -c "rm -f /data/holter.db-wal /data/holter.db-shm && chown node-red:node-red /data/holter.db"
docker compose start
```

- `rm` supprime le journal (`-wal`, `-shm`) de la base neuve créée au premier démarrage : SQLite l'appliquerait sinon à la base copiée et pourrait l'abîmer.
- `docker cp` crée le fichier au nom de `root` : `chown` le rend à l'utilisateur `node-red` du conteneur, sans quoi la base serait en lecture seule.

### Raspberry Pi 32 bits (Raspberry Pi 2)

L'image officielle de Node-RED 5 n'existe qu'en 64 bits (amd64, arm64). Si `uname -m` répond `armv7l`, on utilise `docker/Dockerfile.pi32` : même Node-RED 5.0.10 et même module SQLite, sur une base `node:22` (dernière version de Node publiée en armv7). SQLite est compilé sur le PC pour le processeur de la Pi ; la Pi ne fait que charger le résultat.

Sur le PC (cmd, dans le dossier du projet), puis copier le dossier sur la Pi :

```
docker buildx build --platform linux/arm/v7 -f docker/Dockerfile.pi32 -o type=docker,dest=holter-pi32.tar,name=holter-nodered:latest .
```

Sur la Pi, **sans `--build`** (il chercherait l'image 64 bits) :

```
sudo docker load -i holter-pi32.tar
sudo docker compose up -d
```

Après une modification des flows, copier `node-red/flows.json` sur la Pi puis `sudo docker compose restart nodered` : l'image n'est pas à refaire. Quand la Pi change de réseau : `bash ~/holter-connecte/changer-adresse.sh` (écrit la nouvelle adresse et `raspberrypi.local` dans `.env`, puis relance).

### Interface locale : l'ECG complet par USB

1. Téléverser le sketch à jour sur la The Things Uno (il envoie l'ECG quand la Pi le demande).
2. Brancher la carte en USB sur la Raspberry Pi. Le conteneur `holter-lecteur` la trouve tout seul, même branchée après le démarrage ; le PicoECG-Sim est ignoré s'il est branché aussi.
3. Se connecter et ouvrir la fiche du patient de ce holter : l'ECG est sous le cœur animé, « En direct » ou « Enregistré ». Seuls le médecin du patient, ce patient et l'administrateur y ont accès.

- Sans matériel : `HOLTER_USB=simulation` dans `.env`, puis `docker compose up -d`. La fiche affiche alors « ECG simulé ». Les patients virtuels, eux, ont toujours un ECG simulé, sans aucun réglage.
- Docker Desktop sous Windows ne donne pas accès aux ports USB : sur le PC, seule la simulation fonctionne.
- L'ECG est gardé `HOLTER_ECG_JOURS` jours (7 par défaut, environ 56 Mo par jour) dans le volume `ecg-data`, séparé de la base principale.
- En cas de problème : `docker compose logs lecteur`.

### Sauvegardes chiffrées

Chaque nuit à 3 h 30, et au démarrage si rien n'a été fait dans la journée, l'onglet 12 copie la base sans l'arrêter (`VACUUM INTO`), la compresse, la chiffre (AES-256-GCM) et la range dans `sauvegardes/` (14 jours conservés). Il faut `SAUVEGARDE_MDP` dans `.env`. Le résultat, bon ou mauvais, est dans le journal de la page `/admin` ; un échec part aussi sur Telegram.

Sur le PC, dans cmd, pour copier les fichiers puis en contrôler un :

```
recuperer-sauvegarde.cmd
set SAUVEGARDE_MDP=la-phrase-secrete
node outils\restaurer-sauvegarde.js %USERPROFILE%\holter-sauvegardes\holter-2026-12-27.db.chiffre restauree.db
```

À voir : « Contrôle de la base : ok ». Sans la phrase secrète, les fichiers sont illisibles : la garder ailleurs que sur la Raspberry Pi. L'ECG complet (`ecg.db`, 56 Mo par jour) n'est pas sauvegardé.

## Le bot Telegram

| Dans Telegram | Effet |
|---|---|
| Bouton « ✋ Je prends en charge » sous une alerte | Le message affiche « ✅ Pris en charge par … à … », la page du médecin aussi ; plus de rappel ni de répétition, sauf si l'état s'aggrave |
| Personne ne clique | Une alerte critique ou un BPM nul est rappelé après 5 min, puis 10 min ; après 15 min, l'alerte repart |
| `/statut` | État de tous les patients, par numéro, les plus graves en premier |
| `/aide` | Liste des commandes |

Le même bouton est sur la fiche du patient, dans `/medecin`. Node-RED interroge Telegram (`getUpdates`) : aucun port n'est à ouvrir sur Internet. Le bot n'écoute que la discussion `TELEGRAM_CHAT_ID`.

**Un seul serveur à la fois** peut écouter un bot. Si le PC et la Raspberry Pi tournent ensemble, Telegram répond 409 et le nœud « Trier » de l'onglet 13 affiche « un autre serveur écoute déjà ce bot » : arrêter celui du PC.

## Démonstration avec des patients virtuels

Onglet *9 Patients virtuels* :

1. « Créer 4 patients virtuels » : Mme Martin (rythme stable), M. Durand (épisodes de tachycardie jusqu'au niveau critique), Mme Petit (bradycardie autour du seuil bas), M. Bernard (holter qui se tait 6 min toutes les 30 min). Chacun reçoit 24 h d'historique.
2. « Démarrer le générateur » : une mesure par minute et par patient virtuel, injectée au début de l'ingestion (onglet 2), comme un vrai uplink.
3. « Créer 20 patients virtuels » sert au test de charge (exigence N6).
4. « Supprimer les patients virtuels » efface leurs mesures, leurs messages et leurs comptes.

Pour l'accès patient : sur la fiche d'un patient, le médecin clique « Créer l'accès du patient ». L'identifiant et un mot de passe provisoire s'affichent une seule fois ; seul le hachage scrypt est conservé.

Administration : l'administrateur se connecte sur `/login` et arrive sur `/admin`. Il y crée les médecins (mot de passe provisoire affiché une fois), les patients avec l'identifiant de leur holter dans TTN (`device_id`), choisit le médecin référent de chaque patient, réinitialise les mots de passe oubliés et désactive le compte d'une personne qui part (sans rien effacer). Chaque action, et chaque export de données, est inscrite dans le journal d'audit. Au démarrage, les patients sans médecin sont rattachés au compte médecin initial si `MEDECIN_MDP` est rempli : laisser cette variable vide une fois les comptes créés.

Export : sur la fiche d'un patient, « Export CSV » télécharge les mesures de la période affichée (séparateur `;`, virgule décimale : s'ouvre directement dans Excel) ; « Rapport PDF » ouvre un rapport d'une page A4, à imprimer ou à enregistrer en PDF. Période de 31 jours au plus.

## Recette

```bat
set MEDECIN_MDP=le-mot-de-passe-du-médecin
set ADMIN_MDP=le-mot-de-passe-administrateur
node tests\recette.js
```

Le script vérifie la connexion, les sessions, les droits d'accès (un patient ne voit que sa fiche et reçoit 403 sur les autres), la validation des seuils, la limite des essais de connexion, le mot de passe provisoire à changer, la politique de contenu des pages, la sauvegarde, l'export CSV et le rapport (et leurs refus), le changement de mot de passe, les routes d'administration (refusées aux médecins et aux patients, créations invalides ou en double, affectation, réinitialisation) et le journal d'audit, les performances (historique de 24 h, liste de patients) et le délai d'arrivée d'une mesure. Il écrit `tests/recette-resultats.md`. `tests/telegram.js` vérifie à part le bot (boutons, rappels, `/statut`, intrusion) avec un faux serveur Telegram, sur un serveur d'essai. Le détail et les tests manuels sont dans [RECETTE.md](RECETTE.md).

## Sécurité

- Mots de passe hachés en scrypt avec un sel unique ; comparaison à temps constant ; mot de passe provisoire à changer à la première connexion (contrôlé par le serveur).
- Essais de connexion limités en 5 min : 5 par compte et par adresse, 20 par adresse. L'appareil est bloqué, pas le compte ; un compte inexistant répond pareil. Un blocage est signalé sur Telegram et au journal.
- Compte désactivable : sessions fermées aussitôt, connexion refusée, historique conservé.
- Bot Telegram : seule la discussion du médecin est écoutée ; les clics et commandes venus d'ailleurs sont ignorés.
- `Content-Security-Policy` : seuls les scripts d'origine de la page s'exécutent (empreinte SHA-256).
- Alertes Telegram avec le numéro du patient, jamais son nom.
- Sauvegarde chiffrée de la base chaque nuit, à copier hors du serveur.
- Session : jeton aléatoire de 32 octets, cookie HttpOnly et SameSite=Strict (et Secure en HTTPS), expiration après 8 h d'inactivité.
- HTTPS par le proxy inverse Caddy (version Docker) ; Node-RED en clair seulement sur `127.0.0.1`.
- Contrôle d'accès sur chaque route de l'API (sous-flow commun, avec le rôle autorisé : médecin, patient, administrateur), requêtes SQL paramétrées, affichage par `textContent`.
- Journal d'audit (comptes, affectations, mots de passe, exports), conservé 1 an ; fichiers CSV nommés par le numéro du patient, pas par son nom.
- Seuils validés côté serveur et sur l'Arduino (30 ≤ critique bas < vigilance bas < vigilance haut < critique haut ≤ 220).
- Aucun secret dans le dépôt : clé TTN, jeton Telegram et mots de passe dans le fichier `.env` du serveur (sans Docker : identifiants chiffrés de Node-RED et variables d'environnement), clé du holter dans `secrets.h` (ignoré par Git).

## Limites et perspectives

- Le certificat HTTPS vient d'une autorité locale (Caddy) : chaque appareil doit lui faire confiance une fois. Avec un nom de domaine public, Caddy obtiendrait un certificat Let's Encrypt reconnu partout.
- Le signal vient d'un simulateur ; il reste à valider la détection avec un vrai capteur AD8232.
- Le détecteur compte parfois une onde T haute comme un battement (rythme idioventriculaire : 54 BPM au lieu de 36, voir `tests/banc-bpm.js`).
- L'ECG par USB a été mesuré avec la vraie carte branchée sur le PC (99 970 mesures, aucune perdue, voir `docs/mesures/`) et affiché en direct sur la Raspberry Pi ; l'essai sur une longue durée reste à faire.
- Sécurité, à améliorer : pas de second facteur, base et `.env` non chiffrés sur la carte SD, pas de durée de conservation des mesures ; le rythme cardiaque passe toujours par Telegram, avec un simple numéro de patient ; la politique de contenu autorise encore les styles écrits dans la page.
- Toute personne de la discussion Telegram peut prendre une alerte en charge, sous son nom Telegram.
- Pistes : estimation de l'autonomie sur batterie, recette lancée à chaque modification (intégration continue).

## Diagrammes

| | |
|---|---|
| ![Cas d'utilisation](docs/diagrammes/01-cas-utilisation.svg) | ![Séquence mesure et alerte](docs/diagrammes/03-sequence-mesure-alerte.svg) |
| ![Séquence des seuils](docs/diagrammes/04-sequence-seuils.svg) | ![États des alarmes](docs/diagrammes/05-etats-alarme.svg) |
| ![Activité de détection](docs/diagrammes/06-activite-detection.svg) | ![Modèle de données](docs/diagrammes/07-donnees.svg) |
| ![Avancement](docs/diagrammes/08-avancement.svg) | ![Déploiement Docker](docs/diagrammes/09-deploiement.svg) |
| ![Connexion en HTTPS](docs/diagrammes/10-sequence-connexion.svg) | ![Trames LoRaWAN](docs/diagrammes/11-trames.svg) |
| ![Câblage du banc](docs/diagrammes/12-cablage.svg) | |

Les diagrammes 01 à 03 et 07 à 12 sont générés par `node docs/diagrammes/sources/generer.js` (SVG, PNG et PDF du rapport).

---

Enzo Bonnin, Master Informatique, Avignon Université, 2026.
