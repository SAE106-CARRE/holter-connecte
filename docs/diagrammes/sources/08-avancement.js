// Figure 8 : avancement du projet au 26 décembre 2026 (source : CLAUDE.md, historique Git)
'use strict';
const { C, Dessin } = require('./lib');

const d = new Dessin(1500, 1100);
d.texte(28, 42, 'Avancement du projet', { taille: 22, gras: 700 });
d.texte(298, 42, 'état au 26 décembre 2026', { taille: 15, couleur: C.doux });

const colonnes = [
  { x: 28, l: 470, titre: 'Réalisé', c: C.vert, f: C.vertFond, t: C.vertTexte, plein: true, items: [
    ['Oct.', 'Étude du sujet et guide de réalisation'],
    ['Nov.', 'Acquisition ECG 250 Hz, détection, BPM'],
    ['Nov.', 'Alarmes graduées (vigilance → critique)'],
    ['Nov.', 'LoRaWAN : TTN v3, OTAA, trame de 6 octets'],
    ['Déc.', 'Étapes 1-4 : base, ingestion, Telegram, connexion'],
    ['Déc.', 'Étapes 5-7 : API, page médecin, seuils à distance'],
    ['Déc.', 'Étape 8 : page patient, patients virtuels'],
    ['Déc.', 'Hystérésis des alarmes (holter et virtuels)'],
    ['Déc.', 'Diagrammes UML, schéma 3D, rapport LaTeX'],
    ['Déc.', 'Docker : serveur complet en une commande'],
    ['Déc.', 'HTTPS par Caddy, cookie Secure'],
    ['Déc.', 'Export CSV et rapport PDF d\'un patient'],
    ['Déc.', 'Page administrateur : comptes, affectations'],
    ['Déc.', 'Journal d\'audit, changement de mot de passe'],
    ['Déc.', 'Recette automatique : 94 tests sur 94'],
    ['Déc.', 'Serveur sur la Raspberry Pi 2 (image 32 bits)'],
    ['Déc.', 'ECG dans la fiche : direct et enregistré'],
    ['Déc.', 'Sécurité : CSP, essais par adresse, sauvegarde'],
    ['Déc.', 'Telegram : prise en charge, rappels, /statut']
  ] },
  { x: 516, l: 470, titre: 'En cours', c: C.bleu, f: C.bleuFond, t: C.bleuTexte, items: [
    ['Matériel', 'Holter réel : join OTAA (réception radio)'],
    ['Matériel', 'ECG par USB : essai avec la carte branchée']
  ] },
  { x: 1004, l: 470, titre: 'À faire', c: C.ambre, f: C.ambreFond, t: C.ambreTexte, items: [
    ['Déploiement', 'Recette complète sur la Raspberry Pi'],
    ['Mesures', 'Délai des seuils et liaison radio avec la carte'],
    ['Déploiement', 'Bot : essai avec le vrai Telegram'],
    ['Mesures', 'Détecteur : ondes T comptées en trop (IVR)'],
    ['Idée', 'Second facteur (médecin, administrateur)'],
    ['Idée', 'Recette à chaque push (intégration continue)'],
    ['Idée', 'Autonomie sur batterie, vrai capteur AD8232']
  ] }
];

for (const col of colonnes) {
  d.rect(col.x, 72, col.l, 50, { fond: col.c, bord: col.c, r: 12 });
  d.texte(col.x + 20, 104, col.titre, { taille: 18, gras: 700, couleur: '#fff' });
  d.texte(col.x + col.l - 20, 104, String(col.items.length), { taille: 18, gras: 700, couleur: '#fff', ancre: 'end' });
  col.items.forEach(([tag, txt], i) => {
    const y = 136 + i * 50;
    d.rect(col.x, y, col.l, 42, { fond: col.plein ? col.f : '#fff', bord: col.c, r: 10, ep: 1.5, tirets: !col.plein && col.titre === 'À faire' });
    const lt = d.pastille(col.x + 12, y + 11, tag, { fond: col.plein ? '#fff' : col.f, couleur: col.t, taille: 11 });
    if (col.plein) d.add(`<rect x="${col.x + 12}" y="${y + 11}" width="${lt}" height="20" rx="5" fill="none" stroke="${col.c}" stroke-width="1.2"/>`);
    d.texte(col.x + 24 + lt, y + 26, txt, { taille: 13.5, couleur: C.texte });
  });
}

// Conformité au sujet (barres)
const by = 600;
d.texte(516, by - 46, 'CONFORMITÉ AUX FONCTIONS OBLIGATOIRES DU SUJET', { taille: 12.5, gras: 700, couleur: C.gris });
function barre(y, nom, fait, total) {
  const x0 = 700, l = 760;
  d.texte(516, y + 18, nom, { taille: 14, gras: 700 });
  d.rect(x0, y, l, 26, { fond: '#fff', bord: '#c3c9d1', r: 13, ep: 1.2 });
  if (fait) d.rect(x0, y, l * fait / total, 26, { fond: C.vert, bord: C.vert, r: 13, ep: 1.2 });
  d.texte(fait ? x0 + l * fait / total / 2 : x0 + 14, y + 18, `${fait} / ${total}`, { taille: 13, gras: 700, couleur: fait ? '#fff' : C.ambreTexte, ancre: fait ? 'middle' : 'start' });
}
barre(by - 30, 'Interface distante', 4, 4);
barre(by + 8, 'Interface locale', 5, 5);
d.texte(516, by + 64, 'Le reste (plusieurs patients, trois rôles, exports, alertes Telegram, sécurité, Docker, HTTPS) va au-delà du sujet.', { taille: 12.5, couleur: C.doux });

module.exports = d.svg();
