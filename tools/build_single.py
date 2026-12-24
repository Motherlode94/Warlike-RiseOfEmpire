#!/usr/bin/env python3
"""Aperçu de développement : assemble le jeu en un seul fichier HTML, dist/rise-of-empire.html.

Le produit est l'application Android ; ce fichier sert seulement à tester vite sans compiler."""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = os.path.join(ROOT, 'www')
rd = lambda *p: open(os.path.join(W, *p), encoding='utf-8').read()

manifest = json.loads(rd('assets', 'manifest.json'))
src = {k: rd('assets', 'sprites', v['file']) for k, v in manifest['sprites'].items()}
html = rd('index.html')
html = re.sub(r'<link rel="(manifest|icon)"[^>]*>\n', '', html)
html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + rd('style.css') + '</style>')
html = html.replace('<script src="assets/manifest.js"></script>',
                    '<script>window.MANIFEST = %s;\nwindow.SPRITE_SRC = %s;</script>' % (
                        json.dumps(manifest, ensure_ascii=False), json.dumps(src, ensure_ascii=False).replace('</', '<\\/')))
html = html.replace('<script src="game.js"></script>', '<script>\n' + rd('game.js') + '</script>')
html = html.replace('</title>', '</title>\n<meta name="claude:search" content="Prototype jouable de Warlike – Rise of Empire, un jeu de stratégie et de gestion médiéval en vue isométrique pour écran tactile. On déplace la carte au doigt, on construit maisons, fermes, scieries, carrières, caserne et tour, on récolte bois et pierre et on forme des soldats. Style city builder mobile en aplats colorés.">', 1)
os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
out = os.path.join(ROOT, 'dist', 'rise-of-empire.html')
open(out, 'w', encoding='utf-8').write(html)
print(out, len(html) // 1024, 'Ko')
