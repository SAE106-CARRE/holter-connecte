# Cahier des charges — Espace médecin et patient du holter connecté

Dec 8, 2026 · @Enzo

## 1. Objet et périmètre

L'application est un **espace web servi par Node-RED** : le médecin y suit tous ses patients, et chaque patient ne voit que sa propre page. Un cœur animé bat au rythme du dernier BPM reçu de The Things Network (TTN).

**Dans le périmètre**

- Réception des uplinks TTN (MQTT) de **plusieurs holters**, un holter par patient.
- Stockage de l'historique dans une base **SQLite**.
- **Connexion** par identifiant et mot de passe, avec deux rôles : médecin et patient.
- **Page médecin** : vue d'ensemble de ses patients, puis fiche détaillée de chacun.
- **Page patient** : sa propre fiche, en lecture seule.
- **Cœur animé** dont la vitesse suit le BPM, et dont la couleur suit le niveau d'alarme.
- **Réglage des seuils à distance** par le médecin (downlink TTN).
- Un **générateur de patients virtuels** pour démontrer le multi-patient avec un seul holter physique.

**Hors périmètre**

- L'ECG brut : il ne passe pas par LoRa, il reste sur l'interface locale (Raspberry Pi), lu en USB par `local/lecteur.js` et affiché dans la fiche du patient (M8, P7).
- Le diagnostic médical : l'application signale des dépassements de seuil, rien de plus.
- La mise en production réelle (hébergement certifié de données de santé, HDS) : c'est un prototype, avec des patients fictifs.

**Choix technique principal.** Les pages sont des pages HTML servies par des nœuds `http in` de Node-RED, et non le Dashboard Node-RED. Le Dashboard affiche la même page à tous les visiteurs : il ne sait pas montrer à chaque patient ses seules données. Avec des pages et une API maison, chaque requête est contrôlée côté serveur selon l'utilisateur connecté.

## 2. Acteurs et droits d'accès

La règle de base : **chaque requête est vérifiée côté serveur**. Masquer un bouton dans la page ne suffit jamais, car une requête peut être envoyée à la main.

| Action | Médecin | Patient | Administrateur |
| --- | --- | --- | --- |
| Voir la liste des patients | Ses patients uniquement | Non | Tous |
| Voir la fiche d'un patient (BPM, cœur, historique, alertes) | Ses patients uniquement | Sa propre fiche uniquement | Tous |
| Voir la qualité de la liaison LoRa (RSSI, SNR, SF) | Oui | Oui, la sienne | Oui |
| Modifier les seuils d'alarme | Ses patients uniquement | Non | Oui |
| Exporter l'historique (CSV, rapport PDF) | Ses patients uniquement | Sa propre fiche uniquement | Tous |
| Créer l'accès d'un patient (mot de passe provisoire) | Ses patients uniquement | Non | Oui |
| Créer des comptes médecins, des patients avec leur holter | Non | Non | Oui |
| Affecter ou changer le médecin référent d'un patient | Non | Non | Oui |
| Réinitialiser le mot de passe d'un compte, le débloquer | Non | Non | Oui |
| Consulter le journal d'audit | Non | Non | Oui |
| Changer son propre mot de passe | Oui | Oui | Oui |

L'administrateur a sa page `/admin` (exigences G1 à G6). Son compte est créé au démarrage à partir des variables `ADMIN_*`, comme le compte médecin initial. Un médecin peut suivre plusieurs patients ; un patient a un seul médecin référent et un seul holter.

## 3. Exigences fonctionnelles

Chaque exigence a un identifiant, repris dans la recette (section 9) et dans le rapport. La priorité 1 couvre le cahier des charges du sujet ; la priorité 2 sert la note.

**Connexion (C)**

| ID | Exigence | Priorité |
| --- | --- | --- |
| C1 | Page de connexion : identifiant + mot de passe. Après connexion, le médecin arrive sur sa liste de patients, le patient sur sa propre fiche | 1 |
| C2 | Bouton de déconnexion, qui invalide la session côté serveur | 1 |
| C3 | Session expirée après 8 h d'inactivité ; retour automatique à la page de connexion | 2 |
| C4 | En 5 min, au plus 5 essais ratés par compte **et par adresse**, et 20 par adresse tous comptes confondus. L'appareil qui se trompe est bloqué, pas le compte : un inconnu ne peut pas empêcher un médecin de se connecter. Un compte inexistant répond exactement pareil | 2 |

**Page médecin (M)**

| ID | Exigence | Priorité |
| --- | --- | --- |
| M1 | Liste de ses patients sous forme de cartes : nom, petit cœur animé, BPM moyen, niveau d'alarme en couleur, heure du dernier message | 1 |
| M2 | Les cartes sont triées par gravité : critique, alerte, vigilance, normal, puis « sans données » | 2 |
| M3 | Un patient sans message depuis plus de 2 périodes d'envoi est marqué « holter muet » (gris) | 1 |
| M4 | Clic sur une carte : fiche détaillée du patient (exigences P1 à P5, vue par le médecin) | 1 |
| M5 | Sur la fiche : réglage des seuils bas/haut (niveaux 1 et 3), avec l'état « envoyé » puis « appliqué » | 1 |
| M6 | Bandeau d'alerte en haut de page dès qu'un de ses patients passe en niveau 2 ou 3 | 2 |
| M7 | Export de la période affichée (31 jours au plus) : **CSV** des mesures pour un tableur, et **rapport imprimable** (synthèse, courbe, temps par niveau, épisodes d'alerte, résumé par jour) à enregistrer en PDF pour le dossier médical | 2 |
| M8 | **ECG du patient** sur sa fiche, sous le cœur et au-dessus des seuils : en direct, et enregistré sur une période choisie. Holter réel : signal complet reçu par USB ; patient virtuel : signal simulé, au rythme de sa mesure et marqué « ECG simulé » ; sinon, un message explique pourquoi il n'y a pas de tracé | 1 |

**Page patient (P)**

| ID | Exigence | Priorité |
| --- | --- | --- |
| P1 | Grand cœur animé qui bat au rythme du dernier BPM moyen reçu (exigences A1 à A4) | 1 |
| P2 | Valeurs du dernier message : BPM moyen, min, max, niveau d'alarme, nombre d'alertes, heure de réception | 1 |
| P3 | Historique du BPM entre une date de début et une date de fin choisies (moyen, min et max sur un graphique) | 1 |
| P4 | Liste des alertes de la période choisie : date, niveau, BPM | 1 |
| P5 | Qualité de la liaison : RSSI, SNR et SF du dernier message, et leur évolution sur la période | 1 |
| P6 | Le patient télécharge ses propres données (CSV, rapport) : droit d'accès et de portabilité du RGPD | 2 |
| P7 | Son propre ECG, au même endroit que sur la page du médecin, en direct et enregistré ; 403 pour celui d'un autre patient | 1 |

**Administration (G)**

| ID | Exigence | Priorité |
| --- | --- | --- |
| G1 | Page `/admin`, réservée au rôle administrateur : comptes, patients et leur médecin, nombre de patients sans médecin et de comptes bloqués | 2 |
| G2 | Créer un compte médecin ; le mot de passe provisoire est généré par le serveur et affiché une seule fois | 2 |
| G3 | Créer un patient et lui attribuer son holter (`device_id` TTN) ; un holter ne peut appartenir qu'à un patient | 2 |
| G4 | Affecter, changer ou retirer le médecin référent d'un patient ; seul un compte de rôle médecin peut être choisi | 2 |
| G5 | Réinitialiser le mot de passe d'un compte : nouveau mot de passe provisoire, compte débloqué, sessions fermées | 2 |
| G6 | Désactiver un compte (départ d'un médecin) puis le réactiver : ses sessions sont fermées aussitôt, il ne peut plus se connecter, rien n'est effacé ; un médecin désactivé n'est plus proposé pour un patient ; l'administrateur ne peut pas désactiver son propre compte | 2 |

**Cœur animé (A)**

| ID | Exigence | Priorité |
| --- | --- | --- |
| A1 | La durée d'un battement vaut 60 / BPM secondes : à 90 BPM, le cœur bat toutes les 0,67 s | 1 |
| A2 | Couleur selon le niveau : rouge vif (normal), orange (vigilance), rouge foncé pulsant fort (alerte, critique), gris immobile (holter muet ou BPM = 0) | 1 |
| A3 | Chaque nouveau message change la vitesse en douceur, à la fin du battement en cours, sans saccade | 2 |
| A4 | Le cœur reste lisible sur téléphone et respecte le réglage « réduire les animations » du système | 2 |

**Données et démonstration (D)**

| ID | Exigence | Priorité |
| --- | --- | --- |
| D1 | Chaque uplink TTN est rattaché au bon patient par l'identifiant du holter (`device_id`) | 1 |
| D2 | Un uplink d'un holter inconnu est journalisé et ignoré, sans erreur | 1 |
| D3 | Générateur de patients virtuels dans Node-RED (activable, désactivé par défaut) : faux uplinks au même format, marqués « virtuel » à l'écran | 2 |

**Notifications Telegram au médecin (T)**

| ID | Exigence | Priorité |
| --- | --- | --- |
| T1 | Message dès qu'un uplink arrive avec le niveau 2 (alerte) ou 3 (critique) : numéro du patient, niveau, BPM moyen, min et max, heure | 1 |
| T2 | Message « holter muet » si aucun uplink depuis 2 périodes d'envoi + 1 min (3 min en démo, 31 min en usage réel) : batterie, portée radio, panne | 1 |
| T3 | Message spécifique si le BPM moyen vaut 0 : arrêt cardiaque ou électrodes décollées, à vérifier en priorité | 1 |
| T4 | Message « retour à la normale » quand le niveau redescend à 0 ou que le holter réémet | 1 |
| T5 | Pas plus d'un message du même type pour le même patient en 15 min, sauf aggravation | 1 |
| T6 | Message « liaison dégradée » si RSSI < −115 dBm ou SNR < −10 dB sur 3 messages de suite | 2 |
| T7 | Jeton du bot et identifiant de la discussion en variables d'environnement, jamais dans `flows.json` | 1 |
| T8 | Chaque notification est enregistrée dans la base et visible sur la page médecin | 2 |
| T9 | Les messages contiennent le **numéro** du patient, jamais son nom : Telegram est un service tiers. Le médecin lit ce numéro à côté du nom sur sa page | 2 |
| T10 | **Prise en charge** : bouton « Je prends en charge » sous chaque alerte Telegram et sur la page médecin. Le premier qui clique l'obtient ; son nom et l'heure s'affichent aux deux endroits et l'alerte n'est plus répétée, sauf aggravation | 2 |
| T11 | **Rappel** si une alerte critique ou un BPM nul n'est pris en charge par personne après 5 min, puis après 10 min | 2 |
| T12 | Commande `/statut` : état de tous les patients, par numéro. Le bot n'écoute que la discussion `TELEGRAM_CHAT_ID` | 2 |

**Un seul cœur réel à la fois.** Le banc de test n'a qu'un simulateur PicoECG-Sim et un holter : un seul patient réel émet. L'application gère pourtant N patients ; en démonstration, les patients virtuels (D3) servent à montrer le tri et les alertes de plusieurs patients.

L'animation ne montre pas chaque battement réel : LoRa ne transmet qu'un résumé par période. Le cœur bat au **BPM moyen de la dernière période**, ce qu'il faudra préciser dans le rapport et à l'écran (« rythme moyen de la dernière minute »).

## 4. Données

**Ce qui arrive de TTN.** L'uplink sur le port 1 fait 5 octets ; le payload formatter le décode ainsi (format validé le 10 novembre) :

| Champ décodé | Octet | Signification |
| --- | --- | --- |
| `bpm_moy` | 0 | BPM moyen de la période |
| `bpm_min` | 1 | BPM minimum de la période |
| `bpm_max` | 2 | BPM maximum de la période |
| `nb_alertes` | 3 | Alarmes déclenchées ou aggravées pendant la période |
| `niveau` | 4 | Niveau d'alarme au moment de l'envoi : 0 normal, 1 vigilance, 2 alerte, 3 critique |

Node-RED lit aussi dans le message TTN : `end_device_ids.device_id`, `received_at`, `rx_metadata[0].rssi`, `rx_metadata[0].snr` et `settings.data_rate.lora.spreading_factor`.

**Tables SQLite**

```sql
CREATE TABLE utilisateurs (
  id INTEGER PRIMARY KEY,
  identifiant TEXT UNIQUE NOT NULL,
  mdp_hash TEXT NOT NULL,             -- scrypt + sel, jamais le mot de passe
  role TEXT NOT NULL CHECK (role IN ('medecin', 'patient', 'admin')),
  nom TEXT NOT NULL,
  mdp_provisoire INTEGER DEFAULT 0    -- 1 : à changer à la prochaine connexion (S11)
);

CREATE TABLE tentatives (             -- essais de connexion ratés (C4), effacés après 1 h
  id INTEGER PRIMARY KEY,
  identifiant TEXT NOT NULL,          -- tel que tapé : le compte peut ne pas exister
  adresse TEXT NOT NULL,
  t INTEGER NOT NULL
);
CREATE INDEX idx_tentatives ON tentatives(adresse, t);

CREATE TABLE patients (
  id INTEGER PRIMARY KEY,
  nom TEXT NOT NULL,
  utilisateur_id INTEGER UNIQUE REFERENCES utilisateurs(id),  -- compte du patient, facultatif
  medecin_id INTEGER REFERENCES utilisateurs(id),
  device_id TEXT UNIQUE NOT NULL,     -- holter-01-enzo, ou virtuel-02...
  virtuel INTEGER DEFAULT 0,
  seuil_bas1 INTEGER DEFAULT 50, seuil_haut1 INTEGER DEFAULT 100,
  seuil_bas3 INTEGER DEFAULT 40, seuil_haut3 INTEGER DEFAULT 150,
  seuils_etat TEXT DEFAULT 'applique', -- 'envoye' puis 'applique'
  cfg_ver INTEGER DEFAULT 0           -- version des seuils confirmée par le holter
);

CREATE TABLE mesures (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  t INTEGER NOT NULL,                 -- horodatage en ms (received_at)
  bpm_moy INTEGER, bpm_min INTEGER, bpm_max INTEGER,
  nb_alertes INTEGER, niveau INTEGER,
  rssi REAL, snr REAL, sf INTEGER
);
CREATE INDEX idx_mesures ON mesures(patient_id, t);

CREATE TABLE notifications (          -- journal des messages Telegram (T8)
  id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  t INTEGER NOT NULL,
  type TEXT NOT NULL,                 -- alerte, critique, bpm_nul, muet, rappel, retour, reprise, liaison
  message TEXT NOT NULL,
  telegram_id INTEGER,                -- message Telegram correspondant (pour retrouver l'alerte au clic)
  pris_par TEXT, pris_t INTEGER,      -- qui l'a prise en charge, et quand (T10)
  relances INTEGER DEFAULT 0          -- rappels déjà envoyés (T11)
);

CREATE TABLE sessions (
  jeton TEXT PRIMARY KEY,             -- 32 octets aléatoires, en hexadécimal
  utilisateur_id INTEGER NOT NULL REFERENCES utilisateurs(id),
  expire INTEGER NOT NULL
);

CREATE TABLE journal (                -- journal d'audit (S10)
  id INTEGER PRIMARY KEY,
  t INTEGER NOT NULL,
  utilisateur_id INTEGER REFERENCES utilisateurs(id),   -- auteur de l'action
  action TEXT NOT NULL,               -- creer_medecin, creer_patient, affecter, reinit_mdp, changer_mdp, export_csv, rapport, sauvegarde, sauvegarde_echec
  cible TEXT,                         -- ex. « patient 5 (M. Bernard) »
  detail TEXT
);
CREATE INDEX idx_journal ON journal(t);
```

Les alertes ne sont pas une table à part : ce sont les mesures où `nb_alertes > 0` ou `niveau > 0`. Le BPM et l'historique d'un patient se lisent donc tous dans `mesures`, avec un seul index.

## 5. Architecture

Tout tient dans **un seul Node-RED**, découpé en onglets : échanges TTN, authentification, API, pages, démonstration. Les navigateurs ne parlent jamais à la base ni à TTN directement.

*Diagram: Chaque page passe par le contrôle d'accès de l'API (architecture de l'espace médecin et patient)*

Les pages ne contiennent aucune donnée : elles demandent tout à l'API, qui vérifie la session puis le droit sur le patient avant de lire la base. Le générateur de patients virtuels (D3) injecte de faux uplinks dans « Échanges TTN », ils suivent donc exactement le même chemin que les vrais.

## 6. Sécurité et confidentialité

Le BPM d'une personne identifiée est une **donnée de santé** au sens du RGPD. Même pour un prototype avec des patients fictifs, l'application applique les règles suivantes, et le rapport les justifie.

| ID | Mesure | Pourquoi |
| --- | --- | --- |
| S1 | Mots de passe stockés en **scrypt avec un sel unique** (module `crypto` de Node.js), jamais en clair ni en simple hachage | Une fuite de la base ne donne pas les mots de passe |
| S2 | Session = jeton aléatoire de 32 octets dans un **cookie `HttpOnly`, `SameSite=Strict`** | Le JavaScript de la page ne peut pas le lire ; pas d'envoi depuis un autre site |
| S3 | **Contrôle d'accès sur chaque route de l'API** : un sous-flow commun vérifie la session, puis le droit sur le patient demandé | Un patient qui change l'identifiant dans l'URL reçoit une erreur 403 |
| S4 | Requêtes SQL **paramétrées** uniquement (`$id`, jamais de concaténation) | Pas d'injection SQL |
| S5 | Valeurs affichées avec `textContent`, jamais `innerHTML` | Pas d'injection de code dans la page |
| S6 | Clé d'API TTN dans les **identifiants chiffrés de Node-RED** (credentials), jamais dans le `flows.json` versionné | Le dépôt Git ne contient aucun secret |
| S7 | Éditeur Node-RED protégé par mot de passe (`adminAuth`) | Personne ne modifie les flows sans compte |
| S8 | Seuils reçus validés côté serveur : entiers, 30 ≤ bas < haut ≤ 220 | Un appel forgé ne peut pas envoyer de valeur absurde au holter |
| S9 | **HTTPS** devant Node-RED (reverse proxy Caddy, service du `docker-compose.yml`), cookie `Secure` en HTTPS, Node-RED en clair seulement sur `127.0.0.1` | Mot de passe et cookie chiffrés sur le réseau |
| S10 | **Journal d'audit** (table `journal`) : création de comptes et de patients, affectations, réinitialisations et changements de mot de passe, exports et rapports, avec l'auteur et l'heure ; conservé 1 an | Traçabilité des accès aux données de santé |
| S11 | Chacun change son mot de passe (l'actuel est exigé, 10 caractères minimum) ; ses autres sessions sont alors fermées. Avec un mot de passe **provisoire**, le serveur refuse tout le reste (403) tant qu'il n'est pas changé | Un mot de passe provisoire ne reste pas en service |
| S12 | En-tête **`Content-Security-Policy`** sur chaque page : seuls les scripts dont l'empreinte SHA-256 est annoncée s'exécutent, et la page ne parle qu'à ce serveur | Un script injecté dans la page ne s'exécute pas |
| S13 | **Sauvegarde** de la base chaque nuit (et au démarrage si rien n'a été fait le jour même), chiffrée en AES-256-GCM, 14 jours conservés, à copier hors de la Raspberry Pi ; un échec est écrit au journal et envoyé sur Telegram | Une carte SD en panne ne fait pas perdre l'historique ; le fichier copié est illisible sans la phrase secrète |
| S14 | **Alerte d'intrusion** : quand trop de mots de passe faux bloquent un appareil, message Telegram avec son adresse et ligne au journal ; au plus un message par adresse et quatre en tout par quart d'heure, sans l'identifiant tapé | Une attaque ne passe pas inaperçue, et un inconnu ne peut rien écrire sur le téléphone du médecin |

S9 est réalisée dans la version Docker : le certificat vient de l'autorité locale de Caddy (`tls internal`), chaque appareil doit lui faire confiance une fois. Sans Docker (Node-RED lancé à la main), l'application reste en HTTP.

## 7. Exigences non fonctionnelles

| ID | Exigence | Valeur cible |
| --- | --- | --- |
| N1 | Délai entre la réception TTN et l'affichage | 10 s au plus (les pages interrogent l'API toutes les 5 s) |
| N2 | Période d'envoi du holter prise en compte | 1 min en démo, 15 min en usage réel (règle TTN des 30 s d'antenne par jour) : réglable par une variable, sans changer le code des pages |
| N3 | Affichage d'un historique de 24 h | Moins de 1 s |
| N4 | Compatibilité | Chrome, Firefox, Safari récents ; pages lisibles dès 360 px de large (téléphone) |
| N5 | Fonctionnement hors Internet côté pages | Aucune dépendance en ligne : la bibliothèque de graphiques est servie par Node-RED |
| N6 | Nombre de patients | Au moins 20 sans ralentissement visible |
| N7 | Maintenabilité | Un onglet Node-RED par fonction (ingestion, authentification, API, pages, démo) ; le `flows.json` exporté et versionné dans Git à chaque étape |
| N8 | Robustesse | Un uplink mal formé ou un holter inconnu ne bloque jamais le flow ; il est journalisé |

**Pourquoi interroger l'API toutes les 5 s plutôt qu'un WebSocket ?** Les données arrivent au mieux une fois par minute ; 5 s suffisent largement. Surtout, chaque requête passe par le contrôle d'accès S3. Un WebSocket diffuse par défaut à tous les clients connectés : un patient pourrait recevoir les données d'un autre. Ce choix est à défendre en soutenance.

## 8. Plan de réalisation

Huit étapes, **le médecin d'abord** : la page patient arrive en dernier. Chaque étape livre un morceau qui fonctionne et se montre au prof : un fichier JSON à importer dans Node-RED, un test, une capture et un commit.

| Étape | Contenu | Exigences | C'est fini quand… |
| --- | --- | --- | --- |
| 1 | Base SQLite : module `node-red-node-sqlite`, création des tables, enregistrement du holter réel | — | Un nœud debug affiche le patient lu dans la base |
| 2 | Ingestion TTN : uplink MQTT → rattachement au patient → table `mesures` | D1, D2, N8 | Chaque uplink de `holter-01-enzo` crée une ligne ; un holter inconnu est journalisé |
| 3 | Alertes Telegram : bot, détection des dysfonctionnements, anti-spam, prise en charge, rappels | T1 à T12 | Fichier SVTA ou IVR : le message arrive sur le téléphone ; simulateur arrêté : « holter muet » |
| 4 | Authentification du médecin : connexion, sessions, contrôle d'accès | C1 à C4, S1 à S4 | Une requête sans cookie reçoit 401 |
| 5 | API médecin : liste des patients, dernier état, historique, notifications | M1, M4 | Les routes répondent en JSON, testées dans le navigateur |
| 6 | Page médecin avec cœurs animés, fiche détaillée, historique | M1 à M6, A1 à A4 | Le cœur bat à 90 BPM avec le fichier NSR ; l'historique d'une période s'affiche |
| 7 | Seuils à distance : formulaire, downlink TTN, lecture par l'Arduino, retour « appliqué » | M5, S8 | Un seuil changé sur la page modifie les alarmes de la carte |
| 8 | Page patient, patients virtuels, export Git, recette | P1 à P5, D3, N1 à N7 | Toute la checklist de la section 9 est cochée |

L'étape 7 touche aussi le firmware : le sketch actuel ne lit pas encore les downlinks (`ttn.onMessage`). Il faudra aussi y envoyer la version des seuils dans l'uplink, pour que la page sache qu'ils sont appliqués.

## 9. Recette

Cocher chaque ligne avec la preuve (capture ou vidéo) dans le carnet de bord.

Connexion et sécurité :

- [ ] Le médecin se connecte et arrive sur sa liste de patients (C1)
- [ ] Le patient se connecte et arrive sur sa propre fiche (C1)
- [ ] Après déconnexion, le bouton « retour » du navigateur ne redonne pas accès aux données (C2)
- [ ] Un patient qui remplace son numéro par celui d'un autre dans l'URL de l'API reçoit 403 (S3)
- [ ] Aucun mot de passe en clair dans la base ; aucune clé TTN dans le dépôt Git (S1, S6)
- [ ] 5 mauvais mots de passe bloquent l'appareil 5 min pour ce compte ; un autre appareil peut toujours se connecter (C4)
- [ ] Un mot de passe provisoire doit être changé à la première connexion (S11)
- [ ] Un message Telegram contient le numéro du patient, pas son nom (T9)
- [ ] Une alerte prise en charge depuis Telegram affiche le nom sur la page médecin, et ne sonne plus (T10, T11)
- [ ] `/statut` répond avec l'état des patients (T12)
- [ ] Une sauvegarde est récupérée sur le PC, puis restaurée (S13)
- [ ] Trop de mauvais mots de passe : un message Telegram le signale (S14)
- [ ] Un médecin ou un patient qui appelle `/api/admin/…` reçoit 403 (S3)
- [ ] Le changement de mot de passe exige l'actuel, puis la connexion marche avec le nouveau (S11)

Administration :

- [ ] L'administrateur se connecte et arrive sur `/admin` (G1)
- [ ] Il crée un médecin, puis un patient avec son holter ; le médecin le voit dans sa liste (G2, G3)
- [ ] Il retire le médecin d'un patient : le médecin ne le voit plus (G4)
- [ ] Il réinitialise un mot de passe : l'ancien ne marche plus, le compte est débloqué (G5)
- [ ] Il désactive un compte : la personne est déconnectée et ne peut plus se connecter ; il le réactive (G6)
- [ ] Chaque action apparaît dans le journal d'audit (S10)

Données et pages :

- [ ] Un uplink du holter apparaît sur les deux pages en moins de 10 s (N1)
- [ ] Fichier NSR : le cœur bat à environ 90 BPM, en rouge vif (A1, A2)
- [ ] Fichier SVTA ou IVR : la couleur et la vitesse du cœur changent (A2)
- [ ] Simulateur arrêté : le patient passe « holter muet », le cœur devient gris et s'arrête (M3, A2)
- [ ] Historique : une période choisie (début, fin) affiche le BPM et les alertes (P3, P4)
- [ ] RSSI, SNR et SF visibles sur les deux pages (P5)
- [ ] « Export CSV » télécharge les mesures de la période, lisibles dans Excel ; « Rapport PDF » s'imprime sur une page A4 (M7)
- [ ] Le patient exporte ses propres données, pas celles d'un autre (P6, S3)
- [ ] L'ECG s'affiche sous le cœur, en direct puis enregistré, pour un patient virtuel et pour le holter branché en USB (M8, P7)
- [ ] Un seuil modifié par le médecin passe de « envoyé » à « appliqué », et l'alarme de la carte change (M5)
- [ ] Avec 2 patients virtuels actifs, le médecin voit 3 cartes triées par gravité (D3, M2)
- [ ] Les pages s'affichent correctement sur téléphone (N4)
