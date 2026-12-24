// Non-régression de la page /diag, sur le JavaScript réellement servi par le Worker (pas sur les fichiers sources) :
//   1. le script de la page et /diag/certif.js doivent être syntaxiquement valides ;
//   2. chaque bouton doit agir : le script servi est exécuté avec un faux document, et chaque bouton est cliqué.
//   npm run test:diag     (dans worker/ ; lancé aussi par npm test)
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const PORT = 8797, TOKEN = 'jeton-local-' + Math.random().toString(36).slice(2).padEnd(24, 'x');
const base = 'http://127.0.0.1:' + PORT;
const dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--var', 'DIAG_TOKEN:' + TOKEN, '--log-level', 'error'], { detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
const exige = (c, m) => { if (!c) throw new Error(m); };
const dir = mkdtempSync(join(tmpdir(), 'roe-diag-'));

async function main() {
  for (let i = 0; ; i++) { let ok = false; try { ok = (await fetch(base + '/')).ok; } catch (e) { ok = false; } if (ok) break; exige(i < 120, 'le Worker local ne démarre pas'); await new Promise((r) => setTimeout(r, 500)); }
  const html = await (await fetch(base + '/diag')).text(), certif = await (await fetch(base + '/diag/certif.js')).text();
  const scripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  exige(scripts.length === 1, 'la page devrait contenir un seul script, trouvé ' + scripts.length);
  // 1. syntaxe du JavaScript servi
  writeFileSync(join(dir, 'page.mjs'), scripts[0]); writeFileSync(join(dir, 'certif.mjs'), certif);
  for (const f of ['page.mjs', 'certif.mjs']) {
    try { execFileSync(process.execPath, ['--check', join(dir, f)], { stdio: 'pipe' }); }
    catch (e) { throw new Error('JavaScript servi invalide (' + (f === 'page.mjs' ? 'script de /diag' : '/diag/certif.js') + ') :\n' + String(e.stderr).split('\n').slice(0, 6).join('\n')); }
  }
  // 2. exécution du script servi avec un faux document, puis un clic sur chaque bouton
  const ids = [...html.matchAll(/id="([a-z]+)"/g)].map((m) => m[1]);
  const prelude = `
    const els = {}; for (const id of ${JSON.stringify(ids)}) els[id] = { id, value: '', textContent: '', disabled: false, onclick: null, dataset: {} };
    els.probe.dataset.paliers = '2,4'; // la sonde réelle monte bien plus haut ; ici on vérifie seulement que le bouton fonctionne
    els.copy.disabled = true; els.again.disabled = true;
    globalThis.__els = els; globalThis.__erreurs = [];
    globalThis.document = { getElementById: (i) => { if (!els[i]) throw new Error('élément absent de la page : #' + i); return els[i]; }, createRange: () => ({ selectNodeContents() {} }) };
    globalThis.getSelection = () => ({ removeAllRanges() {}, addRange() {} });
    globalThis.confirm = () => true;
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (t) => { globalThis.__copie = t; } } }, configurable: true });
    const vraiFetch = globalThis.fetch; globalThis.fetch = (u, o) => vraiFetch(typeof u === 'string' && u.startsWith('/') ? ${JSON.stringify(base)} + u : u, o);
  `;
  const corps = scripts[0].replace("import('/diag/certif.js')", 'import(' + JSON.stringify(pathToFileURL(join(dir, 'certif.mjs')).href) + ')');
  exige(corps !== scripts[0], 'la page ne charge plus /diag/certif.js');
  writeFileSync(join(dir, 'run.mjs'), prelude + corps);
  await import(pathToFileURL(join(dir, 'run.mjs')).href);
  const els = globalThis.__els, out = els.out;
  for (const b of ['run', 'again', 'copy', 'ping', 'mark', 'check', 'probe', 'wipe']) exige(typeof els[b].onclick === 'function', 'le bouton #' + b + ' n\'a pas d\'action');
  // sans jeton : chaque bouton doit répondre par un refus lisible, pas rester muet
  for (const b of ['ping', 'mark', 'check']) { out.textContent = ''; await els[b].onclick(); exige(/Refus 401/.test(out.textContent), 'sans jeton, #' + b + ' devrait afficher un refus : « ' + out.textContent + ' »'); }
  els.tok.value = TOKEN;
  out.textContent = ''; await els.ping.onclick(); exige(/Objet [0-9a-f]{16,}/.test(out.textContent) && /royaumes d'essai/.test(out.textContent), 'État du stockage : « ' + out.textContent + ' »');
  out.textContent = ''; await els.mark.onclick(); exige(/Marqueur posé : [0-9a-f-]{36}/.test(out.textContent), 'Poser un marqueur : « ' + out.textContent + ' »');
  const jeton = out.textContent.match(/[0-9a-f-]{36}/)[0];
  out.textContent = ''; await els.check.onclick(); exige(out.textContent.includes(jeton) && /Même stockage : oui/.test(out.textContent), 'Vérifier le marqueur : « ' + out.textContent + ' »');
  await els.run.onclick();
  exige(/Contrôles : \d+ réussis, 0 échoués/.test(out.textContent) && els.copy.disabled === false && els.again.disabled === true && els.run.disabled === false, 'Lancer la certification : « ' + out.textContent.slice(0, 300) + ' »');
  const n = Number(out.textContent.match(/Contrôles : (\d+) réussis/)[1]);
  exige(n >= 147, 'la certification devrait garder au moins 147 contrôles, trouvé ' + n);
  exige(els.probe.dataset.paliers === '2,4' && /data-paliers="5,10,20"/.test(html), 'la page ne doit proposer que des charges prudentes');
  out.textContent = ''; await els.probe.onclick(); exige(/2 rejeux : /.test(out.textContent) && /4 rejeux : /.test(out.textContent) && /ms de réponse/.test(out.textContent) && /objet joignable/.test(out.textContent), 'Mesure de calcul prudente : « ' + out.textContent + ' »');
  await els.copy.onclick(); exige(globalThis.__copie === out.textContent && !globalThis.__copie.includes(TOKEN), 'Copier le rapport : texte absent ou contenant le jeton');
  const avant = out.textContent; await els.wipe.onclick(); exige(/effacés/.test(out.textContent) && out.textContent !== avant, 'Vider : « ' + out.textContent + ' »');
  out.textContent = ''; await els.check.onclick(); exige(out.textContent.includes(jeton), 'la purge a effacé le marqueur');
  out.textContent = ''; await els.ping.onclick(); exige(/\b0 royaumes d'essai/.test(out.textContent), 'après la purge demandée : « ' + out.textContent + ' »');
  console.log('page /diag : JavaScript servi valide, huit boutons actifs, ' + n + ' contrôles, marqueur conservé par la purge');
}
let code = 1;
try { await main(); code = 0; } catch (e) { console.error(String((e && e.stack) || e)); }
rmSync(dir, { recursive: true, force: true });
try { process.kill(-dev.pid, 'SIGTERM'); } catch (e) { dev.kill('SIGTERM'); }
setTimeout(() => process.exit(code), 800);
