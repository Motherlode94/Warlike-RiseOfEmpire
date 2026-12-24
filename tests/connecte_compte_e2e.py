"""Connexion par compte WarLike, jouée dans un vrai navigateur contre un faux serveur de comptes local.
Le faux serveur applique le contrat de WarLike Server (PKCE, code à usage unique, /me, /revoke) ; ce n'est pas WarLike Server.
    python3 tests/connecte_compte_e2e.py"""
import asyncio, base64, hashlib, json, os, secrets, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import banc
from banc import *

PORT = 8798; FAUX = 'http://127.0.0.1:%d' % PORT
URLC = JEU + '/?connecte&serveur=' + API + '&comptes=' + FAUX
etat = {'compte': 'WL-TEST-ALICE', 'nom': 'Alice', 'accorde': True, 'codes': {}, 'jetons': {}, 'revoques': 0, 'me': 0, 'origines': set()}
b64 = lambda b: base64.urlsafe_b64encode(b).decode().rstrip('=')

class Faux(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def rep(self, code, corps):
        d = json.dumps(corps).encode(); self.send_response(code); self.send_header('content-type', 'application/json')
        o = self.headers.get('origin')
        if o: self.send_header('access-control-allow-origin', o)
        self.send_header('access-control-allow-headers', 'authorization, content-type'); self.send_header('access-control-allow-methods', 'GET, POST, OPTIONS')
        self.send_header('content-length', str(len(d))); self.end_headers(); self.wfile.write(d)
    def do_OPTIONS(self): self.rep(200, {})
    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        if u.path == '/connect/riseofempire':  # consentement accordé d'office : redirection vers le jeu avec un code
            code = b64(secrets.token_bytes(32)); etat['codes'][code] = q['challenge'][0]
            self.send_response(302); self.send_header('location', JEU + '/#warlike_app_code=' + code + '&state=' + q['state'][0] + '&app=riseofempire'); self.end_headers(); return
        if u.path == '/api/riseofempire/me':
            etat['me'] += 1; etat['origines'].add(self.headers.get('origin'))
            j = (self.headers.get('authorization') or '')[7:]
            if j not in etat['jetons'] or not etat['accorde']: return self.rep(401, {'error': 'refusé'})
            return self.rep(200, {'userId': etat['jetons'][j], 'displayName': etat['nom'], 'app': 'riseofempire', 'role': 'player', 'scope': 'personal'})
        self.rep(404, {})
    def do_POST(self):
        u = urlparse(self.path); b = json.loads(self.rfile.read(int(self.headers.get('content-length') or 0)) or b'{}')
        if u.path == '/api/riseofempire/exchange':
            ch = etat['codes'].pop(b.get('code'), None)
            if ch is None or b64(hashlib.sha256(b.get('verifier', '').encode()).digest()) != ch: return self.rep(401, {'error': 'code invalide'})
            j = b64(secrets.token_bytes(32)); etat['jetons'][j] = etat['compte']; return self.rep(200, {'token': j, 'expiresAt': 0, 'app': 'riseofempire'})
        if u.path == '/api/riseofempire/revoke':
            etat['jetons'].pop((self.headers.get('authorization') or '')[7:], None); etat['revoques'] += 1; return self.rep(200, {'revoked': True})
        self.rep(404, {})

bilan = Bilan(); verifie = bilan.verifie
async def connexion(pg):
    await pg.goto(URLC); await pg.wait_for_function('window.__roe && window.__lien'); await pg.click('#lienBtn')
    await pg.wait_for_selector('[data-l=compte]', timeout=8000); await pg.click('[data-l=compte]')
    await pg.wait_for_function("window.__lien && !location.hash && /connecte/.test(location.search) && (window.__lien.L.actif || document.querySelector('#lienDlg').open)", timeout=20000)

async def main():
    async with async_playwright() as p:
        nav = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        erreurs = []
        async def page():
            ctx = await nav.new_context(); pg = await ctx.new_page(); pg.on('pageerror', lambda e: erreurs.append(str(e))); return ctx, pg
        print('Première connexion par compte WarLike')
        c1, a = await page(); await connexion(a)
        await a.wait_for_function("window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
        moi = await L(a, 'L.moi'); stock = await a.evaluate('JSON.stringify(Object.assign({}, localStorage, sessionStorage))')
        verifie('royaume créé et rattaché au compte, mode connecté actif, adresse nettoyée (plus de code)', moi['compte'] and moi['id'].startswith('test-j-') and moi['nom'] == 'Alice' and '#' not in a.url, [moi['id'], moi['nom'], a.url])
        verifie('le bearer WarLike n\'est conservé nulle part dans le navigateur, et il a été révoqué', etat['revoques'] == 1 and not etat['jetons'] and 'warlike-pkce' not in stock, [etat['revoques'], len(etat['jetons'])])
        verifie('le serveur du jeu a vérifié le compte lui-même, sans entête Origin (appel de serveur à serveur)', etat['me'] == 1 and etat['origines'] == {None}, [etat['me'], list(etat['origines'])])
        await a.evaluate("(() => { __roe.place('maison', false); })()"); await calme(a)
        verifie('le royaume se joue normalement', await L(a, "L.officiel.b.map((b) => b.type).join()") == 'donjon,maison')

        print('Deuxième appareil, même compte')
        c2, b = await page(); await connexion(b); await b.wait_for_function("window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
        verifie('même royaume retrouvé, avec ses bâtiments ; le premier appareil reste connecté', await L(b, 'L.moi.id') == moi['id'] and await L(b, 'R.S().b.length') == 2 and await L(b, 'L.moi.jeton') != moi['jeton'], [await L(b, 'L.moi.id'), await L(b, 'R.S().b.length')])
        await relire(a); verifie('premier appareil : toujours accepté par le serveur', await L(a, 'L.etat') == 'connecté')

        print('Autre compte, puis accès refusé')
        etat['compte'], etat['nom'] = 'WL-TEST-BOB', 'Bob'
        c3, c = await page(); await connexion(c); await c.wait_for_function("window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
        verifie('un autre compte reçoit un autre royaume, neuf', await L(c, 'L.moi.id') != moi['id'] and await L(c, 'L.officiel.b.length') == 1)
        etat['compte'], etat['accorde'] = 'WL-TEST-EVE', False
        c4, d = await page(); await connexion(d); msg = await d.inner_text('#lienMsg')
        verifie('compte sans droit « player » : refusé, aucun royaume, message clair', 'refusé' in msg and await L(d, 'L.moi') is None, msg)

        print('Entrées falsifiées')
        import urllib.request
        def poste(chemin, corps, entetes={}):
            req = urllib.request.Request(API + chemin, data=json.dumps(corps).encode(), headers={'content-type': 'application/json', 'origin': JEU, **entetes})
            try: r = urllib.request.urlopen(req, timeout=10); return r.status, json.loads(r.read())
            except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b'{}')
        s1, _ = poste('/jeu/compte', {'bearer': 'x' * 43})
        s2, _ = poste('/jeu/compte', {'nom': 'Pirate'}, {'x-roe-compte': 'WL-TEST-ALICE'})
        s3, _ = poste('/jeu/inscrire', {'nom': 'Pirate'}, {'x-roe-code-valide': '1'})
        verifie('bearer inconnu refusé ; entêtes internes forgés par le navigateur ignorés', s1 == 401 and s2 == 400 and s3 == 401, [s1, s2, s3])
        s, r = poste('/jeu/acces', {})
        verifie('/jeu/acces annonce ce qui est ouvert, sans rien de secret', s == 200 and r == {'code': True, 'comptes': True}, r)
        verifie('aucune erreur JavaScript pendant tout le parcours', not erreurs, erreurs[:3])
        await nav.close()

srv = ThreadingHTTPServer(('127.0.0.1', PORT), Faux); threading.Thread(target=srv.serve_forever, daemon=True).start()
procs = demarrer(comptes=FAUX)
try: asyncio.run(main())
finally: arreter(procs); srv.shutdown()
print('\nmode connecté, comptes WarLike : %d contrôles réussis, %d échoués' % (bilan.ok, len(bilan.ko)))
sys.exit(1 if bilan.ko else 0)
