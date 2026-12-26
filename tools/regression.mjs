// Non-régression complète en une commande : node tools/regression.mjs
// Enchaîne toutes les suites, chacune dans son processus, et affiche un bilan. Code de sortie 1 si l'une échoue.
// Options : --rapide (sans les parcours en navigateur), --sans-audit (sans npm audit, qui demande le réseau).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url))), worker = path.join(racine, 'worker');
const opt = new Set(process.argv.slice(2));
const suites = [
  ['Moteur serveur à jour', 'node', ['tools/build_engine.mjs', '--check'], racine],
  ['Rejeu des assauts de référence', 'node', ['tests/replay.test.mjs'], racine],
  ['Service en ligne', 'node', ['tests/api.test.mjs'], racine],
  ['Événements de saison : dates et définitions', 'node', ['tests/evenement.test.mjs'], racine],
  ['Intelligence économique', 'node', ['tests/ia.test.mjs'], racine],
  ['Jeu : villageois autonomes', 'node', ['tests/autonomie.test.mjs'], racine],
  ['Régulateurs économiques : stockage et entretien', 'node', ['tests/regulateurs.test.mjs'], racine],
  ['Worker : page de diagnostic et certification', 'npm', ['test'], worker],
  ['Worker : répétition de migration', 'npm', ['run', 'test:migration'], worker],
  ['Worker : construction à blanc', 'npx', ['wrangler', 'deploy', '--dry-run'], worker],
];
if (!opt.has('--sans-audit')) suites.push(['Worker : audit des dépendances', 'npm', ['audit'], worker]);
if (!opt.has('--rapide')) suites.push(
  ['Navigateur : scénarios du jeu et duel', 'python3', ['tests/jeu_e2e.py'], racine],
  ['Navigateur : mode connecté, liaison', 'python3', ['tests/connecte_e2e.py'], racine],
  ['Navigateur : mode connecté, jeu', 'python3', ['tests/connecte_jeu_e2e.py'], racine],
  ['Navigateur : événements de saison', 'python3', ['tests/evenement_e2e.py'], racine],
  ['Navigateur : progression hors ligne', 'python3', ['tests/hors_ligne_e2e.py'], racine],
  ['Navigateur : menu de test', 'python3', ['tests/triche_e2e.py'], racine],
  ['Navigateur : mode connecté, comptes WarLike (faux serveur de comptes)', 'python3', ['tests/connecte_compte_e2e.py'], racine]);

const bilan = [];
for (const [nom, cmd, args, cwd] of suites) {
  const t = Date.now();
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, timeout: 15 * 60e3, maxBuffer: 64e6 });
  const ok = r.status === 0, sortie = (r.stdout || '') + (r.stderr || '');
  bilan.push([nom, ok, Math.round((Date.now() - t) / 1000)]);
  console.log((ok ? '✓ ' : '✗ ') + nom + ' (' + bilan[bilan.length - 1][2] + ' s)');
  if (!ok) console.log(sortie.split('\n').filter((l) => !l.startsWith('[agent-proxy]')).slice(-40).join('\n'));
  else { const l = sortie.split('\n').filter((x) => /réussi|identiques|passent|found 0|à jour|Total Upload/.test(x)).slice(-3); for (const x of l) console.log('    ' + x.trim()); }
}
const rates = bilan.filter((b) => !b[1]);
console.log('\nNon-régression : ' + (bilan.length - rates.length) + ' suites réussies sur ' + bilan.length + (rates.length ? ' · en échec : ' + rates.map((b) => b[0]).join(', ') : ''));
process.exit(rates.length ? 1 : 0);
