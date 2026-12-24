"""Parcours complets du mode connecté, joués dans un vrai navigateur contre un Worker local.
Demande Python, Playwright et Chrome. Depuis la racine du dépôt :
    python3 tests/connecte_e2e.py
Le script lance lui-même le serveur du jeu (tools/serve.mjs) et le Worker (wrangler dev), puis les arrête.
Profils émulés : PC, téléphone Android, tablette. Ce ne sont pas des essais sur appareils réels.
"""
import asyncio, json, os, signal, subprocess, sys, time, urllib.request
from playwright.async_api import async_playwright

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CODE, JEU, API = 'code-testeur-e2e-0123456789', 'http://localhost:8765', 'http://127.0.0.1:8799'
URL = JEU + '/?connecte&serveur=' + API
ok_n, ko = 0, []
def verifie(nom, cond, vu=None):
    global ok_n
    if cond: ok_n += 1; print('  ✓ ' + nom)
    else: ko.append(nom); print('  ✗ ' + nom + ' — obtenu : ' + json.dumps(vu, ensure_ascii=False, default=str)[:300])

def attendre(url, n=120):
    for _ in range(n):
        try: urllib.request.urlopen(url, timeout=1); return
        except Exception: time.sleep(0.5)
    raise SystemExit('ne répond pas : ' + url)

async def pret(pg):
    await pg.goto(URL); await pg.wait_for_function('window.__roe && window.__lien'); await pg.wait_for_timeout(300)
async def inscrire(pg, nom):
    await pg.click('#lienBtn'); await pg.fill('#lienCode', CODE); await pg.fill('#lienNom', nom); await pg.click('[data-l=inscrire]')
    await pg.wait_for_function("window.__lien.L.actif && window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
    await pg.click('[data-l=fermer]')
async def calme(pg, t=15000):  # plus rien en attente et aucun envoi en cours
    await pg.evaluate('window.__lien.pousser(true)')
    await pg.wait_for_function('!window.__lien.L.envoi && window.__lien.L.file.length === 0', timeout=t)
BOIS = "(() => { const R = __roe; const v = R.units().filter((u) => u.type === 'villageois'); const t = R.props().filter((p) => p.type === 'sapin' || p.type === 'chene').sort((a, b) => Math.hypot(a.x - 10, a.y - 10) - Math.hypot(b.x - 10, b.y - 10))[0]; for (const u of v) R.orderGather(u, t); })()"
L = lambda pg, e: pg.evaluate('(() => { const L = window.__lien.L, R = window.__roe; return ' + e + '; })()')

async def main():
    async with async_playwright() as p:
        nav = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        erreurs = []
        async def page(profil=None):
            ctx = await nav.new_context(**(p.devices[profil] if profil else {})); pg = await ctx.new_page()
            pg.on('pageerror', lambda e: erreurs.append(str(e))); return ctx, pg

        print('Jeu public sans le paramètre : inchangé')
        ctx, pg = await page(); await pg.goto(JEU + '/'); await pg.wait_for_function('window.__roe'); await pg.wait_for_timeout(500)
        verifie('aucun mode connecté chargé, version 0.9.1 affichée', await pg.evaluate("!window.__lien && !document.getElementById('lienBtn') && document.querySelector('#menu').textContent.includes('0.9.1')"))
        await ctx.close()

        print('PC : inscription, construction, recrutement, récolte')
        cpc, pc = await page(); await pret(pc)
        verifie('avant inscription : pastille « Mode local »', (await pc.inner_text('#lienBtn')).strip() == 'Mode local')
        await pc.click('#lienBtn'); await pc.fill('#lienCode', 'mauvais-code-xxxx'); await pc.fill('#lienNom', 'Royaume PC'); await pc.click('[data-l=inscrire]'); await pc.wait_for_timeout(800)
        verifie('mauvais code de testeur refusé', 'refusé' in await pc.inner_text('#lienMsg'), await pc.inner_text('#lienMsg')); await pc.click('[data-l=fermer]')
        await inscrire(pc, 'Royaume PC')
        verifie('inscrit : pastille « Connecté », royaume « serveur » neuf, code de testeur non conservé', await L(pc, "document.getElementById('lienBtn').dataset.etat === 'connecté' && R.slot() === 'serveur' && R.S().b.length === 1 && !JSON.stringify(localStorage).includes('" + CODE + "')"))
        v0 = await L(pc, 'L.v')
        await pc.evaluate("(() => { const R = __roe; R.place('maison', false); })()"); await calme(pc)
        st = await L(pc, '({ v: L.v, bois: L.officiel.res.wood, bat: L.officiel.b.map((b) => b.type), local: Math.floor(R.S().res.wood) })')
        verifie('construction : validée par le serveur, bois officiel 170, affiché à l\'écran', st['bat'] == ['donjon', 'maison'] and st['bois'] == 170 and st['local'] == 170 and st['v'] > v0, st)
        await pc.evaluate("(() => { const R = __roe; R.select(R.S().b[0]); document.querySelector('#panel [data-act=train]').click(); })()"); await calme(pc)
        st = await L(pc, '({ file: L.officiel.file.length, nourriture: L.officiel.res.food })')
        verifie('recrutement : un villageois en formation côté serveur, nourriture officielle 150', st == {'file': 1, 'nourriture': 150}, st)
        await pc.evaluate(BOIS)
        await pc.wait_for_function('window.__lien.L.officiel.res.wood > 170', timeout=90000); await calme(pc)
        st = await L(pc, '({ officiel: L.officiel.res.wood, local: Math.floor(R.S().res.wood), attente: L.recolte.wood })')
        verifie('récolte : le bois rapporté est crédité par le serveur et l\'écran suit', st['officiel'] > 170 and abs(st['local'] - st['officiel'] - st['attente']) <= 1, st)

        print('Triche locale : stocks modifiés à la main')
        await pc.evaluate("(() => { const R = __roe; R.S().res.wood = 99999; R.place('caserne', false); R.place('scierie', false); R.place('carriere', false); R.place('ferme', false); R.place('ferme', false); })()"); await calme(pc)
        st = await L(pc, '({ bois: L.officiel.res.wood, local: Math.floor(R.S().res.wood), erreurs: L.erreurs.length, bat: L.officiel.b.length })')
        verifie('le serveur refuse ce qui dépasse les stocks officiels, l\'écran revient aux stocks officiels, les refus sont listés', st['local'] < 1000 and st['erreurs'] >= 1 and st['bois'] >= 0 and st['bat'] < 7, st)
        await pc.click('#lienBtn'); txt = await pc.inner_text('#lienDlg'); await pc.click('[data-l=fermer]')
        verifie('panneau : mode, état, dernière synchronisation, commandes en attente, erreurs', all(m in txt for m in ['connecté : le serveur fait foi', 'Dernière synchronisation', 'Commandes en attente', 'Refusé par le serveur']), txt[:200])

        print('Coupure du serveur, commandes en attente, reprise')
        avant = await L(pc, '({ v: L.v, bat: L.officiel.b.length, bois: L.officiel.res.wood })')
        await cpc.route(API + '/**', lambda r: r.abort())  # le serveur ne répond plus ; le site du jeu, lui, reste joignable
        await pc.evaluate("(() => { const R = __roe; R.S().res.wood = Math.max(R.S().res.wood, 16); R.place('palissade', false); R.place('palissade', false); })()"); await pc.wait_for_timeout(2500)
        st = await L(pc, "({ attente: L.file.length, etat: document.getElementById('lienBtn').dataset.etat, texte: document.getElementById('lienBtn').textContent })")
        verifie('hors ligne : deux commandes gardées en attente, pastille « Hors ligne · 2 en attente »', st['attente'] == 2 and st['etat'] == 'hors ligne' and '2 en attente' in st['texte'], st)
        await pc.reload(); await pc.wait_for_function('window.__roe && window.__lien'); await pc.wait_for_timeout(500)
        verifie('navigateur rechargé pendant la coupure : les deux commandes sont toujours en attente', await L(pc, 'L.file.length') == 2, await L(pc, 'L.file.length'))
        await cpc.unroute(API + '/**'); await pc.evaluate('window.__lien.L.prochain = 0'); await calme(pc, 30000)
        st = await L(pc, '({ bat: L.officiel.b.length, bois: L.officiel.res.wood, etat: L.etat })')
        verifie('reconnexion : les deux palissades sont validées, une fois chacune (bois débité de 16)', st['bat'] == avant['bat'] + 2 and st['bois'] <= avant['bois'] - 16 + 40 and st['etat'] == 'connecté', [avant, st])

        print('Réponse perdue après validation')
        await pc.evaluate("(() => { const a = window.__lien.api, vrai = a.appel.bind(a); let perdu = false; a.appel = async (op, c, j) => { const r = await vrai(op, c, j); if (op === 'commandes' && !perdu && c.cmds.some((x) => x.k === 'construire')) { perdu = true; return { status: 0, error: 'réponse perdue' }; } return r; }; const R = __roe; R.S().res.wood = Math.max(R.S().res.wood, 8); R.place('palissade', false); })()")
        await pc.wait_for_timeout(1500); await pc.evaluate('window.__lien.L.prochain = 0'); await calme(pc, 30000)
        st = await L(pc, '({ bat: L.officiel.b.length, rejoues: L.rejoues })')
        verifie('le lot renvoyé est reconnu par le serveur : une seule palissade de plus', st['bat'] == avant['bat'] + 3 and st['rejoues'] >= 1, st)

        print('Deuxième onglet et autres appareils, même royaume')
        ident = await pc.evaluate("localStorage.getItem('warlike-roe-connecte')")
        for nom, profil in [('second onglet PC', None), ('téléphone Android', 'Pixel 7'), ('tablette', 'Galaxy Tab S4')]:
            c2, p2 = await page(profil); await p2.goto(JEU + '/'); await p2.evaluate("(v) => localStorage.setItem('warlike-roe-connecte', v)", ident)
            await pret(p2); await p2.wait_for_function("window.__lien.L.etat === 'connecté' && !window.__lien.L.envoi", timeout=15000)
            await pc.evaluate(BOIS)
            try: await pc.wait_for_function('window.__lien.L.officiel.res.wood >= 16', timeout=120000)
            except Exception: print('    diagnostic :', await L(pc, '({ off: L.officiel.res, local: R.S().res, rec: L.recolte, file: L.file.length, etat: L.etat, err: L.erreurs.slice(0, 3), v: R.units().filter((u) => u.type === "villageois").length, droit: L.officiel.droit })')); raise  # le serveur ne valide que ce que les stocks officiels permettent
            vus = await L(p2, '({ bat: R.S().b.length, officiel: L.officiel.b.length, graine: R.S().seed === L.officiel.graine })')
            verifie(nom + ' : à l\'ouverture, le royaume affiché est rebâti depuis l\'état officiel (mêmes bâtiments, même carte)', vus['bat'] == vus['officiel'] and vus['graine'], vus)
            b0 = await L(pc, 'L.officiel.b.length')
            await pc.evaluate("(() => { const R = __roe; R.S().res.wood = Math.max(R.S().res.wood, 8); R.place('palissade', false); })()")
            await p2.evaluate("(() => { const R = __roe; R.S().res.wood = Math.max(R.S().res.wood, 8); R.place('palissade', false); })()")
            await calme(pc, 30000); await calme(p2, 30000); await pc.evaluate('window.__lien.L.officiel = null'); await calme(pc); await p2.evaluate('window.__lien.L.officiel = null'); await calme(p2)
            # la version peut différer d'une unité : le PC continue de déclarer sa récolte entre les deux lectures ; on compare donc la liste des bâtiments
            a, b = await L(pc, '({ v: JSON.stringify(L.officiel.b.map((x) => [x.type, x.x, x.y])), bat: L.officiel.b.length })'), await L(p2, '({ v: JSON.stringify(L.officiel.b.map((x) => [x.type, x.x, x.y])), bat: L.officiel.b.length, conflits: L.conflits, pastille: document.getElementById("lienBtn").getBoundingClientRect().width > 40 })')
            verifie(nom + ' : les deux appareils arrivent au même état officiel, chaque commande comptée une fois', a['bat'] == b['bat'] and a['v'] == b['v'] and a['bat'] in (b0 + 1, b0 + 2) and b['pastille'], [b0, a, b])
            verifie(nom + ' : chaque écran montre les bâtiments de l\'autre', await L(pc, 'R.S().b.length') == a['bat'] and await L(p2, 'R.S().b.length') == a['bat'], [await L(pc, 'R.S().b.length'), await L(p2, 'R.S().b.length'), a['bat']])
            await c2.close()

        print('Retour au mode local')
        await pc.click('#lienBtn'); await pc.click('[data-l=local]'); await pc.click('[data-l=fermer]')
        v = await L(pc, 'L.v'); await pc.evaluate("(() => { __roe.place('maison', false); })()"); await pc.wait_for_timeout(1500)
        verifie('mode local : royaume local séparé, rien n\'est envoyé', await L(pc, "R.slot() === 'local' && L.file.length === 0 && document.getElementById('lienBtn').dataset.etat === 'local'") and await L(pc, 'L.v') == v)
        await pc.click('#lienBtn'); await pc.click('[data-l=connecter]'); await pc.click('[data-l=fermer]'); await calme(pc)
        st = await L(pc, "({ slot: R.slot(), etat: L.etat, bat: L.officiel ? L.officiel.b.length : -1, ecran: R.S().b.length })")
        verifie('retour au mode connecté : le royaume du serveur est retrouvé', st['slot'] == 'serveur' and st['etat'] == 'connecté' and st['bat'] > 3 and st['ecran'] == st['bat'], st)
        verifie('aucune erreur JavaScript pendant tout le parcours', not erreurs, erreurs[:3])
        await nav.close()

procs = []
try:
    env = dict(os.environ, WRANGLER_SEND_METRICS='false', CI='1')
    procs.append(subprocess.Popen(['node', 'tools/serve.mjs', '8765'], cwd=RACINE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True))
    procs.append(subprocess.Popen(['npx', 'wrangler', 'dev', '--port', '8799', '--var', 'DIAG_TOKEN:jeton-e2e-local-0123456789abcd', '--var', 'CODE_TESTEUR:' + CODE, '--log-level', 'error'], cwd=os.path.join(RACINE, 'worker'), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True))
    attendre(JEU + '/'); attendre(API + '/')
    asyncio.run(main())
finally:
    for pr in procs:
        try: os.killpg(pr.pid, signal.SIGTERM)
        except Exception: pass
print('\nmode connecté : %d contrôles réussis, %d échoués' % (ok_n, len(ko)))
sys.exit(1 if ko else 0)
