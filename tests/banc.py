"""Banc commun des parcours joués dans un vrai navigateur : lance le serveur du jeu et le Worker local, puis les arrête.
Demande Python, Playwright et Chrome (variable CHROME pour un autre chemin). Profils émulés, pas des appareils réels."""
import json, os, signal, subprocess, time, urllib.request

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CODE, DIAG = 'code-testeur-e2e-0123456789', 'jeton-e2e-local-0123456789abcd'
JEU, API = 'http://localhost:8765', 'http://127.0.0.1:8799'
URL = JEU + '/?connecte&serveur=' + API
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
BOIS = "(() => { const R = __roe; const v = R.units().filter((u) => u.type === 'villageois'); const t = R.props().filter((p) => p.type === 'sapin' || p.type === 'chene').sort((a, b) => Math.hypot(a.x - 10, a.y - 10) - Math.hypot(b.x - 10, b.y - 10))[0]; for (const u of v) R.orderGather(u, t); })()"

class Bilan:
    def __init__(self): self.ok, self.ko = 0, []
    def verifie(self, nom, cond, vu=None):
        if cond: self.ok += 1; print('  ✓ ' + nom, flush=True)
        else: self.ko.append(nom); print('  ✗ ' + nom + ' — obtenu : ' + json.dumps(vu, ensure_ascii=False, default=str)[:400], flush=True)

def attendre(url, n=120):
    for _ in range(n):
        try: urllib.request.urlopen(url, timeout=1); return
        except Exception: time.sleep(0.5)
    raise SystemExit('ne répond pas : ' + url)

def diag(op, corps):  # opération de diagnostic sur le Worker local (jeton local, jamais celui de Cloudflare)
    req = urllib.request.Request(API + '/diag/' + op, data=json.dumps(corps).encode(), headers={'content-type': 'application/json', 'authorization': 'Bearer ' + DIAG})
    return json.loads(urllib.request.urlopen(req, timeout=20).read())

def demarrer(comptes=None):  # comptes : adresse d'un faux serveur de comptes, pour l'essai de connexion par compte WarLike
    env = dict(os.environ, WRANGLER_SEND_METRICS='false', CI='1')
    procs = [subprocess.Popen(['node', 'tools/serve.mjs', '8765'], cwd=RACINE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True),
             subprocess.Popen(['npx', 'wrangler', 'dev', '--port', '8799', '--var', 'DIAG_TOKEN:' + DIAG, '--var', 'CODE_TESTEUR:' + CODE] + (['--var', 'COMPTES_URL:' + comptes] if comptes else []) + ['--log-level', 'error'], cwd=os.path.join(RACINE, 'worker'), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)]
    attendre(JEU + '/'); attendre(API + '/')
    return procs

def arreter(procs):
    for pr in procs:
        try: os.killpg(pr.pid, signal.SIGTERM)
        except Exception: pass

async def pret(pg):
    await pg.goto(URL); await pg.wait_for_function('window.__roe && window.__lien'); await pg.wait_for_timeout(300)
async def inscrire(pg, nom):
    await pg.click('#lienBtn'); await pg.fill('#lienCode', CODE); await pg.fill('#lienNom', nom); await pg.click('[data-l=inscrire]')
    await pg.wait_for_function("window.__lien.L.actif && window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
    await pg.click('[data-l=fermer]')
async def calme(pg, t=15000):  # plus rien en attente et aucun envoi en cours
    await pg.evaluate('window.__lien.lien.sync()')
    await pg.wait_for_function('!window.__lien.L.envoi && window.__lien.L.file.length === 0', timeout=t)
async def relire(pg):  # relit l'état officiel
    await pg.evaluate('window.__lien.L.officiel = null'); await calme(pg)
L = lambda pg, e: pg.evaluate('(() => { const L = window.__lien.L, R = window.__roe; return ' + e + '; })()')
