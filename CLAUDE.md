# Holter connecté : contexte pour Claude Code

Ce fichier est lu automatiquement par Claude Code à l'ouverture du dossier. Il résume tout le projet pour reprendre le travail sans l'historique de la conversation.

## Qui et comment travailler

- Projet d'Enzo Bonnin, Master Informatique (Avignon Université), UCE « Application IoT » : holter ECG connecté en LoRaWAN, avec rapport et soutenance.
- Toujours répondre **en français**, avec des explications simples et des étapes courtes. Dire « ce que tu dois voir » après chaque action manuelle.
- PC sous **Windows**, dossier utilisateur `C:\Users\enzob`. Utiliser **cmd**, pas PowerShell (PowerShell bloque npm et `&&`). Écrire `%USERPROFILE%` dans les commandes.
- Après chaque modification : relancer Node-RED, puis la recette (`node tests\recette.js`), et dire ce qui a été testé.
- Enzo doit comprendre chaque ligne pour la soutenance : expliquer les choix, ne pas cacher de complexité.

## Façon de travailler dans VS Code

Pour chaque demande d'Enzo :
1. Relire les fichiers concernés (et l'exigence du cahier des charges si besoin).
2. Annoncer en 3 à 5 lignes ce qui va changer et pourquoi.
3. Faire les changements.
4. Tester : `node --check` sur le JavaScript modifié, contrôles de `flows.json` (ids uniques, fils valides, routes uniques), `arduino-cli compile` pour le sketch, puis la recette si Node-RED tourne.
5. Faire un `git commit` avec un message clair en français (un commit par demande).
6. Terminer par un court résumé : ce qui a changé, ce qui a été testé, et ce qu'Enzo doit faire lui-même (relancer Node-RED, téléverser le sketch, faire une capture pour la recette).

- Consignes de rendu : dossier-tuto en PDF, 10 à 30 pages hors sommaire, bibliographie et annexes (problématique et CDC, état de l'art, synoptique, configuration du matériel, explication des programmes, adresse du dépôt) ; soutenance de 10 min + 10 min de questions, diapos au même plan, en PDF.
- Ne jamais faire `git push` sans qu'Enzo le demande : une règle de `.claude/settings.json` le fait confirmer.
- Tes propres commandes peuvent utiliser ton shell habituel ; les commandes que tu donnes à Enzo sont pour **cmd**.
- Node-RED : si Enzo l'a lancé dans sa propre fenêtre, lui demander de l'arrêter (Ctrl+C) avant de remplacer `flows.json`, puis de le relancer. Tu peux aussi le lancer toi-même en tâche de fond.
- La recette a besoin du mot de passe médecin : demander à Enzo de faire `set MEDECIN_MDP=…` dans son terminal ; ne jamais l'écrire dans un fichier ni dans un commit.
- Le matériel (carte branchée, PicoECG-Sim, téléphone) reste à Enzo : lui dire exactement quoi faire et quoi observer.

## Règles de sécurité (impératives)

- **Aucun secret** dans le dépôt, les commits, les flows ou le rapport : AppKey du holter, clé d'API TTN (`NNSXS.…`), jeton du bot Telegram, mots de passe.
- Ne jamais ouvrir, modifier ni afficher : `%USERPROFILE%\.node-red\flows_cred.json`, `.config.*.json`, `settings.js` (contient `adminAuth`), `arduino/holter_ecg/secrets.h`.
- La base `%USERPROFILE%\.node-red\holter.db` contient les données : la **copier avant** tout changement de schéma (`copy holter.db holter-sauvegarde.db`).
- Bot Telegram : un seul serveur à la fois peut l'écouter (sinon erreur 409). Pour un essai, utiliser `TELEGRAM_API` et le faux serveur de `tests/telegram.js`.
- Pas de downlink TTN inutile : 10 downlinks par jour et par holter au maximum (le serveur s'arrête à 8).
- Respecter le Fair Use TTN : 30 s de temps d'antenne par jour. Une trame de 6 octets (19 avec l'en-tête LoRaWAN) dure 51,5 ms en SF7 : 1 trame par minute = 74 s par jour (démonstration de quelques heures seulement) ; en usage réel, 1 trame toutes les 15 min (4,9 s par jour).

## Architecture

PicoECG-Sim (simulateur d'ECG, sur A0) → The Things Uno (Leonardo + RN2483) → LoRa 868 MHz → passerelle → The Things Network v3 (cluster eu1, application `holter-ecg-enzo`, appareil `holter-01-enzo`) → MQTT TLS 8883 → Node-RED 5 (sur le PC, ou en conteneur Docker sur PC ou Raspberry Pi) → SQLite + Telegram + pages web.

- Uplink port 1, 6 octets : `[bpm_moy, bpm_min, bpm_max, nb_alertes, niveau 0-3, cfg_ver]` (décodé par `ttn/formatter-uplink.js`).
- Downlink port 10, 5 octets : `[bas1, haut1, bas3, haut3, version]`, envoyé avec `down/replace`, appliqué par l'Arduino au prochain uplink (classe A), écrit en EEPROM, confirmé par `cfg_ver`.
- Alarmes de l'Arduino : vigilance si hors `[bas1 ; haut1]` depuis 10 s, alerte depuis 60 s, critique si hors `[bas3 ; haut3]` depuis 10 s ; aucun battement pendant 5 s → BPM = 0. Seuils par défaut 40 / 50 / 100 / 150.
- Hystérésis : on ne redescend que si le BPM reste au moins 3 BPM à l'intérieur du seuil qui a déclenché le niveau (`[bas3 ; haut3]` depuis critique, `[bas1 ; haut1]` sinon) pendant 10 s ; revenir à normal demande toujours 3 BPM de marge dans `[bas1 ; haut1]` (sinon critique → vigilance). Même règle, minute par minute, dans `niveauxDe` des patients virtuels.
- Moniteur série de l'Arduino (115200 bauds) : `B,<bpm>` battement, `A,<niveau>,<sens>,<bpm>` changement d'alarme, `S,…` seuils appliqués, `G` envoi LoRa, `E,<n>,<v1>,…,<v5>` ECG brut (seulement après réception de `E` ; `e` l'arrête), `K,<long. appEui>,<long. appKey>` au démarrage (16 et 32 attendus ; jamais les clés).
- Join OTAA : « One or more keys are of invalid length » = clé mal copiée dans `secrets.h` (l'AppKey de l'appareil, pas la clé d'API `NNSXS…`) ; `denied` alors que TTN affiche « Accept join-request » = clés justes, réponse radio non reçue (portée, antenne) ; `no_free_ch` = temps d'antenne épuisé, débrancher et rebrancher la carte.
- Téléverser sans l'IDE : `arduino-cli.exe` livré avec Arduino IDE (`%LOCALAPPDATA%\Microsoft\WinGet\Packages\ArduinoSA.IDE.stable_Microsoft.Winget.Source_8wekyb3d8bbwe\resources\app\lib\backend\resources\`) ; l'`arduino-cli` installé à part est bloqué par Smart App Control. Fermer tout moniteur série (et l'application Python du simulateur, qui peut ouvrir le mauvais port) avant de téléverser. Carte sur COM7, simulateur sur COM3.

## Fichiers

| Chemin | Rôle |
|---|---|
| `node-red/flows.json` | Copie versionnée de tous les flows (13 onglets). La version active est celle du conteneur Docker (fichier du dossier monté dans le conteneur, copié au démarrage : `docker compose restart nodered` suffit) ou `%USERPROFILE%\.node-red\flows.json` sans Docker. |
| `node-red/pages/*.html` | Copie lisible des pages ; la référence est le nœud template dans `flows.json` (`tpl_medecin`, `tpl_patient`, `tpl_admin`, `tpl_rapport`). Médecin et patient partagent le même code, avec `const ESPACE = 'medecin'` ou `'patient'`. |
| `arduino/holter_ecg/holter_ecg.ino` | Sketch du holter (`secrets.h` à côté, jamais versionné). |
| `docker-compose.yml`, `docker/` | Serveur en conteneur : image `nodered/node-red:5.0.10` + `node-red-node-sqlite`, volume `holter-data` (base), secrets dans `.env` (modèle : `.env.example`). `docker/demarrer.js` copie les flows en remplaçant le chemin de la base, écrit les identifiants TTN et, dans le conteneur seulement, déclenche au démarrage les boutons « compte médecin » (si `MEDECIN_MDP`) « compte administrateur » (si `ADMIN_MDP`) et « 4 patients virtuels » (si `HOLTER_VIRTUELS=1`). Éditeur désactivé si `NODE_RED_ADMIN_HASH` est vide. Service `caddy` (`docker/Caddyfile`) : HTTPS avec `tls internal` (noms `HOLTER_HOTES`, IP `HOLTER_IP`), Node-RED en clair seulement sur `127.0.0.1:1880`. |
| `local/lecteur.js`, `local/holter-simule.js` | Interface locale : conteneur `holter-lecteur` (même image, `node:sqlite`, aucune dépendance). Lit l'ECG du holter en USB, l'enregistre dans `ecg.db` (volume `ecg-data`, 7 jours, 56 Mo par jour), répond à Node-RED sur `http://lecteur:1881` (jamais publié). Variables : `HOLTER_USB` (`auto`, chemin ou `simulation`), `HOLTER_ECG_JOURS`, `HOLTER_LOCAL`. |
| `docs/diagrammes/sources/` | Sources des diagrammes 01 à 03 et 07 à 12 (01 et 03 : le SVG est sa propre source) : `node docs/diagrammes/sources/generer.js [08 …]` produit le SVG, le PNG et le PDF du rapport. |
| `outils/restaurer-sauvegarde.js`, `recuperer-sauvegarde.cmd`, `sauvegardes/` | Sauvegardes chiffrées (S13) : onglet 12, chaque nuit et au démarrage si rien le jour même ; format `HOLTER1\n` + sel 16 + vecteur 12 + gzip chiffré AES-256-GCM + sceau 16. Le dossier n'est pas versionné. |
| `tests/recette.js` | Recette automatique (94 tests avec `ADMIN_MDP`, 77 sans, un de moins avec `--rapide`, cinq de moins sans holter USB ni `HOLTER_USB=simulation` ; Node 18+, sans dépendance). |
| `tests/telegram.js` | Test du bot (17 tests) avec un faux serveur Telegram, sur un serveur d'essai (`TELEGRAM_API`, jamais la Pi). |
| `tests/banc-reel.py`, `docs/mesures/` | Mesures sur la vraie carte : charge le PicoECG-Sim (COM3), lit le holter (COM7). Python du `.venv` du simulateur ; fermer l'application et le moniteur série. |
| `tests/banc-bpm.js` | BPM attendu et BPM calculé par une copie du détecteur (`acquerir`) sur les enregistrements du PicoECG-Sim ; à garder identique au sketch. |
| `RECETTE.md` | Checklist de la section 9 du cahier des charges. |
| `docs/cahier-des-charges.md` | Exigences numérotées (C, M, P, A, D, T, S, N) : s'y référer avant d'ajouter une fonction. |
| `docs/guide-de-realisation.md` | Guide initial du projet (chaîne locale Raspberry Pi, améliorations). |
| `docs/diagrammes/` | Diagrammes en PNG et SVG ; à mettre à jour si le comportement change (ex. hystérésis → `05-etats-alarme`). |
| `docs/captures/`, `docs/schema-3d/` | Captures des pages, schéma 3D (`index.html`) et ses captures (`node docs/schema-3d/capturer.js` ; l'étape 0 est copiée dans `rapport/images/vue-3d.png`). |
| `rapport/` | Rapport LaTeX (modèle CERI) et son PDF. Compiler dans `rapport/` : `lualatex rapport`, `biber rapport`, puis 2 × `lualatex rapport`. Le dossier `rapport/ceri/` (classe, polices Gilroy) vient d'Overleaf et n'est pas versionné. |
| `soutenance/` | `diaporama.tex` (17 diapos pour 10 min, puis 11 diapos de secours, A à K, sans dates ; schémas dessinés en millimètres dans l'environnement `page` ; même plan que le dossier) et `notes-oral.tex` (texte minuté, questions probables ; personnel, non versionné). Compiler : 2 × `lualatex diaporama`. Polices : copier `rapport/ceri/fonts/Gilroy-*.otf` dans `soutenance/polices/` (non versionné). |
| `docs/sujet/` | Sujet du prof et doc du PicoECG-Sim (local uniquement, ignoré par Git). |

## Node-RED

- Lancer : `node-red` dans cmd. Éditeur : http://localhost:1880. Pages : `/login`, `/medecin`, `/patient`.
- Module : `node-red-node-sqlite`. Base : `C:/Users/enzob/.node-red/holter.db` (nœud de configuration `db_holter`).
- Variables d'environnement (posées avec `setx`, lues avec `env.get`) : `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`, `HOLTER_PERIODE_S` (60), `MEDECIN_IDENTIFIANT`, `MEDECIN_NOM`, `MEDECIN_MDP` (à supprimer après la création du compte), `ADMIN_IDENTIFIANT`, `ADMIN_NOM`, `ADMIN_MDP` (idem, 12 caractères minimum), `HOLTER_VIRTUELS`, `HOLTER_TELEGRAM_VIRTUELS`, `SAUVEGARDE_MDP` (16 caractères minimum) ; posées par `docker-compose.yml` : `HOLTER_PROXY`, `HOLTER_SAUVEGARDES`.
- Onglets : 1 Base · 2 Ingestion · 3 Alertes Telegram · 4 Authentification · 5 API · 6 Page médecin · 7 Seuils à distance · 8 Page patient et accès · 9 Patients virtuels · 10 Administration et rapports · 11 ECG des patients · 12 Sauvegarde · 13 Bot Telegram.
- Nœuds clés : `fn_valider` (uplink → mesure), `fn_rattacher`, `fn_decider` (Telegram, anti-spam 15 min), `fn_muet`, sous-flow `sf_auth` (session + rôle, variable `ROLES` ; refuse un mot de passe provisoire sauf `PROVISOIRE=oui`), sous-flow `sf_csp` (en-tête CSP, empreinte calculée à l'envoi), `auth_sql_essai` (limite des essais de connexion), `pec_fn_trier` (clics et commandes du bot), `pec_sql_prendre` (prise en charge, atomique), `rap_sql` (rappels), `fn_formater` (statut, droits), `fn_downlink`, `fn_creer_acces`, `fn_v_generer`.
- Routes : `GET /api/moi`, `GET /api/patients`, `GET /api/patients/:id`, `/:id/historique`, `/:id/notifications`, `/:id/export.csv`, `/:id/rapport`, `POST /api/login`, `/api/logout`, `/api/patients/:id/seuils`, `/api/patients/:id/acces`, `/api/patients/:id/prise-en-charge`, `/api/moi/mdp` ; administrateur : `GET /api/admin/comptes`, `/api/admin/journal`, `POST /api/admin/medecins`, `/api/admin/patients`, `/api/admin/patients/:id/medecin`, `/api/admin/comptes/:id/mdp`, `/api/admin/comptes/:id/actif` ; ECG (onglet 11) : `GET /api/patients/:id/ecg/direct?depuis=`, `/api/patients/:id/ecg?debut=&fin=` (`loc_fn_droit` choisit la source : lecteur USB, ou `loc_fn_virtuel` qui calcule l'ECG simulé d'un patient virtuel sans rien stocker ; champ `ecg` = `usb`, `virtuel` ou `null` dans `/api/patients`). Pages : `/login`, `/medecin`, `/patient`, `/admin`, `/rapport`.
- Journal d'audit : table `journal`, écrite par `adm_sql_journal` (onglet 10) ; l'onglet 5 y envoie les exports par le lien `lo_journal_api`.

### Modifier les flows

1. Modifier `node-red/flows.json` par un script (Python ou Node) qui cible les nœuds **par leur id**. Ne jamais réutiliser un id existant : deux nœuds de même id dans deux onglets ont déjà cassé `/api/patients` (requête envoyée au mauvais nœud).
2. Vérifier : ids uniques, aucun fil vers un id inexistant, routes HTTP uniques, JavaScript des pages valide (`node --check`).
3. Arrêter Node-RED (Ctrl+C), sauvegarder puis remplacer : `copy %USERPROFILE%\.node-red\flows.json %USERPROFILE%\.node-red\flows-sauvegarde.json`, puis `copy node-red\flows.json %USERPROFILE%\.node-red\flows.json`, puis relancer `node-red`.
4. Pages : recharger avec Ctrl+Maj+R.

## Arduino

- Carte : Arduino Leonardo (`arduino:avr:leonardo`), bibliothèque TheThingsNetwork.
- Avec arduino-cli (si installé) : `arduino-cli compile -b arduino:avr:leonardo arduino\holter_ecg` puis `arduino-cli upload -b arduino:avr:leonardo -p COMx arduino\holter_ecg` (trouver le port avec `arduino-cli board list`).

## Sécurité déjà en place

scrypt + sel unique, comparaison à temps constant, essais limités sur 5 min (5 par compte et par adresse, 20 par adresse, table `tentatives`, essai écrit avant la vérification ; adresse lue dans `X-Forwarded-For` seulement si `HOLTER_PROXY=1`), cookie HttpOnly SameSite=Strict, session 8 h, contrôle d'accès sur chaque route avec le rôle (médecin, patient, admin ; un patient ne voit que sa fiche, 403 sinon), journal d'audit (S10), changement de son mot de passe avec l'ancien (S11), mots de passe provisoires générés par le serveur, affichés une fois et à changer à la première connexion (403 sinon), CSP sur les cinq pages (S12), sauvegarde chiffrée (S13), numéro du patient au lieu du nom dans Telegram (T9), alerte Telegram en cas de trop d'essais (S14), désactivation d'un compte (G6), bot limité à la discussion `TELEGRAM_CHAT_ID`, SQL paramétré, `textContent` uniquement, seuils validés côté serveur et Arduino (30 ≤ bas3 < bas1 < haut1 < haut3 ≤ 220).

## État du projet (15 décembre 2026)

Réalisé : acquisition 250 Hz, détection et BPM, alarmes graduées avec hystérésis, LoRaWAN OTAA, étapes 1 à 8 du cahier des charges (base, ingestion, Telegram, authentification, API, page médecin avec graphiques, seuils à distance, page patient, accès patient, patients virtuels, recette, dépôt Git), diagrammes UML, schéma 3D, rapport LaTeX (modèle CERI), Docker / docker-compose (conteneur construit et testé sur le PC : recette 36/36 sur base neuve, `healthy`, données conservées après `down` puis `up`), HTTPS par Caddy (recette 36/36 en HTTPS et en http, cookie `Secure` en HTTPS, redirection http → https), migration réelle du PC sur Docker (base reprise, TTN connecté), export CSV et rapport imprimable (M7, P6), rôle administrateur avec page `/admin` (G1 à G5), journal d'audit (S10), changement de mot de passe (S11) : recette 63/63 en `--rapide` (64 tests en tout) sur un conteneur d'essai.

Sécurité renforcée le 26/12 (T9, C4, S11, S12, S13), puis bot Telegram (prise en charge T10, rappels T11, `/statut` T12), alerte d'intrusion (S14) et désactivation de compte (G6) : bot 17/17 avec un faux Telegram ; le 27/12, ECG dans la fiche du patient à la place de la page `/local` (M8, P7) : 94/94 en émulation armv7, 90/90 en HTTPS rapide ; sécurité et bot installés sur la Pi le 26/12 (`COMMANDES-RASPBERRY.txt`, « MISE A JOUR : SECURITE ») ; ECG dans la fiche installé sur la Pi le 27/12 (78 BPM, 0 % de perte).

Mesures réelles (`docs/mesures/`) : le 15/12 de 17 h 47 à 18 h 56, 68 trames LoRa reçues sur 70 (RSSI −85 à −54 dBm, SNR 6,75 à 12,5 dB, 131 BPM, alertes Telegram) ; le 27/12, banc réel par `tests/banc-reel.py` (77,5 / 119,4 / 131,5 / 53,9 BPM, 99 970 mesures d'ECG sans perte). Les −63 dBm / 9,25 dB fixes viennent du bouton de test de l'onglet 2 : ne pas les présenter comme mesurés. Le bot (prise en charge, `/statut`) fonctionne avec le vrai Telegram depuis le 26/12 ; sauvegarde chiffrée de la Pi réussie le 27/12 à 16 h 47. L'anti-spam Telegram est gardé en mémoire vive : un redémarrage le remet à zéro (alertes de 18:04 et 18:17 le 15/12). Le détecteur double-compte les ondes T hautes (IVR-207m-0 : 54 BPM au lieu de 36).

À faire, par priorité :
1. **Avec une passerelle LoRa** : mesurer le délai réel des seuils à distance (« envoyé » → « appliqué »). Interface locale : faite et vue sur la Pi le 27/12 ; reste un essai USB de longue durée.
2. Pi d'Enzo **installée le 26/12** (serveur et base transférés, page HTTPS vérifiée ; la base de référence est désormais celle de la Pi, garder le serveur du PC arrêté). Changement de réseau : `bash ~/holter-connecte/changer-adresse.sh` sur la Pi ; nom stable `raspberrypi.local`. Reste : recette sur la Pi. Rappel de la méthode : **Raspberry Pi 2 Model B rev 1.1, 32 bits seulement (armv7)**. L'image officielle Node-RED 5 n'existe qu'en amd64 et arm64 : utiliser `docker/Dockerfile.pi32` (base `node:22`, SQLite compilé sur le PC ; recette 64/64 en émulation le 26/12), exportée dans `holter-pi32.tar`, chargée par `docker load`, puis `docker compose up -d` **sans `--build`**. Sur le PC : appliquer HTTPS et l'administration (`docker compose up -d --build`, `ADMIN_MDP` dans `.env`), remplacer la clé d'API TTN (elle a circulé), retrouver le join OTAA du holter (clés justes, join-accept non reçu le 15/12 : problème radio).
3. Validation du détecteur sur la base MIT-BIH (proposée, à décider par Enzo).
4. Second facteur, purge des mesures anciennes, autonomie sur batterie, tests automatiques en CI (GitHub Actions).
5. Penser à renouveler le jeton Telegram (`/revoke` auprès de @BotFather) : il a circulé en clair.
