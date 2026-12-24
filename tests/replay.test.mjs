// Rejeu des assauts par le serveur : déterminisme et coût. node tests/replay.test.mjs [--write]
//   - rejoue un corpus d'assauts et compare chaque résultat, au chiffre près, à tests/golden-sieges.json ;
//     toute optimisation du moteur doit laisser ce fichier inchangé (--write ne sert qu'après un changement de règles voulu)
//   - mesure à part le temps de calcul (CPU du processus) et le temps écoulé de chaque rejeu
import { makeEngine } from '../server/roe-sim.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const file = join(dirname(fileURLToPath(import.meta.url)), 'golden-sieges.json');
const t0 = process.cpuUsage(), w0 = performance.now();
const R = await makeEngine();
const boot = { cpu: process.cpuUsage(t0), wall: performance.now() - w0 };
const all = Array.from({ length: 80 }, (_, i) => i + 1);
const cases = [];
for (let lvl = 1; lvl <= 4; lvl++) for (let k = 0; k < 6; k++) {
  const n = 6 + lvl * 5 + k, army = { lancier: n, archer: lvl > 1 ? 3 + k : 0, catapulte: lvl > 2 ? k % 4 : 0 };
  const log = k === 0 ? [] : k === 1 ? [{ t: 0, k: 'end' }] : [{ t: k * 7, k: 'a', u: all, b: 2 }];
  if (k >= 3) log.push({ t: 200 + k * 30, k: 'm', u: all.slice(0, 5 + k), x: 12 + k, y: 16 }, { t: 400, k: 's', u: [3, 4] }, { t: 520, k: 'a', u: all, b: 2 + (k % 3) });
  if (k === 5) log.push({ t: 900, k: 'a', u: all, f: 3 }, { t: 1500, k: 'end' });
  cases.push({ snap: R.botSnap(lvl), loot: { food: 900, wood: 600, stone: 300, gold: 150 }, army, hero: k % 2 === 1 && lvl > 1, tech: k % 3 === 0 ? ['lames', 'cuir'] : [], age: Math.max(2, lvl), heroLvl: 1 + k, seed: 1000 + lvl * 97 + k * 13, log });
}
const out = [], cost = [];
for (const c of cases) {
  const c0 = process.cpuUsage(), s0 = performance.now();
  const r = R.replaySiege(c);
  const cpu = process.cpuUsage(c0);
  cost.push({ cpu: (cpu.user + cpu.system) / 1000, wall: performance.now() - s0, ticks: r.ticks });
  out.push(r);
}
if (process.argv.includes('--write')) { writeFileSync(file, JSON.stringify(out, null, 0).replace(/\},\{"stars"/g, '},\n{"stars"') + '\n'); console.log('corpus écrit : ' + out.length + ' assauts'); }
else {
  const gold = JSON.parse(readFileSync(file, 'utf8'));
  let bad = 0;
  out.forEach((r, i) => { if (JSON.stringify(r) !== JSON.stringify(gold[i])) { bad++; console.error('assaut ' + i + ' : ' + JSON.stringify(r) + '\n   attendu : ' + JSON.stringify(gold[i])); } });
  if (bad || gold.length !== out.length) { console.error(bad + ' rejeu(x) différent(s) du corpus'); process.exit(1); }
}
const ms = (a) => a.toFixed(1).padStart(7) + ' ms';
const sorted = cost.map((c) => c.cpu).sort((a, b) => a - b), sum = (k) => cost.reduce((n, c) => n + c[k], 0);
console.log('rejeu : ' + out.length + ' assauts identiques au corpus');
console.log('démarrage du moteur   calcul ' + ms((boot.cpu.user + boot.cpu.system) / 1000) + '   écoulé ' + ms(boot.wall));
console.log('rejeu, médiane        calcul ' + ms(sorted[sorted.length >> 1]));
console.log('rejeu, le plus lourd  calcul ' + ms(sorted[sorted.length - 1]) + '   (' + cost.find((c) => c.cpu === sorted[sorted.length - 1]).ticks + ' tours)');
console.log('rejeu, moyenne        calcul ' + ms(sum('cpu') / cost.length) + '   écoulé ' + ms(sum('wall') / cost.length) + '   par tour ' + (sum('cpu') / sum('ticks') * 1000).toFixed(1) + ' µs');
