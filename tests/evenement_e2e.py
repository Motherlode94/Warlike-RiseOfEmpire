"""Noël au royaume : décor, cadeaux, version publique hors saison, et validation par le serveur en mode connecté.
    python3 tests/evenement_e2e.py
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
        verifie('ni neige, ni bouton, ni script de Noël', await pg.evaluate("!window.__evenement && !document.getElementById('meteo') && !document.getElementById('evBtn') && !__roe.evenement.actif"))
        verifie('aucun cadeau ne peut être ouvert hors saison', await pg.evaluate("(() => { const s = __roe.S(); s.stat.wood += 999; return __roe.evenement.prendre(0) === false; })()"))
        await c.close()
        for nom, profil in (('PC', None), ('téléphone Android', 'Pixel 7'), ('tablette', 'Galaxy Tab S4')):
            print('Décor et cadeaux, ' + nom)
            c, pg = await page(profil); await pg.goto(JEU + '/?noel=oui'); await pg.wait_for_function('window.__roe && window.__evenement', timeout=15000); await pg.wait_for_timeout(800)
            v = await pg.evaluate("(() => { const b = document.getElementById('evBtn').getBoundingClientRect(), n = document.getElementById('meteo'); return { neige: n.width > 0 && getComputedStyle(n).pointerEvents === 'none', btn: b.width >= 44 && b.height >= 40 && b.right <= innerWidth && b.bottom <= innerHeight, texte: document.getElementById('evBtn').textContent }; })()")
            verifie(nom + ' : neige affichée sans gêner le toucher, bouton « Noël » visible et assez grand', v['neige'] and v['btn'] and v['texte'].startswith('Noël'), v)
            if profil is None: await pg.screenshot(path='/tmp/noel.png')
            r0 = await pg.evaluate("Object.assign({}, __roe.S().res)")
            pas = await pg.evaluate("__roe.evenement.prendre(0)")
            await pg.evaluate("(() => { __roe.S().stat.wood += 150; window.__evenement.peindre(); })()"); await pg.wait_for_timeout(200)
            await pg.click('#evBtn'); await pg.click('#evDlg [data-n=\"0\"]'); r1 = await pg.evaluate("Object.assign({}, __roe.S().res)")
            encore = await pg.evaluate("__roe.evenement.prendre(0)"); txt = await pg.inner_text('#evDlg'); await pg.click('#evDlg [data-n=fermer]')
            verifie(nom + ' : cadeau refusé avant l\'objectif, ouvert une fois atteint (+80 nourriture, +40 or, plus 20 or du premier objectif du jeu atteint du même coup), jamais deux fois', pas is False and encore is False and round(r1['food'] - r0['food']) == 80 and round(r1['gold'] - r0['gold']) in (40, 60) and 'Cadeau ouvert' in txt, [pas, encore, r0, r1])
            await pg.wait_for_timeout(1200); await pg.reload(); await pg.wait_for_function('window.__roe && window.__evenement'); 
            verifie(nom + ' : après rechargement, le cadeau reste ouvert', await pg.evaluate("__roe.evenement.etat().pris.includes(0) && __roe.evenement.prendre(0) === false"))
            await c.close()
        print('Mode connecté : objectifs et récompenses décidés par le serveur' + ('' if SAISON else ' (hors saison aujourd\'hui : il doit tout refuser)'))
        c, pg = await page(); await pg.goto(URL + '&noel=oui'); await pg.wait_for_function('window.__roe && window.__lien && window.__evenement'); await inscrire(pg, 'Noel')
        ident = await L(pg, 'L.moi.id'); o0 = await L(pg, 'Object.assign({}, L.officiel.res)')
        if SAISON:
            verifie('le serveur a ouvert l\'édition du royaume et tient ses propres compteurs', await L(pg, "L.officiel.ev && L.officiel.ev.id === 'noel' && L.officiel.stat.trained === 0"), await L(pg, '[L.officiel.ev, L.officiel.stat]'))
        faux = await pg.evaluate("(() => { __roe.evenement.etat(); __roe.S().stat.trained += 3; return __roe.evenement.prendre(2); })()")
        await pg.evaluate("window.__lien.lien.cmd({ k: 'evenement', id: 'noel', n: 2 })"); await calme(pg); o1 = await L(pg, 'Object.assign({}, L.officiel.res)')
        verifie('compteur gonflé dans le navigateur : le panneau ne propose rien, et la récompense réclamée de force est refusée par le serveur', faux is False and o1['stone'] == o0['stone'] and o1['gold'] == o0['gold'] and await L(pg, 'L.erreurs.length') >= 1, [faux, o0, o1, await L(pg, 'L.erreurs[0]')])
        if SAISON:
            print('    trois formations réelles, menées à terme par le serveur')
            diag('doter', {'id': ident, 'res': {'food': 400}, 'batiments': [['maison', 14, 14]]}); await relire(pg)
            await pg.evaluate("(() => { const dj = __roe.S().b[0]; for (let i = 0; i < 3; i++) window.__lien.lien.cmd({ k: 'former', u: 'villageois' }, dj); })()"); await calme(pg)
            for _ in range(40):
                await pg.wait_for_timeout(3000); await relire(pg)
                if await L(pg, 'L.officiel.stat.trained') >= 3: break
            av = await pg.evaluate("__roe.evenement.avance()[2]"); o2 = await L(pg, 'Object.assign({}, L.officiel.res)')
            verifie('les trois formations terminées sont comptées par le serveur, et le panneau affiche sa progression', await L(pg, 'L.officiel.stat.trained') == 3 and av['n'] == 3 and not av['pris'], [await L(pg, 'L.officiel.stat'), av])
            pris = await pg.evaluate("__roe.evenement.prendre(2)"); await calme(pg); o3 = await L(pg, 'Object.assign({}, L.officiel.res)')
            verifie('récompense accordée par le serveur : +60 pierre, +60 or, écran identique', pris is True and o3['stone'] - o2['stone'] == 60 and o3['gold'] - o2['gold'] == 60 and abs(await L(pg, 'R.S().res.stone') - o3['stone']) <= 1, [pris, o2, o3])
            await pg.evaluate("window.__lien.lien.cmd({ k: 'evenement', id: 'noel', n: 2 })"); await calme(pg); o4 = await L(pg, 'Object.assign({}, L.officiel.res)')
            verifie('la même récompense réclamée une seconde fois est refusée', o4['stone'] == o3['stone'] and o4['gold'] == o3['gold'], [o3, o4])
            st = diag('integrite', {'prefixe': 'test-j-'})
            verifie('intégrité économique : le grand livre redonne les stocks officiels', st.get('nb_ecarts') == 0, st.get('nb_ecarts'))
        verifie('aucune erreur JavaScript pendant tout le parcours', not erreurs, erreurs[:3])
        await nav.close()

procs = demarrer()
try: asyncio.run(main())
finally: arreter(procs)
print('\névénements de saison : %d contrôles réussis, %d échoués' % (bilan.ok, len(bilan.ko)))
sys.exit(1 if bilan.ko else 0)
