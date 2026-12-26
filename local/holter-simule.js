// Faux holter : fabrique les mêmes lignes que la carte (E, B, A), pour tester sans matériel.
// Utilisé par lecteur.js avec HOLTER_USB=simulation ; la fiche du patient affiche alors « ECG simulé ».
'use strict';

// Un battement = cinq bosses (ondes P, Q, R, S, T) : [position dans le cycle, hauteur, largeur]
const ONDES = [[0.20, 25, 0.025], [0.365, -30, 0.010], [0.40, 330, 0.012], [0.435, -70, 0.012], [0.65, 60, 0.045]];

function demarrer(surLigne) {
  const debut = Date.now();
  let n = 0, phase = 0, bpm = 75;
  setInterval(() => {
    const cible = Math.floor((Date.now() - debut) / 4);          // 250 mesures par seconde
    while (n + 5 <= cible) {
      const valeurs = [];
      let battement = false;
      for (let i = 0; i < 5; i++) {
        const avant = phase;
        phase += bpm / 60 * 0.004;
        if (avant < 0.40 && phase >= 0.40) battement = true;
        if (phase >= 1) { phase -= 1; bpm = Math.round(75 + 8 * Math.sin(n / 5000) + 2 * Math.random()); }
        let v = 400 + 4 * Math.random();
        for (const [p, h, l] of ONDES) v += h * Math.exp(-((phase - p) ** 2) / (2 * l * l));
        valeurs.push(Math.max(0, Math.min(1023, Math.round(v))));
      }
      surLigne(`E,${n},${valeurs.join(',')}`);
      if (battement) surLigne(`B,${bpm}`);
      n += 5;
    }
  }, 20);
}
module.exports = { demarrer };
