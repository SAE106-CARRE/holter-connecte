# Holter connecté ECG — Guide de réalisation et améliorations

Oct 13, 2026 · @Enzo

## 1. Vue d'ensemble

Le projet se découpe en deux chaînes : une chaîne **locale** à 250 Hz (ECG brut, Raspberry Pi, site local) et une chaîne **LoRa** très économe (pouls, alarmes, seuils) vers TTN puis Node-RED. Ce découpage n'est pas un choix de confort : LoRa ne peut physiquement pas transporter un ECG.

**Contraintes à connaître avant d'écrire une ligne de code**

- **Débit LoRa.** Sur le réseau public TTN, la Fair Use Policy limite chaque nœud à 30 s de temps d'antenne en montée et à 10 downlinks par 24 h ([source](https://www.thethingsnetwork.org/forum/t/the-things-network-fair-use-policy/47689)). Un ECG à 250 Hz sur 10 bits produit environ 300 octets/s : il reste en local.
- **Classe A.** Un downlink (nouveaux seuils) n'est livré qu'après un uplink du nœud. Avec un résumé toutes les 15 min (choix justifié à l'étape 2), un changement de seuil peut mettre jusqu'à 15 min à s'appliquer. Il faut l'afficher dans l'interface (« en attente » puis « appliqué »).
- **The Things Uno = Arduino Leonardo + module RN2483 (EU868).** 2,5 Ko de RAM seulement : la carte acquiert et transmet, le Raspberry Pi calcule.
- **Envoi LoRa bloquant.** La bibliothèque `TheThingsNetwork` bloque environ 2 à 3 s pendant un envoi (fenêtres de réception RX1/RX2). L'ECG a donc un trou à chaque uplink : on le marque dans les données (voir étape 1, et l'amélioration « driver non bloquant »).
- **Pas un dispositif médical.** L'AD8232 est une carte d'évaluation. Le prototype détecte des dépassements de seuil, il ne pose aucun diagnostic. Écris-le dans le rapport.

**Qui fait quoi**

| Composant | Rôle | Technologie |
| --- | --- | --- |
| AD8232 + électrodes | Amplifie et filtre l'ECG, signale une électrode décollée (LO+/LO−) | Analogique |
| The Things Uno | Échantillonne à 250 Hz, envoie au Pi par USB, émet et reçoit en LoRa | C++ Arduino, bibliothèque TheThingsNetwork |
| Raspberry Pi 3 | Détection des QRS, calcul du BPM, alarmes, stockage, site local, décide quoi envoyer en LoRa | Python, SQLite, FastAPI, uPlot |
| The Things Stack (TTN v3) | Reçoit via la passerelle, décode le payload, publie en MQTT, transmet les downlinks | Payload formatter JavaScript |
| Serveur distant | Historique du pouls, dashboard, RSSI/SNR, réglage des seuils | Node-RED, InfluxDB |

Pourquoi le calcul sur le Pi : la détection des battements a besoin de filtres et de mémoire, ce que le Leonardo n'a pas. En Python, l'algorithme est aussi testable sur des ECG de référence, ce qui vaut des points (section 8).

*Diagram: L’ECG brut reste en local ; seuls le pouls et les alarmes passent en LoRa (architecture du holter · chaîne locale et chaîne LoRa)*

À gauche et au centre, l'ECG à 250 Hz ne quitte pas le Pi ; à droite, seuls les résumés, les alarmes et les seuils traversent LoRa et TTN.

## 2. Matériel et câblage

L'AD8232 s'alimente en **3,3 V** et se branche sur 5 fils ; la carte The Things Uno se branche au Raspberry Pi par son câble micro-USB, qui l'alimente aussi.

| Broche AD8232 | Broche The Things Uno | Remarque |
| --- | --- | --- |
| GND | GND | Masse commune |
| 3.3v | 3.3V | Jamais 5 V |
| OUTPUT | A0 | Signal ECG analogique (0 à 3,3 V) |
| LO+ | D10 | Passe à 1 si une électrode se décolle |
| LO− | D11 | Idem |
| SDN | Non connecté (ou D9) | Sur D9 : mise en veille du capteur pour économiser l'énergie |

**Points de vigilance**

- **Niveaux logiques.** LO+/LO− sortent 3,3 V, lus sur une carte en 5 V. Ça fonctionne en général, mais la marge est faible : vérifie que `digitalRead` passe bien à 1 en décollant une électrode.
- **Résolution.** Avec la référence 5 V par défaut, le signal 0–3,3 V utilise environ 675 des 1024 niveaux du CAN, ce qui suffit. Passer en `analogReference(EXTERNAL)` avec 3,3 V sur AREF améliore la résolution, mais un mauvais ordre d'appel peut endommager la carte : à éviter sauf si tu maîtrises.
- **Placement des électrodes** (montage thoracique, moins d'artefacts que sur les bras) : RA sous la clavicule droite, LA sous la clavicule gauche, RL en bas à droite de l'abdomen. Les couleurs varient selon les câbles : fie-toi aux marquages RA/LA/RL. Peau propre et sèche, électrodes neuves.
- **Bruit.** Le patient immobile pendant la démo ; éloigne les câbles d'alimentation secteur (le 50 Hz se voit très bien sur l'ECG).

**Sécurité électrique (à mettre dans le rapport)**

- Quand les électrodes sont sur une personne, aucun élément de la chaîne ne doit être relié au secteur par une alimentation non médicale. Alimente le Pi avec une **batterie USB** et accède-y en WiFi. Si un portable est branché en USB, il doit être sur batterie.
- Respecte les consignes du sujet : le matériel est fragile et sa casse est à tes frais. Ne branche ou débranche jamais un fil carte sous tension.

**Logiciels à installer**

- Poste de dev : Arduino IDE 2 (ou `arduino-cli`) + bibliothèque **TheThingsNetwork** (gestionnaire de bibliothèques).
- Raspberry Pi : Raspberry Pi OS Lite 64 bits, SSH et WiFi activés via Raspberry Pi Imager, puis :

```bash
sudo apt update && sudo apt install -y python3-venv git sqlite3
sudo usermod -aG dialout $USER   # accès au port série /dev/ttyACM0
python3 -m venv ~/holter/.venv && source ~/holter/.venv/bin/activate
pip install pyserial numpy scipy fastapi "uvicorn[standard]" paho-mqtt
```

## 3. Étape 1 : firmware Arduino

La carte fait trois choses, et rien d'autre : échantillonner A0 à 250 Hz, envoyer chaque échantillon au Pi en texte, et exécuter les ordres d'émission LoRa que le Pi lui donne. Toute l'intelligence est côté Pi.

**1a. Valider le capteur seul (30 min).** Avant tout LoRa, flashe un sketch minimal qui fait `Serial.println(analogRead(A0))` toutes les 4 ms et ouvre le Traceur série de l'IDE. Tu dois voir le complexe QRS (pic net) environ une fois par seconde. Si c'est plat ou saturé : électrodes, câblage, alimentation 3,3 V.

**1b. Protocole série Uno ↔ Pi** (115 200 bauds, une ligne par message)

| Sens | Message | Signification |
| --- | --- | --- |
| Uno → Pi | `E,<n>,<v>` | Échantillon : compteur n (0–65535, détecte les pertes), valeur v (0–1023, ou −1 si électrode décollée) |
| Uno → Pi | `G` | Début d'un trou : envoi LoRa en cours (\~2–3 s) |
| Uno → Pi | `T,<code>` | Résultat de l'envoi (1 = émis, 2 = émis + downlink reçu, négatif = erreur) |
| Uno → Pi | `D,<port>,<hex>` | Downlink reçu de TTN, relayé tel quel |
| Pi → Uno | `L,<port>,<hex>` | Ordre d'émettre ces octets sur ce port LoRa |

**1c. Sketch complet**

```cpp
#include <TheThingsNetwork.h>

// --- À remplir depuis la console TTN (étape 2) ---
const char *appEui = "0000000000000000";                 // JoinEUI
const char *appKey = "00000000000000000000000000000000"; // AppKey

#define loraSerial Serial1   // module RN2483
#define piSerial   Serial    // USB vers le Raspberry Pi
TheThingsNetwork ttn(loraSerial, piSerial, TTN_FP_EU868);

const uint8_t PIN_ECG = A0, PIN_LO_P = 10, PIN_LO_N = 11;
const unsigned long PERIODE_US = 4000;   // 250 Hz

unsigned long prochain;
uint16_t compteur = 0;
uint8_t txBuf[16], txLen = 0, txPort = 1;
bool txAFaire = false;
char ligne[48];
uint8_t lgLen = 0;

void surDownlink(const uint8_t *payload, size_t taille, port_t port) {
  piSerial.print(F("D,")); piSerial.print(port); piSerial.print(',');
  for (size_t i = 0; i < taille; i++) {
    if (payload[i] < 0x10) piSerial.print('0');
    piSerial.print(payload[i], HEX);
  }
  piSerial.println();
}

uint8_t hexVal(char c) { return (c <= '9') ? c - '0' : (c | 0x20) - 'a' + 10; }

void traiterLigne() {               // attendu : L,<port>,<hex>
  if (ligne[0] != 'L' || ligne[1] != ',') return;
  char *p = ligne + 2;
  txPort = (uint8_t) strtol(p, &p, 10);
  if (*p != ',') return;
  p++;
  txLen = 0;
  while (p[0] && p[1] && txLen < sizeof(txBuf)) {
    txBuf[txLen++] = (hexVal(p[0]) << 4) | hexVal(p[1]);
    p += 2;
  }
  txAFaire = txLen > 0;
}

void lireCommandesPi() {
  while (piSerial.available()) {
    char c = piSerial.read();
    if (c == '\r') continue;
    if (c == '\n') { ligne[lgLen] = '\0'; traiterLigne(); lgLen = 0; }
    else if (lgLen < sizeof(ligne) - 1) ligne[lgLen++] = c;
  }
}

void setup() {
  pinMode(PIN_LO_P, INPUT);
  pinMode(PIN_LO_N, INPUT);
  loraSerial.begin(57600);
  piSerial.begin(115200);
  while (!piSerial && millis() < 10000) {}
  ttn.onMessage(surDownlink);
  ttn.showStatus();           // affiche le DevEUI à recopier dans TTN
  ttn.join(appEui, appKey);   // OTAA, bloque jusqu'au join
  prochain = micros();
}

void loop() {
  if ((long)(micros() - prochain) >= 0) {
    prochain += PERIODE_US;
    bool decolle = digitalRead(PIN_LO_P) || digitalRead(PIN_LO_N);
    int v = decolle ? -1 : analogRead(PIN_ECG);
    piSerial.print(F("E,")); piSerial.print(compteur++);
    piSerial.print(','); piSerial.println(v);
  }
  lireCommandesPi();
  if (txAFaire) {
    txAFaire = false;
    piSerial.println(F("G"));                       // trou dans l'ECG
    ttn_response_t r = ttn.sendBytes(txBuf, txLen, txPort);
    piSerial.print(F("T,")); piSerial.println((int) r);
    prochain = micros();                            // resynchronisation après l'envoi bloquant
  }
}
```

**1d. Vérifications**

- Au premier démarrage, le moniteur série affiche le **DevEUI** du RN2483 : note-le pour l'étape 2.
- La bibliothèque écrit aussi ses messages de debug sur le port USB : le Pi ignorera toute ligne qui ne commence pas par `E,`, `G`, `T,` ou `D,`.
- Le compteur `n` doit augmenter de 1 à chaque ligne ; un saut signale une perte (hors trous `G`).

## 4. Étape 2 : The Things Network (TTN v3)

L'objectif de cette étape : voir arriver dans la console TTN un message décodé `{bpm_moy: 72, …}` et savoir pousser un downlink de seuils.

**2a. Application et device**

1. Crée un compte sur thethingsnetwork.org, ouvre la console et choisis le cluster **Europe 1** (`eu1.cloud.thethings.network`).
2. Vérifie que la passerelle de l'université est en ligne (le sujet en fournit une). Sinon, rien ne passera, quoi que tu codes.
3. *Create application* : identifiant en minuscules, par exemple `holter-ecg-enzo`.
4. *Register end device* → saisie manuelle :
   1. Frequency plan : *Europe 863-870 MHz (SF9 for RX2 - recommended)*.
   2. LoRaWAN version : *1.0.2*, Regional Parameters : *RP001 1.0.2 revision B* (versions supportées par le RN2483).
   3. JoinEUI : `0000000000000000` ; DevEUI : celui affiché par `ttn.showStatus()` ; AppKey : *Generate*.
   4. End device ID : `holter-01`.
5. Copie l'AppKey (format msb) dans le sketch, flashe, puis ouvre *Live data* : tu dois voir *Join request* puis *Join accept*.

**2b. Format des messages (binaire, le plus court possible)**

| Port | Sens | Octets | Contenu |
| --- | --- | --- | --- |
| 1 | Uplink | 5 | Résumé : BPM moyen, min, max, drapeaux (bit 0 électrode décollée, bit 1 alarme haute, bit 2 alarme basse, bit 3 trou de données), version de config |
| 2 | Uplink | 3 | Alarme : type (1 haute, 2 basse, 3 électrode), BPM, durée en s (plafonnée à 255) |
| 10 | Downlink | 3 | Seuils : BPM bas, BPM haut, version de config |

**Budget d'antenne (à mettre dans le rapport, ça montre que tu as compris LoRa).** Un uplink de 5 octets fait 18 octets avec l'en-tête LoRaWAN. J'ai calculé environ 52 ms à SF7, 185 ms à SF9 et 1,3 s à SF12 (valeurs approchées, à vérifier avec un calculateur d'airtime). Choix recommandé :

- Résumé toutes les **15 min** : 96 messages/jour, environ 18 s à SF9.
- Alarmes limitées à 1 toutes les 5 min et 20 par jour : environ 4 s à SF9.
- Total ≈ 22 s, sous les 30 s autorisés. Garde l'ADR activé (débit adapté automatiquement à la qualité du lien).

**2c. Payload formatter** — onglet *Payload formatters* de l'application, *Uplink* → *Custom Javascript formatter* :

```javascript
function decodeUplink(input) {
  var b = input.bytes;
  if (input.fPort === 1 && b.length >= 5) {
    return { data: {
      type: "resume",
      bpm_moy: b[0], bpm_min: b[1], bpm_max: b[2],
      electrode_decollee: (b[3] & 1) !== 0,
      alarme_haute: (b[3] & 2) !== 0,
      alarme_basse: (b[3] & 4) !== 0,
      trou_donnees: (b[3] & 8) !== 0,
      cfg_ver: b[4]
    }};
  }
  if (input.fPort === 2 && b.length >= 3) {
    var types = { 1: "haute", 2: "basse", 3: "electrode" };
    return { data: { type: "alarme", alarme: types[b[0]] || "inconnue", bpm: b[1], duree_s: b[2] } };
  }
  return { errors: ["port ou taille inattendus"] };
}
```

Puis *Downlink* → *Custom Javascript formatter* :

```javascript
function encodeDownlink(input) {
  var d = input.data;
  if (d.bpm_bas >= 30 && d.bpm_haut <= 220 && d.bpm_bas < d.bpm_haut) {
    return { fPort: 10, bytes: [d.bpm_bas, d.bpm_haut, d.cfg_ver & 0xff] };
  }
  return { errors: ["seuils invalides"] };
}

function decodeDownlink(input) {
  return { data: { bpm_bas: input.bytes[0], bpm_haut: input.bytes[1], cfg_ver: input.bytes[2] } };
}
```

Test manuel : *Messaging* → *Downlink*, port 10, payload `32 78 01` (50 et 120 BPM, version 1). Le Pi doit recevoir `D,10,327801` juste après l'uplink suivant.

**2d. Intégration MQTT** — *Integrations* → *MQTT* :

- Serveur : `eu1.cloud.thethings.network`, port **8883** (TLS).
- Utilisateur : `holter-ecg-enzo@ttn` ; mot de passe : une clé d'API générée ici (copie-la tout de suite, elle n'est plus affichée ensuite).
- Crée **deux clés** : une en lecture seule pour le Pi (RSSI/SNR), une lecture + écriture des downlinks pour Node-RED. Le principe du moindre privilège se valorise en soutenance.
- Topics : uplinks sur `v3/<app-id>@ttn/devices/<device-id>/up`, downlinks à publier sur `v3/<app-id>@ttn/devices/<device-id>/down/push`.
- Champs utiles de l'uplink JSON : `uplink_message.decoded_payload`, `uplink_message.rx_metadata[0].rssi`, `uplink_message.rx_metadata[0].snr`, `uplink_message.settings.data_rate.lora.spreading_factor`, `received_at`.

Test depuis n'importe quel Linux :

```bash
mosquitto_sub -h eu1.cloud.thethings.network -p 8883 --capath /etc/ssl/certs \
  -u "holter-ecg-enzo@ttn" -P "NNSXS.TA_CLE" \
  -t "v3/holter-ecg-enzo@ttn/devices/+/up" -v
```

## 5. Étape 3 : Raspberry Pi (traitement + interface locale)

Sur le Pi, un seul service Python fait tout : il lit le port série, détecte les battements, déclenche les alarmes, stocke dans SQLite, pilote les envois LoRa et sert le site local (FastAPI + WebSocket). Un seul processus, c'est plus simple à déboguer ; le découpage en conteneurs vient en amélioration (section 8).

**3a. Arborescence**

```text
holter/
├── app.py          # acquisition + alarmes + LoRa + API web
├── qrs.py          # détecteur de battements
├── schema.sql      # tables SQLite
├── .env            # identifiants TTN (jamais dans Git)
└── static/
    ├── index.html        # ECG en direct
    └── historique.html   # ECG et BPM sur une période
```

**3b. Base de données** — `schema.sql`. Une ligne = 1 s d'ECG (250 valeurs int16 dans un BLOB), soit environ 43 Mo par jour : une carte SD de 32 Go tient des mois.

```sql
CREATE TABLE IF NOT EXISTS ecg        (t0 REAL PRIMARY KEY, fs INTEGER, samples BLOB);
CREATE TABLE IF NOT EXISTS battements (t REAL, bpm REAL);
CREATE TABLE IF NOT EXISTS evenements (t REAL, type TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS lora       (t REAL, rssi REAL, snr REAL, sf INTEGER, port INTEGER);
CREATE INDEX IF NOT EXISTS idx_battements_t ON battements(t);
CREATE INDEX IF NOT EXISTS idx_lora_t ON lora(t);
```

**3c. Détection des battements** — `qrs.py`. Version simplifiée de l'algorithme de Pan-Tompkins (la référence du domaine, à citer dans le rapport) : filtre passe-bande 5–15 Hz pour isoler le QRS, dérivée, mise au carré, moyenne glissante sur 150 ms, puis seuil adaptatif et période réfractaire de 250 ms (impossible d'avoir deux battements plus proches, soit 240 BPM).

```python
# qrs.py — détection des complexes QRS en flux (Pan-Tompkins simplifié)
import collections
import numpy as np
from scipy.signal import butter, lfilter, lfilter_zi


class DetecteurQRS:
    def __init__(self, fs=250):
        self.fs = fs
        self.b, self.a = butter(2, [5, 15], btype="bandpass", fs=fs)
        self.zi = lfilter_zi(self.b, self.a) * 0.0
        self.fenetre = collections.deque(maxlen=int(0.150 * fs))
        self.precedent = 0.0
        self.n = 0
        self.apprentissage = []
        self.signal = None      # niveau des pics QRS (SPKI)
        self.bruit = 0.0        # niveau du bruit (NPKI)
        self.dans_qrs = False
        self.pic, self.idx_pic = 0.0, 0
        self.dernier = None
        self.rr = collections.deque(maxlen=8)

    def traiter(self, echantillons):
        """Reçoit des valeurs brutes, renvoie la liste des (indice, bpm) détectés."""
        y, self.zi = lfilter(self.b, self.a, echantillons, zi=self.zi)
        battements = []
        for v in y:
            d = v - self.precedent
            self.precedent = v
            self.fenetre.append(d * d)
            m = sum(self.fenetre) / len(self.fenetre)
            self.n += 1
            if self.signal is None:                       # 2 s d'apprentissage
                self.apprentissage.append(m)
                if len(self.apprentissage) >= 2 * self.fs:
                    self.signal = max(self.apprentissage)
                    self.bruit = float(np.mean(self.apprentissage))
                continue
            seuil = self.bruit + 0.25 * (self.signal - self.bruit)
            if m > seuil:
                if not self.dans_qrs or m > self.pic:
                    self.pic, self.idx_pic = m, self.n
                self.dans_qrs = True
            elif self.dans_qrs:                           # fin du QRS : on valide le pic
                self.dans_qrs = False
                if self.dernier is None or self.idx_pic - self.dernier > 0.25 * self.fs:
                    self.signal = 0.125 * self.pic + 0.875 * self.signal
                    if self.dernier is not None:
                        self.rr.append((self.idx_pic - self.dernier) / self.fs)
                        battements.append((self.idx_pic, 60.0 / float(np.median(self.rr))))
                    self.dernier = self.idx_pic
            else:
                self.bruit = 0.002 * m + 0.998 * self.bruit
        return battements
```

Le BPM est la médiane des 8 derniers intervalles RR : un battement manqué ou en trop ne fait pas sauter la valeur. Ce détecteur est volontairement simple ; sa précision se **mesure** sur des ECG de référence (section 8), c'est un des meilleurs leviers de note.

**3d. Service principal** — `app.py`. Trois parties : la boucle d'acquisition (thread), l'abonnement MQTT à TTN pour le RSSI/SNR (thread), et l'API web.

Règles d'alarme choisies (à justifier dans le rapport) : un dépassement doit durer **10 s** avant de déclencher (évite les fausses alarmes sur un artefact), au plus une alarme toutes les **5 min** et **20 par jour** (budget LoRa). Les envois LoRa passent par une file : la carte n'a qu'un tampon d'émission, donc un seul ordre à la fois.

```python
# app.py — acquisition série, alarmes, stockage, pilotage LoRa et site local
import asyncio, collections, json, os, sqlite3, threading, time
from contextlib import asynccontextmanager

import numpy as np
import paho.mqtt.client as mqtt
import serial
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

from qrs import DetecteurQRS

PORT_SERIE = os.environ.get("PORT_SERIE", "/dev/ttyACM0")
APP_ID = os.environ["TTN_APP_ID"]            # ex. holter-ecg-enzo
DEVICE_ID = os.environ["TTN_DEVICE_ID"]      # ex. holter-01
CLE_TTN = os.environ["TTN_API_KEY"]          # clé en lecture seule
FS = 250
RESUME_S = int(os.environ.get("RESUME_S", 15 * 60))   # 60 en mode démo
CONFIRMATION_S = 10
ANTI_REBOND_S = 5 * 60
ALARMES_MAX_JOUR = 20
CODES_ALARME = {"haute": 1, "basse": 2, "electrode": 3}
DRAPEAUX_ALARME = {"haute": 2, "basse": 4, "electrode": 1}

db = sqlite3.connect(os.environ.get("DB_PATH", "holter.db"), check_same_thread=False)
db.execute("PRAGMA journal_mode=WAL")
db.executescript(open("schema.sql").read())
verrou = threading.Lock()

etat = {"bpm": None, "electrode": False, "bas": 50, "haut": 120, "cfg_ver": 0}
clients, boucle = set(), None


def ecrire(sql, valeurs):
    with verrou:
        db.execute(sql, valeurs)
        db.commit()


def diffuser(msg):
    """Envoie un message JSON à tous les navigateurs connectés (appelé depuis les threads)."""
    if boucle is None:
        return
    texte = json.dumps(msg)
    for ws in list(clients):
        asyncio.run_coroutine_threadsafe(ws.send_text(texte), boucle)


def boucle_acquisition():
    ser = serial.Serial(PORT_SERIE, 115200, timeout=1)
    det = DetecteurQRS(FS)
    file_lora, lora_occupe_depuis = collections.deque(), None
    bloc, t_bloc, trame = [], None, []
    bpms, drapeaux = [], 0
    depuis = {"haute": None, "basse": None, "electrode": None}
    alarmes = collections.deque()          # horodatages des alarmes des dernières 24 h
    dernier_resume = time.time()

    while True:
        ligne = ser.readline().decode(errors="ignore").strip()
        t = time.time()

        if ligne.startswith("E,"):
            v = int(ligne.split(",")[2])
            ok = v >= 0
            if ok != etat["electrode"]:
                etat["electrode"] = ok
                diffuser({"type": "electrode", "ok": ok})
            if not ok:
                etat["bpm"] = None
            else:
                bloc.append(v)
                trame.append(v)
                t_bloc = t_bloc or t
                for _, bpm in det.traiter([v]):
                    etat["bpm"] = round(bpm)
                    bpms.append(bpm)
                    ecrire("INSERT INTO battements VALUES (?, ?)", (t, bpm))
                    diffuser({"type": "bpm", "bpm": etat["bpm"]})
                if len(trame) >= 25:                  # 10 paquets par seconde vers le navigateur
                    diffuser({"type": "ecg", "v": trame})
                    trame = []
                if len(bloc) >= FS:                   # 1 s d'ECG = 1 ligne en base
                    ecrire("INSERT INTO ecg VALUES (?, ?, ?)",
                           (t_bloc, FS, np.array(bloc, dtype=np.int16).tobytes()))
                    bloc, t_bloc = [], None

        elif ligne == "G":                            # envoi LoRa en cours : trou de 2 à 3 s
            drapeaux |= 8
            det = DetecteurQRS(FS)
            bloc, t_bloc = [], None

        elif ligne.startswith("T,"):                  # fin d'envoi LoRa
            lora_occupe_depuis = None
            ecrire("INSERT INTO evenements VALUES (?, ?, ?)", (t, "lora_tx", ligne[2:]))

        elif ligne.startswith("D,10,"):               # nouveaux seuils envoyés à distance
            o = bytes.fromhex(ligne.split(",")[2])
            etat.update(bas=o[0], haut=o[1], cfg_ver=o[2])
            ecrire("INSERT INTO evenements VALUES (?, ?, ?)", (t, "seuils", f"{o[0]}-{o[1]} v{o[2]}"))
            diffuser({"type": "seuils", "bas": o[0], "haut": o[1], "cfg_ver": o[2]})

        # Alarmes : condition maintenue CONFIRMATION_S secondes
        b = etat["bpm"]
        conditions = {
            "haute": b is not None and b > etat["haut"],
            "basse": b is not None and b < etat["bas"],
            "electrode": not etat["electrode"],
        }
        while alarmes and t - alarmes[0] > 86400:
            alarmes.popleft()
        for nom, actif in conditions.items():
            if not actif:
                depuis[nom] = None
                continue
            depuis[nom] = depuis[nom] or t
            duree = t - depuis[nom]
            if (duree >= CONFIRMATION_S and len(alarmes) < ALARMES_MAX_JOUR
                    and (not alarmes or t - alarmes[-1] >= ANTI_REBOND_S)):
                file_lora.append((2, bytes([CODES_ALARME[nom], min(b or 0, 255), min(int(duree), 255)])))
                alarmes.append(t)
                drapeaux |= DRAPEAUX_ALARME[nom]
                ecrire("INSERT INTO evenements VALUES (?, ?, ?)", (t, "alarme_" + nom, str(b)))
                diffuser({"type": "alarme", "nom": nom, "bpm": b})

        # Résumé périodique
        if t - dernier_resume >= RESUME_S:
            if bpms:
                moy, mn, mx = int(round(sum(bpms) / len(bpms))), int(round(min(bpms))), int(round(max(bpms)))
            else:
                moy = mn = mx = 0
            file_lora.append((1, bytes([min(moy, 255), min(mn, 255), min(mx, 255), drapeaux, etat["cfg_ver"]])))
            bpms, drapeaux, dernier_resume = [], 0, t

        # Un seul envoi à la fois (sécurité : on libère après 30 s sans réponse)
        if lora_occupe_depuis and t - lora_occupe_depuis > 30:
            lora_occupe_depuis = None
        if file_lora and lora_occupe_depuis is None:
            port, octets = file_lora.popleft()
            ser.write(f"L,{port},{octets.hex().upper()}\n".encode())
            lora_occupe_depuis = t


def abonnement_ttn():
    """Récupère le RSSI et le SNR mesurés par la passerelle pour chaque uplink."""
    def sur_connexion(client, userdata, flags, reason_code, properties):
        client.subscribe(f"v3/{APP_ID}@ttn/devices/{DEVICE_ID}/up")

    def sur_message(client, userdata, msg):
        up = json.loads(msg.payload).get("uplink_message", {})
        meta = (up.get("rx_metadata") or [{}])[0]
        sf = up.get("settings", {}).get("data_rate", {}).get("lora", {}).get("spreading_factor")
        ligne = (time.time(), meta.get("rssi"), meta.get("snr"), sf, up.get("f_port"))
        ecrire("INSERT INTO lora VALUES (?, ?, ?, ?, ?)", ligne)
        diffuser({"type": "lora", "rssi": ligne[1], "snr": ligne[2], "sf": sf})

    c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    c.username_pw_set(f"{APP_ID}@ttn", CLE_TTN)
    c.tls_set()
    c.on_connect, c.on_message = sur_connexion, sur_message
    c.connect("eu1.cloud.thethings.network", 8883)
    c.loop_forever()


@asynccontextmanager
async def cycle_de_vie(app):
    global boucle
    boucle = asyncio.get_running_loop()
    threading.Thread(target=boucle_acquisition, daemon=True).start()
    threading.Thread(target=abonnement_ttn, daemon=True).start()
    yield


app = FastAPI(title="Holter local", lifespan=cycle_de_vie)


@app.get("/api/etat")
def lire_etat():
    return etat


@app.get("/api/ecg")
def lire_ecg(debut: float, fin: float, points: int = 4000):
    fin = min(fin, debut + 2 * 3600)                   # 2 h maximum par requête
    with verrou:
        lignes = db.execute("SELECT t0, fs, samples FROM ecg WHERE t0 BETWEEN ? AND ? ORDER BY t0",
                            (debut, fin)).fetchall()
    if not lignes:
        return {"t": [], "v": []}
    v = np.concatenate([np.frombuffer(s, dtype=np.int16) for _, _, s in lignes])
    t = np.concatenate([t0 + np.arange(len(s) // 2) / fs for t0, fs, s in lignes])
    if len(v) > points:                                # décimation min/max : les pics R restent visibles
        k = len(v) // (points // 2)
        n = len(v) // k * k
        vv, tt = v[:n].reshape(-1, k), t[:n].reshape(-1, k)
        v = np.column_stack([vv.min(1), vv.max(1)]).ravel()
        t = np.repeat(tt[:, 0], 2)
    return {"t": t.tolist(), "v": v.tolist()}


@app.get("/api/bpm")
def lire_bpm(debut: float, fin: float):
    with verrou:
        lignes = db.execute("SELECT t, bpm FROM battements WHERE t BETWEEN ? AND ? ORDER BY t",
                            (debut, fin)).fetchall()
    return {"t": [l[0] for l in lignes], "bpm": [l[1] for l in lignes]}


@app.get("/api/lora")
def lire_lora(limite: int = 100):
    with verrou:
        lignes = db.execute("SELECT t, rssi, snr, sf, port FROM lora ORDER BY t DESC LIMIT ?",
                            (limite,)).fetchall()
    return [dict(zip(("t", "rssi", "snr", "sf", "port"), l)) for l in lignes]


@app.websocket("/ws")
async def flux_direct(ws: WebSocket):
    await ws.accept()
    clients.add(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        clients.discard(ws)


app.mount("/", StaticFiles(directory="static", html=True), name="static")
```

FastAPI génère seul la documentation de l'API sur `/docs` : montre-la en soutenance.

**3e. Pages web locales.** Bibliothèque de tracé **uPlot** : elle affiche 2 500 points rafraîchis 10 fois par seconde sans ramer sur un téléphone, là où Chart.js peine. Télécharge `uPlot.iife.min.js` et `uPlot.min.css` dans `static/` : en démo, le Pi n'aura peut-être pas Internet.

`static/index.html` (direct) :

```html
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Holter — direct</title>
  <link rel="stylesheet" href="uPlot.min.css">
  <script src="uPlot.iife.min.js"></script>
</head>
<body>
  <h1>Pouls : <span id="bpm">–</span> BPM</h1>
  <p>Électrodes : <span id="elec">?</span> · RSSI <span id="rssi">–</span> dBm ·
     SNR <span id="snr">–</span> dB · SF<span id="sf">–</span> ·
     Seuils <span id="seuils">–</span></p>
  <div id="ecg"></div>
  <p><a href="historique.html">Historique</a></p>
  <script>
    const $ = id => document.getElementById(id);
    const N = 2500;                                   // 10 s à 250 Hz
    const x = Array.from({length: N}, (_, i) => i / 250);
    const y = new Array(N).fill(null);
    const plot = new uPlot({width: Math.min(900, innerWidth - 20), height: 300,
      scales: {x: {time: false}}, series: [{}, {label: "ECG", stroke: "red"}]}, [x, y], $("ecg"));

    fetch("/api/etat").then(r => r.json()).then(e => $("seuils").textContent = `${e.bas}–${e.haut}`);
    const ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.type === "ecg") { y.splice(0, m.v.length); y.push(...m.v); plot.setData([x, y]); }
      if (m.type === "bpm") $("bpm").textContent = m.bpm;
      if (m.type === "electrode") $("elec").textContent = m.ok ? "OK" : "DÉCOLLÉE";
      if (m.type === "lora") { $("rssi").textContent = m.rssi; $("snr").textContent = m.snr; $("sf").textContent = m.sf; }
      if (m.type === "seuils") $("seuils").textContent = `${m.bas}–${m.haut}`;
      if (m.type === "alarme") document.body.style.background = "#fdd";
    };
  </script>
</body>
</html>
```

`static/historique.html` (période réglable) — le cœur du script :

```html
<input type="datetime-local" id="debut"> <input type="datetime-local" id="fin">
<button id="afficher">Afficher</button>
<div id="ecg"></div><div id="courbe-bpm"></div>
<script>
  const $ = id => document.getElementById(id);
  $("afficher").onclick = async () => {
    const d = new Date($("debut").value).getTime() / 1000;
    const f = new Date($("fin").value).getTime() / 1000;
    const ecg = await (await fetch(`/api/ecg?debut=${d}&fin=${f}`)).json();
    const bpm = await (await fetch(`/api/bpm?debut=${d}&fin=${f}`)).json();
    $("ecg").innerHTML = ""; $("courbe-bpm").innerHTML = "";
    new uPlot({width: 900, height: 250, series: [{}, {label: "ECG", stroke: "red"}]}, [ecg.t, ecg.v], $("ecg"));
    new uPlot({width: 900, height: 200, series: [{}, {label: "BPM", stroke: "blue"}]}, [bpm.t, bpm.bpm], $("courbe-bpm"));
  };
</script>
```

Ajoute sur cette page le tableau des dernières mesures LoRa (`/api/lora`) : c'est l'exigence « monitorer la liaison » côté local.

**3f. Démarrage automatique** — fichier `.env` puis service systemd.

```bash
# ~/holter/.env  (chmod 600, et dans .gitignore)
TTN_APP_ID=holter-ecg-enzo
TTN_DEVICE_ID=holter-01
TTN_API_KEY=NNSXS.CLE_LECTURE_SEULE
```

```ini
# /etc/systemd/system/holter.service
[Unit]
Description=Holter ECG
After=network-online.target

[Service]
User=pi
WorkingDirectory=/home/pi/holter
EnvironmentFile=/home/pi/holter/.env
ExecStart=/home/pi/holter/.venv/bin/uvicorn app:app --host 0.0.0.0 --port 8000
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now holter
journalctl -u holter -f      # suivre les logs
```

Le site local est alors sur `http://<ip-du-pi>:8000`. Pour la démo sans réseau de l'école, fais du Pi un point d'accès WiFi (NetworkManager : `nmcli device wifi hotspot`) et connecte le téléphone dessus.

## 6. Étape 4 : serveur distant Node-RED

Le serveur distant s'abonne aux uplinks TTN en MQTT, les range dans InfluxDB, les affiche dans un dashboard, et publie les downlinks de seuils. Trois flows, trois pages de dashboard.

**4a. Installation avec Docker Compose** (sur un VPS, un serveur de l'université, ou ton PC pendant le développement) :

```yaml
# docker-compose.yml
services:
  nodered:
    image: nodered/node-red:4.0
    ports: ["1880:1880"]
    volumes: ["nodered:/data"]
    environment:
      TZ: Europe/Paris
      TTN_APP_ID: ${TTN_APP_ID}
      TTN_DEVICE_ID: ${TTN_DEVICE_ID}
    restart: unless-stopped

  influxdb:
    image: influxdb:2.7
    ports: ["127.0.0.1:8086:8086"]   # jamais exposé publiquement
    volumes: ["influx:/var/lib/influxdb2"]
    environment:
      DOCKER_INFLUXDB_INIT_MODE: setup
      DOCKER_INFLUXDB_INIT_USERNAME: admin
      DOCKER_INFLUXDB_INIT_PASSWORD: ${INFLUX_PASSWORD}
      DOCKER_INFLUXDB_INIT_ORG: univ
      DOCKER_INFLUXDB_INIT_BUCKET: holter
      DOCKER_INFLUXDB_INIT_ADMIN_TOKEN: ${INFLUX_TOKEN}
    restart: unless-stopped

volumes:
  nodered:
  influx:
```

Dans Node-RED (*Manage palette*), installe **@flowfuse/node-red-dashboard** (Dashboard 2.0, qui remplace l'ancien node-red-dashboard abandonné) et **node-red-contrib-influxdb**. Dans `settings.js`, active `adminAuth` (mot de passe de l'éditeur) et un `contextStorage` sur disque (`localfilesystem`), sinon la version de config est perdue au redémarrage.

**4b. Flow « Réception »** : `mqtt in` → `function` (4 sorties) → `influxdb out` ×2 + widgets.

- Nœud `mqtt in` : serveur `eu1.cloud.thethings.network:8883`, TLS activé, utilisateur `holter-ecg-enzo@ttn`, mot de passe = clé API lecture + écriture, topic `v3/holter-ecg-enzo@ttn/devices/+/up`, sortie *parsed JSON object*.
- Nœud `function` « extraire » :

```javascript
const p = msg.payload;
const up = p.uplink_message;
if (!up || !up.decoded_payload) return null;
const d = up.decoded_payload;
const meta = (up.rx_metadata || [{}])[0];
const sf = up.settings?.data_rate?.lora?.spreading_factor;
const tags = { device: p.end_device_ids.device_id };

const lora = { measurement: "lora", payload: [{ rssi: meta.rssi, snr: meta.snr, sf: sf }, tags] };
let mesure = null, ack = null;
if (d.type === "resume") {
  mesure = { measurement: "pouls", payload: [{
    bpm_moy: d.bpm_moy, bpm_min: d.bpm_min, bpm_max: d.bpm_max,
    electrode_decollee: d.electrode_decollee, cfg_ver: d.cfg_ver }, tags] };
  const attendu = flow.get("cfgVer") || 0;
  ack = { payload: d.cfg_ver === attendu
    ? `Seuils appliqués (v${attendu})`
    : `En attente : v${attendu} envoyée, v${d.cfg_ver} active` };
} else if (d.type === "alarme") {
  mesure = { measurement: "alarmes", payload: [{ bpm: d.bpm, duree_s: d.duree_s }, { ...tags, alarme: d.alarme }] };
}
const affichage = { payload: { bpm: d.bpm_moy ?? d.bpm, type: d.type, rssi: meta.rssi, snr: meta.snr, sf: sf } };
return [mesure, lora, affichage, ack];
```

- Sorties 1 et 2 → `influxdb out` (version 2.0, org `univ`, bucket `holter`, token). Sortie 3 → page *Surveillance* : `ui-gauge` du BPM (vert entre les seuils, rouge au-delà), `ui-text` RSSI / SNR / SF, `ui-chart` du RSSI dans le temps, `ui-notification` sur les alarmes. Sortie 4 → `ui-text` d'état des seuils sur la page *Réglages*.

**4c. Flow « Historique »** (période réglable, exigence du sujet) : `ui-form` (champs *début* et *fin* en date-heure) → `function` → `influxdb in` → `function` → `ui-chart`.

```javascript
// function « requête »
const debut = new Date(msg.payload.debut).toISOString();
const fin = new Date(msg.payload.fin).toISOString();
msg.query = `from(bucket: "holter")
  |> range(start: ${debut}, stop: ${fin})
  |> filter(fn: (r) => r._measurement == "pouls" and r._field == "bpm_moy")`;
return msg;
```

```javascript
// function « vers graphique » : vide le graphique puis envoie les points
const points = msg.payload.map(r => ({ x: new Date(r._time).getTime(), y: r._value }));
return [[{ payload: [] }, { payload: points }]];
```

Ajoute la même chose pour la mesure `alarmes` dans un `ui-table`, et pour `lora` dans un second graphique (RSSI et SNR sur la période).

**4d. Flow « Seuils »** : `ui-form` (BPM bas, BPM haut) → `function` → `mqtt out` (même broker).

```javascript
const bas = Number(msg.payload.bpm_bas), haut = Number(msg.payload.bpm_haut);
if (!(bas >= 30 && haut <= 220 && bas < haut)) { node.warn("Seuils invalides"); return null; }

// Budget TTN : 10 downlinks par jour au maximum, on s'arrête à 8 par sécurité
const jour = new Date().toISOString().slice(0, 10);
const compte = flow.get("downlinks") || { jour, n: 0 };
if (compte.jour !== jour) { compte.jour = jour; compte.n = 0; }
if (compte.n >= 8) { node.warn("Quota de downlinks du jour atteint"); return null; }
compte.n += 1;
flow.set("downlinks", compte);

const ver = ((flow.get("cfgVer") || 0) + 1) & 0xff;
flow.set("cfgVer", ver);
msg.topic = `v3/${env.get("TTN_APP_ID")}@ttn/devices/${env.get("TTN_DEVICE_ID")}/down/replace`;
msg.payload = { downlinks: [{ f_port: 10, priority: "NORMAL",
  decoded_payload: { bpm_bas: bas, bpm_haut: haut, cfg_ver: ver } }] };
return msg;
```

Deux détails qui font la différence :

- `down/replace` plutôt que `down/push` : si on change deux fois les seuils avant le prochain uplink, seul le dernier réglage part, sans gaspiller un downlink.
- La **version de config** fait l'aller-retour : Node-RED l'incrémente, le Pi la renvoie dans chaque résumé. L'interface sait donc si le seuil est réellement appliqué, pas seulement envoyé.

## 7. Planning, rapport et soutenance

Les 16 h 30 en présentiel suffisent pour le socle obligatoire si chaque phase a un critère « fini » vérifiable. Les améliorations de la section 8 se font en dehors des séances, ou en parallèle si vous êtes plusieurs.

| Phase | Durée | Objectif | C'est fini quand… |
| --- | --- | --- | --- |
| 1 | 1 h 30 | Câblage + sketch minimal | Les QRS sont visibles au traceur série |
| 2 | 2 h | TTN : application, device, formatter | Un uplink décodé apparaît dans *Live data* ; un downlink de test arrive sur le Pi |
| 3 | 3 h | Service Pi : série, QRS, SQLite, file LoRa | Le BPM affiché correspond au pouls compté à la main sur 1 min (±3 BPM) |
| 4 | 3 h | Site local : direct, historique, RSSI/SNR | Tracé fluide sur téléphone, historique d'une période choisie |
| 5 | 3 h | Node-RED : 3 flows, dashboard | Un seuil changé à distance passe à « appliqué » |
| 6 | 2 h | Intégration, tests bout en bout, boîtier | La checklist de la section 9 est entièrement cochée |
| 7 | 2 h | Rapport + répétition de la soutenance | Démo chronométrée sans accroc |

**Plan du rapport d'activité**

1. Contexte et problématique (le holter, pourquoi le connecter).
2. Architecture et **choix justifiés** : calcul sur le Pi, payload binaire, budget d'antenne, règles d'alarme. C'est la partie que les jurys notent le plus.
3. Réalisation, brique par brique (une figure par brique).
4. Tests et résultats chiffrés : précision du BPM, latence d'un changement de seuil, RSSI/SNR observés, temps d'antenne réel par jour, pertes d'échantillons.
5. Limites : non médical, trou de 2–3 s par uplink, sécurité, données de santé (RGPD).
6. Perspectives (section 8 : ce qui est fait et ce qui reste).
7. Annexes : lien vers le dépôt Git, schéma de câblage, formats de payload.

**Scénario de démo (recette)** — 8 à 10 min :

1. Le schéma d'architecture, en 30 s.
2. Électrodes posées, ECG en direct sur un téléphone connecté au Pi.
3. Décoller une électrode : l'état passe à « DÉCOLLÉE », puis l'alarme part après 10 s.
4. Abaisser le seuil haut à distance sous le pouls actuel : l'interface affiche « en attente », puis « appliqué » et l'alarme haute remonte sur le dashboard distant.
5. Historique : afficher l'ECG et le BPM d'une période enregistrée la veille.
6. Monitoring LoRa : RSSI, SNR, SF des derniers messages, côté local et côté distant.

Astuce indispensable : ajoute un **mode démo** (variable d'environnement `RESUME_S=60`) pour ne pas attendre 15 min l'uplink suivant. Sur 10 min, ça reste très loin du budget d'antenne. Prépare aussi une vidéo de secours si la passerelle tombe le jour J.

## 8. Améliorations pour une meilleure note

La meilleure stratégie n'est pas d'empiler des technologies, mais de raconter une **chaîne qualité** cohérente : un simulateur permet de tester sans électrodes, les tests mesurent la précision du détecteur, la CI les exécute à chaque commit et construit les images Docker, le Pi se déploie en une commande. Chaque maillon se démontre en soutenance, et c'est exactement ton métier d'alternant DevOps : joue cette carte.

| Priorité | Amélioration | Ce que le jury voit | Effort |
| --- | --- | --- | --- |
| 1 | **Validation du détecteur sur la base MIT-BIH** (PhysioNet) | Sensibilité et valeur prédictive positive chiffrées, comparées à la littérature | 3–4 h |
| 2 | **Simulateur ECG** (`PORT_SERIE=sim`) | Démo fiable même sans électrodes ; développement sans matériel | 1–2 h |
| 3 | **Docker Compose** sur le Pi et le serveur | Déploiement reproductible en une commande, redémarrage automatique, healthchecks | 3 h |
| 4 | **CI/CD GitHub Actions** | Lint + tests + compilation du firmware + image ARM64 publiée sur GHCR à chaque push | 3 h |
| 5 | **Sécurité** | HTTPS (Caddy), authentification des dashboards, clés TTN en moindre privilège, secrets hors Git (scan gitleaks en CI), réflexion RGPD sur les données de santé | 2–3 h |
| 6 | **Grafana + alertes** sur InfluxDB | Dashboards professionnels ; notification Telegram ou e-mail sur alarme et sur « aucun uplink depuis 35 min » (holter muet) | 2 h |
| 7 | **Traitement du signal enrichi** | Filtre coupe-bande 50 Hz, passe-bande d'affichage 0,5–40 Hz, variabilité cardiaque (SDNN, RMSSD) dans le résumé, drapeau de RR irrégulier | 3–4 h |
| 8 | **Observabilité** | Endpoint `/metrics` Prometheus : échantillons/s, pertes, taille de la file LoRa, âge du dernier uplink | 2 h |
| 9 | **Driver LoRa non bloquant** | Plus de trou de 2–3 s : commandes RN2483 brutes (`mac tx uncnf …`) gérées par une machine à états dans `loop()` | 4–6 h |
| 10 | **Provisionnement Ansible** | Un Pi neuf configuré de zéro par un playbook (paquets, Docker, WiFi, service) | 2–3 h |
| 11 | **Boîtier 3D + batterie** | Objet portable, autonomie mesurée en heures (consommation au multimètre USB) | variable |

Si tu manques de temps, fais **1, 2, 3 et 4** : c'est la chaîne qualité complète, et elle produit des chiffres pour le rapport. Garde l'IA embarquée (classification de battements) comme perspective orale : sans données ni temps de validation, elle coûte plus qu'elle ne rapporte.

**8.1 Valider le détecteur sur MIT-BIH.** La base MIT-BIH Arrhythmia (PhysioNet) contient 48 enregistrements annotés battement par battement par des cardiologues. La bibliothèque `wfdb` les télécharge et compare tes détections aux annotations. Commence par l'enregistrement 100 (propre), puis 105 (très bruité) ; mets le tableau des résultats dans le rapport.

```python
# tests/test_qrs_mitbih.py
import numpy as np
import wfdb
from scipy.signal import resample_poly
from wfdb.processing import compare_annotations

from qrs import DetecteurQRS

BATTEMENTS = set("NLRBAaJSVrFejnE/fQ")      # symboles MIT-BIH qui sont des battements


def evaluer(nom, duree_s=300):
    rec = wfdb.rdrecord(nom, pn_dir="mitdb", sampto=360 * duree_s)
    ann = wfdb.rdann(nom, "atr", pn_dir="mitdb", sampto=360 * duree_s)
    x = resample_poly(rec.p_signal[:, 0], 25, 36)          # 360 Hz -> 250 Hz
    x = (x * 200 + 512).astype(int)                         # échelle proche du CAN 10 bits
    pics = np.array([i for i, _ in DetecteurQRS(250).traiter(x)])
    ref = np.array([round(s * 250 / 360) for s, sym in zip(ann.sample, ann.symbol) if sym in BATTEMENTS])
    ref = ref[ref > 2 * 250]                                # on ignore les 2 s d'apprentissage
    # Le filtrage introduit un retard constant : on l'estime, puis on le retire
    i = np.searchsorted(ref, pics).clip(1, len(ref) - 1)
    proche = np.where(pics - ref[i - 1] < ref[i] - pics, ref[i - 1], ref[i])
    pics = pics - int(np.median(pics - proche))
    return compare_annotations(ref, pics, int(0.150 * 250))  # tolérance 150 ms


def test_enregistrement_100():
    c = evaluer("100")
    assert c.sensitivity > 0.95 and c.positive_predictivity > 0.95
```

**8.2 Simulateur.** À ajouter dans `app.py` ; `PORT_SERIE=sim` rejoue un ECG enregistré (génère `ecg_100.npy` une fois avec `wfdb` et la même mise à l'échelle que ci-dessus). Les envois LoRa sont simulés et acquittés.

```python
class PortSimule:
    """Se comporte comme la carte : produit des lignes E,n,v à 250 Hz."""
    def __init__(self, fichier="ecg_100.npy"):
        self.x, self.i, self.t = np.load(fichier), 0, time.time()
        self.reponses = collections.deque()

    def readline(self):
        if self.reponses:
            return self.reponses.popleft()
        self.t += 1 / 250
        time.sleep(max(0.0, self.t - time.time()))
        v = int(self.x[self.i % len(self.x)])
        self.i += 1
        return f"E,{self.i % 65536},{v}\n".encode()

    def write(self, donnees):
        print("LoRa simulé :", donnees.decode().strip())
        self.reponses.append(b"T,1\n")

# dans boucle_acquisition() :
# ser = PortSimule() if PORT_SERIE == "sim" else serial.Serial(PORT_SERIE, 115200, timeout=1)
```

**8.3 Docker sur le Pi.** Utilise Raspberry Pi OS **64 bits** : NumPy et SciPy y ont des paquets précompilés, la construction de l'image prend alors quelques minutes au lieu d'heures.

```dockerfile
# pi/Dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN useradd -r -G dialout holter && mkdir /data && chown holter /data
USER holter
ENV DB_PATH=/data/holter.db
EXPOSE 8000
HEALTHCHECK --interval=30s CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/etat')"
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
```

```yaml
# pi/docker-compose.yml
services:
  holter:
    image: ghcr.io/<ton-compte>/holter-pi:latest
    devices: ["/dev/ttyACM0:/dev/ttyACM0"]
    env_file: .env
    volumes: ["holter-data:/data"]
    ports: ["8000:8000"]
    restart: unless-stopped
volumes:
  holter-data:
```

Mise à jour du Pi : `docker compose pull && docker compose up -d`. Pour aller plus loin, sépare acquisition et web en deux conteneurs reliés par un broker Mosquitto local : l'interface peut alors redémarrer sans couper l'enregistrement.

**8.4 Pipeline GitHub Actions.** Dépôt organisé en `firmware/holter/`, `pi/`, `nodered/` (export `flows.json` versionné). La The Things Uno se compile comme un Leonardo.

```yaml
# .github/workflows/ci.yml
name: ci
on: [push, pull_request]

jobs:
  tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: pip install -r pi/requirements.txt pytest ruff wfdb
      - run: ruff check pi
      - run: cd pi && pytest tests

  firmware:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: arduino/setup-arduino-cli@v2
      - run: |
          arduino-cli core install arduino:avr
          arduino-cli lib install TheThingsNetwork
          arduino-cli compile --fqbn arduino:avr:leonardo firmware/holter

  image:
    needs: [tests, firmware]
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions: { contents: read, packages: write }
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-qemu-action@v3
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - uses: docker/build-push-action@v6
        with:
          context: pi
          platforms: linux/arm64
          push: true
          tags: ghcr.io/${{ github.repository_owner }}/holter-pi:latest
```

En soutenance, montre un push qui casse un test (seuil de sensibilité non atteint) et l'image qui n'est pas publiée : c'est la démonstration la plus parlante d'une CI.

## 9. Pièges fréquents et checklist de recette

**Pièges qui font perdre une séance**

- **Port série occupé** : le moniteur série de l'IDE ouvert empêche le Pi (ou l'inverse) d'ouvrir `/dev/ttyACM0`. Un seul programme à la fois.
- **Le port change de nom** (`ttyACM1` après un rebranchement) : crée une règle udev qui donne un nom fixe. Récupère l'identifiant avec `udevadm info -a /dev/ttyACM0 | grep idVendor`, puis dans `/etc/udev/rules.d/99-holter.rules` : `SUBSYSTEM=="tty", ATTRS{idVendor}=="<id>", SYMLINK+="holter"`. Utilise ensuite `PORT_SERIE=/dev/holter`.
- **Le join OTAA échoue** : AppKey copiée dans le mauvais ordre d'octets (prends le format msb), mauvais frequency plan, ou passerelle hors ligne. *Live data* dit lequel.
- **Pas de `decoded_payload`** dans le MQTT : le formatter a levé une erreur ; elle est visible dans *Live data*.
- **Le downlink n'arrive jamais** : normal tant qu'il n'y a pas d'uplink (classe A). Vérifie aussi le port 10 et le formatter de downlink.
- **Historique décalé** : le Pi n'a pas d'horloge sauvegardée. Sans Internet au démarrage, l'heure est fausse jusqu'à la synchronisation NTP. Démarre le Pi connecté, ou ajoute un module RTC (amélioration).
- **ECG plein de bruit** : 50 Hz du secteur, électrodes sèches, câbles qui bougent. Batterie + patient immobile.
- **Quota TTN grillé en debug** : ne laisse pas `RESUME_S=60` tourner toute la nuit.
- **Clé d'API publiée sur GitHub** : `.env` dans `.gitignore` dès le premier commit. Une clé exposée se révoque immédiatement dans la console TTN.
- **Fichier `pi/requirements.txt` oublié** : il doit contenir `pyserial`, `numpy`, `scipy`, `fastapi`, `uvicorn[standard]`, `paho-mqtt` (CI et Docker en dépendent).

**Checklist de recette (exigences du sujet)**

Interface locale :

- [ ] Mesures issues de l'ECG accessibles en direct
- [ ] Tracé de l'ECG en direct
- [ ] Mesures historisées sur une période réglable
- [ ] Tracé de l'ECG sur cette période
- [ ] RSSI et SNR de la liaison LoRa affichés

Interface distante :

- [ ] Fréquence cardiaque issue de TTN
- [ ] Historique de la fréquence cardiaque entre un début et une fin horodatés
- [ ] RSSI et SNR affichés
- [ ] Seuils réglables à distance, avec confirmation « appliqué »

Fiabilité et qualité :

- [ ] Alarme électrode décollée fonctionnelle
- [ ] Redémarrage automatique après coupure d'alimentation (service ou conteneur)
- [ ] Temps d'antenne quotidien sous 30 s, vérifié dans la console TTN
- [ ] Aucun secret dans le dépôt Git
- [ ] Vidéo de démo de secours enregistrée

## 10. Banc de test PicoECG-Sim et progression séance par séance

Le simulateur remplace le patient : il rejoue un ECG connu, donc un BPM attendu connu. On l'utilise **en premier** pour développer toute la chaîne sans électrodes, puis on finit avec les vraies électrodes.

**10a. Branchements**

| Depuis | Vers | Remarque |
| --- | --- | --- |
| PC | Pico (micro-USB) | Alimentation + envoi du CSV et commande de démarrage |
| Pico | Carte DAC | Selon le README du dépôt (liaison SPI) |
| Sortie analogique du DAC | A0 de la The Things Uno | **Uniquement après mesure** (10b) |
| GND carte DAC / Pico | GND de la Uno | Masse commune obligatoire, sinon le signal flotte |
| D10 et D11 de la Uno | GND | Neutralise la détection « électrode décollée » (sinon le firmware envoie −1 en permanence) |
| OUTPUT de l'AD8232 | **Débranché** de A0 | Deux sorties sur la même entrée = conflit, risque de casse |
| Uno | Raspberry Pi (USB) | Inchangé |

Ne passe jamais le signal du DAC par les entrées électrodes de l'AD8232 : l'ampli attend quelques millivolts et saturerait.

**10b. Mise en route pas à pas**

D'après le README du dépôt : un enregistrement = un CSV d'**exactement 3 600 entiers entre 0 et 65 535** (DAC 16 bits), une seule colonne, joué à 360 Hz, soit 10 s rejouées en boucle par le Pico.

*Étape 1 — Récupérer le dépôt (10 min)*

1. `git clone https://framagit.org/projets-2026/picoecg-sim.git` (ou téléchargement ZIP depuis la page du dépôt).
2. Lis `firmware/README.md`, `data/simulator/README.md` et `hardware/README.md` : le dernier donne la plage de tension réelle de la sortie du DAC, dont dépend tout le branchement.

*Étape 2 — Installer MicroPython sur le Pico (10 min)*

1. Télécharge `rp2-pico-latest.uf2` (lien dans le README ; il faut MicroPython 1.28.0 ou plus).
2. Pico débranché, maintiens le bouton **BOOTSEL** et branche-le en USB au PC : un disque **RPI-RP2** apparaît.
3. Copie le `.uf2` dans ce disque : le Pico redémarre tout seul et le disque disparaît, c'est normal.

*Étape 3 — Installer le firmware du simulateur (15 min)*

1. `pip install mpremote` sur le PC.
2. Copie le contenu de `firmware/` sur le Pico avec `mpremote`, en suivant exactement `firmware/README.md` (nom du fichier de démarrage, éventuels modules). Alternative : Thonny ou l'extension VS Code MicroPico.
3. **Ferme Thonny / mpremote ensuite** : un seul programme peut ouvrir le port série du Pico à la fois.

*Étape 4 — Choisir l'enregistrement (5 min)*

Commence par un fichier déjà prêt dans `data/simulator/` : il est garanti au bon format. Le convertisseur du dépôt (voir `data/simulator/README.md`) sert seulement si tu veux un autre ECG. Note le nom du fichier dans ton carnet de bord.

*Étape 5 — Lancer la simulation avec l'interface graphique (15 min)*

```bash
cd tools/gui
python3 -m venv .venv
source ./.venv/bin/activate        # Windows cmd : .\.venv\Scripts\activate.bat
pip install -r requirements-gui.txt
python3 app-gui-simulateur.py
```

1. Choisis le port série du Pico (Windows : `COMx` visible dans le Gestionnaire de périphériques ; Linux : `/dev/ttyACM0`), puis **Connecter**.
2. Ouvre le CSV choisi, clique **Envoyer données**, puis **Lancer simulation**. Sans ce dernier clic (commande `R`), rien n'est joué.
3. Variante en ligne de commande : `tools/cli/app-cli-simulateur.py`, en changeant le port `COM13` écrit en tête du script.

*Étape 6 — Mesurer la sortie avant tout branchement (15 min)*

1. Sortie du DAC **non reliée** à la Uno. Branche l'oscilloscope de l'Analog Discovery (WaveForms → Scope) entre la sortie du DAC et la masse de la carte.
2. Tu dois voir l'ECG se répéter toutes les 10 s. Relève le minimum et le maximum en volts : capture d'écran pour le carnet de bord.
3. Si tout reste entre **0 et 3,3 V** : passe à l'étape 7. Sinon, ne branche pas A0 : soit tu réduis l'échelle des valeurs du CSV (65 535 = tension maximale du DAC, donc par exemple ne pas dépasser la valeur qui correspond à 3,3 V), soit tu ajoutes un pont diviseur.

*Étape 7 — Brancher sur le holter (10 min)*

1. Tout hors tension. Débranche OUTPUT de l'AD8232 de A0.
2. Relie dans cet ordre : GND carte DAC → GND Uno, sortie DAC → A0, D10 et D11 → GND (tableau 10a).
3. Rebranche la Uno, flashe le sketch minimal de l'étape 1a, ouvre le Traceur série : tu dois retrouver la même forme qu'à l'oscilloscope.

*Étape 8 — Calculer le BPM de référence (15 min)*

Compte les pics R dans le CSV (ouvre-le dans un tableur et trace la colonne), multiplie par 6 : c'est le BPM attendu. Plus précis : mesure l'écart moyen entre deux pics en échantillons, BPM = 60 × 360 / écart. Cette valeur servira à valider ton détecteur à l'étape 3 du guide.

*Plan B sans Pico* : importe `data/waveforms/NSR-100m-0-scaled-waveforms.csv` dans le générateur (Wavegen) de WaveForms, en réglant amplitude et offset pour rester entre 0 et 3,3 V. La procédure est dans `data/waveforms/README.md`.

Attention au raccord de la boucle de 10 s : un battement peut être coupé ou doublé à chaque tour, ce qui peut décaler le BPM d'une ou deux unités. Mentionne-le dans le rapport plutôt que de le cacher.

**10c. Progression séance par séance**

Chaque séance se termine par une **preuve** (capture, photo, commit, mesure) et une entrée dans un carnet de bord : ce que tu as fait, le problème rencontré, comment tu l'as résolu, la prochaine étape. Le carnet alimente directement le rapport.

| Séance | Objectif | Preuve à montrer |
| --- | --- | --- |
| 1 | Banc PicoECG-Sim opérationnel | Capture oscilloscope du signal, photo du montage, BPM attendu calculé |
| 2 | La Uno lit le signal simulé ; firmware et protocole série | Capture du Traceur série, premier commit du firmware |
| 3 | TTN : join OTAA, payload formatter | Capture de *Live data* avec un message décodé |
| 4 | Service Pi : détection QRS et BPM | Tableau BPM mesuré / BPM attendu sur 2 ou 3 enregistrements |
| 5 | Site local : direct, historique, RSSI/SNR | Capture d'écran sur téléphone |
| 6 | Node-RED : dashboard et seuils à distance | Seuil changé à distance, passage à « appliqué » |
| 7 | Vraies électrodes, intégration, recette | Checklist de la section 9 cochée, vidéo de démo |

**10d. Être prêt pour les questions du jury**

- Tape et adapte le code toi-même, fichier par fichier, plutôt que de le copier d'un bloc : c'est là que tu comprends.
- Pour chaque fichier, entraîne-toi à expliquer chaque partie sans notes : pourquoi 250 Hz, pourquoi la période réfractaire de 250 ms, pourquoi un payload binaire, pourquoi `down/replace`.
- Garde tes mesures réelles (BPM, RSSI, temps d'antenne) : un chiffre que tu as mesuré toi-même se défend toujours.

## Sources

- [The Things Network — Fair Use Policy](https://www.thethingsnetwork.org/forum/t/the-things-network-fair-use-policy/47689) (30 s d'uplink et 10 downlinks par jour et par nœud)
- [Fair Use Policy explained](https://www.thethingsnetwork.org/forum/t/fair-use-policy-explained/1300) (ordres de grandeur de messages par jour selon le SF)
- Références du sujet : [Geeky Medics — lire un ECG](https://geekymedics.com/how-to-read-an-ecg/), [Circuit Digest — AD8232 avec Arduino](https://circuitdigest.com/microcontroller-projects/understanding-ecg-sensor-and-program-ad8232-ecg-sensorwith-arduino-to-diagnose-various-medical-conditions)
