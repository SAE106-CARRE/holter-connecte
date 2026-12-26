// Figure 12 : câblage du banc de test (PicoECG-Sim, The Things Uno, PC, passerelle, Raspberry Pi)
'use strict';
const { C, Dessin } = require('./lib');

const d = new Dessin(1600, 820);
d.texte(28, 42, 'Câblage du banc : deux fils entre les cartes, deux câbles USB, une liaison radio', { taille: 22, gras: 700 });
d.texte(28, 66, 'Le simulateur remplace le patient et l\'AD8232 ; le PC alimente les deux cartes par USB ; le serveur tourne à part (Raspberry Pi 2)', { taille: 13.5, couleur: C.doux });

// Ombre + boîte
function carte(x, y, l, h, couleur, fond) {
  d.add(`<rect x="${x + 4}" y="${y + 6}" width="${l}" height="${h}" rx="14" fill="#0f172a" fill-opacity="0.07"/>`);
  d.rect(x, y, l, h, { fond, bord: couleur, r: 14, ep: 2 });
}
// Borne (rond) avec son nom
function borne(x, y, nom, couleur, cote) {
  d.add(`<circle cx="${x}" cy="${y}" r="7" fill="#fff" stroke="${couleur}" stroke-width="2.4"/>`);
  if (cote === 'h' || cote === 'b') return d.texte(x, cote === 'h' ? y - 16 : y + 28, nom, { taille: 13.5, gras: 700, couleur, ancre: 'middle', mono: true });
  d.texte(cote === 'g' ? x - 14 : x + 14, y + 5, nom, { taille: 13.5, gras: 700, couleur, ancre: cote === 'g' ? 'end' : 'start', mono: true });
}

// ---------- PC ----------
carte(40, 110, 330, 560, C.ardoise, C.ardoiseFond);
d.texte(60, 142, 'PC Windows', { taille: 18, gras: 700, couleur: C.ardoiseTexte });
d.texte(60, 162, 'alimente les cartes, sert à tester', { taille: 12.5, couleur: C.doux });
[
  ['Application du simulateur', 'envoie un enregistrement (CSV)'],
  ['Moniteur série 115 200 bauds', 'B, A, S, G, K : battements, alarmes']
].forEach(([a, b], i) => {
  const y = 190 + i * 92;
  d.rect(60, y, 290, 72, { fond: '#fff', bord: C.bord, r: 10 });
  d.texte(76, y + 30, a, { taille: 14, gras: 700, couleur: C.ardoiseTexte });
  d.texte(76, y + 52, b, { taille: 12.5, couleur: C.doux });
});
d.texte(60, 470, 'Ports USB', { taille: 12.5, gras: 700, couleur: C.gris });
borne(350, 530, 'COM3', C.bleu, 'g');
borne(350, 610, 'COM7', C.bleu, 'g');

// ---------- PicoECG-Sim ----------
carte(560, 110, 400, 240, C.vert, C.vertFond);
d.texte(580, 142, 'PicoECG-Sim', { taille: 18, gras: 700, couleur: C.vertTexte });
d.texte(580, 162, 'simulateur d\'ECG, rejoue 10 s en boucle', { taille: 12.5, couleur: C.doux });
d.rect(600, 182, 160, 66, { fond: '#fff', bord: C.vert, r: 8 });
d.lignes(680, 208, ['Raspberry Pi Pico', 'MicroPython, DMA'], { taille: 12.5, premierGras: true, couleur: C.vertTexte });
d.rect(780, 182, 160, 66, { fond: '#fff', bord: C.vert, r: 8 });
d.lignes(860, 208, ['Carte d\'extension', 'DAC 16 bits (SPI)'], { taille: 12.5, premierGras: true, couleur: C.vertTexte });
d.chemin('M760,215 L780,215', { couleur: C.vert, fleche: false, ep: 2.4 });
borne(560, 300, 'USB', C.bleu, 'd');
borne(780, 350, 'sortie ECG', C.vert, 'h');
borne(900, 350, 'masse', C.texte, 'h');

// ---------- The Things Uno ----------
carte(560, 450, 560, 300, C.rouge, C.rougeFond);
d.texte(580, 512, 'The Things Uno', { taille: 18, gras: 700, couleur: C.rougeTexte });
d.texte(580, 532, 'le holter : mesure, alarmes, envoi LoRaWAN', { taille: 12.5, couleur: C.doux });
d.rect(600, 556, 220, 100, { fond: '#fff', bord: C.rouge, r: 8 });
d.lignes(710, 586, ['ATmega32U4', '(Arduino Leonardo)', 'A0 lu à 250 Hz, seuils en EEPROM'], { taille: 12.5, premierGras: true, couleur: C.rougeTexte });
d.rect(870, 556, 220, 100, { fond: '#fff', bord: C.rouge, r: 8 });
d.lignes(980, 586, ['Module RN2483', 'radio LoRaWAN 868 MHz', 'piloté en commandes texte'], { taille: 12.5, premierGras: true, couleur: C.rougeTexte });
d.chemin('M823,606 L867,606', { couleur: C.rouge, ep: 2.2, debut: true });
d.etiquette(845, 594, 'Serial1', { taille: 11, couleur: C.rougeTexte, fond: C.rougeFond });
borne(560, 700, 'USB', C.bleu, 'd');
borne(780, 450, 'A0', C.vert, 'b');
borne(900, 450, 'GND', C.texte, 'b');

// ---------- Deux fils entre les cartes ----------
d.chemin('M780,357 L780,443', { couleur: C.vert, ep: 3.4, fleche: false });
d.chemin('M900,357 L900,443', { couleur: C.texte, ep: 3.4, fleche: false });
d.etiquette(766, 405, 'signal ECG, 0 à 3,3 V', { couleur: C.vertTexte, taille: 12.5, ancre: 'end' });
d.etiquette(914, 405, 'masse commune', { couleur: C.texte, taille: 12.5, ancre: 'start' });

// ---------- Câbles USB ----------
d.chemin('M357,530 L460,530 L460,300 L553,300', { couleur: C.bleu, ep: 3, fleche: false });
d.chemin('M357,610 L460,610 L460,700 L553,700', { couleur: C.bleu, ep: 3, fleche: false });
d.etiquette(460, 420, 'USB : enregistrement', { couleur: C.bleuTexte, taille: 12 });
d.etiquette(460, 650, 'USB : alimentation', { couleur: C.bleuTexte, taille: 12 });
d.etiquette(460, 674, '+ moniteur série', { couleur: C.bleuTexte, taille: 12 });

// ---------- Antenne et radio ----------
d.chemin('M1090,606 L1180,606 L1180,500', { couleur: C.texte, ep: 3, fleche: false });
d.add('<path d="M1168,502 L1192,502 L1180,478 z" fill="#18212b"/>');
d.texte(1194, 560, 'antenne', { taille: 12.5, couleur: C.gris });
[20, 36, 52].forEach(r => d.add(`<path d="M${1196 + r * 0.2},${488 - r} Q${1196 + r},488 ${1196 + r * 0.2},${488 + r}" fill="none" stroke="${C.rouge}" stroke-width="2.2" stroke-opacity="${1 - r / 80}"/>`));
carte(1290, 250, 180, 120, C.gris, C.grisFond);
d.lignes(1380, 292, ['Passerelle', 'LoRaWAN', 'relaie vers TTN'], { taille: 13, premierGras: true, couleur: C.texte });
d.chemin('M1260,470 C1300,450 1350,420 1370,378', { couleur: C.rouge, ep: 2.4, tirets: true, debut: true });
d.etiquette(1380, 500, 'LoRa 868 MHz', { couleur: C.rougeTexte, taille: 12.5 });
d.etiquette(1380, 524, 'montant 6 o, descendant 5 o', { couleur: C.rougeTexte, taille: 11.5 });

// ---------- Raspberry Pi : le serveur, relié par Internet ----------
carte(1240, 590, 280, 140, C.sarcelle, C.sarcelleFond);
d.lignes(1380, 626, ['Raspberry Pi 2 : le serveur', 'Docker : Caddy, Node-RED, SQLite', 'reçoit les mesures de TTN', 'aucun fil vers le holter'], { taille: 13, premierGras: true, couleur: C.sarcelleTexte });
d.chemin('M1470,310 H1550 V660 H1524', { couleur: C.sarcelle, ep: 2.4, tirets: true });
d.etiquette(1540, 440, 'Internet, TTN', { couleur: C.sarcelleTexte, taille: 12 });

// ---------- Légende ----------
const ly = 800;
[[C.vert, 'signal analogique'], [C.texte, 'masse'], [C.bleu, 'USB (données et alimentation)'], [C.rouge, 'radio LoRa'], [C.sarcelle, 'Internet']].forEach(([c, t], i) => {
  const x = 40 + i * 300;
  d.add(`<line x1="${x}" y1="${ly - 5}" x2="${x + 34}" y2="${ly - 5}" stroke="${c}" stroke-width="3.4"${c === C.rouge || c === C.sarcelle ? ' stroke-dasharray="6 5"' : ''}/>`);
  d.texte(x + 44, ly, t, { taille: 13, couleur: C.gris });
});

module.exports = d.svg();
