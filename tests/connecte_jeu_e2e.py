"""Jeu connecté : marchand, objectifs, primes, expédition avec le chevalier, assauts (entraînement et entre deux joueurs),
trophées, bouclier, pillage vu par le défenseur, pertes et réalignement des unités. Navigateur réel, Worker local.
    python3 tests/connecte_jeu_e2e.py
L'expédition attend l'horloge réelle du serveur : compter trois à cinq minutes."""
import asyncio, os, sys
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from banc import *

import secrets
bilan = Bilan(); verifie = bilan.verifie
SUF = secrets.token_hex(2); ATT, DEF = 'Attaquant ' + SUF, 'Defenseur ' + SUF  # le stockage local du Worker survit d'un passage à l'autre : chaque passage a ses propres royaumes
RES = ['food', 'wood', 'stone', 'gold']
OFF = '({ res: L.officiel.res, u: L.officiel.unites, v: L.v, heros: L.officiel.heros, quete: L.officiel.quete || 0, marches: (L.officiel.marches || []).length, assaut: !!L.officiel.assaut, trophees: L.extra.trophees || 0, bouclier: (L.extra.bouclier || 0) > Date.now() })'
ECRAN = "({ res: Object.fromEntries(['food', 'wood', 'stone', 'gold'].map((k) => [k, Math.floor(R.S().res[k])])), u: R.compte(), heros: R.S().hero })"

async def assaut(pg, rival_js):  # marche jusqu'au rival, ouvre l'assaut, donne un ordre, laisse l'assaut se jouer
    await pg.evaluate("(() => { const R = __roe; R.setScene('world'); R.pick({ lancier: 10, archer: 5, catapulte: 0, hero: false }); const n = " + rival_js + "; R.sendMarch(n); window.__m = R.S().w.marches[R.S().w.marches.length - 1]; R.sim(400, () => window.__m.phase === 'go'); })()")
    pret_ = await pg.evaluate("window.__m.phase")
    await pg.evaluate("__roe.launchSiege(window.__m)")
    try: await pg.wait_for_function('!!window.__roe.siege()', timeout=20000)
    except Exception: return {'phase': pret_, 'erreur': await pg.evaluate("document.querySelector('#toast') ? document.querySelector('#toast').textContent : ''")}
    jeu = await pg.evaluate("(() => { const R = __roe, dj = R.S().foe.b.find((b) => b.type === 'donjon'), t0 = R.siege().tick, ok = R.issue({ k: 'a', u: R.units().map((u) => u.id), b: dj.id }); R.sim(200, () => !!R.siege()); const l = R.lastSiege(); return { tour_ordre: t0, ordre_accepte: ok, local: l && { stars: l.stars, frac: l.frac, ticks: l.ticks } }; })()")
    await pg.wait_for_function("!window.__roe.siege() && window.__m.phase !== 'judge'", timeout=40000)
    res = await pg.evaluate("(() => { const d = document.querySelector('#report'); const t = d.textContent; if (d.open) d.close(); return t; })()")
    await pg.evaluate("__roe.sim(400, () => __roe.S().w.marches.includes(window.__m))")  # l'armée rentre
    return {'rapport': res, 'jeu': jeu}

async def main():
    async with async_playwright() as p:
        nav = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        erreurs = []
        async def page():
            ctx = await nav.new_context(); pg = await ctx.new_page(); pg.on('pageerror', lambda e: erreurs.append(str(e))); return ctx, pg
        ca, a = await page()
        if os.environ.get('LENT'): cdp = await ca.new_cdp_session(a); await cdp.send('Emulation.setCPUThrottlingRate', {'rate': int(os.environ['LENT'])})  # machine lente simulée
        await pret(a); await inscrire(a, ATT)
        cd, d = await page(); await pret(d); await inscrire(d, DEF)
        ida, idd = await L(a, 'L.moi.id'), await L(d, 'L.moi.id')
        await a.evaluate("(() => { const s = __roe.S(); s.raid.t = 1e9; s.trade.t = 1e9; })()"); await d.evaluate("(() => { const s = __roe.S(); s.raid.t = 1e9; s.trade.t = 1e9; })()")

        print('Dotation des royaumes d\'essai, réalignement de l\'écran')
        diag('doter', {'id': ida, 'res': {k: 5000 for k in RES}, 'unites': {'lancier': 30, 'archer': 14}, 'age': 2, 'batiments': [['caserne', 14, 14]]})
        diag('doter', {'id': idd, 'res': {k: 4000 for k in RES}, 'batiments': [['maison', 14, 10], ['ferme', 7, 13]]})
        await relire(a); await relire(d)
        o, e = await L(a, OFF), await L(a, ECRAN)
        verifie('l\'écran suit l\'état officiel : 30 lanciers, 14 archers, âge II, caserne, stocks', e['u']['lancier'] == 30 and e['u']['archer'] == 14 and await L(a, 'R.age()') == 2 and await L(a, "R.S().b.some((b) => b.type === 'caserne')") and abs(e['res']['wood'] - o['res']['wood']) <= 1, [o, e])

        print('Marchand')
        await a.wait_for_function('!!window.__lien.L.marchand', timeout=15000)
        avant = (await L(a, OFF))['res']
        of = await a.evaluate("(() => { const R = __roe; R.spawnTrader(); const t = R.trader(); const o = t.offers[0]; const ok = R.doTrade(o); return { ok, o, n: t.offers.length }; })()")
        await calme(a); ap = (await L(a, OFF))['res']; o = of['o']
        verifie('les offres viennent du serveur et l\'échange est validé par lui (stocks officiels débités et crédités)', of['ok'] and of['n'] == 3 and ap[o['a']] == avant[o['a']] - o['n'] and ap[o['b']] == avant[o['b']] + o['m'], [of, avant, ap])
        await a.evaluate("(() => { const R = __roe, o = R.trader().offers[0]; o.left = 9; for (let i = 0; i < 4; i++) R.doTrade(o); })()"); await calme(a)
        ap2 = (await L(a, OFF))['res']; e = await L(a, ECRAN)
        verifie('offre épuisée (3 par passage) : le quatrième échange est refusé, l\'écran revient aux stocks officiels', ap2[o['a']] == avant[o['a']] - 3 * o['n'] and abs(e['res'][o['a']] - ap2[o['a']]) <= 1 and await L(a, 'L.erreurs.length') >= 1, [avant, ap2, e])

        print('Objectifs et primes de combat')
        or0 = (await L(a, OFF))['res']['gold']
        await a.evaluate("(() => { __roe.S().stat.wood = 10; __roe.sim(1); })()"); await calme(a)
        o = await L(a, OFF)
        verifie('objectif 1 validé par le serveur : +20 or officiels', o['quete'] == 1 and o['res']['gold'] == or0 + 20, [or0, o])
        await a.evaluate("(() => { __roe.S().quest = 5; __roe.S().res.gold += 50; window.__lien.lien.cmd({ k: 'quete', n: 5 }); })()"); await calme(a)
        o = await L(a, OFF)
        verifie('objectif réclamé hors d\'ordre : refusé, or officiel inchangé', o['quete'] == 1 and o['res']['gold'] == or0 + 20, o)
        await a.evaluate("(() => { const R = __roe; R.startRaid(); for (const f of R.foes()) f.hp = 0; R.sim(1); })()")
        prime = await L(a, 'L.or'); await calme(a); o = await L(a, OFF)
        verifie('ennemis abattus : la prime est déclarée et créditée par le serveur dans la limite de son plafond', prime >= 5 and or0 + 20 < o['res']['gold'] <= or0 + 20 + min(prime, 300), [prime, or0, o['res']['gold']])
        or1 = o['res']['gold']
        await a.evaluate("window.__lien.lien.prime(50000)"); await a.wait_for_timeout(21000); await calme(a); o = await L(a, OFF); e = await L(a, ECRAN)
        verifie('prime gonflée à la main (50 000) : le serveur n\'accorde que son plafond (300 au plus), l\'écran suit', o['res']['gold'] - or1 <= 300 and abs(e['res']['gold'] - o['res']['gold']) <= 1, [or1, o['res']['gold'], e['res']['gold']])

        print('Expédition avec le chevalier (horloge réelle du serveur)')
        dep = await a.evaluate("(() => { const R = __roe; R.setScene('world'); const n = R.W().nodes.filter((x) => x.type === 'camp').sort((x, y) => x.base - y.base)[0]; R.pick({ lancier: 14, archer: 6, catapulte: 0, hero: true }); R.sendMarch(n); const m = R.S().w.marches[R.S().w.marches.length - 1]; window.__x = m; return { noeud: n.id, total: m.total, hero: m.hero, srv: m.srv }; })()")
        await calme(a); o = await L(a, OFF); m = await a.evaluate('window.__x.off')
        verifie('départ validé : armée et chevalier retirés du royaume officiel, résultat officiel attaché à la marche', dep['srv'] == 1 and o['marches'] == 1 and o['u']['lancier'] == 16 and o['heros']['parti'] and m is not None, [dep, o, m])
        trajet = (m['retour'] - m['depart']) / 1000
        print('    trajet aller et retour : %d s' % trajet)
        avant = o['res']
        await a.wait_for_function("document.querySelector('#report').open || !__roe.S().w.marches.includes(window.__x)", timeout=int(trajet * 600 + 30000))
        rap = await a.evaluate("(() => { const d = document.querySelector('#report'); const t = d.textContent; if (d.open) d.close(); return t; })()")
        verifie('à l\'arrivée, le rapport montre la bataille calculée par le serveur', ('Victoire' in rap) == bool(m['victoire']) and ('Défaite' in rap) != bool(m['victoire']), [rap[:120], m['victoire']])
        await a.wait_for_function("!__roe.S().w.marches.includes(window.__x)", timeout=int(trajet * 600 + 30000)); await a.wait_for_timeout(1500); await relire(a)
        o, e = await L(a, OFF), await L(a, ECRAN)
        butin = m['butin'] or {}
        verifie('au retour : survivants et butin crédités par le serveur, écran identique', o['marches'] == 0 and o['u']['lancier'] == 16 + m['restants']['lancier'] and e['u']['lancier'] == o['u']['lancier'] and e['u']['archer'] == o['u']['archer'] and all(o['res'][k] >= avant[k] + butin.get(k, 0) - (400 if k == 'food' else 0) for k in RES), [m, {'avant': avant, 'apres': o['res']}, o['u'], e['u']])  # nourriture : l'armée mange pendant le trajet (entretien, ROE.06), d'autant plus que la machine est lente
        verifie('chevalier : rentré, expérience officielle égale à celle de l\'écran' + (' (victoire : expérience gagnée)' if m['victoire'] else ''), not o['heros']['parti'] and e['heros']['lvl'] == o['heros']['niv'] and e['heros']['xp'] == o['heros']['xp'] and (not m['victoire'] or o['heros']['xp'] + o['heros']['niv'] > 1), [o['heros'], e['heros']])

        print('Assaut contre un royaume d\'entraînement')
        diag('doter', {'id': ida, 'unites': {'lancier': 20, 'archer': 10}}); await relire(a)
        avant = await L(a, OFF)
        r = await assaut(a, "R.rivals().find((x) => x.bot)")
        await a.wait_for_timeout(500); await relire(a); o, e = await L(a, OFF), await L(a, ECRAN)
        verifie('assaut ouvert et jugé par le serveur, rapport « vérifié », assaut réussi comme à l\'écran', 'rapport' in r and 'vérifié' in r.get('rapport', '') and 'Assaut réussi' in r['rapport'] and r['jeu']['local']['stars'] >= 1, r)
        verifie('butin d\'entraînement crédité par le serveur, sans trophée ; survivants rendus ; écran identique', not o['assaut'] and o['trophees'] == 0 and o['res']['gold'] >= avant['res']['gold'] and e['u']['lancier'] == o['u']['lancier'] and abs(e['res']['gold'] - o['res']['gold']) <= 1, [avant, o, e])

        print('Assaut entre deux joueurs')
        await a.evaluate("window.__lien.L.ciblesT = 0; window.__lien.lien.cibles()"); await a.wait_for_function("window.__lien.L.cibles.length > 0", timeout=10000)
        verifie('le défenseur figure parmi les royaumes attaquables', await L(a, "L.cibles.some((c) => c.id === '" + idd + "') && R.rivals().some((x) => x.id === '" + idd + "')"))
        diag('doter', {'id': ida, 'unites': {'lancier': 20, 'archer': 10}}); await relire(a); await relire(d)
        aa, dd = await L(a, OFF), await L(d, OFF)
        r = await assaut(a, "R.rivals().find((x) => x.id === '" + idd + "')")
        await a.wait_for_timeout(500); await relire(a); await relire(d)
        a2, d2 = await L(a, OFF), await L(d, OFF)
        pris = {k: dd['res'][k] - d2['res'][k] for k in RES}; recu = {k: a2['res'][k] - aa['res'][k] for k in RES}
        verifie('assaut jugé par le serveur : ce que le défenseur perd, l\'attaquant le reçoit, à l\'unité près', 'rapport' in r and sum(pris.values()) > 0 and all(pris[k] == recu[k] for k in RES if k != 'food') and 0 <= pris['food'] - recu['food'] <= 200, [pris, recu, r])  # nourriture : l'entretien de l'armée de l'attaquant court entre les deux relevés
        verifie('trophées de l\'attaquant et bouclier du défenseur, affichés dans la pastille', a2['trophees'] >= 10 and d2['bouclier'] and 'trophées' in await a.inner_text('#lienBtn') and 'bouclier' in await d.inner_text('#lienBtn'), [a2['trophees'], d2['bouclier'], await a.inner_text('#lienBtn'), await d.inner_text('#lienBtn')])
        await d.click('#lienBtn'); txt = await d.inner_text('#lienDlg'); await d.click('[data-l=fermer]')
        verifie('le défenseur voit le pillage dans son journal et son bouclier dans le panneau', 'Pillé par ' + ATT in txt and 'actif encore' in txt, txt[-400:])
        e = await L(d, ECRAN)
        verifie('écran du défenseur : stocks officiels après pillage', all(abs(e['res'][k] - d2['res'][k]) <= 1 for k in RES), [e['res'], d2['res']])
        await a.evaluate("window.__lien.L.ciblesT = 0; window.__lien.lien.cibles()"); await a.wait_for_timeout(1500)
        verifie('sous bouclier, le défenseur n\'est plus proposé comme cible', not await L(a, "L.cibles.some((c) => c.id === '" + idd + "')"))

        print('Pertes et réalignement des unités')
        u0 = (await L(d, OFF))['u']['villageois']
        await d.evaluate("(() => { const R = __roe; const v = R.units().find((u) => u.type === 'villageois'); R.units().splice(R.units().indexOf(v), 1); })()"); await d.wait_for_timeout(21000); await calme(d)
        verifie('villageois tombé à l\'écran : le royaume officiel le perd aussi, il ne réapparaît pas', (await L(d, OFF))['u']['villageois'] == u0 - 1 and (await L(d, ECRAN))['u']['villageois'] == u0 - 1, [u0, await L(d, OFF), await L(d, ECRAN)])
        await d.evaluate("(() => { const R = __roe; for (let i = 0; i < 6; i++) R.spawn('lancier', 12, 13); })()"); await d.wait_for_timeout(21000); await calme(d)
        verifie('unités ajoutées à la main : retirées de l\'écran, le royaume officiel n\'en a aucune', (await L(d, OFF))['u']['lancier'] == 0 and (await L(d, ECRAN))['u']['lancier'] == 0, [await L(d, OFF), await L(d, ECRAN)])
        b0 = await L(d, 'L.officiel.b.length')
        await d.evaluate("(() => { const R = __roe, b = R.S().b.find((x) => x.type === 'maison'); R.detruire(b); })()"); await calme(d)
        verifie('bâtiment abattu par un raid : retiré aussi du royaume officiel, sans remboursement', await L(d, 'L.officiel.b.length') == b0 - 1 and await L(d, 'R.S().b.length') == b0 - 1, [b0, await L(d, 'L.officiel.b.length')])
        st = diag('integrite', {'prefixe': 'test-j-'})
        verifie('intégrité économique des royaumes des joueurs : le grand livre redonne les stocks officiels, butin débité égal au butin crédité', st.get('nb_ecarts') == 0 and st['butin']['pris'] == st['butin']['credite'] and st.get('valeurs_negatives') in (0, []), st)
        verifie('aucune erreur JavaScript pendant tout le parcours', not erreurs, erreurs[:3])
        await nav.close()

procs = demarrer()
try: asyncio.run(main())
finally: arreter(procs)
print('\nmode connecté, jeu : %d contrôles réussis, %d échoués' % (bilan.ok, len(bilan.ko)))
sys.exit(1 if bilan.ko else 0)
