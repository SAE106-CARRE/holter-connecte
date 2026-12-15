// Figure 2 : architecture. Le dessin d'origine n'a pas de source : on part du SVG existant
// et on y applique les changements d'avancement (opérations idempotentes).
'use strict';
const fs = require('fs');
const path = require('path');

let svg = fs.readFileSync(path.join(__dirname, '..', '02-architecture.svg'), 'utf8');
const remplacements = [
  ['>Node-RED 4<', '>Node-RED 5 · Docker<'],
  ['>Serveur : PC Windows<', '>Serveur : Docker (PC ou Raspberry Pi)<'],
  ['>HTTP + cookie<', '>HTTPS (Caddy) + cookie<']
];
for (const [avant, apres] of remplacements) svg = svg.split(avant).join(apres);
module.exports = svg;
