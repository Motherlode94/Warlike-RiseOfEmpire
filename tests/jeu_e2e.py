"""Scénarios du jeu (index.html?test) et duel en ligne 0.9.1 (index.html?duel), joués dans un vrai navigateur.
    python3 tests/jeu_e2e.py"""
import asyncio, os, re, sys
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from banc import *

echecs = []
async def main():
    async with async_playwright() as p:
        nav = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for q, motif in (('?test', r'(\d+) scénarios réussis sur (\d+)'), ('?duel', r'(\d+) contrôles réussis sur (\d+)')):
            pg = await nav.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(JEU + '/' + q); await pg.wait_for_function('window.__testResult', timeout=300000)
            txt = await pg.evaluate("document.getElementById('testOut').innerText")
            m = re.search(motif, txt)
            print(q, ':', m.group(0) if m else 'bilan introuvable', '· erreurs JavaScript :', len(errs))
            for l in txt.split('\n'):
                if '✗' in l: print('   ', l)
            if not m or m.group(1) != m.group(2) or errs: echecs.append(q)
            await pg.close()
        await nav.close()

procs = demarrer()
try: asyncio.run(main())
finally: arreter(procs)
sys.exit(1 if echecs else 0)
