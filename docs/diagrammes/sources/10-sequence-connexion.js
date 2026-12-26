// Figure 10 : séquence de connexion en HTTPS (Caddy) puis requête protégée (sous-flow sf_auth)
'use strict';
const { C, Dessin } = require('./lib');

const d = new Dessin(1500, 1075);
d.texte(28, 42, 'Connexion sécurisée : du formulaire à la première requête protégée', { taille: 22, gras: 700 });
d.texte(28, 66, 'Tout ce qui passe entre le navigateur et Caddy est chiffré (TLS) ; le mot de passe ne quitte jamais Node-RED en clair.', { taille: 13.5, couleur: C.doux });

const acteurs = [
  { nom: 'Navigateur', sous: 'page /login', x: 150, c: C.ambre, f: C.ambreFond, t: C.ambreTexte },
  { nom: 'Caddy', sous: 'proxy HTTPS', x: 520, c: C.violet, f: C.violetFond, t: C.violetTexte },
  { nom: 'Node-RED', sous: 'onglet 4 · sf_auth', x: 900, c: C.vert, f: C.vertFond, t: C.vertTexte },
  { nom: 'SQLite', sous: 'holter.db', x: 1270, c: C.bleu, f: C.bleuFond, t: C.bleuTexte }
];
const HAUT = 92, BAS = 1045;
for (const a of acteurs) {
  d.add(`<line x1="${a.x}" y1="${HAUT + 56}" x2="${a.x}" y2="${BAS}" stroke="${a.c}" stroke-width="1.6" stroke-dasharray="5 6" stroke-opacity="0.7"/>`);
  d.rect(a.x - 100, HAUT, 200, 56, { fond: a.f, bord: a.c, r: 12, ep: 2 });
  d.lignes(a.x, HAUT + 24, [a.nom, a.sous], { couleur: a.t, premierGras: true, taille: 12.5 });
}
const X = Object.fromEntries(acteurs.map(a => [a.nom, a.x]));

function msg(de, a, y, texte, { couleur = C.gris, retour = false, sous } = {}) {
  const x1 = X[de], x2 = X[a], sens = Math.sign(x2 - x1);
  d.chemin(`M${x1 + sens * 6},${y} H${x2 - sens * 8}`, { couleur, ep: 2, tirets: retour });
  const mx = (x1 + x2) / 2;
  d.etiquette(mx, y - 9, texte, { taille: 12.5, couleur: C.texte, gras: 500 });
  if (sous) d.texte(mx, y + 19, sous, { taille: 11.5, couleur: C.doux, ancre: 'middle' });
}
function auto(qui, y, lignes, couleur, fond) {             // traitement local (boîte à droite de la ligne de vie)
  const x = X[qui] + 14, l = 300, h = 16 + lignes.length * 19;
  d.rect(x, y, l, h, { fond, bord: couleur, r: 8, ep: 1.4 });
  lignes.forEach((t, i) => d.texte(x + 12, y + 21 + i * 19, t, { taille: 12.3, couleur: C.ligne, gras: i === 0 ? 700 : 400 }));
  d.add(`<rect x="${X[qui] - 5}" y="${y - 4}" width="10" height="${h + 8}" rx="3" fill="${couleur}" fill-opacity="0.35"/>`);
}
function phase(y, texte, couleur) {
  d.add(`<rect x="24" y="${y - 17}" width="1452" height="26" rx="6" fill="${couleur}" fill-opacity="0.10"/>`);
  d.texte(36, y + 1, texte, { taille: 12.5, gras: 700, couleur });
}

phase(186, '① Arrivée en clair : redirection automatique', C.violet);
msg('Navigateur', 'Caddy', 228, 'GET http://hôte/login (port 80)');
msg('Caddy', 'Navigateur', 268, '308 → https://hôte/login', { retour: true, couleur: C.violet });
d.add(`<rect x="160" y="290" width="350" height="34" rx="8" fill="${C.violetFond}" stroke="${C.violet}" stroke-width="1.2"/>`);
d.texte(335, 312, '🔒 TLS : certificat signé par la racine locale de Caddy', { taille: 12, ancre: 'middle', couleur: C.violetTexte });

phase(356, '② Connexion : POST /api/login', C.vert);
msg('Navigateur', 'Caddy', 398, 'POST /api/login  { identifiant, mot_de_passe }', { sous: 'chiffré par TLS' });
msg('Caddy', 'Node-RED', 438, 'même requête + X-Forwarded-For et -Proto', { couleur: C.violet, sous: 'réseau interne Docker' });
msg('Node-RED', 'SQLite', 488, 'INSERT essai (si < 5 ratés), puis SELECT compte', { couleur: C.bleu });
msg('SQLite', 'Node-RED', 522, 'essai permis ?  mdp_hash, mdp_provisoire', { retour: true, couleur: C.bleu });
auto('Node-RED', 540, ['fn_verifier', '5 ratés (compte et adresse) → 429 + Telegram', 'scrypt(mot de passe, sel) puis', 'comparaison à temps constant', 'échec → 401 ; succès → essais effacés'], C.vert, C.vertFond);
msg('Node-RED', 'SQLite', 690, 'INSERT session (jeton 32 octets, +8 h)', { couleur: C.bleu });
msg('Node-RED', 'Navigateur', 738, '200 { redirection: "/medecin" }', { retour: true, couleur: C.vert });
d.add(`<rect x="160" y="760" width="700" height="34" rx="8" fill="${C.vertFond}" stroke="${C.vert}" stroke-width="1.2"/>`);
d.texte(510, 782, 'Set-Cookie: holter_session=…; HttpOnly; SameSite=Strict; Secure; Max-Age=8 h', { taille: 12.5, ancre: 'middle', couleur: C.vertTexte, mono: true });

phase(828, '③ Chaque requête suivante : le sous-flow sf_auth', C.bleu);
msg('Navigateur', 'Node-RED', 872, 'GET /api/patients  (cookie envoyé automatiquement)', { sous: 'via Caddy, toujours en HTTPS' });
msg('Node-RED', 'SQLite', 914, 'session valide ? rôle autorisé ?', { couleur: C.bleu });
auto('Node-RED', 928, ['refus possibles', '401 : pas de cookie, jeton expiré, compte désactivé', '403 : rôle refusé, ou mot de passe provisoire'], C.rouge, C.rougeFond);
msg('Node-RED', 'Navigateur', 1032, '200 : seulement SES patients (WHERE medecin_id = son id)', { retour: true, couleur: C.vert });

// Encadré « pourquoi »
const px = 1100, py = 194;
d.rect(px, py, 376, 142, { fond: '#fff', bord: C.gris, r: 12, ep: 1.2 });
d.texte(px + 16, py + 26, 'Pourquoi ces choix', { taille: 14, gras: 700 });
['HttpOnly : le JavaScript ne lit pas le jeton.', 'SameSite=Strict : pas d\'envoi depuis un autre site.', 'Secure : jamais renvoyé sur http://.', 'Même message d\'erreur que le compte', 'existe ou non : rien ne fuit.'].forEach((t, i) =>
  d.texte(px + 16, py + 52 + i * 19, t, { taille: 12.3, couleur: C.ligne }));

module.exports = d.svg();
