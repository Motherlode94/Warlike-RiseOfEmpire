// Lance le Worker dans le moteur d'exécution de Cloudflare en local (wrangler dev), puis joue la certification complète.
//   npm test            (dans worker/)
import { spawn } from 'node:child_process';
import { certifier, texte } from '../src/certif.js';

const PORT = 8799, TOKEN = 'jeton-local-' + Math.random().toString(36).slice(2).padEnd(24, 'x'); // jeton jetable, jamais écrit sur disque
const dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--var', 'DIAG_TOKEN:' + TOKEN, '--log-level', 'error'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
let logs = ''; dev.stdout.on('data', (d) => { logs += d; }); dev.stderr.on('data', (d) => { logs += d; });
const base = 'http://127.0.0.1:' + PORT;
const call = async (op, body, tok) => {
  const t0 = performance.now();
  const r = await fetch(base + '/diag/' + op, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (tok === undefined ? TOKEN : tok) }, body: JSON.stringify(body || {}) });
  return { status: r.status, ms: performance.now() - t0, ...(await r.json().catch(() => ({}))) };
};
let code = 1;
try {
  for (let i = 0; ; i++) { try { if ((await fetch(base + '/')).ok) break; } catch (e) { /* pas encore prêt */ } if (i > 120) throw new Error('le Worker local ne démarre pas\n' + logs); await new Promise((r) => setTimeout(r, 500)); }
  const page = await fetch(base + '/diag'), script = await fetch(base + '/diag/certif.js');
  if (!page.ok || !(await page.text()).includes('Jeton de diagnostic') || !script.ok) throw new Error('page de diagnostic absente');
  if ((await fetch(base + '/diag/ping')).status !== 404) throw new Error('une opération répond sans POST');
  const rep = await certifier(call, () => {});
  console.log(texte(rep));
  code = rep.reussis === rep.total ? 0 : 1;
} catch (e) { console.error(String(e && e.stack || e)); }
dev.kill('SIGTERM'); setTimeout(() => process.exit(code), 500);
