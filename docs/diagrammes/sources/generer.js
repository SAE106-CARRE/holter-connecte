#!/usr/bin/env node
// Génère les diagrammes : SVG (docs/diagrammes), PNG en double résolution (docs/diagrammes)
// et PDF vectoriel pour le rapport (rapport/images), avec Chrome ou Edge sans interface.
// Usage : node docs/diagrammes/sources/generer.js [07-donnees 09-deploiement ...]
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const ICI = __dirname;
const DIAG = path.join(ICI, '..');
const IMAGES = path.join(ICI, '..', '..', '..', 'rapport', 'images');
const NAVIGATEURS = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome'
].filter(Boolean);
const chrome = NAVIGATEURS.find(p => fs.existsSync(p));
if (!chrome) { console.error('Chrome ou Edge introuvable (variable CHROME).'); process.exit(1); }

const demandes = process.argv.slice(2);
const sources = fs.readdirSync(ICI).filter(n => /^\d\d-.*\.js$/.test(n))
  .map(n => n.replace(/\.js$/, ''))
  .filter(n => !demandes.length || demandes.some(d => n.startsWith(d)));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diagrammes-'));
for (const nom of sources) {
  const svg = require(path.join(ICI, nom + '.js'));
  const [, l, h] = /width="(\d+)" height="(\d+)"/.exec(svg).map(Number);
  fs.writeFileSync(path.join(DIAG, nom + '.svg'), svg);
  const html = path.join(tmp, nom + '.html');
  fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>@page{size:${l}px ${h}px;margin:0}html,body{margin:0;padding:0}svg{display:block}</style>${svg}`);
  const url = 'file:///' + html.replace(/\\/g, '/');
  const commun = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${path.join(tmp, 'profil')}`];
  execFileSync(chrome, [...commun, '--force-device-scale-factor=2', `--window-size=${l},${h}`, `--screenshot=${path.join(DIAG, nom + '.png')}`, url], { stdio: 'ignore' });
  execFileSync(chrome, [...commun, '--no-pdf-header-footer', `--print-to-pdf=${path.join(IMAGES, nom + '.pdf')}`, url], { stdio: 'ignore' });
  console.log(`${nom} : SVG, PNG (${l * 2}×${h * 2}) et PDF`);
}
fs.rmSync(tmp, { recursive: true, force: true });
