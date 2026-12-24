"""Noël au royaume : décor, cadeaux, version publique hors saison, et validation par le serveur en mode connecté.
    python3 tests/noel_e2e.py
Le décor est forcé par ?noel=oui et retiré par ?noel=non, pour que l'essai ne dépende pas de la date ;
le serveur, lui, suit sa propre horloge : hors saison, il doit refuser le cadeau."""
import asyncio, datetime, os, sys
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from banc import *

bilan = Bilan(); verifie = bilan.verifie
j = datetime.datetime.now(datetime.timezone.utc); SAISON = (j.month == 12 and j.day >= 20) or (j.month == 1 and j.day <= 6)
async def main():
    async with async_playwright() as p:
        nav = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); erreurs = []
        async def page(profil=None):
            ctx = await nav.new_context(**(p.devices[profil] if profil else {})); pg = await ctx.new_page(); pg.on('pageerror', lambda e: erreurs.append(str(e))); return ctx, pg
        print('Hors saison (?noel=non) : le jeu est inchangé')
        c, pg = await page(); await pg.goto(JEU + '/?noel=non'); await pg.wait_for_function('window.__roe'); await pg.wait_for_timeout(600)
        verifie('ni neige, ni bouton, ni script de Noël', await pg.evaluate("!window.__noel && !document.getElementById('neige') && !document.getElementById('noelBtn') && !__roe.noel.actif"))
        verifie('aucun cadeau ne peut être ouvert hors saison', await pg.evaluate("(() => { const s = __roe.S(); s.stat.wood += 999; return __roe.noel.prendre(0) === false; })()"))
        await c.close()
        for nom, profil in (('PC', None), ('téléphone Android', 'Pixel 7'), ('tablette', 'Galaxy Tab S4')):
            print('Décor et cadeaux, ' + nom)
            c, pg = await page(profil); await pg.goto(JEU + '/?noel=oui'); await pg.wait_for_function('window.__roe && window.__noel', timeout=15000); await pg.wait_for_timeout(800)
            v = await pg.evaluate("(() => { const b = document.getElementById('noelBtn').getBoundingClientRect(), n = document.getElementById('neige'); return { neige: n.width > 0 && getComputedStyle(n).pointerEvents === 'none', btn: b.width >= 44 && b.height >= 40 && b.right <= innerWidth && b.bottom <= innerHeight, texte: document.getElementById('noelBtn').textContent }; })()")
            verifie(nom + ' : neige affichée sans gêner le toucher, bouton « Noël » visible et assez grand', v['neige'] and v['btn'] and v['texte'].startswith('Noël'), v)
            if profil is None: await pg.screenshot(path='/tmp/noel.png')
            r0 = await pg.evaluate("Object.assign({}, __roe.S().res)")
            pas = await pg.evaluate("__roe.noel.prendre(0)")
            await pg.evaluate("(() => { __roe.S().stat.wood += 150; window.__noel.peindre(); })()"); await pg.wait_for_timeout(200)
            await pg.click('#noelBtn'); await pg.click('#noelDlg [data-n=\"0\"]'); r1 = await pg.evaluate("Object.assign({}, __roe.S().res)")
            encore = await pg.evaluate("__roe.noel.prendre(0)"); txt = await pg.inner_text('#noelDlg'); await pg.click('#noelDlg [data-n=fermer]')
            verifie(nom + ' : cadeau refusé avant l\'objectif, ouvert une fois atteint (+80 nourriture, +40 or, plus 20 or du premier objectif du jeu atteint du même coup), jamais deux fois', pas is False and encore is False and round(r1['food'] - r0['food']) == 80 and round(r1['gold'] - r0['gold']) in (40, 60) and 'Cadeau ouvert' in txt, [pas, encore, r0, r1])
            await pg.wait_for_timeout(1200); await pg.reload(); await pg.wait_for_function('window.__roe && window.__noel'); 
            verifie(nom + ' : après rechargement, le cadeau reste ouvert', await pg.evaluate("__roe.noel.etat().pris.includes(0) && __roe.noel.prendre(0) === false"))
            await c.close()
        print('Mode connecté : le serveur valide le cadeau' + ('' if SAISON else ' (hors saison aujourd\'hui : il doit le refuser)'))
        c, pg = await page(); await pg.goto(URL + '&noel=oui'); await pg.wait_for_function('window.__roe && window.__lien && window.__noel'); await inscrire(pg, 'Noel')
        o0 = await L(pg, 'Object.assign({}, L.officiel.res)')
        pris = await pg.evaluate("(() => { __roe.noel.etat(); __roe.S().stat.trained += 3; return __roe.noel.prendre(2); })()"); await calme(pg)
        o1 = await L(pg, 'Object.assign({}, L.officiel.res)'); attendu = (60, 60) if SAISON else (0, 0)
        verifie('stocks officiels ' + ('crédités : +60 pierre, +60 or' if SAISON else 'inchangés, écran réaligné'), pris is True and (o1['stone'] - o0['stone'], o1['gold'] - o0['gold']) == attendu and abs(await L(pg, 'R.S().res.stone') - o1['stone']) <= 1, [o0, o1])
        await pg.evaluate("window.__lien.lien.cmd({ k: 'noel', n: 2 })"); await calme(pg); o2 = await L(pg, 'Object.assign({}, L.officiel.res)')
        verifie('le même cadeau réclamé une seconde fois au serveur est refusé', o2['stone'] == o1['stone'] and o2['gold'] == o1['gold'] and await L(pg, 'L.erreurs.length') >= 1, [o1, o2])
        verifie('aucune erreur JavaScript pendant tout le parcours', not erreurs, erreurs[:3])
        await nav.close()

procs = demarrer()
try: asyncio.run(main())
finally: arreter(procs)
print('\nNoël au royaume : %d contrôles réussis, %d échoués' % (bilan.ok, len(bilan.ko)))
sys.exit(1 if bilan.ko else 0)
