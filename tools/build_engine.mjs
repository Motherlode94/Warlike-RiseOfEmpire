// Fabrique server/roe-sim.js : le moteur du jeu (js/game.js) emballé pour tourner sans écran dans le service en ligne.
// Le serveur rejoue ainsi les assauts avec exactement le même code que le navigateur.
//   node tools/build_engine.mjs          écrit le fichier
//   node tools/build_engine.mjs --check  échoue si le fichier n'est plus à jour avec js/game.js
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const game = readFileSync(join(root, 'js/game.js'), 'utf8');
const head = [
  '// FICHIER GÉNÉRÉ par tools/build_engine.mjs à partir de js/game.js : ne pas modifier à la main.',
  '/* eslint-disable */',
  'export async function makeEngine() {',
  '  // Faux écran : tout appel au navigateur est absorbé sans effet. Le moteur ne lit jamais ces valeurs pour simuler.',
  '  const dom = new Proxy(function () {}, {',
  "    get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'hidden' || k === 'open' ? false : dom),",
  '    set: () => true, apply: () => dom, construct: () => dom, has: () => true,',
  '  });',
  "  const window = { MANIFEST: { sprites: {}, faction: '#c8452f' }, HEADLESS: true, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, addEventListener() {} };",
  "  const document = dom, location = { search: '?test' }, localStorage = undefined, navigator = {}, performance = { now: () => 0 };",
  '  const innerWidth = 800, innerHeight = 600;',
  '  const requestAnimationFrame = () => 0, setTimeout = () => 0, clearTimeout = () => {};',
  "  const Image = dom, URL = dom, Blob = dom, fetch = async () => { throw new Error('hors ligne'); };",
  '',
].join('\n');
const out = head + game + '\n  await window.__roeReady;\n  return window.__roe;\n}\n';
const file = join(root, 'server/roe-sim.js');
if (process.argv.includes('--check')) {
  let cur = ''; try { cur = readFileSync(file, 'utf8'); } catch (e) { /* absent */ }
  if (cur !== out) { console.error('server/roe-sim.js est en retard sur js/game.js : lancer node tools/build_engine.mjs'); process.exit(1); }
  console.log('moteur serveur à jour');
} else { writeFileSync(file, out); console.log('server/roe-sim.js écrit (' + Math.round(out.length / 1024) + ' Ko)'); }
