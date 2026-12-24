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
const json = (d, s) => Response.json(d, { status: s, headers: { 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/') return json({ service: 'warlike-riseofempire-runtime', phase: env.PHASE || 'experimental', version: (env.VERSION && (env.VERSION.id || env.VERSION.tag)) || 'locale' }, 200); // la version n'est pas un secret : elle permet de constater un redéploiement
    if (req.method === 'GET' && url.pathname === '/diag') return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'" } });
    if (req.method === 'GET' && url.pathname === '/diag/certif.js') return new Response(CERTIF, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' } });
    if (req.method !== 'POST' || !url.pathname.startsWith('/diag/')) return json({ error: 'introuvable' }, 404);
    if (!env.DIAG_TOKEN || env.DIAG_TOKEN.length < 24) return json({ error: 'diagnostic fermé : le secret DIAG_TOKEN n\'est pas configuré (24 caractères au moins)' }, 503);
    const auth = req.headers.get('authorization') || '';
    if (!auth.startsWith('Bearer ') || !(await same(auth.slice(7), env.DIAG_TOKEN))) return json({ error: 'accès refusé' }, 401);
    if (Number(req.headers.get('content-length') || 0) > 60000) return json({ error: 'requête trop lourde' }, 413);
    try { return await env.MONDE.get(env.MONDE.idFromName('monde-essai')).fetch(req); }
    catch (e) { return json({ error: 'erreur du service : ' + String(e && e.message).slice(0, 120) }, 500); }
  },
};
