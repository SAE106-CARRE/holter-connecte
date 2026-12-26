// Figure 7 : modèle de données de la base SQLite (schéma du nœud fn_sql de node-red/flows.json)
// Notation « patte de corbeau » : | = un, o = zéro, pattes = plusieurs.
'use strict';
const { C, Dessin } = require('./lib');

const L = 1500, H = 1130;
const d = new Dessin(L, H);
const RANG = 29, TETE = 42;

d.texte(28, 42, 'Modèle de données : base SQLite holter.db', { taille: 22, gras: 700 });
d.texte(28, 66, '7 tables · journal WAL · requêtes paramétrées uniquement · données de patients fictives', { taille: 13.5, couleur: C.doux });

// ---------- Zones ----------
function zone(x, y, l, h, titre, couleur, fond) {
  d.rect(x, y, l, h, { fond, bord: couleur, r: 16, ep: 1.2, tirets: true, opacite: 0.55 });
  d.texte(x + 16, y + 24, titre, { taille: 12.5, gras: 700, couleur });
}
zone(16, 92, 452, 1020, 'COMPTES ET SÉCURITÉ', C.ardoise, C.ardoiseFond);
zone(532, 92, 444, 1020, 'DOSSIER PATIENT', C.vert, C.vertFond);
zone(1000, 92, 484, 1020, 'DONNÉES REÇUES DU HOLTER', C.bleu, C.bleuFond);

// ---------- Tables ----------
const BADGES = {
  PK: { fond: C.ambre }, FK: { fond: C.bleu }, UK: { fond: C.violet }, 'FK·UK': { fond: C.violet }
};
function table(x, y, l, nom, couleur, fondTete, champs, { nouveau = false, index = [], note } = {}) {
  const h = TETE + champs.length * RANG + index.length * 26 + (index.length ? 10 : 6);
  d.add(`<rect x="${x + 3}" y="${y + 5}" width="${l}" height="${h}" rx="12" fill="#0f172a" fill-opacity="0.07"/>`);   // ombre
  d.rect(x, y, l, h, { fond: '#fff', bord: couleur, r: 12, ep: 2 });
  d.add(`<path d="M${x},${y + TETE} V${y + 12} Q${x},${y} ${x + 12},${y} H${x + l - 12} Q${x + l},${y} ${x + l},${y + 12} V${y + TETE} Z" fill="${fondTete}" stroke="${couleur}" stroke-width="2"/>`);
  d.texte(x + 16, y + 28, nom, { taille: 17, gras: 700, couleur: C.texte, mono: true });
  if (note) d.texte(x + l - 14, y + 27, note, { taille: 11.5, couleur: C.doux, ancre: 'end' });
  if (nouveau) {
    d.add(`<rect x="${x + l - 86}" y="${y - 12}" width="78" height="22" rx="11" fill="${C.rouge}"/>`);
    d.texte(x + l - 47, y + 3.5, '★ nouveau', { taille: 11.5, gras: 700, couleur: '#fff', ancre: 'middle' });
  }
  const ys = {};
  champs.forEach((c, i) => {
    const yy = y + TETE + i * RANG;
    if (i % 2 === 1) d.add(`<rect x="${x + 2}" y="${yy}" width="${l - 4}" height="${RANG}" fill="#f6f8fb"/>`);
    if (c.cle) d.pastille(x + 10, yy + 5, c.cle, { fond: BADGES[c.cle].fond, taille: 10.5, l: c.cle.length > 2 ? 46 : 32 });
    d.texte(x + (c.cle && c.cle.length > 2 ? 64 : 52), yy + 19.5, c.nom, { taille: 14, gras: c.cle === 'PK' ? 700 : 500, mono: true });
    d.texte(x + l - 14, yy + 19.5, c.type, { taille: 12, couleur: C.doux, ancre: 'end' });
    ys[c.nom] = yy + RANG / 2;
  });
  index.forEach((t, i) => {
    const yy = y + TETE + champs.length * RANG + 6 + i * 26;
    d.add(`<line x1="${x + 10}" y1="${yy - 2}" x2="${x + l - 10}" y2="${yy - 2}" stroke="${C.bord}" stroke-dasharray="3 3"/>`);
    d.pastille(x + 10, yy + 3, 'IDX', { fond: C.sarcelle, taille: 10, l: 32 });
    d.texte(x + 52, yy + 16.5, t, { taille: 12.5, couleur: C.sarcelleTexte, mono: true });
  });
  return { x, y, l, h, ys, droite: x + l, bas: y + h, cx: x + l / 2 };
}

const u = table(40, 130, 404, 'utilisateurs', C.ardoise, '#e6ecf5', [
  { cle: 'PK', nom: 'id', type: 'INTEGER' },
  { cle: 'UK', nom: 'identifiant', type: 'TEXT NOT NULL' },
  { nom: 'mdp_hash', type: 'TEXT · scrypt$sel$hachage' },
  { nom: 'role', type: "CHECK medecin | patient | admin" },
  { nom: 'nom', type: 'TEXT NOT NULL' },
  { nom: 'mdp_provisoire', type: '1 : à changer · défaut 0' },
  { nom: 'desactive', type: '1 : compte fermé · défaut 0' }
]);
const s = table(40, 424, 404, 'sessions', C.ardoise, '#e6ecf5', [
  { cle: 'PK', nom: 'jeton', type: 'TEXT · 32 octets aléatoires' },
  { cle: 'FK', nom: 'utilisateur_id', type: 'INTEGER NOT NULL' },
  { nom: 'expire', type: 'INTEGER (ms) · +8 h' }
]);
table(40, 592, 404, 'tentatives', C.ardoise, '#e6ecf5', [
  { cle: 'PK', nom: 'id', type: 'INTEGER' },
  { nom: 'identifiant', type: 'TEXT · tel que tapé' },
  { nom: 'adresse', type: 'TEXT NOT NULL' },
  { nom: 't', type: 'INTEGER (ms) · effacé après 1 h' }
], { index: ['idx_tentatives (adresse, t)'] });
const j = table(40, 816, 404, 'journal', C.rouge, C.rougeFond, [
  { cle: 'PK', nom: 'id', type: 'INTEGER' },
  { nom: 't', type: 'INTEGER (ms)' },
  { cle: 'FK', nom: 'utilisateur_id', type: 'INTEGER' },
  { nom: 'action', type: 'TEXT' },
  { nom: 'cible', type: 'TEXT' },
  { nom: 'detail', type: 'TEXT' }
], { nouveau: true, index: ['idx_journal (t)'], note: 'traçabilité' });

const p = table(552, 130, 404, 'patients', C.vert, C.vertFond, [
  { cle: 'PK', nom: 'id', type: 'INTEGER' },
  { nom: 'nom', type: 'TEXT NOT NULL' },
  { cle: 'FK·UK', nom: 'utilisateur_id', type: 'INTEGER · 1 compte max' },
  { cle: 'FK', nom: 'medecin_id', type: 'INTEGER · médecin référent' },
  { cle: 'UK', nom: 'device_id', type: 'TEXT NOT NULL · id TTN' },
  { nom: 'virtuel', type: '0 | 1 · défaut 0' },
  { nom: 'seuil_bas3', type: 'INTEGER · défaut 40' },
  { nom: 'seuil_bas1', type: 'INTEGER · défaut 50' },
  { nom: 'seuil_haut1', type: 'INTEGER · défaut 100' },
  { nom: 'seuil_haut3', type: 'INTEGER · défaut 150' },
  { nom: 'seuils_etat', type: "'envoye' | 'applique'" },
  { nom: 'cfg_ver', type: 'INTEGER · version des seuils' }
]);

const m = table(1024, 130, 436, 'mesures', C.bleu, C.bleuFond, [
  { cle: 'PK', nom: 'id', type: 'INTEGER' },
  { cle: 'FK', nom: 'patient_id', type: 'INTEGER NOT NULL' },
  { nom: 't', type: 'INTEGER (ms) NOT NULL' },
  { nom: 'bpm_moy', type: 'INTEGER' },
  { nom: 'bpm_min', type: 'INTEGER' },
  { nom: 'bpm_max', type: 'INTEGER' },
  { nom: 'nb_alertes', type: 'INTEGER' },
  { nom: 'niveau', type: '0 à 3' },
  { nom: 'rssi', type: 'REAL (dBm)' },
  { nom: 'snr', type: 'REAL (dB)' },
  { nom: 'sf', type: 'INTEGER · 7 à 12' }
], { index: ['idx_mesures (patient_id, t)'], note: '1 ligne par uplink' });
const n = table(1024, 640, 436, 'notifications', C.ambre, C.ambreFond, [
  { cle: 'PK', nom: 'id', type: 'INTEGER' },
  { cle: 'FK', nom: 'patient_id', type: 'INTEGER NOT NULL' },
  { nom: 't', type: 'INTEGER (ms) NOT NULL' },
  { nom: 'type', type: 'critique | alerte | muet…' },
  { nom: 'message', type: 'TEXT · texte Telegram' },
  { nom: 'telegram_id', type: 'INTEGER · message du bot' },
  { nom: 'pris_par', type: 'TEXT · qui s\'en occupe' },
  { nom: 'pris_t', type: 'INTEGER (ms) · depuis quand' },
  { nom: 'relances', type: 'INTEGER · rappels · défaut 0' }
], { index: ['idx_notifications (patient_id, t)'], note: 'messages envoyés' });

// ---------- Relations (pattes de corbeau) ----------
// dir : sens dans lequel on « entre » dans la table à l'extrémité (x,y)
function bout(x, y, dir, type, couleur) {
  const v = { droite: [1, 0], gauche: [-1, 0], bas: [0, 1], haut: [0, -1] }[dir];
  const [dx, dy] = v, px = -dy, py = dx;               // perpendiculaire
  const P = (a, b) => `${x - dx * a + px * b},${y - dy * a + py * b}`;
  let s = '';
  const barre = (a) => { s += `<line x1="${x - dx * a + px * 7}" y1="${y - dy * a + py * 7}" x2="${x - dx * a - px * 7}" y2="${y - dy * a - py * 7}" stroke="${couleur}" stroke-width="2"/>`; };
  const rond = (a) => { s += `<circle cx="${x - dx * a}" cy="${y - dy * a}" r="5" fill="#fff" stroke="${couleur}" stroke-width="2"/>`; };
  if (type === 'un') { barre(8); barre(14); }
  if (type === 'zeroUn') { barre(8); rond(20); }
  if (type === 'zeroPlusieurs') {
    s += `<path d="M${P(13, 0)} L${P(0, 8)} M${P(13, 0)} L${P(0, -8)} M${P(13, 0)} L${P(0, 0)}" stroke="${couleur}" stroke-width="2" fill="none"/>`;
    rond(21);
  }
  d.add(s);
}
function relation(dPath, a, b, libelle, lx, ly, { couleur = C.gris, tirets = false } = {}) {
  d.chemin(dPath, { couleur, ep: 2, tirets, fleche: false });
  bout(...a, couleur); bout(...b, couleur);
  if (libelle) d.etiquette(lx, ly, libelle, { taille: 12.5, couleur: C.ligne, fond: 'rgba(255,255,255,0.92)' });
}

// médecin (utilisateurs) 1 — 0..n patients.medecin_id : part du bas de la table utilisateurs pour ne croiser aucune autre relation
relation(`M${u.droite},${u.ys.nom} H520 V${p.ys.medecin_id} H${p.x}`,
  [u.droite, u.ys.nom, 'gauche', 'zeroUn'], [p.x, p.ys.medecin_id, 'droite', 'zeroPlusieurs'],
  'suit ▸', 498, u.ys.nom + 20);
// compte patient : 0..1 — 0..1
relation(`M${u.droite},${p.ys.utilisateur_id} H${p.x}`,
  [u.droite, p.ys.utilisateur_id, 'gauche', 'zeroUn'], [p.x, p.ys.utilisateur_id, 'droite', 'zeroUn'],
  'compte', 498, p.ys.utilisateur_id - 12, { tirets: true });
// sessions
relation(`M${u.cx},${u.bas} V${s.y}`, [u.cx, u.bas, 'haut', 'un'], [u.cx, s.y, 'bas', 'zeroPlusieurs'], 'ouvre', u.cx + 40, (u.bas + s.y) / 2 + 5);
// journal
relation(`M${u.x + 60},${u.bas} V${u.bas + 12} H28 V${j.ys.utilisateur_id} H${j.x}`,
  [u.x + 60, u.bas, 'haut', 'zeroUn'], [j.x, j.ys.utilisateur_id, 'droite', 'zeroPlusieurs'], '', 0, 0, { couleur: C.rouge, tirets: true });
d.add(`<text transform="translate(23,${(u.bas + j.ys.utilisateur_id) / 2}) rotate(-90)" font-size="12" font-weight="600" text-anchor="middle" fill="${C.rouge}" style="paint-order:stroke" stroke="#fff" stroke-width="5">auteur de l'action</text>`);
// mesures
relation(`M${p.droite},${m.ys.patient_id} H${m.x}`, [p.droite, m.ys.patient_id, 'gauche', 'un'], [m.x, m.ys.patient_id, 'droite', 'zeroPlusieurs'], 'reçoit', (p.droite + m.x) / 2, m.ys.patient_id - 12);
// notifications
relation(`M${p.droite},${p.ys.cfg_ver} H992 V${n.ys.patient_id} H${n.x}`, [p.droite, p.ys.cfg_ver, 'gauche', 'un'], [n.x, n.ys.patient_id, 'droite', 'zeroPlusieurs'], 'déclenche', 992, (p.ys.cfg_ver + n.ys.patient_id) / 2);

// ---------- Encadré : règles portées par le schéma ----------
const ex = 552, ey = 560, el = 404;
d.rect(ex, ey, el, 270, { fond: '#fff', bord: C.vert, r: 12, ep: 1.4 });
d.texte(ex + 16, ey + 28, 'Ce que garantit le schéma', { taille: 14.5, gras: 700, couleur: C.vertTexte });
[
  ['🔒', 'Mots de passe : seul le hachage scrypt est stocké.'],
  ['⏱', 'Essais ratés comptés par compte et par adresse.'],
  ['🩺', 'Un médecin ne lit que WHERE medecin_id = son id.'],
  ['👤', 'Un patient ne lit que sa fiche (utilisateur_id UNIQUE).'],
  ['📡', 'device_id UNIQUE : un holter = un seul patient.'],
  ['⚡', 'Index (patient_id, t) : 24 h lues en quelques ms.'],
  ['🗂', 'Alertes = mesures de niveau > 0 : pas de table à part.']
].forEach(([ic, t], i) => {
  d.texte(ex + 18, ey + 62 + i * 29, ic, { taille: 14 });
  d.texte(ex + 44, ey + 62 + i * 29, t, { taille: 13, couleur: C.ligne });
});

// ---------- Légende ----------
const ly = 880;
d.texte(552, ly - 8, 'LÉGENDE', { taille: 11.5, gras: 700, couleur: C.doux });
let lx = 552;
[['PK', C.ambre, 'primaire'], ['FK', C.bleu, 'étrangère'], ['UK', C.violet, 'unique'], ['IDX', C.sarcelle, 'index']].forEach(([t, c, lib]) => {
  d.pastille(lx, ly + 4, t, { fond: c, taille: 10.5, l: 34 });
  d.texte(lx + 40, ly + 18, lib, { taille: 12.5, couleur: C.ligne });
  lx += 40 + lib.length * 6.7 + 14;
});
// pattes
const ly2 = ly + 52;
d.add(`<line x1="552" y1="${ly2}" x2="604" y2="${ly2}" stroke="${C.gris}" stroke-width="2"/>`); bout(604, ly2, 'droite', 'zeroPlusieurs', C.gris);
d.texte(614, ly2 + 4.5, 'zéro ou plusieurs', { taille: 12.5, couleur: C.ligne });
d.add(`<line x1="740" y1="${ly2}" x2="790" y2="${ly2}" stroke="${C.gris}" stroke-width="2"/>`); bout(790, ly2, 'droite', 'zeroUn', C.gris);
d.texte(800, ly2 + 4.5, 'zéro ou un', { taille: 12.5, couleur: C.ligne });
d.add(`<line x1="880" y1="${ly2}" x2="925" y2="${ly2}" stroke="${C.gris}" stroke-width="2"/>`); bout(925, ly2, 'droite', 'un', C.gris);
d.texte(934, ly2 + 4.5, 'un', { taille: 12.5, couleur: C.ligne });

d.add(`<rect x="552" y="${ly2 + 26}" width="78" height="22" rx="11" fill="${C.rouge}"/>`);
d.texte(591, ly2 + 41.5, '★ nouveau', { taille: 11.5, gras: 700, couleur: '#fff', ancre: 'middle' });
d.texte(640, ly2 + 42, 'table ajoutée avec la page d\'administration', { taille: 12.5, couleur: C.ligne });

module.exports = d.svg();
