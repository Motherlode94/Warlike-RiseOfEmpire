"""Menu de test (?triche) : outils réservés au royaume hors ligne.
    python3 tests/triche_e2e.py
Sans ?triche rien n'est chargé ; avec, chaque outil fait ce qu'il annonce ; en mode connecté, tout est refusé."""
import asyncio, os, sys
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from banc import *

bilan = Bilan(); verifie = bilan.verifie
async def main():
    async with async_playwright() as p:
        nav = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); erreurs = []
        async def ouvrir(url, profil=None):
            ctx = await nav.new_context(**(p.devices[profil] if profil else {})); pg = await ctx.new_page(); pg.on('pageerror', lambda e: erreurs.append(str(e)))
            await pg.goto(url); await pg.wait_for_function('window.__roe'); await pg.wait_for_timeout(600); return ctx, pg
        async def outil(pg, t):
            if not await pg.evaluate("document.querySelector('#triDlg').open"): await pg.click('#triBtn')
            await pg.click('#triDlg [data-t="%s"]' % t); return await pg.inner_text('#triDlg [role=status]')
        E = lambda pg, js: pg.evaluate(js)

        print('Sans ?triche')
        c, pg = await ouvrir(JEU + '/?evenement=non')
        verifie('aucun bouton ni script de test pour un joueur ordinaire', await E(pg, "!document.querySelector('#triBtn') && !window.__triche && ![...document.scripts].some((s) => /triche/.test(s.src))"))
        await c.close()

        print('Avec ?triche, royaume hors ligne')
        c, pg = await ouvrir(JEU + '/?evenement=non&triche')
        await E(pg, "__roe.S().raid.t = 1e9")
        verifie('bouton « Test » affiché, royaume non marqué au départ', await E(pg, "!!document.querySelector('#triBtn') && __roe.triche.ok() && !__roe.triche.marque()"))
        r0 = await E(pg, "Object.assign({}, __roe.S().res)"); dit = await outil(pg, 'ressources'); r1 = await E(pg, "Object.assign({}, __roe.S().res)")
        verifie('+1 000 de chaque ressource, confirmé à l\'écran', all(round(r1[k] - r0[k]) == 1000 for k in r0) and 'Fait' in dit, [r0, r1, dit])
        verifie('le royaume porte la marque, y compris dans la sauvegarde', await E(pg, "__roe.triche.marque() && JSON.parse(localStorage.getItem(__roe.keys.SAVE_KEY)).triche === true"))
        await outil(pg, 'remplir'); verifie('remplir : chaque réserve à sa capacité', await E(pg, "['food','wood','stone','gold'].every((k) => __roe.S().res[k] >= __roe.stockMax(k))"))
        await outil(pg, 'vider'); verifie('vider : plus rien', await E(pg, "['food','wood','stone','gold'].every((k) => __roe.S().res[k] === 0)"))
        nA = await E(pg, "__roe.units().filter((u) => u.type === 'villageois').length")
        await outil(pg, 'ressources'); refus = await E(pg, "__roe.actions.former(__roe.S().b[0], 'villageois')"); await outil(pg, 'finir')
        n2 = await E(pg, "({ v: __roe.units().filter((u) => u.type === 'villageois').length, q: __roe.S().b[0].q.length })")
        verifie('finir : la formation en cours sort tout de suite', refus is None and n2['v'] == nA + 1 and n2['q'] == 0, [refus, n2])
        n0 = await E(pg, "({ v: __roe.units().filter((u) => u.type === 'villageois').length, a: __roe.armyCount() })")
        for t in ('villageois', 'lancier', 'archer', 'catapulte'): await outil(pg, t)
        n1 = await E(pg, "({ v: __roe.units().filter((u) => u.type === 'villageois').length, l: __roe.armyCount('lancier'), ar: __roe.armyCount('archer'), c: __roe.armyCount('catapulte') })")
        verifie('+5 villageois, +5 lanciers, +5 archers, +2 catapultes', n1['v'] - n0['v'] == 5 and n1['l'] == 5 and n1['ar'] == 5 and n1['c'] == 2, [n0, n1])
        for i in (2, 3, 4):
            await outil(pg, 'age'); verifie('âge suivant : âge %d' % i, await E(pg, "__roe.age()") == i)
        await outil(pg, 'age'); verifie('pas de cinquième âge', await E(pg, "__roe.age()") == 4)
        await outil(pg, 'recherches'); verifie('toutes les recherches acquises', await E(pg, "Object.keys(__roe.TECH).every((k) => __roe.TECH_ACQUISE(k))"))
        await outil(pg, 'carte'); verifie('carte entièrement révélée', await E(pg, "__roe.explored().every((x) => x === 1)"))
        await E(pg, "__roe.units().forEach((u) => { u.hp = 1; })"); await outil(pg, 'soigner'); verifie('tout soigner', await E(pg, "__roe.units().every((u) => u.hp >= __roe.hpOf(u.type))"))
        h0 = await E(pg, "__roe.S().hero.lvl"); await outil(pg, 'heros'); verifie('chevalier : un niveau de plus', await E(pg, "__roe.S().hero.lvl") == h0 + 1)
        k0 = await E(pg, "__roe.S().raid.n"); await outil(pg, 'raid'); await pg.wait_for_function("__roe.S().raid.n === %d" % (k0 + 1), timeout=8000)
        verifie('raid déclenché : des assaillants sur le terrain', await E(pg, "__roe.foes().some((f) => f.mode === 'raid')"))
        await outil(pg, 'paix'); verifie('assaillants chassés, la garnison ennemie reste', await E(pg, "!__roe.foes().some((f) => f.mode !== 'guard') && __roe.foes().length > 0"))
        await pg.click('#triDlg [data-t=fermer]'); await E(pg, "__roe.S().raid.t = 1e6"); await pg.wait_for_timeout(300)
        a = await E(pg, "__roe.S().raid.t"); await pg.wait_for_timeout(2000); b = await E(pg, "__roe.S().raid.t")
        await pg.click('#triBtn'); await pg.click('#triDlg [data-v="10"]'); await pg.click('#triDlg [data-t=fermer]')
        a2 = await E(pg, "__roe.S().raid.t"); await pg.wait_for_timeout(2000); b2 = await E(pg, "__roe.S().raid.t")
        verifie('vitesse ×10 : le temps du jeu passe bien plus vite (au moins ×5 mesuré)', (a2 - b2) > 5 * (a - b) > 0, [a - b, a2 - b2])
        await pg.click('#triBtn'); await pg.click('#triDlg [data-v="1"]')
        await E(pg, BOIS); await pg.wait_for_timeout(400); await outil(pg, 'vider'); w0 = await E(pg, "__roe.S().res.wood"); dit = await outil(pg, 'absence:8'); w1 = await E(pg, "__roe.S().res.wood"); note = await E(pg, "__roe.absenceNote()")
        verifie('absence de 8 h : le gain hors ligne est crédité et annoncé', w1 - w0 >= 300 and '8 h' in note, [w0, w1, note])
        await pg.click('#triDlg [data-t=fermer]'); await c.close()

        print('Téléphone Android (profil émulé)')
        c, pg = await ouvrir(JEU + '/?evenement=non&triche', 'Pixel 7'); await pg.click('#triBtn'); await pg.wait_for_timeout(300)
        g = await E(pg, "(() => { const d = document.querySelector('#triDlg').getBoundingClientRect(), b = [...document.querySelectorAll('#triDlg button')].map((x) => x.getBoundingClientRect().height); return { l: d.left, r: d.right, t: d.top, b: d.bottom, w: innerWidth, h: innerHeight, min: Math.min(...b), n: b.length }; })()")
        verifie('le menu tient dans l\'écran, boutons d\'au moins 44 px', g['l'] >= 0 and g['r'] <= g['w'] and g['t'] >= 0 and g['b'] <= g['h'] and g['min'] >= 44, g)
        await pg.screenshot(path='/tmp/triche-mobile.png'); await c.close()

        print('Royaume en ligne et mode connecté : refus')
        c, pg = await ouvrir(JEU + '/?evenement=non&triche')
        r0 = await E(pg, "Object.assign({}, __roe.S().res)")
        v = await E(pg, "(() => { const L = { cmd() {}, recolte() {}, prime() {}, perte() {}, maintenant: () => Date.now(), sync() {} }; __roe.lier(L); const r = { ok: __roe.triche.ok(), refus: __roe.triche.faire('ressources'), vitesse: __roe.triche.vitesse(10) }; __roe.lier(null); return r; })()")
        r1 = await E(pg, "Object.assign({}, __roe.S().res)")
        verifie('jeu relié au serveur : outils refusés, stocks inchangés, vitesse normale', v['ok'] is False and isinstance(v['refus'], str) and v['vitesse'] == 1 and all(round(r1[k]) >= round(r0[k]) and r1[k] - r0[k] < 50 for k in r0), [v, r0, r1])
        await pg.click('#triBtn'); 
        await c.close()
        verifie('aucune erreur JavaScript pendant tout le parcours', not erreurs, erreurs[:3])
        await nav.close()

procs = demarrer()
try: asyncio.run(main())
finally: arreter(procs)
print('\nmenu de test : %d contrôles réussis, %d échoués' % (bilan.ok, len(bilan.ko)))
sys.exit(1 if bilan.ko else 0)
