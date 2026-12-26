// Refait les 9 captures de la vue 3D :  node docs/schema-3d/capturer.js   (Chrome ou Edge, Node 22+, Internet)
// Le navigateur est piloté sans fenêtre, par son protocole de débogage (aucune dépendance).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(p => p && fs.existsSync(p));
if (!chrome) { console.error('Chrome ou Edge introuvable (variable CHROME).'); process.exit(1); }
const attendre = ms => new Promise(r => setTimeout(r, ms));
const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-3d-'));
const page = 'file:///' + path.join(__dirname, 'index.html').replace(/\\/g, '/');
const proc = spawn(chrome, ['--headless=new', '--no-first-run', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--remote-debugging-port=0', `--user-data-dir=${profil}`, 'about:blank'], { stdio: 'ignore' });
(async () => {
  let port;
  for (let i = 0; i < 60 && !port; i++) { await attendre(250); try { port = fs.readFileSync(path.join(profil, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* pas encore prêt */ } }
  const cible = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(c => c.type === 'page');
  const ws = new WebSocket(cible.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let id = 0; const attente = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (attente.has(m.id)) { attente.get(m.id)(m.result || m.error); attente.delete(m.id); } };
  const cdp = (method, params = {}) => new Promise(r => { attente.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async expression => (await cdp('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 2, mobile: false });
  await cdp('Page.navigate', { url: page });
  for (let i = 0; i < 80 && !(await js('!!document.querySelector("#vue canvas")')); i++) await attendre(250);
  if (!(await js('!!document.querySelector("#vue canvas")'))) throw new Error('la maquette ne s\'est pas chargée');
  for (let n = 0; n <= 8; n++) {
    await js(`document.querySelector('#etapes [data-etape="${n}"]').click()`);
    await attendre(n === 0 ? 2500 : 4000);                 // fin du mouvement de caméra
    const c = await js('(() => { const r = document.querySelector("section[aria-label=\'Maquette 3D animée\']").getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; })()');
    const img = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...c, scale: 1 } });
    fs.writeFileSync(path.join(__dirname, 'captures', `3d-etape-${n}.png`), Buffer.from(img.data, 'base64'));
    console.log(`étape ${n} : ${Math.round(c.width * 2)}×${Math.round(c.height * 2)}`);
  }
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => { proc.kill(); await attendre(800); try { fs.rmSync(profil, { recursive: true, force: true, maxRetries: 5 }); } catch { /* fichier encore ouvert */ } process.exit(); });
