#!/usr/bin/env node
// Test du bot Telegram (T1, T4, T9 à T12, S14) avec un FAUX serveur Telegram : aucun vrai message n'est envoyé.
// À lancer sur un serveur d'essai, jamais sur la Raspberry Pi en service. Dans son .env :
//   TELEGRAM_API=http://host.docker.internal:8081   TELEGRAM_TOKEN=essai   TELEGRAM_CHAT_ID=42
//   HOLTER_VIRTUELS=1   HOLTER_TELEGRAM_VIRTUELS=1   HOLTER_RAPPEL_S=15
// Puis : set MEDECIN_MDP=...   et   node tests\telegram.js     (environ 2 min ; Node.js 18 ou plus récent)
'use strict';
const http = require('http');
const URL_BASE = (process.env.HOLTER_URL || 'http://127.0.0.1:1880').replace(/\/$/, '');
const CHAT = 42, PORT = Number(process.env.PORT_FAUX_TELEGRAM) || 8081;
if (!process.env.MEDECIN_MDP) { console.error('Définis MEDECIN_MDP avant.'); process.exit(2); }

// ---------- Faux serveur Telegram ----------
const appels = [], attente = [];                            // appels reçus ; événements à donner au bot
let numero = 100, evenement = 1, demandes = 0;
http.createServer((req, res) => {
  let corps = '';
  req.on('data', d => { corps += d; });
  req.on('end', async () => {
    const methode = req.url.split('/').pop(), c = corps ? JSON.parse(corps) : {};
    let result = true;
    if (methode === 'getUpdates') {
      demandes++;
      for (let i = 0; i < 20 && !attente.some(u => u.update_id >= c.offset); i++) await pause(250);   // requête gardée ouverte
      result = attente.filter(u => u.update_id >= c.offset);
    } else {
      if (methode === 'sendMessage') result = { message_id: ++numero };
      appels.push({ methode, t: Date.now(), id: result.message_id, ...c });
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, result }));
  });
}).listen(PORT, '127.0.0.1');
const clic = (message_id, chat = CHAT, prenom = 'Camille') => attente.push({ update_id: evenement++, callback_query: { id: 'c' + evenement, data: 'pec', from: { first_name: prenom }, message: { message_id, chat: { id: chat } } } });
const ecrire = (text, chat = CHAT, age = 0) => attente.push({ update_id: evenement++, message: { text, date: Math.floor(Date.now() / 1000) - age, chat: { id: chat } } });

// ---------- Outils ----------
const pause = ms => new Promise(r => setTimeout(r, ms));
let echecs = 0, total = 0;
function noter(exigence, texte, ok, detail = '') { total++; if (!ok) echecs++; console.log(`${ok ? '✔' : '✘'} [${exigence}] ${texte}${detail ? ' : ' + String(detail).replace(/\n/g, ' | ') : ''}`); }
async function attendre(test, secondes) { for (let i = 0; i < secondes * 4; i++) { const r = await test(); if (r) return r; await pause(250); } return null; }
const envoye = (re, depuis = 0) => appels.find(a => a.methode === 'sendMessage' && a.t >= depuis && re.test(a.text));
let cookie = '';
async function api(chemin, corps) {
  const r = await fetch(URL_BASE + chemin, { method: corps ? 'POST' : 'GET', headers: { cookie, 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
  const c = /holter_session=[0-9a-f]{64}/.exec(r.headers.get('set-cookie') || '');
  if (c) cookie = c[0];
  return { statut: r.status, json: await r.json().catch(() => ({})) };
}
const fiche = async id => (await api(`/api/patients/${id}`)).json.patient;
const NORMAUX = { bas3: 40, bas1: 50, haut1: 100, haut3: 150 }, CRITIQUES = { bas3: 30, bas1: 31, haut1: 40, haut3: 45 };

(async () => {
  noter('T10', 'Le serveur écoute le bot', await attendre(() => demandes > 0, 60));
  await api('/api/login', { identifiant: process.env.MEDECIN_IDENTIFIANT || 'medecin', mot_de_passe: process.env.MEDECIN_MDP });
  const patients = (await api('/api/patients')).json.patients.filter(p => p.virtuel);
  const [a, b] = ['virtuel-01', 'virtuel-03'].map(d => patients.find(p => p.device_id === d));

  // --- Commandes ---
  ecrire('/statut'); ecrire('/statut', 666); ecrire('/statut', CHAT, 600);
  const statut = await attendre(() => envoye(/📋/), 10);
  noter('T12', '/statut répond avec tous les patients', statut && statut.text.includes(`Patient n° ${a.id}`) && statut.text.includes(`Patient n° ${b.id}`), statut?.text);
  noter('T9', '/statut ne contient aucun nom', statut && !patients.some(p => statut.text.includes(p.nom.split(' ').pop())));
  ecrire('/aide@holter_bot');
  noter('T12', '/aide explique le bouton', await attendre(() => envoye(/Je prends en charge/), 10));
  noter('T12', 'Autre discussion et commande vieille de 10 min : aucune réponse', appels.filter(x => /📋/.test(x.text || '')).length === 1);

  // --- Intrusion ---
  for (let i = 0; i < 7; i++) await fetch(URL_BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' }, body: JSON.stringify({ identifiant: 'PIRATE', mot_de_passe: 'faux' }) });
  const intrusion = await attendre(() => envoye(/CONNEXIONS SUSPECTES/), 5);
  noter('S14', 'Trop de mots de passe faux : une seule alerte, sans l\'identifiant tapé', intrusion && !/pirate/i.test(intrusion.text) && appels.filter(x => /SUSPECTES/.test(x.text || '')).length === 1, intrusion?.text);

  // --- Alerte, puis rappel ---
  for (const p of [a, b]) await api(`/api/patients/${p.id}/seuils`, CRITIQUES);
  const reCrit = p => new RegExp(`CRITIQUE — Patient n° ${p.id}\\n`);
  const critique = await attendre(() => envoye(reCrit(a)), 80), critiqueB = await attendre(() => envoye(reCrit(b)), 10);
  noter('T10', 'L\'alerte critique porte le bouton « Je prends en charge »', critique?.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === 'pec', critique?.text);
  noter('T10', 'La page médecin montre une alerte libre', (await fiche(a.id)).alarme?.type === 'critique' && !(await fiche(a.id)).alarme.pris_t);
  const rappel = await attendre(() => envoye(new RegExp(`RAPPEL — Patient n° ${a.id}\\n`)), 60);
  noter('T11', 'Sans réponse, un rappel part avec le bouton', rappel?.reply_markup, rappel?.text);

  // --- Prise en charge depuis Telegram ---
  clic(critique.id, 666, 'Pirate'); await pause(4000);
  noter('T10', 'Un clic venu d\'une autre discussion est ignoré', !(await fiche(a.id)).alarme.pris_t);
  clic(critique.id);
  const modif = await attendre(() => { const m = appels.filter(x => x.methode === 'editMessageText'); return m.length >= 2 && m; }, 10) || [];
  noter('T10', 'Après le clic, l\'alerte et son rappel affichent le nom et perdent le bouton', [critique.id, rappel.id].every(i => modif.some(m => m.message_id === i && /Pris en charge par Camille à/.test(m.text) && !m.reply_markup)), modif[0]?.text);
  noter('T10', 'La page médecin affiche le même nom', (await fiche(a.id)).alarme?.pris_par === 'Camille');
  clic(critique.id, CHAT, 'Alex');
  noter('T10', 'Un second clic répond « déjà prise en charge »', await attendre(() => appels.find(x => x.methode === 'answerCallbackQuery' && /Déjà prise en charge par Camille/.test(x.text)), 10));

  // --- Prise en charge depuis la page ---
  let r = await api(`/api/patients/${b.id}/prise-en-charge`, {});
  noter('T10', 'Le médecin prend en charge depuis sa page, et Telegram est mis à jour', r.statut === 200 && await attendre(() => appels.find(x => x.methode === 'editMessageText' && x.message_id === critiqueB.id), 5), r.json.pris_par);
  r = await api(`/api/patients/${b.id}/prise-en-charge`, {});
  noter('T10', 'Une seconde demande est refusée (409)', r.statut === 409, `HTTP ${r.statut}`);

  // --- Silence après la prise en charge, puis retour à la normale ---
  const depuis = Date.now(); await pause(35000);
  noter('T11', 'Plus aucun rappel après la prise en charge', !envoye(new RegExp(`Patient n° (${a.id}|${b.id})\\n`), depuis));
  for (const p of [a, b]) await api(`/api/patients/${p.id}/seuils`, NORMAUX);
  noter('T4', 'Retour à la normale annoncé, l\'alerte disparaît de la page', await attendre(() => envoye(new RegExp(`✅ Patient n° ${a.id}\\nRetour`), depuis), 80) && await attendre(async () => !(await fiche(a.id)).alarme, 5));

  console.log(`\n${total - echecs} / ${total} tests réussis.`);
  process.exit(echecs ? 1 : 0);
})().catch(e => { console.error('Test interrompu :', e); process.exit(1); });
