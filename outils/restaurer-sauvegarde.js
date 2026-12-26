#!/usr/bin/env node
// Déchiffre une sauvegarde de la base et vérifie qu'elle est utilisable (S13).
// Dans cmd :
//   set SAUVEGARDE_MDP=la-phrase-secrete-du-.env-de-la-Pi
//   node outils\restaurer-sauvegarde.js %USERPROFILE%\holter-sauvegardes\holter-2026-12-27.db.chiffre restauree.db
// Format : « HOLTER1\n » (8 octets) + sel (16) + vecteur (12) + données + sceau (16). Node.js 22.13 ou plus récent.
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');

const ENTETE = 36, SCEAU = 16;
const [entree, sortie] = process.argv.slice(2);
const phrase = process.env.SAUVEGARDE_MDP;
const arreter = (texte) => { console.error(texte); process.exit(1); };
if (!entree || !sortie) arreter('Usage : node outils\\restaurer-sauvegarde.js <fichier .db.chiffre> <base à créer .db>');
if (!phrase) arreter('Définis SAUVEGARDE_MDP avant (set SAUVEGARDE_MDP=...).');
if (fs.existsSync(sortie)) arreter(`${sortie} existe déjà : choisis un autre nom.`);      // ne jamais écraser une base

(async () => {
  const taille = fs.statSync(entree).size;
  if (taille <= ENTETE + SCEAU) arreter('Fichier trop court : ce n\'est pas une sauvegarde complète.');
  const fd = fs.openSync(entree, 'r');
  const entete = Buffer.alloc(ENTETE), sceau = Buffer.alloc(SCEAU);
  fs.readSync(fd, entete, 0, ENTETE, 0);
  fs.readSync(fd, sceau, 0, SCEAU, taille - SCEAU);
  fs.closeSync(fd);
  if (entete.subarray(0, 8).toString() !== 'HOLTER1\n') arreter('Ce fichier n\'est pas une sauvegarde du holter.');

  const cle = crypto.scryptSync(phrase, entete.subarray(8, 24), 32);
  const dechiffre = crypto.createDecipheriv('aes-256-gcm', cle, entete.subarray(24, 36)).setAAD(entete).setAuthTag(sceau);
  try {
    await pipeline(fs.createReadStream(entree, { start: ENTETE, end: taille - SCEAU - 1 }), dechiffre, zlib.createGunzip(), fs.createWriteStream(sortie, { mode: 0o600 }));
  } catch {
    fs.rmSync(sortie, { force: true });
    arreter('Échec : phrase secrète fausse, ou fichier abîmé ou modifié.');
  }

  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(sortie, { readOnly: true });
  const controle = db.prepare('PRAGMA integrity_check').get().integrity_check;
  const nb = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  console.log(`Contrôle de la base : ${controle}`);
  console.log(`${nb('patients')} patients, ${nb('utilisateurs')} comptes, ${nb('mesures')} mesures, ${nb('notifications')} notifications`);
  db.close();
  if (controle !== 'ok') arreter('La base restaurée est abîmée.');
  console.log(`Base restaurée dans ${sortie} (en clair : à supprimer après usage).`);
})();
