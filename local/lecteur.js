// Lecteur ECG : l'interface locale du holter, côté Raspberry Pi.
//
//   holter (USB) ──► lecteur.js ──► ecg.db (SQLite)
//                        └──► petite API HTTP, joignable seulement par Node-RED
//
// Node-RED affiche l'ECG dans la fiche du patient, vérifie la session et le droit sur le patient, puis interroge
// ce programme. Rien n'est publié sur le réseau : pas de contrôle d'accès à refaire ici.
//
// Aucune dépendance à installer : Node 22 contient SQLite (node:sqlite).
// Réglages (.env) : HOLTER_USB = auto | /dev/ttyACM0 | simulation     HOLTER_ECG_JOURS = 7
'use strict';
const fs = require('fs');
const http = require('http');
const { execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const SOURCE = process.env.HOLTER_USB || 'auto';
const JOURS = Math.min(30, Math.max(1, Number(process.env.HOLTER_ECG_JOURS) || 7));   // durée de conservation
const PORT = Number(process.env.LECTEUR_PORT) || 1881;
const PAS_MS = 4;                       // 250 mesures par seconde
const TAILLE_BLOC = 250;                // une ligne de la base = 1 seconde d'ECG
const VIDE = -1;                        // mesure manquante
const TAMPON = 30 * 250;                // 30 s gardées en mémoire pour le direct
const JOUR_MS = 24 * 3600 * 1000;

// ---------------------------------------------------------------------
// Base : une ligne par seconde (250 nombres de 2 octets), environ 56 Mo par jour
// ---------------------------------------------------------------------
const db = new DatabaseSync(process.env.ECG_DB || '/data/ecg.db');
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS ecg (
    t INTEGER PRIMARY KEY,              -- heure de la première mesure (ms)
    v BLOB NOT NULL,                    -- mesures brutes 0 à 1023, entiers de 16 bits
    mini INTEGER, maxi INTEGER,         -- pour dessiner vite une longue période
    recues INTEGER                      -- mesures réellement reçues dans ce bloc
  );
  CREATE INDEX IF NOT EXISTS idx_ecg ON ecg(t, mini, maxi, recues);
  CREATE TABLE IF NOT EXISTS battements (t INTEGER NOT NULL, bpm INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_battements ON battements(t, bpm);
  CREATE TABLE IF NOT EXISTS alarmes (t INTEGER NOT NULL, niveau INTEGER NOT NULL, sens TEXT, bpm INTEGER);
  CREATE INDEX IF NOT EXISTS idx_alarmes ON alarmes(t);
`);
const ajouterBloc = db.prepare('INSERT OR IGNORE INTO ecg (t, v, mini, maxi, recues) VALUES (?, ?, ?, ?, ?)');
const ajouterBattement = db.prepare('INSERT INTO battements (t, bpm) VALUES (?, ?)');
const ajouterAlarme = db.prepare('INSERT INTO alarmes (t, niveau, sens, bpm) VALUES (?, ?, ?, ?)');

// Les écritures sont groupées (une transaction toutes les 5 s) pour ménager la carte SD.
let attente = [];
function enregistrer() {
  if (!attente.length) return;
  const lot = attente; attente = [];
  db.exec('BEGIN');
  try { for (const [requete, valeurs] of lot) requete.run(...valeurs); db.exec('COMMIT'); }
  catch (e) { db.exec('ROLLBACK'); console.error('[lecteur] écriture impossible :', e.message); }
}
function purger() {
  const limite = Date.now() - JOURS * JOUR_MS;
  for (const table of ['ecg', 'battements', 'alarmes']) db.prepare(`DELETE FROM ${table} WHERE t < ?`).run(limite);
}

// ---------------------------------------------------------------------
// Lignes reçues du holter
// ---------------------------------------------------------------------
const etat = { port: null, simulation: SOURCE === 'simulation', dernierEcg: 0, bpm: null, bpmT: 0, niveau: 0 };
let attendu = null;                     // numéro de la prochaine mesure attendue
let origine = 0;                        // heure (ms) de la mesure numéro 0
let bloc = null;                        // seconde en cours : { n, v[] }
let direct = [], position = 0;          // tampon du direct ; position = nombre de mesures depuis le démarrage

function versDirect(valeurs) {
  direct.push(...valeurs);
  position += valeurs.length;
  if (direct.length > TAMPON * 1.5) direct = direct.slice(-TAMPON);
}
function fermerBloc() {
  if (!bloc) return;
  const recues = bloc.v.filter(x => x !== VIDE);
  attente.push([ajouterBloc, [Math.round(origine + bloc.n * PAS_MS), Buffer.from(Int16Array.from(bloc.v).buffer),
    Math.min(...recues), Math.max(...recues), recues.length]]);
  bloc = null;
}
function ajouterMesure(n, valeur) {
  if (bloc && n - bloc.n >= TAILLE_BLOC) fermerBloc();
  if (!bloc) bloc = { n, v: [] };
  while (bloc.v.length < n - bloc.n) bloc.v.push(VIDE);          // trou de moins d'une seconde
  bloc.v.push(valeur);
}

function lireEcg(n, valeurs, maintenant) {
  const fin = n + valeurs.length;
  const heureFin = origine + fin * PAS_MS;
  if (attendu === null || n < attendu || Math.abs(maintenant - heureFin) > 1000) {
    // Première ligne, carte redémarrée (le numéro repart de zéro) ou longue coupure : on recale l'heure.
    fermerBloc();
    if (attendu !== null) versDirect(new Array(125).fill(null)); // demi-seconde vide dans le tracé
    origine = maintenant - fin * PAS_MS;
  } else {
    if (n > attendu) versDirect(new Array(Math.min(n - attendu, 750)).fill(null));
    // Le quartz de la carte n'est pas parfait : on suit l'horloge de la Pi tout doucement.
    origine += (maintenant - heureFin) * 0.002;
  }
  valeurs.forEach((v, i) => ajouterMesure(n + i, v));
  versDirect(valeurs);
  attendu = fin;
  etat.dernierEcg = maintenant;
}

function traiterLigne(ligne) {
  const maintenant = Date.now();
  let m;
  if ((m = /^E,(\d{1,10}),(\d{1,4}(?:,\d{1,4}){0,9})$/.exec(ligne))) {
    const valeurs = m[2].split(',').map(Number);
    if (valeurs.every(v => v <= 1023)) lireEcg(Number(m[1]), valeurs, maintenant);
  } else if ((m = /^B,(\d{1,3})$/.exec(ligne))) {
    etat.bpm = Number(m[1]); etat.bpmT = maintenant;
    attente.push([ajouterBattement, [maintenant, etat.bpm]]);
  } else if ((m = /^A,([0-3]),([NHB]),(\d{1,3})$/.exec(ligne))) {
    etat.niveau = Number(m[1]);
    attente.push([ajouterAlarme, [maintenant, etat.niveau, m[2], Number(m[3])]]);
  }                                     // le reste (messages de la bibliothèque LoRa) est ignoré
}

// ---------------------------------------------------------------------
// Port USB : trouvé tout seul, rouvert après un débranchement
// ---------------------------------------------------------------------
function trouverPort() {
  if (SOURCE !== 'auto') return fs.existsSync(SOURCE) ? SOURCE : null;
  for (const nom of fs.readdirSync('/dev').filter(f => /^ttyACM\d+$/.test(f)).sort()) {
    // Le simulateur PicoECG-Sim est aussi un ttyACM : on l'écarte par son fabricant (2e8a = Raspberry Pi).
    let fabricant = '';
    try { fabricant = fs.readFileSync(`/sys/class/tty/${nom}/device/../idVendor`, 'utf8').trim(); } catch { /* inconnu */ }
    if (fabricant !== '2e8a') return '/dev/' + nom;
  }
  return null;
}

function ouvrirPort() {
  const port = trouverPort();
  if (!port) return void setTimeout(ouvrirPort, 2000);
  let fd;
  try {
    fd = fs.openSync(port, fs.constants.O_RDWR | fs.constants.O_NOCTTY);
    execFileSync('stty', ['-F', port, '115200', 'raw', '-echo']);   // octets bruts, sans écho vers la carte
  } catch (e) {
    console.error(`[lecteur] ${port} : ${e.message.split('\n')[0]}`);
    if (fd !== undefined) fs.closeSync(fd);
    return void setTimeout(ouvrirPort, 5000);
  }
  console.log(`[lecteur] holter ouvert sur ${port}`);
  etat.port = port;

  // La carte n'envoie l'ECG qu'après avoir reçu « E » ; on le redemande si elle a redémarré.
  const demander = () => { if (Date.now() - etat.dernierEcg > 2000) fs.write(fd, 'E', () => {}); };
  demander();
  const relance = setInterval(demander, 2000);

  let reste = '';
  const flux = fs.createReadStream(null, { fd, encoding: 'latin1', autoClose: false });
  flux.on('data', morceau => {
    const lignes = (reste + morceau).split('\n');
    reste = lignes.pop().slice(-200);
    for (const l of lignes) traiterLigne(l.trim());
  });
  let ferme = false;
  const fermer = () => {
    if (ferme) return;
    ferme = true;
    clearInterval(relance);
    fs.close(fd, () => {});
    console.log('[lecteur] holter débranché');
    etat.port = null;
    setTimeout(ouvrirPort, 2000);
  };
  flux.on('end', fermer);
  flux.on('error', fermer);
}

// ---------------------------------------------------------------------
// API interne : /etat, /direct, /ecg
// ---------------------------------------------------------------------
function lireEtat() {
  const age = Date.now() - etat.dernierEcg;
  const recent = direct.slice(-TAMPON);
  return {
    branche: etat.simulation || !!etat.port,
    recoit: age < 3000,
    simulation: etat.simulation,
    bpm: Date.now() - etat.bpmT < 5000 ? etat.bpm : null,        // 5 s sans battement : plus de BPM (même règle que la carte)
    niveau: etat.niveau,
    pertes_pct: recent.length ? Math.round(1000 * recent.filter(v => v === null).length / recent.length) / 10 : null,
    premier: db.prepare('SELECT MIN(t) AS t FROM ecg').get().t,
    jours: JOURS
  };
}

// Mesures reçues depuis la position connue de la page (sinon les 8 dernières secondes)
function lireDirect(depuis) {
  const debutTampon = position - direct.length;
  const suite = Number.isInteger(depuis) && depuis >= debutTampon && depuis <= position;
  const d = suite ? depuis : Math.max(debutTampon, position - 2000);
  return { position, suite, v: direct.slice(d - debutTampon) };
}

function lirePeriode(debut, fin) {
  enregistrer();                        // les dernières secondes sont encore en mémoire
  const duree = fin - debut;
  const rep = { debut, fin, pas_ms: PAS_MS };
  if (duree <= 60000) {                 // courte période : toutes les mesures
    rep.mode = 'brut';
    rep.blocs = db.prepare('SELECT t, v FROM ecg WHERE t > ? AND t < ? ORDER BY t').all(debut - 1000, fin).map(b => ({
      t: b.t, v: Array.from(new Int16Array(new Uint8Array(b.v).buffer), x => (x === VIDE ? null : x))
    }));
  } else {                              // longue période : minimum et maximum de chaque tranche
    rep.mode = 'enveloppe';
    rep.tranche_ms = Math.max(1000, Math.ceil(duree / 1200));
    rep.tranches = db.prepare(`SELECT CAST((t - $debut) / $pas AS INTEGER) AS i, MIN(mini) AS mini, MAX(maxi) AS maxi
      FROM ecg WHERE t >= $debut AND t < $fin GROUP BY i ORDER BY i`).all({ $debut: debut, $fin: fin, $pas: rep.tranche_ms })
      .map(x => [debut + x.i * rep.tranche_ms, x.mini, x.maxi]);
  }
  const b = db.prepare('SELECT COUNT(*) AS nb, AVG(bpm) AS moy, MIN(bpm) AS mini, MAX(bpm) AS maxi FROM battements WHERE t >= ? AND t < ?').get(debut, fin);
  const e = db.prepare('SELECT SUM(recues) AS recues FROM ecg WHERE t >= ? AND t < ?').get(debut, fin);
  rep.resume = {
    battements: b.nb, bpm_moy: b.nb ? Math.round(b.moy) : null, bpm_min: b.mini, bpm_max: b.maxi,
    enregistre_s: Math.round((e.recues || 0) * PAS_MS / 1000)
  };
  const pasBpm = Math.max(1, duree / 600);
  rep.bpm = db.prepare(`SELECT CAST((t - $debut) / $pas AS INTEGER) AS i, AVG(bpm) AS bpm
    FROM battements WHERE t >= $debut AND t < $fin GROUP BY i ORDER BY i`).all({ $debut: debut, $fin: fin, $pas: pasBpm })
    .map(x => [Math.round(debut + (x.i + 0.5) * pasBpm), Math.round(x.bpm)]);
  rep.alarmes = db.prepare('SELECT t, niveau, sens, bpm FROM alarmes WHERE t >= ? AND t < ? ORDER BY t LIMIT 200').all(debut, fin);
  return rep;
}

const serveur = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://lecteur');
  const nombre = nom => (url.searchParams.has(nom) ? Number(url.searchParams.get(nom)) : NaN);
  let code = 200, corps;
  try {
    if (url.pathname === '/etat') corps = lireEtat();
    else if (url.pathname === '/direct') corps = { ...lireDirect(nombre('depuis')), etat: lireEtat() };
    else if (url.pathname === '/ecg') {
      const debut = nombre('debut'), fin = nombre('fin');
      if (!(debut < fin) || fin - debut > JOUR_MS) { code = 400; corps = { erreur: 'Période invalide (24 h au maximum).' }; }
      else corps = lirePeriode(Math.round(debut), Math.round(fin));
    } else { code = 404; corps = { erreur: 'Adresse inconnue.' }; }
  } catch (e) { console.error('[lecteur]', e); code = 500; corps = { erreur: 'Erreur du lecteur ECG.' }; }
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(corps));
});

// ---------------------------------------------------------------------
purger();
setInterval(purger, 3600 * 1000);
setInterval(enregistrer, 5000);
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { fermerBloc(); enregistrer(); db.close(); process.exit(0); });
serveur.listen(PORT, () => console.log(`[lecteur] prêt sur le port ${PORT}, source : ${SOURCE}, conservation : ${JOURS} jours`));
if (etat.simulation) require('./holter-simule').demarrer(traiterLigne);
else ouvrirPort();
