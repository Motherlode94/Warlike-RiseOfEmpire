// Lance le Worker dans le moteur d'exécution de Cloudflare en local (wrangler dev), puis joue la certification complète
// et vérifie la certification elle-même : rien de supprimé, relance ciblée, scénarios isolés.
//   npm test            (dans worker/)
import { spawn } from 'node:child_process';
import { certifier, texte } from '../src/certif.js';

const CODE = 'code-testeur-local-' + Math.random().toString(36).slice(2, 10);
const PORT = 8799, TOKEN = 'jeton-local-' + Math.random().toString(36).slice(2).padEnd(24, 'x'); // jeton jetable, jamais écrit sur disque
const dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--var', 'DIAG_TOKEN:' + TOKEN, '--var', 'CODE_TESTEUR:' + CODE, '--log-level', 'error'], { detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
let logs = ''; dev.stdout.on('data', (d) => { logs += d; }); dev.stderr.on('data', (d) => { logs += d; });
const base = 'http://127.0.0.1:' + PORT;
const call = async (op, body, tok) => {
  const t0 = performance.now();
  const jeu = op[0] === '/', h = { 'content-type': 'application/json' }; // « /jeu/… » : route de joueur, sans le jeton de diagnostic sauf demande expresse (« @diag »)
  if (!jeu) h.authorization = 'Bearer ' + (tok === undefined ? TOKEN : tok); else if (tok !== undefined) h.authorization = 'Bearer ' + (tok === '@diag' ? TOKEN : tok);
  const r = await fetch(base + (jeu ? op : '/diag/' + op), { method: 'POST', headers: h, body: JSON.stringify(body || {}) });
  return { status: r.status, ms: performance.now() - t0, ...(await r.json().catch(() => ({}))) };
};
try { await fetch(base + '/'); console.error('le port ' + PORT + ' répond déjà : un Worker local d\'un passage précédent tourne encore, arrêtez-le'); process.kill(-dev.pid, 'SIGTERM'); process.exit(1); } catch (e) { /* port libre : attendu */ }
const pret = async () => {
  for (let i = 0; i < 120; i++) { let ok = false; try { ok = (await fetch(base + '/')).ok; } catch (e) { ok = false; } if (ok) return; await new Promise((r) => setTimeout(r, 500)); }
  throw new Error('le Worker local ne démarre pas\n' + logs);
};
const exige = (c, m) => { if (!c) throw new Error(m); };

async function main() {
  await pret();
  const page = await fetch(base + '/diag'), script = await fetch(base + '/diag/certif.js');
  exige(page.ok && (await page.text()).includes('Jeton de diagnostic') && script.ok, 'page de diagnostic absente');
  exige((await fetch(base + '/diag/ping')).status === 404, 'une opération répond sans POST');
  // marqueur de persistance : posé puis relu. En local il n'y a pas de redéploiement : la preuve attendue est « non concluante ».
  const pose = await call('marque/poser', {}), lu = await call('marque/lire', {});
  exige(pose.marqueur && lu.marqueur.jeton === pose.marqueur.jeton && lu.meme_stockage === true && lu.redeploye === false, 'marqueur de persistance incohérent : ' + JSON.stringify(lu));
  // partage entre origines : seul le site du jeu (et un poste local) peut appeler les routes des joueurs
  const pre = async (origine) => (await fetch(base + '/jeu/etat', { method: 'OPTIONS', headers: { origin: origine, 'access-control-request-method': 'POST' } })).headers.get('access-control-allow-origin');
  exige((await pre('https://warlike-riseofempire.pages.dev')) === 'https://warlike-riseofempire.pages.dev' && (await pre('http://localhost:8765')) === 'http://localhost:8765' && (await pre('https://exemple-malveillant.dev')) === null && (await pre('https://warlike-riseofempire.pages.dev.evil.com')) === null, 'règles de partage entre origines incorrectes');
  // inscription par code de testeur : le bon code ouvre, les autres non, et le code n'est jamais renvoyé
  const ok = await fetch(base + '/jeu/inscrire', { method: 'POST', body: JSON.stringify({ code: CODE, nom: 'Par code' }) }), okj = await ok.json();
  exige(ok.status === 200 && /^test-j-/.test(okj.id) && !JSON.stringify(okj).includes(CODE) && (await fetch(base + '/jeu/inscrire', { method: 'POST', body: JSON.stringify({ code: CODE + 'x', nom: 'Par code' }) })).status === 401, 'inscription par code de testeur incorrecte');
  const avant = await call('ping', {});
  const rep = await certifier(call, () => {});
  console.log(texte(rep));
  const apres = await call('ping', {});
  exige(apres.stockage_ne_le === avant.stockage_ne_le && apres.objet === avant.objet && apres.royaumes > avant.royaumes && apres.livre > avant.livre, 'la certification a supprimé ou recréé des données');
  exige((await call('marque/lire', {})).marqueur.jeton === pose.marqueur.jeton, 'la certification a effacé le marqueur');
  // relance ciblée : seuls les scénarios demandés tournent
  const part = await certifier(call, () => {}, { seulement: ['acces', 'sync'] });
  exige(part.bilan['non exécuté'] === part.scenarios.length - 2 && part.bilan['réussi'] === 2, 'relance ciblée incorrecte : ' + JSON.stringify(part.bilan));
  // un scénario qui échoue n'arrête pas les autres : réseau coupé pour le seul royaume du scénario « economie »
  const casse = (op, body, tok) => (/e-1$/.test(String((body && body.id) || '')) ? Promise.resolve({ status: 0, ms: 0, error: 'réseau coupé' }) : call(op, body, tok));
  const dur = await certifier(casse, () => {}, { seulement: ['acces', 'economie', 'determinisme'] });
  const eco = dur.scenarios.find((s) => s.id === 'economie');
  exige(eco.etat === 'échoué' && /réponse inattendue du Worker/.test(eco.exception || '') && !/undefined/.test(eco.exception) && dur.scenarios.find((s) => s.id === 'determinisme').etat === 'réussi' && dur.a_relancer.join() === 'economie',
    'isolation des scénarios incorrecte : ' + JSON.stringify([eco.etat, eco.exception, dur.a_relancer]));
  console.log('\nRelance ciblée et isolation des scénarios : correctes.\nRéseau coupé, rendu ainsi dans le rapport : ' + eco.exception);
  const pers = rep.scenarios.find((s) => s.id === 'persistance');
  exige(rep.bilan['échoué'] === 0 && pers.etat !== 'échoué' && rep.bilan['non exécuté'] === 0, 'certification incomplète : ' + JSON.stringify(rep.bilan));
}
let code = 1;
try { await main(); code = 0; } catch (e) { console.error(String((e && e.stack) || e)); }
try { process.kill(-dev.pid, 'SIGTERM'); } catch (e) { dev.kill('SIGTERM'); } // tout le groupe : un Worker local oublié répondrait au passage suivant avec un autre jeton
setTimeout(() => process.exit(code), 800);
