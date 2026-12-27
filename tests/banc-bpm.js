#!/usr/bin/env node
// Précision du BPM (rapport, « Mesures sur le banc ») : rejoue des enregistrements du PicoECG-Sim dans une copie
// du détecteur du holter, et compare au nombre de pics R trouvés par une autre méthode. Aucun matériel nécessaire :
// ce n'est PAS une mesure du holter réel, c'est la valeur à laquelle comparer son moniteur série.
//   node tests\banc-bpm.js <dossier ecg-signals> [NSR/sig-NSR-100m-0 ...]
//   node tests\banc-bpm.js <dossier ecg-signals> --tous     tous les enregistrements, par rythme (référence automatique, non contrôlée à l'œil)
'use strict';
const fs = require('fs');
const path = require('path');
const DOSSIER = process.argv[2];
if (!DOSSIER) { console.error('Usage : node tests\\banc-bpm.js <picoecg-sim-main\\data\\simulator\\ecg-signals> [enregistrements]'); process.exit(2); }
const noms = process.argv.length > 3 ? process.argv.slice(3) : ['NSR/sig-NSR-100m-0', 'SVTA/sig-SVTA-207m-0', 'IVR/sig-IVR-207m-0', 'AFL/sig-AFL-202m-1'];
const FE = 360;                                             // le simulateur rejoue 3600 valeurs à 360 Hz : une boucle de 10 s

// Référence : un pic R = la pente la plus forte du voisinage (±0,2 s), au moins 12 % des plus fortes du signal
function picsR(s) {
  const N = s.length;
  const ecart = i => (i < 3 || i >= N - 3 ? 0 : s[i + 3] - s[i - 3]);        // le saut entre la fin et le début de la boucle n'est pas un battement
  const pente = s.map((_, i) => { let v = 0; for (let k = -10; k <= 10; k++) v += ecart((i + k + N) % N) ** 2; return v; });
  const seuil = 0.12 * [...pente].sort((x, y) => x - y)[Math.floor(N * 0.985)];
  const pics = [];
  for (let i = 0; i < N; i++) {
    let max = pente[i] > seuil;
    for (let k = -72; k <= 72 && max; k++) { const p = pente[(i + k + N) % N]; if (k && (p > pente[i] || (p === pente[i] && k < 0))) max = false; }
    if (max) pics.push(i);
  }
  return pics;
}

// Détecteur de holter_ecg.ino (acquerir) : mêmes calculs, 250 mesures par seconde, 10 bits, signal de 0 à 3,3 V
function holter(s, duree) {
  const N = s.length, F = Math.fround, rr = [], sortie = [];
  let moyenne, enveloppe, auDessus = false, dernier = 0, iRR = 0;
  for (let t = 4; t <= duree; t += 4) {
    const p = (t / 1000 * FE) % N, i = Math.floor(p);
    const x = Math.round((s[i] + (s[(i + 1) % N] - s[i]) * (p - i)) * 3.3 / 5 * 1023 / 65535);
    if (moyenne === undefined) moyenne = enveloppe = x;
    moyenne = F(moyenne + (x - moyenne) * 0.004);
    enveloppe = x > enveloppe ? x : F(enveloppe - (enveloppe - moyenne) * 0.002);
    const seuil = moyenne + 0.6 * (enveloppe - moyenne);
    if (!auDessus && x > seuil && t - dernier > 250) {
      auDessus = true;
      if (dernier) { rr[iRR] = t - dernier; iRR = (iRR + 1) % 8; sortie.push({ t, bpm: Math.floor(60000 * rr.length / rr.reduce((u, v) => u + v)) }); }
      dernier = t;
    } else if (auDessus && x < seuil) auDessus = false;
  }
  return sortie;
}

const lire = nom => fs.readFileSync(path.join(DOSSIER, nom + '.csv'), 'utf8').trim().split(/\s+/).map(Number);

if (noms[0] === '--tous') {
  const total = { n: 0, juste: 0 };
  for (const classe of fs.readdirSync(DOSSIER).filter(c => fs.statSync(path.join(DOSSIER, c)).isDirectory())) {
    let n = 0, juste = 0;
    for (const f of fs.readdirSync(path.join(DOSSIER, classe)).filter(f => f.endsWith('.csv'))) {
      const s = lire(`${classe}/${f.slice(0, -4)}`);
      const b = holter(s, 60000).filter(x => x.t > 30000).map(x => x.bpm);
      const moy = b.length ? b.reduce((u, v) => u + v, 0) / b.length : 0;
      n++;
      if (Math.abs(moy - picsR(s).length * 60 * FE / s.length) <= 3) juste++;
    }
    console.log(`${classe.padEnd(10)} ${String(juste).padStart(4)} / ${n} à 3 BPM près`);
    total.n += n; total.juste += juste;
  }
  console.log(`Total      ${total.juste} / ${total.n}`);
  process.exit(0);
}

console.log('Enregistrement              attendu   détecteur (moyenne, min-max)   écart');
for (const nom of noms) {
  const s = lire(nom);
  const attendu = picsR(s).length * 60 * FE / s.length;
  const b = holter(s, 100000).filter(x => x.t > 40000).map(x => x.bpm);         // 60 s, une fois le détecteur stabilisé
  const moy = b.reduce((u, v) => u + v, 0) / b.length;
  console.log(`${path.basename(nom).padEnd(26)} ${String(attendu).padStart(6)}   ${moy.toFixed(1).padStart(8)} (${Math.min(...b)}-${Math.max(...b)})`.padEnd(66), (moy - attendu).toFixed(1).padStart(6));
}
