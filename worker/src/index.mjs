// Warlike – Rise of Empire · Worker expérimental. Tout passe par /diag, derrière le jeton DIAG_TOKEN (secret saisi dans Cloudflare).
//   GET  /            état public minimal
//   GET  /diag        page de diagnostic (sans secret : le jeton se tape dans la page et reste en mémoire)
//   POST /diag/<op>   opérations d'essai, refusées sans le bon jeton
import { Monde } from './monde.mjs';
import PAGE from './diag.html';
import CERTIF from './certif.js';
export { Monde };

async function same(a, b) { // comparaison à temps constant
  const e = new TextEncoder(), [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', e.encode(a)), crypto.subtle.digest('SHA-256', e.encode(b))]);
  const u = new Uint8Array(x), v = new Uint8Array(y); let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}
// ---- routes du jeu : appelées par le navigateur des joueurs de test, depuis le site du jeu uniquement.
// Le jeton de diagnostic n'y est jamais accepté ni attendu. L'inscription exige le code de testeur (secret CODE_TESTEUR).
const ORIGINES = [/^https:\/\/([a-z0-9-]+\.)?warlike-riseofempire\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/];
function cors(req) {
  const o = req.headers.get('origin') || '';
  return ORIGINES.some((r) => r.test(o)) ? { 'access-control-allow-origin': o, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400', vary: 'origin' } : {};
}
async function jeu(req, env, url) {
  const entetes = cors(req), rep = (d, s) => Response.json(d, { status: s, headers: { 'cache-control': 'no-store', ...entetes } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: entetes });
  if (req.method !== 'POST') return rep({ error: 'introuvable' }, 404);
  if (Number(req.headers.get('content-length') || 0) > 60000) return rep({ error: 'requête trop lourde' }, 413);
  const h = new Headers({ 'content-type': 'application/json' }), auth = req.headers.get('authorization');
  if (auth) h.set('authorization', auth);
  let corps = await req.text();
  if (url.pathname === '/jeu/inscrire') { // le code de testeur est vérifié ici, puis retiré de la requête
    if (!env.CODE_TESTEUR || env.CODE_TESTEUR.length < 12) return rep({ error: 'inscriptions fermées : le secret CODE_TESTEUR n\'est pas configuré' }, 503);
    let b = {}; try { b = JSON.parse(corps); } catch (e) { return rep({ error: 'requête illisible' }, 400); }
    if (typeof b.code !== 'string' || !(await same(b.code, env.CODE_TESTEUR))) return rep({ error: 'code de testeur refusé' }, 401);
    delete b.code; corps = JSON.stringify(b); h.set('x-roe-code-valide', '1');
  }
  try {
    const r = await env.MONDE.get(env.MONDE.idFromName('monde-essai')).fetch(new Request(url, { method: 'POST', headers: h, body: corps }));
    return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...entetes } });
  } catch (e) { return rep({ error: 'service momentanément indisponible' }, 503); }
}
const json = (d, s) => Response.json(d, { status: s, headers: { 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/') return json({ service: 'warlike-riseofempire-runtime', phase: env.PHASE || 'experimental', version: (env.VERSION && (env.VERSION.id || env.VERSION.tag)) || 'locale' }, 200); // la version n'est pas un secret : elle permet de constater un redéploiement
    if (req.method === 'GET' && url.pathname === '/diag') return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'" } });
    if (req.method === 'GET' && url.pathname === '/diag/certif.js') return new Response(CERTIF, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' } });
    if (url.pathname.startsWith('/jeu/')) return jeu(req, env, url);
    if (req.method !== 'POST' || !url.pathname.startsWith('/diag/')) return json({ error: 'introuvable' }, 404);
    if (!env.DIAG_TOKEN || env.DIAG_TOKEN.length < 24) return json({ error: 'diagnostic fermé : le secret DIAG_TOKEN n\'est pas configuré (24 caractères au moins)' }, 503);
    const auth = req.headers.get('authorization') || '';
    if (!auth.startsWith('Bearer ') || !(await same(auth.slice(7), env.DIAG_TOKEN))) return json({ error: 'accès refusé' }, 401);
    if (Number(req.headers.get('content-length') || 0) > 60000) return json({ error: 'requête trop lourde' }, 413);
    try { return await env.MONDE.get(env.MONDE.idFromName('monde-essai')).fetch(req); }
    catch (e) { return json({ error: 'erreur du service : ' + String(e && e.message).slice(0, 120) }, 500); }
  },
};
