// =====================================================================
// Holter ECG connecté : acquisition, détection, alarmes, LoRa, seuils à distance
// Série (115200 bauds) :
//   B,<bpm>                      chaque battement
//   A,<niveau>,<sens>,<bpm>      chaque changement d'alarme (sens : N, H, B)
//   G                            envoi LoRa en cours (la mesure continue pendant l'attente)
//   E,<n>,<v1>,...,<v5>          ECG brut : 5 mesures (0 à 1023), n = numéro de la première
//                                seulement après réception de la lettre « E » (« e » pour arrêter)
//   S,<b1>,<h1>,<b3>,<h3>,<ver>  nouveaux seuils reçus et appliqués
// LoRa montant (port 1, toutes les PERIODE_LORA_MS) : 6 octets
//   [BPM moyen, BPM min, BPM max, nb d'alertes, niveau actuel, version des seuils]
// LoRa descendant (port 10) : 5 octets
//   [vigilance bas, vigilance haut, critique bas, critique haut, version]
// =====================================================================
#include <TheThingsNetwork.h>
#include <EEPROM.h>
#include "secrets.h"                                   // appEui, appKey : jamais sur Git

void acquerir();                                       // une mesure de l'ECG, si c'est l'heure (plus bas)
void mesurer();                                        // son contenu, protégé par un verrou

// --- Module radio RN2483, sur Serial1 ---
// La bibliothèque TTN attend la réponse du module en appelant read() en boucle (2 à 3 s par envoi,
// bien plus pendant le join). On lui donne donc un port qui, à chaque read(), en profite pour
// mesurer l'ECG : ni la détection ni les alarmes ne s'arrêtent pendant que la radio travaille.
class PortRadio : public Stream {
 public:
  int available() { return Serial1.available(); }
  int read() { acquerir(); return Serial1.read(); }
  int peek() { return Serial1.peek(); }
  void flush() { Serial1.flush(); }
  size_t write(uint8_t c) { return Serial1.write(c); }
  using Print::write;
};
PortRadio portRadio;
TheThingsNetwork ttn(portRadio, Serial, TTN_FP_EU868);

// delay() appelle yield() en boucle : même astuce pour les pauses de la bibliothèque (entre deux joins).
void yield() { acquerir(); }

// --- Envoi LoRa ---
// 1 min pour la démo. En usage réel : 900000UL (15 min), règle TTN des 30 s d'antenne par jour.
const unsigned long PERIODE_LORA_MS = 60000UL;
unsigned long dernierEnvoi = 0;
unsigned long sommeBpm = 0;
uint16_t nbBpm = 0;
uint8_t bpmMin = 255, bpmMax = 0, nbAlertes = 0;

// --- Acquisition ---
const uint8_t PIN_ECG = A0;
const unsigned long PERIODE_US = 4000;                 // 250 mesures par seconde
const unsigned long REFRACTAIRE_MS = 250;              // jamais 2 battements à moins de 250 ms
const unsigned long RETARD_MAX_US = 20000;             // au-delà, on saute les mesures manquées au lieu de les rattraper

// --- ECG brut par USB, pour l'interface locale (Raspberry Pi) ---
const uint8_t TAILLE_BLOC = 5;                         // 5 mesures par ligne : 50 lignes par seconde
bool ecgActif = false;                                 // la Pi l'active en envoyant « E »
uint16_t bloc[TAILLE_BLOC];
uint8_t nBloc = 0;
unsigned long numero = 0;                              // numéro de la prochaine mesure : un saut = des mesures perdues

// --- Détection des battements ---
float moyenne, enveloppe;
bool auDessus = false;
unsigned long dernierBattement = 0, prochain = 0;
unsigned long rr[8];
uint8_t nRR = 0, iRR = 0;
int bpm = 0;
bool ignorerRR = false;

// --- Seuils d'alarme : réglables à distance, gardés en EEPROM ---
uint8_t seuilBas1 = 50, seuilHaut1 = 100;              // niveaux 1 et 2
uint8_t seuilBas3 = 40, seuilHaut3 = 150;              // niveau 3 (critique)
uint8_t cfgVer = 0;                                    // 0 = réglages d'usine
const uint8_t EEPROM_MARQUE = 0xB7;                    // adresse 0 : marque ; 1 à 5 : seuils + version

const unsigned long CONFIRMATION_MS = 10000UL;
const unsigned long ESCALADE_MS = 60000UL;
const unsigned long ABSENCE_MS = 5000UL;
const uint8_t HYSTERESIS_BPM = 3;                      // marge à l'intérieur du seuil pour redescendre
unsigned long horsN1Depuis = 0, horsN3Depuis = 0;
unsigned long retourDepuis = 0;                        // début du retour « nettement dedans » (0 = pas en cours)
uint8_t niveau = 0;
bool apresPause = false;

// ---------------------------------------------------------------------
// Seuils : validation (même règle que le serveur), lecture et écriture en EEPROM
// ---------------------------------------------------------------------
bool seuilsValides(uint8_t b1, uint8_t h1, uint8_t b3, uint8_t h3) {
  return b3 >= 30 && b3 < b1 && b1 < h1 && h1 < h3 && h3 <= 220;
}

void chargerSeuils() {
  if (EEPROM.read(0) != EEPROM_MARQUE) return;         // jamais réglé : on garde les valeurs d'usine
  uint8_t b1 = EEPROM.read(1), h1 = EEPROM.read(2), b3 = EEPROM.read(3), h3 = EEPROM.read(4);
  if (!seuilsValides(b1, h1, b3, h3)) return;
  seuilBas1 = b1; seuilHaut1 = h1; seuilBas3 = b3; seuilHaut3 = h3;
  cfgVer = EEPROM.read(5);
}

void sauverSeuils() {                                  // update : n'écrit que si la valeur change (use l'EEPROM moins vite)
  EEPROM.update(1, seuilBas1);
  EEPROM.update(2, seuilHaut1);
  EEPROM.update(3, seuilBas3);
  EEPROM.update(4, seuilHaut3);
  EEPROM.update(5, cfgVer);
  EEPROM.update(0, EEPROM_MARQUE);
}

void afficherSeuils() {
  Serial.print("S,"); Serial.print(seuilBas1); Serial.print(',');
  Serial.print(seuilHaut1); Serial.print(','); Serial.print(seuilBas3); Serial.print(',');
  Serial.print(seuilHaut3); Serial.print(','); Serial.println(cfgVer);
}

// Appelée par la bibliothèque quand TTN envoie un downlink (juste après un uplink : classe A)
void surDownlink(const uint8_t *payload, size_t taille, port_t port) {
  if (port != 10 || taille < 5) return;
  if (!seuilsValides(payload[0], payload[1], payload[2], payload[3])) {
    Serial.println("S,refuse");
    return;
  }
  seuilBas1 = payload[0]; seuilHaut1 = payload[1];
  seuilBas3 = payload[2]; seuilHaut3 = payload[3];
  cfgVer = payload[4];
  sauverSeuils();
  horsN1Depuis = 0; horsN3Depuis = 0; retourDepuis = 0; // les alarmes se réévaluent avec les nouveaux seuils
  afficherSeuils();
}

// ---------------------------------------------------------------------
// Alarmes graduées, avec hystérésis au retour
// ---------------------------------------------------------------------
// Vrai si v est dans [bas ; haut] avec HYSTERESIS_BPM de marge de chaque côté.
// Si la plage est trop étroite pour cette marge, être dedans suffit (sinon on ne redescendrait jamais).
bool nettementDedans(int v, uint8_t bas, uint8_t haut) {
  int marge = (haut - bas > 2 * HYSTERESIS_BPM) ? HYSTERESIS_BPM : 0;
  return v >= bas + marge && v <= haut - marge;
}

void verifierSeuils(unsigned long maintenant) {
  if (dernierBattement == 0) return;

  if (maintenant - dernierBattement > ABSENCE_MS && !apresPause) {
    bpm = 0;
    nRR = 0;
    iRR = 0;
    apresPause = true;
  }

  bool horsN1 = bpm < seuilBas1 || bpm > seuilHaut1;
  bool horsN3 = bpm < seuilBas3 || bpm > seuilHaut3;

  if (horsN1) { if (!horsN1Depuis) horsN1Depuis = maintenant; }
  else horsN1Depuis = 0;
  if (horsN3) { if (!horsN3Depuis) horsN3Depuis = maintenant; }
  else horsN3Depuis = 0;

  // Niveau « brut » : celui que donnent les seuils et les durées, sans tenir compte du niveau actuel
  uint8_t nouveau = 0;
  if (horsN3Depuis && maintenant - horsN3Depuis >= CONFIRMATION_MS) nouveau = 3;
  else if (horsN1Depuis && maintenant - horsN1Depuis >= ESCALADE_MS) nouveau = 2;
  else if (horsN1Depuis && maintenant - horsN1Depuis >= CONFIRMATION_MS) nouveau = 1;

  // Hystérésis : une aggravation est appliquée tout de suite, mais pour redescendre il faut
  // que le BPM soit nettement revenu dans le seuil qui a déclenché le niveau actuel
  // (critique : [bas3 ; haut3], vigilance ou alerte : [bas1 ; haut1]) pendant CONFIRMATION_MS.
  // Revenir à normal demande toujours d'être nettement dans [bas1 ; haut1].
  // Un BPM qui oscille autour d'un seuil ne fait donc plus changer le niveau à chaque passage.
  if (nouveau < niveau) {
    bool dedans = (niveau == 3) ? nettementDedans(bpm, seuilBas3, seuilHaut3)
                                : nettementDedans(bpm, seuilBas1, seuilHaut1);
    if (!dedans) retourDepuis = 0;
    else if (!retourDepuis) retourDepuis = maintenant;
    if (!retourDepuis || maintenant - retourDepuis < CONFIRMATION_MS) nouveau = niveau;   // on garde le niveau
    else if (niveau == 3 && nouveau == 0 && !nettementDedans(bpm, seuilBas1, seuilHaut1))
      nouveau = 1;                                     // sortie de critique, mais BPM encore près de bas1 ou haut1 : vigilance
  } else {
    retourDepuis = 0;
  }

  if (nouveau != niveau) {
    retourDepuis = 0;                                  // le prochain retour repart de zéro
    if (nouveau > niveau && nbAlertes < 255) nbAlertes++;
    niveau = nouveau;
    Serial.print("A,");
    Serial.print(niveau);
    Serial.print(',');
    Serial.print(niveau == 0 ? 'N' : (bpm > seuilHaut1 ? 'H' : 'B'));
    Serial.print(',');
    Serial.println(bpm);
  }
}

// ---------------------------------------------------------------------
// Résumé LoRa de la période
// ---------------------------------------------------------------------
void viderResume() {
  sommeBpm = 0;
  nbBpm = 0;
  bpmMin = 255;
  bpmMax = 0;
  nbAlertes = 0;
}

void envoyerResume() {
  uint8_t payload[6];
  payload[0] = nbBpm ? sommeBpm / nbBpm : 0;
  payload[1] = nbBpm ? bpmMin : 0;
  payload[2] = nbBpm ? bpmMax : 0;
  payload[3] = nbAlertes;
  payload[4] = niveau;
  payload[5] = cfgVer;                                 // le serveur sait ainsi quels seuils sont appliqués

  viderResume();                                       // avant l'envoi : les battements détectés pendant l'attente comptent pour la période suivante

  Serial.println("G");
  ttn.sendBytes(payload, sizeof(payload), 1);          // un downlink éventuel arrive pendant cet appel
}

// ---------------------------------------------------------------------
// ECG brut par USB
// ---------------------------------------------------------------------
// Écrit la ligne E,<n>,<v1>,... d'un seul coup. S'il n'y a pas la place dans le tampon USB (la Pi ne
// lit plus), la ligne est abandonnée : attendre retarderait les mesures. Le trou se voit au numéro.
void envoyerBloc() {
  if (nBloc && ecgActif) {
    char ligne[2 + 10 + TAILLE_BLOC * 5 + 3] = "E,";
    ultoa(numero - nBloc, ligne + 2, 10);
    uint8_t l = strlen(ligne);
    for (uint8_t i = 0; i < nBloc; i++) {
      ligne[l++] = ',';
      utoa(bloc[i], ligne + l, 10);
      l += strlen(ligne + l);
    }
    ligne[l++] = '\n';
    if (Serial.availableForWrite() >= l) Serial.write((const uint8_t *)ligne, l);
  }
  nBloc = 0;
}

// La Pi envoie « E » pour recevoir l'ECG brut. Sans demande, le moniteur série reste lisible.
void lireCommande() {
  if (!Serial.available()) return;
  char c = Serial.read();
  if (c == 'E') ecgActif = true;
  else if (c == 'e') ecgActif = false;
}

// ---------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  Serial1.begin(57600);
  while (!Serial && millis() < 10000) {}
  chargerSeuils();
  afficherSeuils();
  moyenne = enveloppe = analogRead(PIN_ECG);
  prochain = micros();                                 // la mesure commence ici : elle continue pendant le join
  ttn.onMessage(surDownlink);
  ttn.showStatus();
  // Longueurs seulement (jamais les clés) : 16 et 32 attendus, sinon la bibliothèque refuse le join.
  Serial.print(F("K,")); Serial.print(strlen(appEui)); Serial.print(','); Serial.println(strlen(appKey));
  ttn.join(appEui, appKey);                            // réessaie jusqu'à réussir ; la surveillance tourne pendant ce temps
  viderResume();                                       // le premier résumé ne couvre que la minute à venir
  dernierEnvoi = millis();
}

// ---------------------------------------------------------------------
// Une mesure de l'ECG toutes les 4 ms : détection, alarmes, copie vers l'USB.
// Appelée par loop(), et par la radio pendant ses attentes.
// Verrou : une écriture USB qui attend appelle delay(), donc yield(), donc de nouveau acquerir().
// Sans lui, un port ouvert mais jamais lu empilerait les appels jusqu'à bloquer la carte.
void acquerir() {
  static bool enCours = false;
  if (enCours) return;
  enCours = true;
  mesurer();
  enCours = false;
}

void mesurer() {
  long retard = (long)(micros() - prochain);
  if (retard < 0) return;
  if (retard > (long)RETARD_MAX_US) {                  // trop tard : on compte les mesures perdues et on repart
    envoyerBloc();
    unsigned long perdues = retard / PERIODE_US;
    numero += perdues;
    prochain += perdues * PERIODE_US;
    ignorerRR = true;                                  // un battement a pu passer : cet intervalle ne compte pas
  }
  prochain += PERIODE_US;

  int x = analogRead(PIN_ECG);
  bloc[nBloc++] = x;
  numero++;
  if (nBloc == TAILLE_BLOC) { envoyerBloc(); lireCommande(); }

  moyenne += (x - moyenne) * 0.004;
  if (x > enveloppe) enveloppe = x;
  else enveloppe -= (enveloppe - moyenne) * 0.002;

  float seuil = moyenne + 0.6 * (enveloppe - moyenne);
  unsigned long maintenant = millis();

  if (!auDessus && x > seuil && maintenant - dernierBattement > REFRACTAIRE_MS) {
    auDessus = true;
    if (dernierBattement != 0 && !apresPause && !ignorerRR) {
      rr[iRR] = maintenant - dernierBattement;
      iRR = (iRR + 1) % 8;
      if (nRR < 8) nRR++;
      unsigned long somme = 0;
      for (uint8_t i = 0; i < nRR; i++) somme += rr[i];
      bpm = 60000UL * nRR / somme;

      sommeBpm += bpm;
      nbBpm++;
      if (bpm < bpmMin) bpmMin = bpm;
      if (bpm > bpmMax) bpmMax = bpm;

      if (Serial.availableForWrite() >= 8) {           // personne ne lit : on n'attend pas, la mesure passe avant
        Serial.print("B,");
        Serial.println(bpm);
      }
    }
    apresPause = false;
    ignorerRR = false;
    dernierBattement = maintenant;
  } else if (auDessus && x < seuil) {
    auDessus = false;
  }

  verifierSeuils(maintenant);
}

// ---------------------------------------------------------------------
void loop() {
  acquerir();
  unsigned long maintenant = millis();
  if (maintenant - dernierEnvoi >= PERIODE_LORA_MS) {
    dernierEnvoi = maintenant;
    envoyerResume();
  }
}
