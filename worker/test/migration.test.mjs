// Répétition de la migration KV -> SQLite, en local seulement : trois fiches factices dans un KV local, puis
// simulation, exécution (autorisée ici par la variable MIGRATION), vérification, sauvegarde et retour arrière.
//   npm run test:migration     (dans worker/)
import { spawn, execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const PORT = 8798, TOKEN = 'jeton-local-' + Math.random().toString(36).slice(2).padEnd(24, 'x');
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
const put = (k, v) => execFileSync('npx', ['wrangler', 'kv', 'key', 'put', '--local', '--binding', 'KV', k, v], { env, stdio: 'ignore' });
const fiche = (id, nom) => JSON.stringify({ id, token: 'jeton-factice-' + id + '-0123456789', name: nom, age: 2, snap: { b: [['donjon', 10, 10]], res: { food: 1, wood: 2, stone: 3, gold: 4 } }, inbox: [], trophies: 20 });
put('p:essaiaaaa0001', fiche('essaiaaaa0001', 'Factice A')); put('p:essaibbbb0002', fiche('essaibbbb0002', 'Factice B')); put('p:essaicccc0003', '{"id":"autre","token":'); put('index', '[{"id":"essaiaaaa0001"},{"id":"essaibbbb0002"}]');
const dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--var', 'DIAG_TOKEN:' + TOKEN, '--var', 'MIGRATION:autorisee', '--log-level', 'error'], { detached: true, stdio: 'ignore', env });
const base = 'http://127.0.0.1:' + PORT;
const call = async (op) => { const r = await fetch(base + '/diag/migration/' + op, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + TOKEN }, body: '{}' }); return { status: r.status, ...(await r.json()) }; };
let code = 1;
try {
  for (let i = 0; ; i++) { try { if ((await fetch(base + '/')).ok) break; } catch (e) { /* pas prêt */ } if (i > 120) throw new Error('le Worker local ne démarre pas'); await new Promise((r) => setTimeout(r, 500)); }
  await call('annuler');
  let r = await call('simuler');
  assert.deepEqual([r.fiches, r.valides, r.rejets.length, r.rejets[0].cle, r.index, r.ecritures, r.deja_migres], [3, 2, 1, 'p:essaicccc0003', 2, 0, 0], 'simulation : 3 fiches, 2 valides, 1 rejetée, rien d\'écrit');
  r = await call('verifier'); assert.equal(r.complet, false, 'avant migration, la vérification ne passe pas');
  r = await call('sauvegarde'); assert.equal(r.fiches.length, 3, 'la sauvegarde contient toutes les fiches, même la rejetée');
  r = await call('executer'); assert.deepEqual([r.status, r.ecrits], [200, 2]);
  r = await call('executer'); assert.equal(r.ecrits, 2, 'rejouer la migration ne duplique rien');
  r = await call('verifier'); assert.deepEqual([r.identiques, r.deja_migres, r.complet], [2, 2, true], 'chaque fiche valide se retrouve à l\'identique');
  r = await call('annuler'); assert.equal(r.retires, 2);
  r = await call('simuler'); assert.deepEqual([r.fiches, r.deja_migres], [3, 0], 'retour arrière : SQLite vidé de la migration, KV intact');
  console.log('migration (répétition locale) : simulation, exécution, vérification, sauvegarde et retour arrière passent');
  code = 0;
} catch (e) { console.error(String(e && e.stack || e)); }
try { process.kill(-dev.pid, 'SIGTERM'); } catch (e) { dev.kill('SIGTERM'); } // tout le groupe : un Worker local oublié répondrait au passage suivant avec un autre jeton
setTimeout(() => process.exit(code), 800);
