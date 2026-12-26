// Diagramme de séquence d'une mesure : dessiné à la main, le SVG est sa propre source.
// Ce module le relit pour que generer.js en produise le PNG et le PDF du rapport.
const fs = require('fs');
const path = require('path');
module.exports = fs.readFileSync(path.join(__dirname, '..', '03-sequence-mesure-alerte.svg'), 'utf8');
