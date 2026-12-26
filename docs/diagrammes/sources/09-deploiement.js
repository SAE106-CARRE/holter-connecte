// Figure 9 : déploiement Docker (docker-compose.yml, docker/Caddyfile)
'use strict';
const { C, Dessin } = require('./lib');

const d = new Dessin(1500, 900);
d.texte(28, 42, 'Déploiement : le même docker-compose.yml sur le PC et sur la Raspberry Pi', { taille: 22, gras: 700 });
d.texte(28, 66, 'docker compose up -d  ·  redémarrage automatique (restart: unless-stopped)  ·  secrets dans .env, jamais dans Git', { taille: 13.5, couleur: C.doux });

// ---------- Hôte ----------
d.rect(300, 96, 900, 690, { fond: C.zone, bord: C.gris, r: 18, ep: 1.4, tirets: true });
d.texte(322, 124, 'MACHINE HÔTE', { taille: 12.5, gras: 700, couleur: C.gris });
d.texte(322, 144, 'en service : Raspberry Pi 2 (Raspberry Pi OS 32 bits, armv7)  ·  développement : PC Windows (Docker Desktop, amd64)', { taille: 12.5, couleur: C.doux });

// Projet compose
d.rect(330, 162, 840, 470, { fond: '#fff', bord: C.bleu, r: 14, ep: 1.6 });
d.pastille(346, 174, 'docker compose', { fond: C.bleu, taille: 11.5 });
d.texte(470, 189, 'réseau interne : les conteneurs se joignent par leur nom (nodered:1880)', { taille: 12.5, couleur: C.bleuTexte });

// Conteneur Caddy
function conteneur(x, y, l, h, nom, image, couleur, fond, texteC, lignes) {
  d.add(`<rect x="${x + 3}" y="${y + 5}" width="${l}" height="${h}" rx="12" fill="#0f172a" fill-opacity="0.07"/>`);
  d.rect(x, y, l, h, { fond, bord: couleur, r: 12, ep: 2 });
  d.texte(x + 16, y + 28, nom, { taille: 16, gras: 700, couleur: texteC });
  d.texte(x + 16, y + 47, image, { taille: 12, couleur: C.doux, mono: true });
  lignes.forEach((t, i) => d.texte(x + 16, y + 74 + i * 21, t, { taille: 13, couleur: texteC }));
}
conteneur(356, 214, 330, 230, 'holter-caddy', 'caddy:2-alpine', C.violet, C.violetFond, C.violetTexte, [
  '• proxy inverse HTTPS (Caddyfile)',
  '• tls internal : autorité locale',
  '• port 80 → redirection vers https',
  '• en-têtes nosniff, DENY, same-origin',
  '• ajoute X-Forwarded-Proto: https',
  '• compression gzip'
]);
conteneur(810, 214, 334, 230, 'holter-nodered', 'Node-RED 5.0.10 (amd64 ou armv7)', C.vert, C.vertFond, C.vertTexte, [
  '+ node-red-node-sqlite',
  '• demarrer.js : flows, identifiants TTN',
  '• flows : ingestion, alertes, API, pages',
  '• éditeur fermé sans NODE_RED_ADMIN_HASH',
  '• cookie Secure derrière Caddy',
  '• contrôle de santé toutes les 30 s'
]);
d.chemin('M686,330 H810', { couleur: C.violet, ep: 2.2 });
d.etiquette(748, 318, 'HTTP interne', { taille: 12, couleur: C.violetTexte });
d.etiquette(748, 352, 'nodered:1880', { taille: 12, couleur: C.violetTexte });

// Volumes
function volume(x, y, l, nom, contenu, couleur, fond, texteC) {
  const h = 78;
  d.add(`<path d="M${x},${y + 10} v${h - 20} a${l / 2},10 0 0 0 ${l},0 v-${h - 20}" fill="${fond}" stroke="${couleur}" stroke-width="1.8"/>`);
  d.add(`<ellipse cx="${x + l / 2}" cy="${y + 10}" rx="${l / 2}" ry="10" fill="#fff" stroke="${couleur}" stroke-width="1.8"/>`);
  d.texte(x + l / 2, y + 42, nom, { taille: 13.5, gras: 700, ancre: 'middle', couleur: texteC, mono: true });
  d.texte(x + l / 2, y + 62, contenu, { taille: 11.5, ancre: 'middle', couleur: texteC });
}
volume(356, 500, 150, 'caddy-data', 'autorité + certificats', C.violet, C.violetFond, C.violetTexte);
volume(530, 500, 150, 'caddy-config', 'configuration', C.violet, C.violetFond, C.violetTexte);
volume(700, 500, 160, 'holter-data', 'holter.db · flows.json', C.vert, C.vertFond, C.vertTexte);
conteneur(884, 478, 226, 118, 'holter-lecteur', 'même image, lecteur.js', C.vert, C.vertFond, C.vertTexte, [
  '• lit l\'ECG par USB',
  '• volume ecg-data : 7 jours'
]);
d.chemin('M430,444 V498', { couleur: C.violet, fleche: false, ep: 1.6, tirets: true });
d.chemin('M605,444 V498', { couleur: C.violet, fleche: false, ep: 1.6, tirets: true });
d.chemin('M835,444 V500', { couleur: C.vert, fleche: false, ep: 1.6, tirets: true });
d.chemin('M1000,446 V476', { couleur: C.vert, ep: 2, debut: true });
d.texte(356, 612, 'Volumes nommés : les données survivent à docker compose down.', { taille: 12, couleur: C.doux });

// Fichier .env
d.add(`<path d="M1000,650 h150 l18,18 v92 h-168 z" fill="${C.ambreFond}" stroke="${C.ambre}" stroke-width="1.8"/>`);
d.add(`<path d="M1150,650 v18 h18" fill="none" stroke="${C.ambre}" stroke-width="1.8"/>`);
d.texte(1016, 676, '.env', { taille: 15, gras: 700, couleur: C.ambreTexte, mono: true });
['TTN_API_KEY', 'TELEGRAM_TOKEN', 'SAUVEGARDE_MDP …', 'ignoré par Git'].forEach((t, i) => d.texte(1016, 698 + i * 17, t, { taille: 12, couleur: C.ambreTexte, mono: i < 3 }));
d.chemin('M1124,650 V448', { couleur: C.ambre, ep: 1.8, tirets: true });
d.etiquette(1124, 610, 'env_file', { taille: 12, couleur: C.ambreTexte });

// Ports publiés
d.pastille(330, 668, '0.0.0.0:443', { fond: C.violet, taille: 12, l: 110 });
d.pastille(330, 700, '0.0.0.0:80', { fond: C.violet, taille: 12, l: 110 });
d.texte(450, 683, 'HTTPS, ouvert au réseau local', { taille: 12.5, couleur: C.ligne });
d.texte(450, 715, 'redirige vers https', { taille: 12.5, couleur: C.ligne });
d.pastille(680, 668, '127.0.0.1:1880', { fond: C.vert, taille: 12, l: 130 });
d.texte(820, 683, 'en clair, hôte seulement', { taille: 12.5, couleur: C.ligne });
d.texte(758, 715, 'recette · éditeur protégé · dépannage', { taille: 12.5, couleur: C.ligne });
d.texte(330, 756, 'Ports publiés par docker-compose.yml', { taille: 12, couleur: C.doux, italique: true });

// ---------- Extérieur ----------
function acteur(x, y, l, h, titre, lignes, couleur, fond, texteC) {
  d.rect(x, y, l, h, { fond, bord: couleur, r: 12, ep: 1.8 });
  d.lignes(x + l / 2, y + 30, [titre, ...lignes], { couleur: texteC, premierGras: true, taille: 12.5 });
}
acteur(24, 214, 230, 96, 'Navigateur', ['médecin, patient, administrateur', 'PC ou téléphone (Wi-Fi)'], C.ambre, C.ambreFond, C.ambreTexte);
acteur(24, 380, 230, 80, 'Navigateur sur l\'hôte', ['http://localhost:1880', 'recette automatique'], C.gris, C.grisFond, C.ligne);
d.chemin('M254,262 H356', { couleur: C.violet, ep: 2.4 });
d.etiquette(300, 250, 'HTTPS 443', { taille: 12, couleur: C.violetTexte });
d.etiquette(300, 284, 'certificat local', { taille: 11.5, couleur: C.doux });
d.chemin('M139,460 V772 H745 V693', { couleur: C.gris, ep: 1.6, tirets: true });

acteur(1246, 170, 230, 96, 'The Things Network', ['cluster eu1', 'MQTT sur TLS, port 8883'], C.bleu, C.bleuFond, C.bleuTexte);
acteur(1246, 320, 230, 80, 'API Telegram', ['HTTPS 443 : alertes, boutons'], C.ambre, C.ambreFond, C.ambreTexte);
d.chemin('M1144,250 H1200 V218 H1246', { couleur: C.bleu, ep: 2.2, debut: true });
d.etiquette(1200, 196, 'sortant', { taille: 11.5, couleur: C.bleuTexte });
d.chemin('M1144,330 H1200 V360 H1246', { couleur: C.ambre, ep: 2.2 });

// Holter branché en USB : l'interface locale
acteur(1246, 485, 230, 96, 'Holter branché en USB', ['The Things Uno, /dev/ttyACM0', 'ECG : 250 mesures par seconde'], C.rouge, C.rougeFond, C.rougeTexte);
d.chemin('M1246,533 H1112', { couleur: C.rouge, ep: 2.4 });
d.etiquette(1200, 520, 'USB', { taille: 12, couleur: C.rougeTexte });

// Sauvegardes chiffrées, copiées sur le PC
d.rect(790, 730, 190, 46, { fond: C.vertFond, bord: C.vert, r: 8, ep: 1.6 });
d.texte(885, 749, 'sauvegardes/', { taille: 13, gras: 700, ancre: 'middle', couleur: C.vertTexte, mono: true });
d.texte(885, 767, 'base chiffrée chaque nuit', { taille: 11.5, ancre: 'middle', couleur: C.vertTexte });
acteur(1246, 660, 230, 80, 'PC de l\'administrateur', ['copies chiffrées, AES-256-GCM'], C.vert, C.vertFond, C.vertTexte);
d.chemin('M980,770 H1361 V742', { couleur: C.vert, ep: 2 });
d.etiquette(1222, 758, 'scp', { taille: 12, couleur: C.vertTexte });

// Légende
d.texte(24, 820, 'Pourquoi :', { taille: 13, gras: 700 });
d.texte(100, 820, 'un seul fichier décrit tout le serveur, sur le PC comme sur la Raspberry Pi (image compilée sur le PC pour armv7) ; les mots de passe et le cookie ne circulent jamais en clair sur le réseau.', { taille: 13, couleur: C.ligne });
d.texte(24, 846, 'Node-RED n\'est joignable depuis le réseau que par Caddy : son port 1880 n\'est publié que sur 127.0.0.1. Le lecteur ECG n\'a aucun port publié.', { taille: 13, couleur: C.ligne });

module.exports = d.svg();
