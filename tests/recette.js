#!/usr/bin/env node
// Recette automatique du holter connecté (cahier des charges, section 9)
// Usage (cmd Windows) :
//   set MEDECIN_MDP=ton-mot-de-passe
//   node tests\recette.js                 (tout, avec l'attente d'une mesure en direct : ~1 min)
//   node tests\recette.js --rapide        (sans l'attente)
// Variables : HOLTER_URL (défaut http://localhost:1880), MEDECIN_IDENTIFIANT (défaut medecin), MEDECIN_MDP (obligatoire)
// En HTTPS par Caddy : set HOLTER_URL=https://localhost et set NODE_EXTRA_CA_CERTS=root.crt (racine locale de Caddy, voir README)
// Le test du patient utilise le premier patient VIRTUEL : son mot de passe est réinitialisé à chaque recette.
// Node.js 18 ou plus récent ; aucune dépendance à installer.
'use strict';
const fs = require('fs');
const path = require('path');

const URL_BASE = (process.env.HOLTER_URL || 'http://localhost:1880').replace(/\/$/, '');
const MEDECIN = process.env.MEDECIN_IDENTIFIANT || 'medecin';
const MDP = process.env.MEDECIN_MDP;
const RAPIDE = process.argv.includes('--rapide');
if (!MDP) { console.error('Définis MEDECIN_MDP avant de lancer la recette (set MEDECIN_MDP=...).'); process.exit(2); }

const resultats = [];
function noter(exigences, intitule, ok, detail = '') {
  resultats.push({ exigences, intitule, ok, detail });
  console.log(`${ok ? '✔' : '✘'} [${exigences}] ${intitule}${detail ? ' : ' + detail : ''}`);
}
async function appel(chemin, { methode = 'GET', cookie, corps } = {}) {
  const debut = performance.now();
  const r = await fetch(URL_BASE + chemin, {
    method: methode, redirect: 'manual',
    headers: { ...(cookie ? { cookie } : {}), ...(corps ? { 'content-type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined
  });
  const duree = performance.now() - debut;
  const texte = await r.text();
  let json = null; try { json = JSON.parse(texte); } catch { /* page HTML */ }
  const sc = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || '']).join(';');
  const m = /holter_session=([0-9a-f]{64})/.exec(sc);
  return { statut: r.status, json, texte, duree, cookie: m ? `holter_session=${m[1]}` : null, entetes: r.headers };
}
const ORDRE = { bpm_nul: 0, critique: 1, alerte: 2, muet: 3, vigilance: 4, normal: 5, sans_donnees: 6 };

(async () => {
  console.log(`Recette sur ${URL_BASE} — ${new Date().toLocaleString('fr-FR')}\n`);

  // ---------- Connexion et sécurité ----------
  let r = await appel('/login');
  noter('C1', 'La page de connexion répond', r.statut === 200 && /<form/i.test(r.texte), `HTTP ${r.statut}`);
  r = await appel('/api/patients');
  noter('S3', 'Sans cookie, l\'API refuse l\'accès (401)', r.statut === 401, `HTTP ${r.statut}`);
  r = await appel('/api/patients', { cookie: 'holter_session=' + 'ab'.repeat(32) });
  noter('S2', 'Un jeton de session inventé est refusé (401)', r.statut === 401, `HTTP ${r.statut}`);

  r = await appel('/api/login', { methode: 'POST', corps: { identifiant: MEDECIN, mot_de_passe: MDP } });
  const cMed = r.cookie;
  noter('C1', 'Le médecin se connecte et est envoyé vers /medecin', r.statut === 200 && r.json?.redirection === '/medecin' && !!cMed,
        `HTTP ${r.statut}, redirection ${r.json?.redirection}`);
  if (!cMed) { console.error('\nConnexion médecin impossible : vérifie MEDECIN_IDENTIFIANT et MEDECIN_MDP.'); return terminer(); }
  const sc = (r.entetes.getSetCookie ? r.entetes.getSetCookie() : [r.entetes.get('set-cookie') || '']).join(';');
  noter('S2', 'Cookie de session HttpOnly et SameSite=Strict', /HttpOnly/i.test(sc) && /SameSite=Strict/i.test(sc));

  // ---------- Page médecin ----------
  r = await appel('/api/patients', { cookie: cMed });
  const patients = r.json?.patients || [];
  noter('M1', 'La liste des patients du médecin répond', r.statut === 200 && patients.length > 0, `${patients.length} patient(s) en ${r.duree.toFixed(0)} ms`);
  const trie = patients.every((p, i) => i === 0 || ORDRE[patients[i - 1].statut] <= ORDRE[p.statut]);
  noter('M2', 'Les patients sont triés par gravité', trie, patients.map(p => p.statut).join(' > '));
  noter('N6', 'Liste servie en moins de 1 s', r.duree < 1000, `${patients.length} patients, ${r.duree.toFixed(0)} ms` + (patients.length < 20 ? ' (crée 20 patients virtuels pour tester N6 en entier)' : ''));
  const virtuels = patients.filter(p => p.virtuel);
  noter('D3', 'Des patients virtuels sont présents et marqués « virtuel »', virtuels.length > 0, `${virtuels.length} virtuel(s)`);
  const avecMesure = patients.find(p => p.dernier);
  if (avecMesure) {
    const d = avecMesure.dernier;
    noter('P2', 'Dernier message complet (BPM moyen, min, max, niveau, alertes, heure)',
          ['bpm_moy', 'bpm_min', 'bpm_max', 'niveau', 'nb_alertes', 't'].every(k => typeof d[k] === 'number'), avecMesure.nom);
    noter('P5', 'RSSI, SNR et SF présents dans le dernier message', ['rssi', 'snr', 'sf'].every(k => d[k] !== undefined), `${d.rssi} dBm, ${d.snr} dB, SF${d.sf}`);
  }

  const cible = virtuels.find(p => p.statut !== 'muet') || virtuels[0] || patients[0];   // un patient virtuel qui émet
  r = await appel(`/api/patients/${cible.id}`, { cookie: cMed });
  noter('M4', 'Fiche détaillée d\'un patient', r.statut === 200 && r.json?.patient?.id === cible.id, cible.nom);
  const fin = Date.now(), debut = fin - 24 * 3600 * 1000;
  r = await appel(`/api/patients/${cible.id}/historique?debut=${debut}&fin=${fin}`, { cookie: cMed });
  noter('P3', 'Historique de 24 h (BPM moyen, min, max)', r.statut === 200 && Array.isArray(r.json?.mesures), `${r.json?.mesures?.length} mesures`);
  noter('N3', 'Historique de 24 h servi en moins de 1 s', r.duree < 1000, `${r.duree.toFixed(0)} ms`);
  noter('P4', 'Liste des alertes de la période', Array.isArray(r.json?.alertes), `${r.json?.alertes?.length} mesure(s) en alerte`);
  r = await appel(`/api/patients/${cible.id}/historique?debut=${fin}&fin=${debut}`, { cookie: cMed });
  noter('P3', 'Une période à l\'envers est refusée (400)', r.statut === 400, `HTTP ${r.statut}`);

  // ---------- Seuils (S8, M5) ----------
  r = await appel(`/api/patients/${cible.id}/seuils`, { methode: 'POST', cookie: cMed, corps: { bas3: 120, bas1: 50, haut1: 100, haut3: 150 } });
  noter('S8', 'Des seuils dans le désordre sont refusés (400)', r.statut === 400, `HTTP ${r.statut}`);
  r = await appel(`/api/patients/${cible.id}/seuils`, { methode: 'POST', cookie: cMed, corps: { bas3: 10, bas1: 50, haut1: 100, haut3: 300 } });
  noter('S8', 'Des seuils hors de 30–220 sont refusés (400)', r.statut === 400, `HTTP ${r.statut}`);
  if (cible.virtuel) {
    const s = cible.seuils;
    r = await appel(`/api/patients/${cible.id}/seuils`, { methode: 'POST', cookie: cMed, corps: { bas3: s.bas3, bas1: s.bas1, haut1: s.haut1, haut3: s.haut3 } });
    const apres = (await appel(`/api/patients/${cible.id}`, { cookie: cMed })).json?.patient;
    noter('M5', 'Seuils valides enregistrés (patient virtuel : appliqués aussitôt)', r.statut === 200 && apres?.seuils?.etat === 'applique', `version ${r.json?.version}`);
  }

  // ---------- Compte patient ----------
  if (!cible.virtuel) {
    noter('C1', 'Test du compte patient', false, 'aucun patient virtuel : clique « Créer 4 patients virtuels » dans l\'onglet 9, puis relance');
    return terminer();
  }
  r = await appel(`/api/patients/${cible.id}/acces`, { methode: 'POST', cookie: cMed });
  const ident = r.json?.identifiant, mdpPatient = r.json?.mdp;
  noter('C1', 'Le médecin crée l\'accès de son patient (mot de passe affiché une fois)', r.statut === 200 && !!ident && !!mdpPatient, `${ident}`);
  noter('S2', 'La réponse contenant le mot de passe n\'est pas mise en cache', /no-store/.test(r.entetes.get('cache-control') || ''));

  r = await appel('/api/login', { methode: 'POST', corps: { identifiant: ident, mot_de_passe: mdpPatient } });
  const cPat = r.cookie;
  noter('C1', 'Le patient se connecte et est envoyé vers /patient', r.statut === 200 && r.json?.redirection === '/patient' && !!cPat, `redirection ${r.json?.redirection}`);
  r = await appel('/api/patients', { cookie: cPat });
  const siens = r.json?.patients || [];
  noter('S3', 'Le patient ne reçoit que sa propre fiche', r.statut === 200 && siens.length === 1 && siens[0].id === cible.id, `${siens.length} fiche(s)`);
  noter('S3', 'Le patient ne voit pas les identifiants de comptes', siens[0] && !('acces' in siens[0]));
  const autre = patients.find(p => p.id !== cible.id);
  if (autre) {
    r = await appel(`/api/patients/${autre.id}`, { cookie: cPat });
    noter('S3', 'Un patient qui demande la fiche d\'un autre reçoit 403', r.statut === 403, `patient ${autre.id} : HTTP ${r.statut}`);
    r = await appel(`/api/patients/${autre.id}/historique`, { cookie: cPat });
    noter('S3', 'Ni son historique (403)', r.statut === 403, `HTTP ${r.statut}`);
  }
  r = await appel(`/api/patients/${cible.id}/historique?debut=${debut}&fin=${fin}`, { cookie: cPat });
  noter('P3', 'Le patient lit son propre historique', r.statut === 200 && r.json?.mesures?.length > 0, `${r.json?.mesures?.length} mesures`);
  r = await appel(`/api/patients/${cible.id}/notifications`, { cookie: cPat });
  noter('S3', 'Les messages Telegram du médecin sont refusés au patient (403)', r.statut === 403, `HTTP ${r.statut}`);
  r = await appel(`/api/patients/${cible.id}/seuils`, { methode: 'POST', cookie: cPat, corps: { bas3: 40, bas1: 50, haut1: 100, haut3: 150 } });
  noter('S3', 'Le patient ne peut pas changer ses seuils (403)', r.statut === 403, `HTTP ${r.statut}`);
  r = await appel(`/api/patients/${cible.id}/acces`, { methode: 'POST', cookie: cPat });
  noter('S3', 'Le patient ne peut pas créer de compte (403)', r.statut === 403, `HTTP ${r.statut}`);

  r = await appel('/patient');
  noter('P1', 'La page /patient répond', r.statut === 200 && /Mon espace patient/.test(r.texte), `HTTP ${r.statut}`);
  r = await appel('/medecin');
  noter('M1', 'La page /medecin répond', r.statut === 200 && /Espace médecin/.test(r.texte), `HTTP ${r.statut}`);

  // ---------- Déconnexion (C2) ----------
  r = await appel('/api/logout', { methode: 'POST', cookie: cPat });
  r = await appel('/api/patients', { cookie: cPat });
  noter('C2', 'Après déconnexion, l\'ancien cookie ne donne plus accès (401)', r.statut === 401, `HTTP ${r.statut}`);

  // ---------- Blocage après 5 échecs (C4) ----------
  let statuts = [];
  for (let i = 0; i < 5; i++) statuts.push((await appel('/api/login', { methode: 'POST', corps: { identifiant: ident, mot_de_passe: 'mauvais-mot-de-passe' } })).statut);
  r = await appel('/api/login', { methode: 'POST', corps: { identifiant: ident, mot_de_passe: mdpPatient } });
  noter('C4', '5 mauvais mots de passe bloquent le compte, même avec le bon ensuite', statuts[4] === 429 && r.statut === 429, `${statuts.join(', ')} puis ${r.statut}`);
  r = await appel(`/api/patients/${cible.id}/acces`, { methode: 'POST', cookie: cMed });   // le médecin débloque (nouveau mot de passe)
  noter('C4', 'Le médecin débloque le compte en réinitialisant le mot de passe', r.statut === 200, 'nouveau mot de passe généré');

  // ---------- Délai d'affichage (N1) ----------
  if (!RAPIDE) {
    console.log('\nAttente d\'une nouvelle mesure (générateur de patients virtuels, ~1 min)…');
    const avant = (await appel(`/api/patients/${cible.id}`, { cookie: cMed })).json?.patient?.dernier?.t || 0;
    let delai = null;
    for (let s = 0; s < 80 && delai === null; s += 2) {
      await new Promise(ok => setTimeout(ok, 2000));
      const d = (await appel(`/api/patients/${cible.id}`, { cookie: cMed })).json?.patient?.dernier;
      if (d && d.t > avant) delai = Date.now() - d.t;
    }
    noter('N1', 'Une nouvelle mesure est disponible pour les pages en moins de 10 s', delai !== null && delai < 10000,
          delai === null ? 'aucune mesure en 80 s : le générateur est-il démarré (onglet 9) ?' : `${(delai / 1000).toFixed(1)} s après sa réception`);
  }
  await appel('/api/logout', { methode: 'POST', cookie: cMed });
  terminer();
})().catch(e => { console.error('\nRecette interrompue :', e.message, '\nNode-RED tourne-t-il sur', URL_BASE, '?'); process.exit(1); });

function terminer() {
  const ok = resultats.filter(r => r.ok).length;
  console.log(`\n${ok} / ${resultats.length} tests réussis.`);
  const lignes = [
    '# Résultats de la recette automatique', '',
    `- Date : ${new Date().toLocaleString('fr-FR')}`, `- Serveur : ${URL_BASE}`, `- Bilan : **${ok} / ${resultats.length} réussis**`, '',
    '| Exigence | Test | Résultat | Détail |', '|---|---|---|---|',
    ...resultats.map(r => `| ${r.exigences} | ${r.intitule} | ${r.ok ? '✔ réussi' : '✘ échec'} | ${String(r.detail).replace(/\|/g, '/')} |`)
  ];
  const fichier = path.join(__dirname, 'recette-resultats.md');
  fs.writeFileSync(fichier, lignes.join('\n') + '\n');
  console.log(`Rapport écrit dans ${fichier}`);
  process.exitCode = ok === resultats.length ? 0 : 1;
}
