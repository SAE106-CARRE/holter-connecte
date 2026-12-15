// Figure 11 : trames LoRaWAN octet par octet (ttn/formatter-uplink.js, holter_ecg.ino)
// Trame montante : vraie trame construite par le holter sur le banc le 15/12/2026
// (moniteur série : « mac tx uncnf 1 837E89000200 »).
'use strict';
const { C, Dessin } = require('./lib');

const d = new Dessin(1500, 860);
d.texte(28, 42, 'Trames LoRaWAN : chaque information tient dans un octet', { taille: 22, gras: 700 });
d.texte(28, 66, 'Binaire plutôt que JSON : 6 octets utiles au lieu de 78 à 81 selon les valeurs, donc environ trois fois moins de temps d\'antenne.', { taille: 13.5, couleur: C.doux });

// ---------- Enveloppe LoRaWAN (19 octets) ----------
const ex = 40, ey = 104, unite = 64;
d.texte(ex, ey - 8, 'ENVELOPPE LoRaWAN D\'UN UPLINK : 19 OCTETS, 51,5 ms d\'antenne en SF7', { taille: 12.5, gras: 700, couleur: C.gris });
const env = [['MHDR', 1], ['DevAddr', 4], ['FCtrl', 1], ['FCnt', 2], ['FPort', 1], ['FRMPayload : la mesure', 6], ['MIC', 4]];
let x = ex;
for (const [nom, n] of env) {
  const l = n * unite, utile = nom.startsWith('FRM');
  d.rect(x, ey, l - 3, 46, { fond: utile ? C.rougeFond : C.grisFond, bord: utile ? C.rouge : '#c3c9d1', r: 6, ep: utile ? 2.2 : 1.2 });
  d.texte(x + (l - 3) / 2, ey + 21, nom, { taille: 13, gras: 700, ancre: 'middle', couleur: utile ? C.rougeTexte : C.ligne });
  d.texte(x + (l - 3) / 2, ey + 38, `${n} octet${n > 1 ? 's' : ''}`, { taille: 11.5, ancre: 'middle', couleur: C.doux });
  x += l;
}
d.texte(x + 12, ey + 21, '13 octets d\'en-tête', { taille: 12.5, couleur: C.doux });
d.texte(x + 12, ey + 38, '+ 6 octets utiles', { taille: 12.5, gras: 700, couleur: C.rouge });
// Zoom vers la trame utile
const zx1 = ex + 9 * unite, zx2 = ex + 15 * unite - 3;
d.add(`<path d="M${zx1},${ey + 46} L140,${ey + 112} M${zx2},${ey + 46} L1180,${ey + 112}" stroke="${C.rouge}" stroke-width="1.4" stroke-dasharray="4 4" fill="none"/>`);

// ---------- Octets ----------
function trame(y, titre, sous, couleur, fond, texteC, octets) {
  d.texte(40, y - 14, titre, { taille: 16, gras: 700, couleur: texteC });
  d.texte(40 + titre.length * 9.1 + 14, y - 14, sous, { taille: 12.5, couleur: C.doux });
  const l = 182, g = 12;
  octets.forEach(([nom, hex, val, sens], i) => {
    const x = 140 + i * (l + g);
    d.add(`<rect x="${x + 3}" y="${y + 5}" width="${l}" height="150" rx="12" fill="#0f172a" fill-opacity="0.06"/>`);
    d.rect(x, y, l, 150, { fond: '#fff', bord: couleur, r: 12, ep: 2 });
    d.add(`<path d="M${x},${y + 30} V${y + 12} Q${x},${y} ${x + 12},${y} H${x + l - 12} Q${x + l},${y} ${x + l},${y + 12} V${y + 30} Z" fill="${fond}" stroke="${couleur}" stroke-width="2"/>`);
    d.texte(x + 12, y + 21, `octet ${i}`, { taille: 12, gras: 700, couleur: texteC });
    d.texte(x + l / 2, y + 74, hex, { taille: 30, gras: 700, ancre: 'middle', couleur: couleur, mono: true });
    d.texte(x + l / 2, y + 102, nom, { taille: 14, gras: 700, ancre: 'middle', mono: true });
    d.texte(x + l / 2, y + 122, val, { taille: 13, ancre: 'middle', couleur: C.ligne });
    d.texte(x + l / 2, y + 141, sens, { taille: 11.5, ancre: 'middle', couleur: C.doux });
  });
}
trame(250, 'Uplink, port 1 : holter → serveur', 'trame réelle construite par le holter sur le banc (moniteur série, 15/12/2026)', C.rouge, C.rougeFond, C.rougeTexte, [
  ['bpm_moy', '83', '131 BPM', 'moyen de la période'],
  ['bpm_min', '7E', '126 BPM', 'minimum'],
  ['bpm_max', '89', '137 BPM', 'maximum'],
  ['nb_alertes', '00', '0', 'alarmes de la période'],
  ['niveau', '02', '2 = alerte', '0 normal … 3 critique'],
  ['cfg_ver', '00', 'version 0', 'seuils appliqués']
]);
trame(500, 'Downlink, port 10 : serveur → holter', 'exemple : seuils d\'usine, version 1', C.bleu, C.bleuFond, C.bleuTexte, [
  ['bas1', '32', '50 BPM', 'vigilance basse'],
  ['haut1', '64', '100 BPM', 'vigilance haute'],
  ['bas3', '28', '40 BPM', 'critique bas'],
  ['haut3', '96', '150 BPM', 'critique haut'],
  ['version', '01', '1 (1 à 255)', 'numéro du réglage']
]);
// Boucle d'accusé : cfg_ver ⇐ version
const xv = 140 + 5 * 194 + 91, xc = 140 + 4 * 194 + 91;
d.chemin(`M${xc},650 V694 H1478 V226 H${xv} V248`, { couleur: C.vert, ep: 2, tirets: true });
d.add(`<rect x="1150" y="520" width="300" height="100" rx="10" fill="${C.vertFond}" stroke="${C.vert}" stroke-width="1.4"/>`);
d.lignes(1300, 546, ['Accusé d\'application', 'le holter renvoie la version', 'qu\'il applique : cfg_ver = version', '→ « envoyé » devient « appliqué »'], { taille: 12.3, couleur: C.vertTexte, premierGras: true });

// ---------- Comparaison ----------
const cy = 740;
d.texte(40, cy - 12, 'LA MÊME MESURE EN JSON', { taille: 12.5, gras: 700, couleur: C.gris });
const json = '{"bpm_moy":131,"bpm_min":126,"bpm_max":137,"nb_alertes":0,"niveau":2,"cfg_ver":0}';
const nJson = Buffer.byteLength(json);
d.rect(40, cy, nJson * 15.2, 34, { fond: C.grisFond, bord: '#c3c9d1', r: 6, ep: 1.2 });
d.texte(52, cy + 22, json, { taille: 13, mono: true, couleur: C.ligne });
d.texte(40 + nJson * 15.2 + 14, cy + 22, `${nJson} octets`, { taille: 14, gras: 700, couleur: C.gris });
d.rect(40, cy + 46, 6 * 15.2, 34, { fond: C.rougeFond, bord: C.rouge, r: 6, ep: 2 });
d.texte(45, cy + 67, '837E89000200', { taille: 11, mono: true, gras: 700, couleur: C.rougeTexte });
d.texte(40 + 6 * 15.2 + 14, cy + 68, '6 octets : un octet suffit pour un BPM (0 à 255) et pour un seuil (30 à 220)', { taille: 14, gras: 700, couleur: C.rouge });

module.exports = d.svg();
