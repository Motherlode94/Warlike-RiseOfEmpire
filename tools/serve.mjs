// Serveur local pour essayer le jeu avec son service en ligne : node tools/serve.mjs [port]
// Sert les fichiers du dépôt et fait tourner functions/api avec un stockage en mémoire (rien n'est envoyé à Cloudflare).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../functions/api/[[route]].js';

const root = join(fileURLToPath(import.meta.url), '..', '..'), port = Number(process.argv[2]) || 8765;
const mem = new Map();
const KV = { get: async (k, t) => (mem.has(k) ? (t === 'json' ? JSON.parse(mem.get(k)) : mem.get(k)) : null), put: async (k, v) => { mem.set(k, v); }, delete: async (k) => { mem.delete(k); } };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    let text = ''; for await (const c of req) text += c;
    let body = {}; try { body = JSON.parse(text || '{}'); } catch (e) { /* requête illisible */ }
    const r = await handle(url.pathname.slice(5), body, KV);
    res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(await r.text());
    return;
  }
  const file = normalize(join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  try { const data = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(data); }
  catch (e) { res.writeHead(404); res.end('introuvable'); }
}).listen(port, () => console.log('http://localhost:' + port));
