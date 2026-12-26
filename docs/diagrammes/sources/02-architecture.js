// Figure 2 : architecture du système, du capteur au médecin (serveur sur la Raspberry Pi 2)
'use strict';
const { C, Dessin } = require('./lib');

const d = new Dessin(1600, 770);
d.texte(28, 40, 'Architecture du système', { taille: 22, gras: 700 });

function zone(x, y, l, h, titre, sous) {
  d.rect(x, y, l, h, { fond: C.zone, bord: '#9aa3ae', r: 16, ep: 1.6, tirets: true });
  d.texte(x + 18, y + 27, titre, { taille: 14.5, gras: 700, couleur: C.ligne });
  d.texte(x + 18, y + 45, sous, { taille: 12, couleur: C.doux });
}
function bloc(x, y, l, h, lignes, couleur, fond, texteC, tirets) {
  d.rect(x, y, l, h, { fond, bord: couleur, r: 12, ep: 2, tirets });
  const pas = 13 * 1.35;
  d.lignes(x + l / 2, y + h / 2 + 4.5 - (lignes.length - 1) * pas / 2, lignes, { taille: 13, premierGras: true, couleur: texteC });
}
const rouge = [C.rouge, C.rougeFond, C.rougeTexte], bleu = [C.bleu, C.bleuFond, C.bleuTexte];
const vert = [C.vert, C.vertFond, C.vertTexte], ambre = [C.ambre, C.ambreFond, C.ambreTexte];

zone(24, 100, 522, 230, 'Chez le patient', 'le holter et son banc de test');
zone(1150, 100, 350, 460, 'Raspberry Pi 2 : le serveur', 'conteneurs Docker, image 32 bits (armv7)');

// ---------- Retour des seuils ----------
d.chemin('M1400,175 V70 H1010 V160', { couleur: C.bleu, tirets: true, ep: 2 });
d.chemin('M930,160 V70 H420 V165', { couleur: C.bleu, tirets: true, ep: 2 });
d.etiquette(1205, 74, 'nouveaux seuils (MQTT)', { couleur: C.bleuTexte });
d.etiquette(675, 74, 'downlink LoRa, port 10, 5 octets, après le prochain uplink', { couleur: C.bleuTexte });

// ---------- Chaîne montante ----------
bloc(44, 180, 200, 110, ['PicoECG-Sim', 'simulateur d\'ECG', '(à la place de l\'AD8232)'], ...rouge);
bloc(310, 165, 220, 140, ['The Things Uno', 'Leonardo + RN2483', '250 Hz · détection du BPM', 'alarmes · seuils en EEPROM'], ...rouge);
bloc(660, 185, 160, 90, ['Passerelle', 'LoRaWAN'], ...bleu);
bloc(880, 160, 200, 130, ['The Things Network', 'v3 · cluster eu1', 'déchiffre et décode', 'la trame'], ...bleu);
bloc(1180, 175, 290, 110, ['Node-RED 5', 'ingestion · alertes · API · pages web', 'droits d\'accès · journal d\'audit'], ...vert);
d.chemin('M244,235 H310', { ep: 2.2 });
d.etiquette(277, 222, 'A0', { fond: C.zone });
d.chemin('M530,235 H660', { couleur: C.rouge, ep: 2.4 });
d.etiquette(603, 222, 'LoRa 868 MHz', { couleur: C.rougeTexte });
d.etiquette(603, 262, '6 octets / min', { couleur: C.rougeTexte, taille: 12 });
d.chemin('M820,230 H880', { ep: 2.2 });
d.etiquette(850, 217, 'Internet', { taille: 12 });
d.chemin('M1080,230 H1180', { couleur: C.vert, ep: 2.4 });
d.etiquette(1115, 217, 'MQTT', { couleur: C.vertTexte, taille: 12 });
d.etiquette(1115, 256, 'TLS 8883', { couleur: C.vertTexte, taille: 12 });

// ---------- Dans la Raspberry Pi ----------
d.add(`<path d="M1180,345 v72 a65,10 0 0 0 130,0 v-72" fill="${C.vertFond}" stroke="${C.vert}" stroke-width="2"/>`);
d.add(`<ellipse cx="1245" cy="345" rx="65" ry="10" fill="#fff" stroke="${C.vert}" stroke-width="2"/>`);
d.lignes(1245, 382, ['SQLite', 'holter.db'], { taille: 13, premierGras: true, couleur: C.vertTexte });
bloc(1340, 336, 130, 88, ['Caddy', 'proxy HTTPS'], C.violet, C.violetFond, C.violetTexte);
d.chemin('M1245,287 V333', { debut: true, ep: 2 });
d.chemin('M1405,334 V287', { couleur: C.violet, debut: true, ep: 2 });
bloc(1180, 466, 290, 78, ['Lecteur ECG : interface locale', 'ECG complet, gardé 7 jours (ecg.db)', 'affiché dans la fiche du patient'], ...vert);
d.chemin('M1325,287 V464', { debut: true, ep: 2 });
d.chemin('M420,305 V505 H1178', { couleur: C.rouge, ep: 2.4 });
d.etiquette(760, 492, 'USB : ECG complet, 250 mesures par seconde', { couleur: C.rougeTexte });

// ---------- Médecin et patient ----------
bloc(560, 640, 200, 84, ['Téléphone', 'du médecin'], ...ambre);
bloc(860, 640, 200, 84, ['API Telegram', 'bot d\'alertes'], ...ambre);
bloc(1370, 640, 210, 84, ['Navigateur', 'médecin, patient, admin'], ...ambre);
d.chemin('M1180,268 H1116 V682 H1062', { couleur: C.ambre, ep: 2.2 });
d.etiquette(1116, 590, 'HTTPS : alerte', { couleur: C.ambreTexte, taille: 12 });
d.chemin('M860,682 H762', { couleur: C.ambre, ep: 2.2 });
d.etiquette(811, 668, 'notification', { couleur: C.ambreTexte, taille: 12 });
d.chemin('M1472,380 H1540 V638', { couleur: C.violet, debut: true, ep: 2.2 });
d.etiquette(1540, 588, 'HTTPS + cookie', { couleur: C.violetTexte, taille: 12 });

// ---------- Légende ----------
[[C.rouge, C.rougeFond, 'Matériel'], [C.bleu, C.bleuFond, 'Réseau LoRaWAN'], [C.vert, C.vertFond, 'Serveur'], [C.ambre, C.ambreFond, 'Services et écrans']].forEach(([c, fd, t], i) => {
  d.rect(40, 600 + i * 28, 26, 18, { fond: fd, bord: c, r: 5 });
  d.texte(78, 614 + i * 28, t, { taille: 13, couleur: C.gris });
});

module.exports = d.svg();
