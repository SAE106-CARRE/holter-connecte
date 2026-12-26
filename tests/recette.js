#!/usr/bin/env node
// Recette automatique du holter connecté (cahier des charges, section 9)
// Usage (cmd Windows) :
//   set MEDECIN_MDP=ton-mot-de-passe
//   node tests\recette.js                 (tout, avec l'attente d'une mesure en direct : ~1 min)
//   node tests\recette.js --rapide        (sans l'attente)
// Variables : HOLTER_URL (défaut http://localhost:1880), MEDECIN_IDENTIFIANT (défaut medecin), MEDECIN_MDP (obligatoire)
//             ADMIN_IDENTIFIANT (défaut admin), ADMIN_MDP (facultatif : sans lui, les tests de la page /admin sont sautés)
// En HTTPS par Caddy : set HOLTER_URL=https://localhost et set NODE_EXTRA_CA_CERTS=root.crt (racine locale de Caddy, voir README)
// Le test du patient utilise le premier patient VIRTUEL : son mot de passe est réinitialisé à chaque recette.
// Node.js 18 ou plus récent ; aucune dépendance à installer.
'use strict';
const fs = require('fs');
const path = require('path');

const URL_BASE = (process.env.HOLTER_URL || 'http://localhost:1880').replace(/\/$/, '');
const MEDECIN = process.env.MEDECIN_IDENTIFIANT || 'medecin';
const MDP = process.env.MEDECIN_MDP;
const ADMIN = process.env.ADMIN_IDENTIFIANT || 'admin';
const ADMIN_MDP = process.env.ADMIN_MDP;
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

  // ---------- Interface locale (page /local, sujet 5.1) ----------
  r = await appel('/local');
  noter('L', 'La page locale répond', r.statut === 200 && /c-direct/.test(r.texte), `HTTP ${r.statut}`);
  r = await appel('/api/local/direct');
  noter('S3', 'Sans cookie, l\'ECG est refusé (401)', r.statut === 401, `HTTP ${r.statut}`);
  r = await appel(`/api/local/ecg?debut=${fin}&fin=${debut}`, { cookie: cMed });
  noter('L', 'Une période d\'ECG à l\'envers est refusée (400)', r.statut === 400, `HTTP ${r.statut}`);
  r = await appel('/api/local/etat', { cookie: cMed });
  noter('L', 'Le lecteur ECG répond au médecin du patient, avec la liaison LoRa', r.statut === 200 && !!r.json?.patient && r.json.lora !== undefined,
        r.statut === 200 ? `${r.json.patient.nom}, RSSI ${r.json.lora?.rssi ?? 'aucune trame'}` : `HTTP ${r.statut} ${r.json?.erreur || ''}`);
  if (r.json?.lecteur?.recoit) {                             // holter branché en USB (ou HOLTER_USB=simulation)
    const source = r.json.lecteur.simulation ? 'signal simulé' : 'holter réel';
    const d1 = (await appel('/api/local/direct', { cookie: cMed })).json;
    await new Promise(ok => setTimeout(ok, 4000));
    const d2 = (await appel(`/api/local/direct?depuis=${d1?.position}`, { cookie: cMed })).json;
    const debit = (d2.position - d1.position) / 4;
    noter('L', 'L\'ECG arrive en direct (environ 250 mesures par seconde)', d2.suite && debit > 225 && debit < 275, `${debit.toFixed(0)} par seconde, ${source}`);
    noter('L', 'La fréquence cardiaque est mesurée directement sur l\'ECG', d2.etat.bpm > 20 && d2.etat.bpm < 250, `${d2.etat.bpm} BPM`);
    const t = Date.now();
    const e = (await appel(`/api/local/ecg?debut=${t - 4000}&fin=${t}`, { cookie: cMed })).json;
    noter('L', 'L\'ECG enregistré est relu sur une période', e?.mode === 'brut' && e.blocs.length >= 2 && e.blocs[0].v.length > 100, `${e?.blocs?.length} s relues`);
    r = await appel(`/api/local/ecg?debut=${t - 24 * 3600 * 1000}&fin=${t}`, { cookie: cMed });
    noter('L', 'ECG de 24 h servi en moins de 3 s', r.statut === 200 && r.json?.mode === 'enveloppe' && r.duree < 3000, `${r.duree.toFixed(0)} ms, ${r.json?.resume?.enregistre_s} s d'ECG`);
  } else console.log('  (holter non branché en USB : tests du signal ECG sautés)');

  // ---------- Export CSV et rapport imprimable (M7) ----------
  r = await appel(`/api/patients/${cible.id}/export.csv?debut=${debut}&fin=${fin}`, { cookie: cMed });
  const lignesCsv = r.texte.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  noter('M7', 'Le médecin exporte l\'historique en CSV (fichier joint, en-tête, une ligne par mesure)',
        r.statut === 200 && /text\/csv/.test(r.entetes.get('content-type') || '') && /attachment/.test(r.entetes.get('content-disposition') || '')
        && lignesCsv[0].startsWith('date_heure;') && lignesCsv.length > 1, `HTTP ${r.statut}, ${lignesCsv.length - 1} lignes`);
  noter('M7', 'Le nom du fichier CSV ne contient pas le nom du patient', !(r.entetes.get('content-disposition') || '').includes(cible.nom.split(' ')[0]),
        r.entetes.get('content-disposition') || '');
  r = await appel(`/api/patients/${cible.id}/rapport?debut=${debut}&fin=${fin}`, { cookie: cMed });
  noter('M7', 'Données du rapport imprimable (synthèse, courbe, épisodes, jours)',
        r.statut === 200 && typeof r.json?.resume?.nb_mesures === 'number' && Array.isArray(r.json?.series) && Array.isArray(r.json?.episodes) && Array.isArray(r.json?.jours),
        `${r.json?.resume?.nb_mesures} mesures, ${r.json?.episodes?.length} épisode(s)`);
  r = await appel(`/api/patients/${cible.id}/export.csv?debut=${fin - 40 * 24 * 3600 * 1000}&fin=${fin}`, { cookie: cMed });
  noter('M7', 'Un export de plus de 31 jours est refusé (400)', r.statut === 400, `HTTP ${r.statut}`);
  r = await appel(`/api/patients/${cible.id}/export.csv`);
  noter('S3', 'Sans cookie, l\'export est refusé (401)', r.statut === 401, `HTTP ${r.statut}`);
  r = await appel('/api/admin/comptes', { cookie: cMed });
  noter('S3', 'Un médecin n\'a pas accès à l\'administration (403)', r.statut === 403, `HTTP ${r.statut}`);
  r = await appel('/api/admin/medecins', { methode: 'POST', cookie: cMed, corps: { identifiant: 'intrus', nom: 'Intrus' } });
  noter('S3', 'Un médecin ne peut pas créer de compte médecin (403)', r.statut === 403, `HTTP ${r.statut}`);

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
  r = await appel(`/api/patients/${cible.id}/export.csv?debut=${debut}&fin=${fin}`, { cookie: cPat });
  noter('P6', 'Le patient télécharge ses propres mesures en CSV', r.statut === 200 && /text\/csv/.test(r.entetes.get('content-type') || ''), `HTTP ${r.statut}`);
  if (autre) {
    r = await appel(`/api/patients/${autre.id}/export.csv`, { cookie: cPat });
    noter('S3', 'Ni l\'export d\'un autre patient (403)', r.statut === 403, `HTTP ${r.statut}`);
    r = await appel(`/api/patients/${autre.id}/rapport`, { cookie: cPat });
    noter('S3', 'Ni son rapport (403)', r.statut === 403, `HTTP ${r.statut}`);
  }
  r = await appel('/api/local/direct', { cookie: cPat });
  noter('S3', 'Un autre patient ne voit pas l\'ECG du holter local (403)', r.statut === 403, `HTTP ${r.statut}`);
  r = await appel('/api/admin/comptes', { cookie: cPat });
  noter('S3', 'Un patient n\'a pas accès à l\'administration (403)', r.statut === 403, `HTTP ${r.statut}`);

  // ---------- Changer son mot de passe (S11) ----------
  r = await appel('/api/moi/mdp', { methode: 'POST', cookie: cPat, corps: { ancien: 'pas-le-bon-mot-de-passe', nouveau: 'nouveau-mot-de-passe-1' } });
  noter('S11', 'Changer son mot de passe exige l\'actuel (403 sinon)', r.statut === 403, `HTTP ${r.statut}`);
  r = await appel('/api/moi/mdp', { methode: 'POST', cookie: cPat, corps: { ancien: mdpPatient, nouveau: 'court' } });
  noter('S11', 'Un nouveau mot de passe trop court est refusé (400)', r.statut === 400, `HTTP ${r.statut}`);
  const mdpPatient2 = 'recette-' + Math.random().toString(36).slice(2, 12);
  r = await appel('/api/moi/mdp', { methode: 'POST', cookie: cPat, corps: { ancien: mdpPatient, nouveau: mdpPatient2 } });
  const change = r.statut === 200;
  const r2 = await appel('/api/login', { methode: 'POST', corps: { identifiant: ident, mot_de_passe: mdpPatient2 } });
  noter('S11', 'Le patient change son mot de passe et se reconnecte avec le nouveau', change && r2.statut === 200, `HTTP ${r.statut} puis ${r2.statut}`);
  if (r2.cookie) await appel('/api/logout', { methode: 'POST', cookie: r2.cookie });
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
  r = await appel('/rapport');
  noter('M7', 'La page /rapport répond', r.statut === 200 && /Rapport de suivi cardiaque/.test(r.texte), `HTTP ${r.statut}`);
  r = await appel('/admin');
  noter('G1', 'La page /admin répond', r.statut === 200 && /Administration/.test(r.texte), `HTTP ${r.statut}`);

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

  // ---------- Administration (G1 à G5, S10) ----------
  if (!ADMIN_MDP) {
    console.log('\n(Tests de l\'administration sautés : définis ADMIN_MDP pour les lancer.)');
  } else {
    r = await appel('/api/login', { methode: 'POST', corps: { identifiant: ADMIN, mot_de_passe: ADMIN_MDP } });
    const cAdm = r.cookie;
    noter('G1', 'L\'administrateur se connecte et est envoyé vers /admin', r.statut === 200 && r.json?.redirection === '/admin' && !!cAdm, `HTTP ${r.statut}, redirection ${r.json?.redirection}`);
    if (cAdm) {
      r = await appel('/api/admin/comptes', { cookie: cAdm });
      const comptes = r.json?.comptes || [], fiches = r.json?.patients || [];
      noter('G1', 'Liste des comptes et des patients avec leur médecin', r.statut === 200 && comptes.length > 0 && fiches.length > 0, `${comptes.length} comptes, ${fiches.length} patients`);
      noter('S1', 'Aucun hachage de mot de passe dans la réponse', !/scrypt\$/.test(r.texte));
      r = await appel('/api/admin/medecins', { methode: 'POST', cookie: cAdm, corps: { identifiant: 'A B', nom: 'Dr Essai' } });
      noter('G2', 'Un identifiant de médecin invalide est refusé (400)', r.statut === 400, `HTTP ${r.statut}`);
      r = await appel('/api/admin/medecins', { methode: 'POST', cookie: cAdm, corps: { identifiant: MEDECIN, nom: 'Doublon' } });
      noter('G2', 'Un identifiant déjà pris est refusé (409), le compte existant n\'est pas touché', r.statut === 409, `HTTP ${r.statut}`);
      r = await appel('/api/admin/patients', { methode: 'POST', cookie: cAdm, corps: { nom: 'Essai', device_id: 'Holter 01 !' } });
      noter('G3', 'Un identifiant de holter invalide est refusé (400)', r.statut === 400, `HTTP ${r.statut}`);
      const fiche = fiches.find(p => p.id === cible.id);
      const dejaPris = fiches.find(p => !p.virtuel) || fiche;
      r = await appel('/api/admin/patients', { methode: 'POST', cookie: cAdm, corps: { nom: 'Essai', device_id: dejaPris.device_id } });
      noter('G3', 'Un holter déjà attribué à un patient est refusé (409)', r.statut === 409, `${dejaPris.device_id} : HTTP ${r.statut}`);
      r = await appel(`/api/admin/patients/${cible.id}/medecin`, { methode: 'POST', cookie: cAdm, corps: { medecin_id: fiche?.medecin_id ?? null } });
      noter('G4', 'L\'administrateur affecte un médecin à un patient', r.statut === 200, `${cible.nom} → médecin n° ${fiche?.medecin_id}`);
      const comptePatient = comptes.find(c => c.identifiant === ident);
      r = await appel(`/api/admin/patients/${cible.id}/medecin`, { methode: 'POST', cookie: cAdm, corps: { medecin_id: comptePatient?.id } });
      noter('G4', 'Affecter un compte qui n\'est pas médecin est refusé (404)', r.statut === 404, `HTTP ${r.statut}`);
      const avant = (await appel(`/api/patients/${cible.id}`, { cookie: cMed })).statut;
      noter('G4', 'Le médecin garde l\'accès à son patient après l\'affectation', avant === 200, `HTTP ${avant}`);
      r = await appel(`/api/admin/comptes/${comptePatient?.id}/mdp`, { methode: 'POST', cookie: cAdm });
      const mdpAdmin = r.json?.mdp;
      const r3 = await appel('/api/login', { methode: 'POST', corps: { identifiant: ident, mot_de_passe: mdpAdmin || 'x' } });
      noter('G5', 'L\'administrateur réinitialise un mot de passe (affiché une fois, utilisable)', r.statut === 200 && !!mdpAdmin && r3.statut === 200 && /no-store/.test(r.entetes.get('cache-control') || ''), `HTTP ${r.statut} puis connexion ${r3.statut}`);
      if (r3.cookie) await appel('/api/logout', { methode: 'POST', cookie: r3.cookie });
      r = await appel('/api/admin/journal', { cookie: cAdm });
      const actions = new Set((r.json?.journal || []).map(l => l.action));
      noter('S10', 'Le journal d\'audit trace les exports, les mots de passe et l\'affectation', r.statut === 200 && ['export_csv', 'rapport', 'changer_mdp', 'affecter', 'reinit_mdp'].every(a => actions.has(a)), [...actions].join(', '));
      await appel('/api/logout', { methode: 'POST', cookie: cAdm });
    }
  }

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
