// Petite bibliothèque de dessin SVG pour les diagrammes du projet (aucune dépendance).
// Même palette que les diagrammes 01 à 08 et que les pages web.
'use strict';

const C = {
  texte: '#18212b', doux: '#6b7280', gris: '#4b5563', ligne: '#374151', bord: '#d8dee6',
  rouge: '#c62839', rougeFond: '#fde8ea', rougeTexte: '#4a0d14',
  bleu: '#2563eb', bleuFond: '#e8f0fe', bleuTexte: '#0b2a66',
  vert: '#2f8a55', vertFond: '#e3f4ea', vertTexte: '#123d25',
  ambre: '#d98a00', ambreFond: '#fff4dc', ambreTexte: '#4a3000',
  violet: '#7c3aed', violetFond: '#f1eafe', violetTexte: '#2e1065',
  sarcelle: '#0f766e', sarcelleFond: '#e0f2f1', sarcelleTexte: '#073b36',
  ardoise: '#5b7db1', ardoiseFond: '#eef2f8', ardoiseTexte: '#1e2b45',
  grisFond: '#f3f4f6', zone: '#f8fafc'
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f = (n) => (Math.round(n * 10) / 10).toString();

function marqueurs() {
  const couleurs = [C.gris, C.bleu, C.rouge, C.vert, C.ambre, C.violet, C.sarcelle, C.ligne];
  return couleurs.map(c => {
    const id = 'f' + c.slice(1);
    return `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`;
  }).join('');
}

class Dessin {
  constructor(l, h) { this.l = l; this.h = h; this.parts = []; }
  add(s) { this.parts.push(s); return this; }
  rect(x, y, l, h, { fond = '#fff', bord = C.bord, r = 10, ep = 1.6, tirets = false, opacite } = {}) {
    return this.add(`<rect x="${f(x)}" y="${f(y)}" width="${f(l)}" height="${f(h)}" rx="${r}" fill="${fond}" stroke="${bord}" stroke-width="${ep}"${tirets ? ' stroke-dasharray="6 5"' : ''}${opacite !== undefined ? ` fill-opacity="${opacite}"` : ''}/>`);
  }
  texte(x, y, t, { taille = 13, gras = 400, ancre = 'start', couleur = C.texte, italique = false, mono = false } = {}) {
    return this.add(`<text x="${f(x)}" y="${f(y)}" font-size="${taille}" font-weight="${gras}" text-anchor="${ancre}" fill="${couleur}"${italique ? ' font-style="italic"' : ''}${mono ? ` font-family="'JetBrains Mono','Cascadia Mono',Consolas,monospace"` : ''}>${esc(t)}</text>`);
  }
  lignes(x, y, tab, opts = {}) {                       // plusieurs lignes de texte centrées sur x
    const pas = (opts.taille || 13) * 1.35;
    tab.forEach((t, i) => this.texte(x, y + i * pas, t, { ancre: 'middle', ...opts, ...(i === 0 && opts.premierGras ? { gras: 700, taille: (opts.taille || 13) + 1 } : {}) }));
    return this;
  }
  chemin(d, { couleur = C.gris, ep = 1.8, tirets = false, fleche = true, debut = false } = {}) {
    const m = 'f' + couleur.slice(1);
    return this.add(`<path d="${d}" fill="none" stroke="${couleur}" stroke-width="${ep}"${tirets ? ' stroke-dasharray="6 5"' : ''}${fleche ? ` marker-end="url(#${m})"` : ''}${debut ? ` marker-start="url(#${m})"` : ''}/>`);
  }
  etiquette(x, y, t, { couleur = C.ligne, taille = 12.5, fond = '#fff', ancre = 'middle', gras = 500 } = {}) {
    const l = t.length * taille * 0.56 + 12;
    const x0 = ancre === 'middle' ? x - l / 2 : ancre === 'end' ? x - l : x;
    this.add(`<rect x="${f(x0)}" y="${f(y - taille - 1)}" width="${f(l)}" height="${f(taille + 9)}" rx="4" fill="${fond}"/>`);
    return this.texte(ancre === 'middle' ? x : ancre === 'end' ? x - 6 : x + 6, y + 1, t, { taille, couleur, ancre, gras });
  }
  pastille(x, y, t, { fond = C.gris, couleur = '#fff', taille = 11, l } = {}) {   // x,y = coin haut gauche
    const larg = l || t.length * taille * 0.66 + 12;
    this.add(`<rect x="${f(x)}" y="${f(y)}" width="${f(larg)}" height="${taille + 9}" rx="5" fill="${fond}"/>`);
    this.texte(x + larg / 2, y + taille + 3, t, { taille, gras: 700, ancre: 'middle', couleur });
    return larg;
  }
  svg() {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.l}" height="${this.h}" viewBox="0 0 ${this.l} ${this.h}" font-family="Inter, 'Segoe UI', 'DejaVu Sans', sans-serif"><defs>${marqueurs()}</defs><rect width="100%" height="100%" fill="#ffffff"/>${this.parts.join('')}</svg>\n`;
  }
}

module.exports = { C, Dessin, esc };
