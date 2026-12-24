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
SUF = secrets.token_hex(3)  # le stockage local du Worker survit d'un passage à l'autre : chaque passage a ses propres comptes
etat = {'compte': 'WL-TEST-ALICE-' + SUF, 'nom': 'Alice', 'accorde': True, 'codes': {}, 'jetons': {}, 'revoques': 0, 'me': 0, 'origines': set()}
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
        import urllib.request
        def poste(chemin, corps, entetes={}):
            req = urllib.request.Request(API + chemin, data=json.dumps(corps).encode(), headers={'content-type': 'application/json', 'origin': JEU, **entetes})
            try: r = urllib.request.urlopen(req, timeout=10); return r.status, json.loads(r.read())
            except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b'{}')
        print('Première connexion par compte WarLike')
        c1, a = await page()
        await a.goto(URLC); await a.wait_for_function('window.__roe && window.__lien'); await a.evaluate("(() => { __roe.S().raid.t = 1e9; __roe.place('maison', false); __roe.place('palissade', false); __roe.save(); })()")
        local0 = await a.evaluate("__roe.signature()")
        await connexion(a)
        await a.wait_for_function("window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
        moi = await L(a, 'L.moi'); stock = await a.evaluate('JSON.stringify(Object.assign({}, localStorage, sessionStorage))')
        verifie('royaume créé et rattaché au compte, mode connecté actif, adresse nettoyée (plus de code)', moi['compte'] and moi['id'].startswith('test-j-') and moi['nom'] == 'Alice' and '#' not in a.url, [moi['id'], moi['nom'], a.url])
        verifie('le bearer WarLike n\'est conservé nulle part dans le navigateur, et il a été révoqué', etat['revoques'] == 1 and not etat['jetons'] and 'warlike-pkce' not in stock, [etat['revoques'], len(etat['jetons'])])
        verifie('le serveur du jeu a vérifié le compte lui-même, sans entête Origin (appel de serveur à serveur)', etat['me'] == 1 and etat['origines'] == {None}, [etat['me'], list(etat['origines'])])
        await a.evaluate("(() => { __roe.place('maison', false); })()"); await calme(a)
        verifie('le royaume se joue normalement', await L(a, "L.officiel.b.map((b) => b.type).join()") == 'donjon,maison', await L(a, "({ b: L.officiel && L.officiel.b.map((b) => b.type), err: L.erreurs, etat: L.etat, moi: !!L.moi, file: L.file.length })"))

        verifie('le royaume local n\'est pas envoyé au serveur : le royaume du compte est neuf, le royaume local reste dans ce navigateur', await L(a, "L.officiel.b.length") == 2 and 'palissade' not in await L(a, "L.officiel.b.map((b) => b.type).join()") and local0 in ''.join(await a.evaluate("Object.keys(localStorage).filter((k) => !k.endsWith('-serveur')).map((k) => { try { const s = JSON.parse(localStorage.getItem(k)); return s && s.b ? s.b.map((b) => b.type + ':' + b.x + ':' + b.y).sort().join('|') : ''; } catch (e) { return ''; } })")), local0)
        await a.click('#lienBtn'); await a.wait_for_function("document.querySelector('#lienAppareils') && document.querySelector('#lienAppareils').textContent === '1'", timeout=8000)
        await a.fill('#lienNouveauNom', 'Camelot'); await a.click('[data-l=renommer]'); await a.wait_for_function("window.__lien.L.moi.nom === 'Camelot'", timeout=8000)
        txt = await a.inner_text('#lienDlg'); await a.click('[data-l=fermer]')
        verifie('profil : identité « compte WarLike », un appareil, royaume renommé sur le serveur', 'compte WarLike' in txt and 'Camelot' in txt, txt[:300])

        print('Deuxième appareil, même compte')
        c2, b = await page(); await connexion(b); await b.wait_for_function("window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
        verifie('même royaume retrouvé, avec ses bâtiments ; le premier appareil reste connecté', await L(b, 'L.moi.id') == moi['id'] and await L(b, 'R.S().b.length') == 2 and await L(b, 'L.moi.jeton') != moi['jeton'], [await L(b, 'L.moi.id'), await L(b, 'R.S().b.length')])
        await relire(a); verifie('premier appareil : toujours accepté par le serveur', await L(a, 'L.etat') == 'connecté')

        await a.click('#lienBtn'); await a.wait_for_selector('[data-l=autres]', timeout=8000); await a.click('[data-l=autres]'); await a.wait_for_function("document.querySelector('#lienAppareils').textContent === '1'", timeout=8000); await a.click('[data-l=fermer]')
        await b.evaluate("window.__lien.L.officiel = null; window.__lien.lien.sync()"); await b.wait_for_function("!window.__lien.L.moi && document.querySelector('#lienDlg').open", timeout=15000)
        verifie('« Déconnecter les autres appareils » : le second appareil perd sa session et revient au mode local, avec un message', await L(b, "R.slot() === 'local' && !L.actif") and 'Session terminée' in await b.inner_text('#lienDlg'), await b.inner_text('#lienDlg'))
        await relire(a); verifie('le premier appareil reste connecté', await L(a, "L.etat === 'connecté' && L.moi.nom === 'Camelot'"))

        print('Déconnexion et reconnexion')
        await a.click('#lienBtn'); await a.click('[data-l=deconnecter]'); avert = await a.inner_text('#lienAvert'); await a.click('[data-l=deconnecter]'); await a.wait_for_function('!window.__lien.L.moi', timeout=8000)
        if await a.evaluate("document.querySelector('#lienDlg').open"): await a.click('[data-l=fermer]')
        verifie('déconnexion en deux temps, avec rappel que le royaume reste sur le serveur', 'reste sur le serveur' in avert and await L(a, "R.slot() === 'local' && !L.actif && !localStorage.getItem('warlike-roe-connecte')"), avert)
        verifie('le mode local est intact après la déconnexion (mêmes bâtiments qu\'avant la connexion)', await a.evaluate("__roe.signature()") == local0, [local0, await a.evaluate("__roe.signature()")])
        s401, _ = poste('/jeu/etat', {}, {'authorization': 'Bearer ' + moi['id'] + '.' + moi['jeton']})
        verifie('le jeton de la session fermée est refusé par le serveur', s401 == 401, s401)
        await connexion(a); await a.wait_for_function("window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
        verifie('reconnexion avec le même compte : même royaume, avec ses bâtiments', await L(a, 'L.moi.id') == moi['id'] and await L(a, 'R.S().b.length') == 2 and await L(a, "L.moi.nom") == 'Camelot', [await L(a, 'L.moi'), await L(a, 'R.S().b.length')])

        print('Association d\'un royaume existant à un compte')
        etat['compte'], etat['nom'] = 'WL-TEST-DAVE-' + SUF, 'Dave'
        c5, e = await page(); await e.goto(URLC); await e.wait_for_function('window.__roe && window.__lien'); await inscrire(e, 'Par code')
        await e.evaluate("(() => { __roe.place('maison', false); })()"); await calme(e); ide = await L(e, 'L.moi.id')
        await e.click('#lienBtn'); await e.wait_for_selector('[data-l=associer]', timeout=8000); await e.click('[data-l=associer]')
        await e.wait_for_function("window.__lien && !location.hash && window.__lien.L.moi && window.__lien.L.moi.compte === true", timeout=20000)
        verifie('royaume créé par code de testeur, puis relié à un compte : même royaume, identité « compte WarLike »', await L(e, 'L.moi.id') == ide and await L(e, 'L.moi.compte') is True)
        c6, f = await page(); await connexion(f); await f.wait_for_function("window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
        verifie('sur un autre navigateur, ce compte retrouve le royaume relié, avec ses bâtiments', await L(f, 'L.moi.id') == ide and await L(f, 'R.S().b.length') == 2, [ide, await L(f, 'L.moi.id')])
        etat['compte'], etat['nom'] = 'WL-TEST-ALICE-' + SUF, 'Alice'
        c7, g = await page(); await g.goto(URLC); await g.wait_for_function('window.__roe && window.__lien'); await inscrire(g, 'Second')
        await g.click('#lienBtn'); await g.wait_for_selector('[data-l=associer]', timeout=8000); await g.click('[data-l=associer]')
        await g.wait_for_function("window.__lien && !location.hash && document.querySelector('#lienDlg').open && document.querySelector('#lienMsg2')", timeout=20000)
        verifie('un compte qui a déjà un royaume ne peut pas en capter un second : association refusée, rien n\'est changé', 'déjà un royaume' in await g.inner_text('#lienMsg2') and await L(g, 'L.moi.compte') is not True and await L(g, "L.etat !== 'erreur'"), await g.inner_text('#lienMsg2'))
        jg = await L(g, "L.moi.id + '.' + L.moi.jeton")
        sA, _ = poste('/jeu/associer', {'nom': 'x'}, {'authorization': 'Bearer ' + jg, 'x-roe-compte': 'WL-TEST-PIRATE-' + SUF})
        sB, _ = poste('/jeu/associer', {'bearer': 'y' * 43}, {'authorization': 'Bearer ' + jg})
        verifie('association forgée (entête interne, ou bearer inconnu) : refusée', sA == 400 and sB == 401, [sA, sB])

        print('Autre compte, puis accès refusé')
        etat['compte'], etat['nom'] = 'WL-TEST-BOB-' + SUF, 'Bob'
        c3, c = await page(); await connexion(c); await c.wait_for_function("window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
        verifie('un autre compte reçoit un autre royaume, neuf', await L(c, 'L.moi.id') != moi['id'] and await L(c, 'L.officiel.b.length') == 1)
        etat['compte'], etat['accorde'] = 'WL-TEST-EVE-' + SUF, False
        c4, d = await page(); await connexion(d); msg = await d.inner_text('#lienMsg')
        verifie('compte sans droit « player » : refusé, aucun royaume, message clair', 'refusé' in msg and await L(d, 'L.moi') is None, msg)

        print('Entrées falsifiées')
        s1, _ = poste('/jeu/compte', {'bearer': 'x' * 43})
        s2, _ = poste('/jeu/compte', {'nom': 'Pirate'}, {'x-roe-compte': 'WL-TEST-ALICE-' + SUF})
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
