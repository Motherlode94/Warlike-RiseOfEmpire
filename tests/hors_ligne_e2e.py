"""Progression hors ligne (ROE.05) : royaume local, puis royaume connecté crédité par le serveur.
    python3 tests/hors_ligne_e2e.py
Règle : 1 % de la cadence de pointe, à partir de 5 minutes, 8 heures au plus. Trois villageois au bois pendant 2 h : 270 de bois."""
import asyncio, json, os, sys
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from banc import *

bilan = Bilan(); verifie = bilan.verifie
RECULE = "(sec) => { const k = Object.keys(localStorage).find((x) => x === __roe.keys.SAVE_KEY); const s = JSON.parse(localStorage.getItem(k)); s.t -= sec * 1000; localStorage.setItem(k, JSON.stringify(s)); }"
async def main():
    async with async_playwright() as p:
        nav = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); erreurs = []
        async def page():
            ctx = await nav.new_context(); pg = await ctx.new_page(); pg.on('pageerror', lambda e: erreurs.append(str(e))); return ctx, pg
        async def retour(pg, sec):  # sauvegarde, recule l'horloge de la sauvegarde, recharge sans laisser la page la réécrire
            await pg.evaluate("__roe.S().raid.t = 1e9; __roe.save()"); r0 = await pg.evaluate("Object.assign({}, __roe.S().res)"); await pg.evaluate(RECULE, sec)
            await pg.evaluate("__roe.setStore(null)"); await pg.reload(); await pg.wait_for_function('window.__roe'); await pg.wait_for_timeout(900)
            return r0, await pg.evaluate("Object.assign({}, __roe.S().res)"), await pg.evaluate("__roe.absenceNote()"), await pg.inner_text('#toast')
        print('Royaume local')
        c, pg = await page(); await pg.goto(JEU + '/?evenement=non'); await pg.wait_for_function('window.__roe'); await pg.wait_for_timeout(500)
        r0, r1, note, _ = await retour(pg, 7200)
        verifie('villageois sans tâche : deux heures d\'absence ne rapportent rien', r1 == r0 and note == '', [r0, r1, note])
        await pg.evaluate(BOIS); await pg.wait_for_timeout(300)
        r0, r1, note, toast = await retour(pg, 120)
        verifie('deux minutes d\'absence : rien (seuil de cinq minutes)', round(r1['wood'] - r0['wood']) == 0 and note == '', [r0, r1, note])
        r0, r1, note, toast = await retour(pg, 7200)
        verifie('trois villageois au bois, deux heures : +270 de bois, annoncé au retour', round(r1['wood'] - r0['wood']) == 270 and r1['food'] == r0['food'] and '2 h 00' in note and '+270 bois' in note and '+270 bois' in toast, [r0, r1, note, toast])
        r0, r1, note, _ = await retour(pg, 100 * 3600)
        verifie('cent heures d\'absence : plafonné à huit heures (+1080 de bois)', round(r1['wood'] - r0['wood']) == 1080 and '8 h 00' in note, [r0, r1, note])
        await c.close()

        print('Capacité de stockage à l\'écran (PC, téléphone, tablette)')
        for nom, profil in (('PC', None), ('téléphone Android', 'Pixel 7'), ('tablette', 'Galaxy Tab S4')):
            ctx = await nav.new_context(**(p.devices[profil] if profil else {})); pg = await ctx.new_page(); pg.on('pageerror', lambda e: erreurs.append(str(e)))
            await pg.goto(JEU + '/?evenement=non'); await pg.wait_for_function('window.__roe'); await pg.wait_for_timeout(500)
            avant = await pg.evaluate("document.querySelector('#res [data-res=wood]').className")
            await pg.evaluate("__roe.S().res.wood = 2000"); await pg.wait_for_function("document.querySelector('#res [data-res=wood]').classList.contains('plein')", timeout=5000)
            v = await pg.evaluate("(() => { const e = document.querySelector('#res [data-res=wood]'), r = e.getBoundingClientRect(); return { texte: e.textContent, label: e.getAttribute('aria-label'), dans: r.right <= innerWidth && r.bottom <= innerHeight && r.width > 30, fond: getComputedStyle(e).backgroundColor, fondAutre: getComputedStyle(document.querySelector('#res [data-res=food]')).backgroundColor, couleurAutre: getComputedStyle(document.querySelector('#res [data-res=food]')).color, couleur: getComputedStyle(e).color }; })()")
            if profil is None: await pg.screenshot(path='/tmp/hud.png', clip={'x': 0, 'y': 0, 'width': 700, 'height': 110})
            await pg.click('#res [data-res=wood]'); toast = await pg.inner_text('#toast')
            verifie(nom + ' : pastilles sombres comme avant, texte doré et mention « max » seulement quand la réserve est pleine, et un toucher donne le stock, la capacité et ce qui l\'agrandit', 'plein' not in avant and v['fond'] == 'rgba(22, 34, 31, 0.88)' and v['fondAutre'] == v['fond'] and v['couleur'] == 'rgb(232, 185, 58)' and v['couleurAutre'] != v['couleur'] and 'max' in v['texte'] and 'réserve pleine' in v['label'] and v['dans'] and '2000 sur 2000' in toast and 'scierie +2000' in toast, [avant, v, toast])
            await ctx.close()

        print('Royaume connecté : le serveur crédite l\'absence')
        c, pg = await page(); await pret(pg); await inscrire(pg, 'Absent'); ident = await L(pg, 'L.moi.id')
        await pg.evaluate("__roe.S().raid.t = 1e9"); await pg.evaluate(BOIS)
        await pg.wait_for_function('window.__lien.L.officiel.res.wood > 200 && !!window.__lien.L.officiel.mix', timeout=120000)
        diag('absence', {'id': ident, 'secondes': 120}); await relire(pg); o0 = await L(pg, '({ bois: L.officiel.res.wood, abs: L.officiel.absence || null })')
        verifie('deux minutes d\'absence : aucun crédit du serveur', o0['abs'] is None, o0)
        diag('absence', {'id': ident, 'secondes': 7200}); await relire(pg)
        o1 = await L(pg, '({ bois: L.officiel.res.wood, abs: L.officiel.absence || null, journal: L.journal.map((x) => x.texte), ecran: Math.floor(R.S().res.wood), attente: L.recolte.wood })')
        verifie('deux heures d\'absence : +270 de bois crédités par le serveur (trois villageois officiels, tous au bois)', o1['abs'] and o1['abs']['gain'] == {'wood': 270} and o1['abs']['duree'] == 7200 and o1['bois'] - o0['bois'] >= 270, [o0, o1])
        verifie('annoncé une fois dans le journal, écran aligné sur les stocks officiels', any('+270 bois' in t for t in o1['journal']) and abs(o1['ecran'] - o1['bois'] - o1['attente']) <= 2, o1)
        await relire(pg); o2 = await L(pg, '({ abs: L.officiel.absence.quand, journal: L.journal.length })')
        verifie('une nouvelle lecture ne crédite ni n\'annonce rien de plus', o2['abs'] == o1['abs']['quand'] and o2['journal'] == len(o1['journal']), o2)
        diag('absence', {'id': ident, 'secondes': 100 * 3600}); await relire(pg); o3 = await L(pg, 'L.officiel.absence')
        verifie('cent heures d\'absence : plafonné à huit heures (+1080 de bois)', o3['gain'] == {'wood': 1080} and o3['duree'] == 8 * 3600, o3)
        st = diag('integrite', {'prefixe': 'test-j-'})
        verifie('intégrité économique : le grand livre redonne les stocks officiels', st.get('nb_ecarts') == 0, st.get('nb_ecarts'))
        verifie('aucune erreur JavaScript pendant tout le parcours', not erreurs, erreurs[:3])
        await nav.close()

procs = demarrer()
try: asyncio.run(main())
finally: arreter(procs)
print('\nprogression hors ligne : %d contrôles réussis, %d échoués' % (bilan.ok, len(bilan.ko)))
sys.exit(1 if bilan.ko else 0)
