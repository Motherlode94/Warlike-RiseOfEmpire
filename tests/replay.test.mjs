// Rejeu des assauts par le serveur : déterminisme et coût. node tests/replay.test.mjs [--write]
//   - rejoue un corpus d'assauts et compare chaque résultat, au chiffre près, à tests/golden-sieges.json ;
//     toute optimisation du moteur doit laisser ce fichier inchangé (--write ne sert qu'après un changement de règles voulu)
//   - mesure à part le temps de calcul (CPU du processus) et le temps écoulé de chaque rejeu
import { makeEngine } from '../server/roe-sim.js';
import { corpusCases } from '../server/corpus.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const file = join(dirname(fileURLToPath(import.meta.url)), 'golden-sieges.json');
const t0 = process.cpuUsage(), w0 = performance.now();
const R = await makeEngine();
const boot = { cpu: process.cpuUsage(t0), wall: performance.now() - w0 };
const cases = corpusCases(R);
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
