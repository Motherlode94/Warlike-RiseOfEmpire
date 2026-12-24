#!/usr/bin/env python3
"""Génère les sprites SVG isométriques (bâtiments, véhicules, props) du kit de départ.

Usage : python3 tools/gen_assets.py
Sortie : assets/sprites/*.svg + assets/manifest.json + assets/manifest.js

Projection : 2:1 (une tuile = losange 128 x 64 px). Monde en px :
ecran_x = ox + (x - y) ; ecran_y = oy + (x + y) / 2 - z. Une tuile couvre x, y dans [-32, 32].
La couleur de faction (#c8452f) n'est jamais melangee : le jeu la remplace a la volee.
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'sprites')

INK = '#14201c'
FACTION = '#c8452f'
STONE, STONE_D = '#c3ccd0', '#8d979b'
WOOD, WOOD_D = '#9a6a3c', '#6e4826'
CREAM, THATCH, GOLD, METAL = '#e9dcc0', '#d1a955', '#e8b93a', '#aab4b8'
PINE, LEAF, DIRT, WHEAT = '#3f7a4a', '#5f9a4f', '#a97c4a', '#e3c468'


def shade(c, f):
    v = [int(c[i:i + 2], 16) for i in (1, 3, 5)]
    v = [x * f for x in v] if f <= 1 else [x + (255 - x) * (f - 1) for x in v]
    return '#%02x%02x%02x' % tuple(max(0, min(255, int(round(x)))) for x in v)


def hull(pts):
    pts = sorted(set(pts))
    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


class Sprite:
    def __init__(self, w, h, ox, oy):
        self.w, self.h, self.ox, self.oy, self.el, self.sw = w, h, ox, oy, [], 3

    def P(self, x, y, z=0):
        return (round(self.ox + (x - y), 1), round(self.oy + (x + y) / 2 - z, 1))

    def emit(self, shape, fill, f=1.0, stroke=True, sw=None):
        sw = sw or self.sw
        st = ' stroke="%s" stroke-width="%g" stroke-linejoin="round"' % (INK, sw) if stroke else ''
        if fill == FACTION:
            self.el.append('<%s fill="%s"%s/>' % (shape, FACTION, st))
            if f < 1:
                self.el.append('<%s fill="#000" opacity="%g"/>' % (shape, round(1 - f, 2)))
            elif f > 1:
                self.el.append('<%s fill="#fff" opacity="%g"/>' % (shape, round(f - 1, 2)))
        else:
            self.el.append('<%s fill="%s"%s/>' % (shape, shade(fill, f), st))

    def poly2(self, pts, fill, f=1.0, **k):
        self.emit('polygon points="%s"' % ' '.join('%g,%g' % p for p in pts), fill, f, **k)

    def poly(self, pts3, fill, f=1.0, **k):
        self.poly2([self.P(*p) for p in pts3], fill, f, **k)

    def ground(self, x0, y0, x1, y1, op=0.28):
        pts = ' '.join('%g,%g' % self.P(*p) for p in [(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
        self.el.append('<polygon points="%s" fill="#0b1512" opacity="%g"/>' % (pts, op))

    def box(self, x0, y0, z0, x1, y1, z1, c, top=None):
        self.poly([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], c, 0.92)
        self.poly([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], c, 0.72)
        self.poly([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], top or c, 1.0 if top else 1.12)

    def quadL(self, xa, xb, za, zb, y, c, f=1.0, **k):
        self.poly([(xa, y, za), (xb, y, za), (xb, y, zb), (xa, y, zb)], c, f, **k)

    def quadR(self, ya, yb, za, zb, x, c, f=1.0, **k):
        self.poly([(x, ya, za), (x, yb, za), (x, yb, zb), (x, ya, zb)], c, f, **k)

    def gable(self, x0, y0, x1, y1, z, h, c, axis='x', wall=None, o=4, mid=None):
        if axis == 'x':
            ym = (y0 + y1) / 2
            dz = o * h / ((y1 - y0) / 2)
            self.poly([(x0 - o, y0 - o, z - dz), (x1 + o, y0 - o, z - dz), (x1 + o, ym, z + h), (x0 - o, ym, z + h)], c, 0.6)
            if mid:
                mid()
            if wall:
                self.poly([(x1, y0, z), (x1, y1, z), (x1, ym, z + h)], wall, 0.72)
            self.poly([(x0 - o, y1 + o, z - dz), (x1 + o, y1 + o, z - dz), (x1 + o, ym, z + h), (x0 - o, ym, z + h)], c, 1.0)
        else:
            xm = (x0 + x1) / 2
            dz = o * h / ((x1 - x0) / 2)
            self.poly([(x0 - o, y0 - o, z - dz), (x0 - o, y1 + o, z - dz), (xm, y1 + o, z + h), (xm, y0 - o, z + h)], c, 0.6)
            if mid:
                mid()
            if wall:
                self.poly([(x0, y1, z), (x1, y1, z), (xm, y1, z + h)], wall, 0.92)
            self.poly([(x1 + o, y0 - o, z - dz), (x1 + o, y1 + o, z - dz), (xm, y1 + o, z + h), (xm, y0 - o, z + h)], c, 0.8)

    def hip(self, x0, y0, x1, y1, z, h, c, o=4):
        a = ((x0 + x1) / 2, (y0 + y1) / 2, z + h)
        x0, y0, x1, y1 = x0 - o, y0 - o, x1 + o, y1 + o
        self.poly([(x0, y0, z), (x1, y0, z), a], c, 0.6)
        self.poly([(x0, y0, z), (x0, y1, z), a], c, 0.6)
        self.poly([(x0, y1, z), (x1, y1, z), a], c, 1.0)
        self.poly([(x1, y0, z), (x1, y1, z), a], c, 0.8)

    def cyl(self, x, y, z0, z1, r, c, top=None, cap=True):
        cx, cy0 = self.P(x, y, z0)
        cy1 = self.P(x, y, z1)[1]
        rx = round(r * 1.414, 1)
        ry = round(rx / 2, 1)
        self.emit('path d="M%g,%g L%g,%g A%g,%g 0 0 0 %g,%g L%g,%g A%g,%g 0 0 1 %g,%gZ"' % (
            cx - rx, cy1, cx - rx, cy0, rx, ry, cx + rx, cy0, cx + rx, cy1, rx, ry, cx - rx, cy1), c)
        self.el.append('<path d="M%g,%g L%g,%g A%g,%g 0 0 0 %g,%g L%g,%g A%g,%g 0 0 1 %g,%gZ" fill="#000" opacity=".2"/>' % (
            cx, cy1 + ry, cx, cy0 + ry, rx, ry, cx + rx, cy0, cx + rx, cy1, rx, ry, cx, cy1 + ry))
        if cap:
            self.emit('ellipse cx="%g" cy="%g" rx="%g" ry="%g"' % (cx, cy1, rx, ry), top or c, 1.0 if top else 1.12)

    def cone(self, x, y, z, h, r, c):
        cx, cy = self.P(x, y, z)
        ax, ay = self.P(x, y, z + h)
        rx = round(r * 1.414, 1)
        ry = round(rx / 2, 1)
        self.emit('path d="M%g,%g A%g,%g 0 0 0 %g,%g L%g,%gZ"' % (cx - rx, cy, rx, ry, cx + rx, cy, ax, ay), c)
        self.el.append('<path d="M%g,%g A%g,%g 0 0 0 %g,%g L%g,%gZ" fill="#000" opacity=".2"/>' % (cx, cy + ry, rx, ry, cx + rx, cy, ax, ay))

    def ring(self, x, y, z, r, plane, n=20, t0=0.0, t1=2 * math.pi):
        pts = []
        for i in range(n + 1 if t1 - t0 < 6.2 else n):
            t = t0 + (t1 - t0) * i / n
            if plane == 'y':
                pts.append((x + r * math.cos(t), y, z + r * math.sin(t)))
            else:
                pts.append((x, y + r * math.cos(t), z + r * math.sin(t)))
        return pts

    def disc(self, x, y, z, r, plane, c, f=1.0, **k):
        self.poly(self.ring(x, y, z, r, plane), c, f, **k)

    def line(self, p1, p2, c=WOOD, w=5):
        (x1, y1), (x2, y2) = self.P(*p1), self.P(*p2)
        self.el.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="%s" stroke-width="%g" stroke-linecap="round"/>' % (x1, y1, x2, y2, INK, w + 4))
        self.el.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="%s" stroke-width="%g" stroke-linecap="round"/>' % (x1, y1, x2, y2, c, w))

    def wheel(self, x, y, z, r, plane='y'):
        self.disc(x, y, z, r, plane, WOOD_D)
        self.disc(x, y, z, r * 0.68, plane, WOOD, 1.15, sw=2)
        rim = self.ring(x, y, z, r * 0.68, plane, n=8)
        for i in range(4):
            (x1, y1), (x2, y2) = self.P(*rim[i]), self.P(*rim[i + 4])
            self.el.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="%s" stroke-width="2"/>' % (x1, y1, x2, y2, INK))
        self.disc(x, y, z, r * 0.24, plane, WOOD_D, sw=2)

    def prism(self, profile, d, c, cap_f=1.15, cap_c=None):
        far = profile
        near = [(p[0] + d[0], p[1] + d[1], p[2] + d[2]) for p in profile]
        if d[0] + d[1] < 0:
            far, near = near, far
        self.poly2(hull([self.P(*p) for p in far + near]), c, 0.9)
        self.poly(near, cap_c or c, cap_f)

    def log(self, x0, x1, y, z, r, c=WOOD):
        self.prism(self.ring(x0, y, z, r, 'x'), (x1 - x0, 0, 0), c, 1.3)
        self.disc(x1, y, z, r * 0.45, 'x', c, 1.05, sw=1.5)

    def logy(self, y0, y1, x, z, r, c=WOOD):
        self.prism(self.ring(x, y0, z, r, 'y'), (0, y1 - y0, 0), c, 1.3)
        self.disc(x, y1, z, r * 0.45, 'y', c, 1.05, sw=1.5)

    def arch(self, x0, x1, y, z, ry, rz, c, cap_c=None):
        prof = [(x0, y + ry * math.cos(t), z + rz * math.sin(t)) for t in [math.pi * i / 14 for i in range(15)]]
        self.prism(prof, (x1 - x0, 0, 0), c, 0.78, cap_c)

    def rock(self, x, y, r, h, c=STONE_D, seed=1, z0=0):
        def rnd(i):
            v = math.sin(seed * 12.9898 + i * 78.233) * 43758.5453
            return v - math.floor(v)
        n = 6
        ang = [math.radians(i * 60 + 15 + rnd(i) * 20) for i in range(n)]
        bot = [(x + r * (0.85 + 0.25 * rnd(i + 9)) * math.cos(a), y + r * (0.85 + 0.25 * rnd(i + 9)) * math.sin(a), z0) for i, a in enumerate(ang)]
        top = [(x - r * 0.1 + r * 0.55 * math.cos(a), y - r * 0.1 + r * 0.55 * math.sin(a), z0 + h * (0.82 + 0.25 * rnd(i + 20))) for i, a in enumerate(ang)]
        faces = []
        for i in range(n):
            j = (i + 1) % n
            am = (ang[i] + (ang[j] if j else ang[j] + 2 * math.pi)) / 2
            if math.cos(am) + math.sin(am) > -0.35:
                faces.append((bot[i][0] + bot[j][0] + bot[i][1] + bot[j][1], [bot[i], bot[j], top[j], top[i]], 0.8 + 0.16 * (math.sin(am) - math.cos(am)) / 1.414))
        for _, pts, f in sorted(faces, key=lambda t: t[0]):
            self.poly(pts, c, f)
        self.poly(top, c, 1.18)

    def circle2(self, x, y, z, r, c, f=1.0):
        cx, cy = self.P(x, y, z)
        self.emit('circle cx="%g" cy="%g" r="%g"' % (cx, cy, r), c, f)

    def raw(self, s):
        self.el.append(s)

    def svg(self):
        return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">\n%s\n</svg>\n'
                % (self.w, self.h, self.w, self.h, '\n'.join(self.el)))


def flag(s, x, y, z0, z1, w=20, c=FACTION):
    s.line((x, y, z0), (x, y, z1), WOOD_D, 3)
    s.poly([(x, y, z1), (x + w, y, z1 - 4), (x + w - 5, y, z1 - 9), (x + w, y, z1 - 15), (x, y, z1 - 14)], c)


# ---------------------------------------------------------------- batiments
def B():
    return Sprite(192, 224, 96, 160)


def maison():
    s = B()
    s.ground(-26, -24, 28, 26)
    s.box(-22, -20, 0, 22, 20, 30, CREAM)
    s.quadL(-7, 7, 0, 19, 20, WOOD_D)
    s.quadL(-19, -12, 12, 22, 20, '#5c7f8a')
    s.quadR(-10, 4, 12, 23, 22, '#5c7f8a', 0.8)
    for x in (-22, 22):
        s.line((x, 20, 0), (x, 20, 30), WOOD_D, 2)
    s.gable(-22, -20, 22, 20, 30, 24, THATCH, 'x', CREAM, 5, mid=lambda: s.box(4, -15, 30, 13, -7, 62, STONE_D))
    return s


def donjon():
    s = Sprite(320, 368, 160, 272)
    s.ground(-62, -62, 64, 64)
    s.box(-56, -56, 0, 56, 56, 6, STONE_D)
    s.box(-46, -44, 6, 16, 46, 54, STONE)
    s.quadL(-24, -6, 6, 36, 46, WOOD_D)
    s.quadL(-40, -32, 26, 40, 46, '#5c7f8a')
    s.quadL(2, 10, 26, 40, 46, '#5c7f8a')
    s.gable(-46, -44, 16, 46, 54, 32, FACTION, 'y', STONE, 5)
    s.box(18, -12, 6, 54, 30, 100, STONE)
    s.quadL(30, 42, 6, 30, 30, WOOD_D)
    s.quadL(32, 40, 58, 74, 30, '#5c7f8a')
    s.quadR(4, 14, 58, 74, 54, '#5c7f8a', 0.8)
    for (bx, by) in ((16, -14), (46, -14), (16, 22), (46, 22)):
        s.box(bx, by, 100, bx + 10, by + 10, 110, STONE)
    s.hip(22, -8, 50, 26, 104, 30, FACTION, 2)
    flag(s, 36, 9, 134, 166, 24, GOLD)
    return s


def ferme():
    s = B()
    s.ground(-30, -32, 12, -2)
    s.box(-26, -30, 0, 8, -6, 24, '#b0703d')
    s.quadL(-16, -2, 0, 17, -6, WOOD_D)
    s.gable(-26, -30, 8, -6, 24, 16, THATCH, 'x', '#b0703d', 4)
    s.poly([(-30, 0, 0), (30, 0, 0), (30, 30, 0), (-30, 30, 0)], DIRT, 0.9)
    for y in (3, 12, 21):
        s.box(-27, y, 0, 27, y + 6, 8, WHEAT)
    s.cyl(22, -18, 0, 14, 8, WHEAT)
    s.cone(22, -18, 14, 10, 8, WHEAT)
    return s


def scierie():
    s = B()
    s.ground(-30, -28, 32, 32)
    for (x, y) in ((-26, -24), (4, -24)):
        s.box(x, y, 0, x + 4, y + 4, 28, WOOD_D)
    s.box(-16, -12, 0, -12, 2, 10, WOOD_D)
    s.box(-2, -12, 0, 2, 2, 10, WOOD_D)
    s.log(-24, 10, -5, 15, 5)
    s.raw('<polygon points="%g,%g %g,%g %g,%g" fill="%s" stroke="%s" stroke-width="2" stroke-linejoin="round"/>' % (
        s.P(-6, -5, 14) + s.P(-6, -5, 30) + s.P(-2, -5, 30) + (METAL, INK)))
    for (x, y) in ((-26, 6), (4, 6)):
        s.box(x, y, 0, x + 4, y + 4, 28, WOOD_D)
    s.gable(-26, -24, 8, 10, 28, 14, WOOD, 'x', None, 4)
    s.log(8, 30, 16, 5, 5)
    s.log(8, 30, 26, 5, 5)
    s.log(8, 30, 21, 13, 5)
    s.cyl(-18, 24, 0, 8, 7, WOOD, shade(WOOD, 1.3))
    s.line((-18, 24, 8), (-10, 24, 22), WOOD_D, 3)
    return s


def carriere():
    s = B()
    s.ground(-30, -30, 30, 30)
    s.rock(-8, -12, 26, 40, STONE_D, 3)
    s.rock(18, -16, 12, 16, STONE_D, 5)
    s.line((22, 2, 0), (22, 2, 40), WOOD_D, 4)
    s.line((22, 2, 40), (4, 2, 46), WOOD_D, 4)
    s.line((6, 2, 45), (6, 2, 24), CREAM, 1)
    s.box(0, -4, 12, 12, 8, 22, STONE)
    s.box(-24, 12, 0, -8, 26, 10, STONE)
    s.box(-4, 14, 0, 12, 28, 10, STONE)
    s.box(-14, 16, 10, 2, 28, 19, STONE)
    return s


def caserne():
    s = B()
    s.ground(-32, -26, 30, 30)
    s.box(-28, -22, 0, 26, 22, 26, STONE)
    s.quadL(-8, 8, 0, 19, 22, WOOD_D)
    s.quadL(-24, -16, 10, 19, 22, '#5c7f8a')
    s.quadL(14, 22, 10, 19, 22, '#5c7f8a')
    s.disc(26, 0, 14, 8, 'x', FACTION, 0.85)
    s.disc(26, 0, 14, 2.5, 'x', GOLD, sw=1.5)
    s.gable(-28, -22, 26, 22, 26, 20, FACTION, 'x', STONE, 5)
    s.line((-24, 29, 0), (-24, 29, 18), WOOD_D, 3)
    s.line((-30, 29, 13), (-18, 29, 13), WOOD_D, 3)
    s.circle2(-24, 29, 21, 5, THATCH)
    flag(s, 0, 0, 46, 70, 18)
    return s


def tour():
    s = B()
    s.ground(-20, -20, 22, 22)
    s.box(-15, -15, 0, 15, 15, 66, STONE)
    s.quadL(-5, 5, 0, 16, 15, WOOD_D)
    s.quadL(-3, 3, 34, 48, 15, '#31443f')
    s.quadR(-3, 3, 34, 48, 15, '#31443f', 0.8)
    s.box(-20, -20, 66, 20, 20, 76, WOOD)
    for (x, y) in ((-19, -19), (17, -19)):
        s.line((x, y, 76), (x, y, 94), WOOD_D, 3)
    for (x, y) in ((-19, 19), (19, 19)):
        s.line((x, y, 76), (x, y, 94), WOOD_D, 3)
    s.hip(-20, -20, 20, 20, 94, 22, FACTION, 3)
    flag(s, 0, 0, 116, 140, 18, GOLD)
    return s


def chantier():
    s = B()
    s.ground(-30, -30, 30, 30)
    s.box(-26, -26, 0, 26, 26, 5, STONE_D)
    s.box(-24, -24, 5, 24, -16, 26, STONE)
    s.box(-24, -16, 5, -16, 10, 17, STONE)
    for (x, y) in ((24, -12), (-10, 22), (24, 22)):
        s.line((x, y, 5), (x, y, 44), WOOD_D, 3)
    s.box(-12, 17, 26, 26, 24, 29, WOOD)
    s.line((24, -12, 44), (24, 22, 44), WOOD_D, 3)
    s.line((-10, 22, 44), (24, 22, 44), WOOD_D, 3)
    s.box(-4, -6, 5, 8, 6, 13, STONE)
    s.box(-20, 14, 5, -8, 20, 9, WOOD)
    return s


# ---------------------------------------------------------------- vehicules
def V():
    return Sprite(192, 192, 96, 132)


def charrette(back=False):
    """Vue de face (timons vers +x) ou de dos (timons vers -x) ; le jeu retourne l'image pour les deux autres directions."""
    s = V()
    k = -1 if back else 1
    s.ground(-24, -16, 26, 18)

    def timons():
        s.line((22 * k, -9, 17), (44 * k, -9, 13), WOOD_D, 3)
        s.line((22 * k, 9, 17), (44 * k, 9, 13), WOOD_D, 3)
    if back:
        timons()
    s.wheel(0, -15, 11, 11)
    s.box(-22, -12, 13, 22, 12, 19, WOOD)
    s.box(-22, -12, 19, 22, -9, 27, WOOD_D)
    s.box(-22, -9, 19, -19, 9, 27, WOOD_D)
    s.box(-14, -7, 19, -1, 6, 31, CREAM)
    s.box(2, -6, 19, 15, 7, 30, '#b0703d')
    s.box(-22, 9, 19, 22, 12, 27, WOOD_D)
    s.wheel(0, 15, 11, 11)
    if not back:
        timons()
    return s


def chariot(back=False):
    s = V()
    k = -1 if back else 1
    s.ground(-32, -18, 34, 20)
    if back:
        s.line((28 * k, 0, 15), (48 * k, 0, 9), WOOD_D, 3)
    s.wheel(-17, -16, 10, 10)
    s.wheel(17, -16, 10, 10)
    s.box(-28, -13, 12, 28, 13, 24, WOOD)
    s.arch(-26, 26, 0, 24, 13, 22, CREAM, CREAM if back else '#31443f')
    if back:
        s.line((26, 0, 25), (26, 0, 44), WOOD_D, 1)
    for x in (-13, 0, 13):
        pts = [s.P(x, 13 * math.cos(t), 24 + 22 * math.sin(t)) for t in [math.pi * i / 10 for i in range(6)]]
        s.raw('<polyline points="%s" fill="none" stroke="%s" stroke-width="1.5"/>' % (' '.join('%g,%g' % p for p in pts), INK))
    s.wheel(-17, 16, 10, 10)
    s.wheel(17, 16, 10, 10)
    if not back:
        s.line((28, 0, 15), (48, 0, 9), WOOD_D, 3)
    flag(s, 27 * k - (14 if back else 0), 13, 24, 58, 14)
    return s


def catapulte():
    s = V()
    s.ground(-30, -20, 32, 22)
    s.wheel(-18, -18, 9, 9)
    s.wheel(18, -18, 9, 9)
    s.box(-28, -14, 9, 28, -9, 15, WOOD)
    s.line((0, -11, 15), (0, -11, 46), WOOD_D, 4)
    s.line((-18, -11, 15), (0, -11, 40), WOOD_D, 3)
    s.box(-28, -9, 9, -22, 9, 14, WOOD_D)
    s.box(22, -9, 9, 28, 9, 14, WOOD_D)
    s.line((0, -11, 46), (0, 11, 46), WOOD_D, 4)
    s.line((-36, 0, 20), (10, 0, 54), WOOD, 5)
    s.box(4, -5, 46, 16, 5, 58, FACTION)
    s.box(-43, -6, 16, -31, 6, 20, WOOD_D)
    s.rock(-37, 0, 6, 8, STONE, 7, 20)
    s.box(-28, 9, 9, 28, 14, 15, WOOD)
    s.line((0, 11, 15), (0, 11, 46), WOOD_D, 4)
    s.line((-18, 11, 15), (0, 11, 40), WOOD_D, 3)
    s.wheel(-18, 18, 9, 9)
    s.wheel(18, 18, 9, 9)
    return s


def belier():
    s = V()
    s.ground(-30, -18, 30, 20)
    s.wheel(-18, -16, 9, 9)
    s.wheel(14, -16, 9, 9)
    s.box(-26, -12, 9, 22, 12, 14, WOOD)
    for x in (-24, 20):
        s.line((x, -11, 14), (x, -11, 36), WOOD_D, 3)
    s.log(-32, 40, 0, 24, 6.5)
    for x in (-24, 20):
        s.line((x, 11, 14), (x, 11, 36), WOOD_D, 3)
    s.gable(-26, -12, 22, 12, 36, 14, FACTION, 'x', None, 4)
    s.log(27, 40, 0, 24, 6.5)
    s.prism(s.ring(40, 0, 24, 7.5, 'x'), (7, 0, 0), METAL, 1.2)
    s.wheel(-18, 16, 9, 9)
    s.wheel(14, 16, 9, 9)
    return s


# -------------------------------------------------------------------- props
def Pr():
    return Sprite(128, 160, 64, 120)


def sapin():
    s = Pr()
    s.ground(-16, -16, 18, 18, 0.22)
    s.cyl(0, 0, 0, 12, 4, WOOD_D)
    s.cone(0, 0, 9, 28, 17, PINE)
    s.cone(0, 0, 26, 24, 13, PINE)
    s.cone(0, 0, 42, 22, 9, PINE)
    return s


SNOW = '#eef4f6'


def sapin_neige():  # Noël au royaume : le même sapin, branches chargées de neige
    s = Pr()
    s.ground(-16, -16, 18, 18, 0.22)
    s.cyl(0, 0, 0, 12, 4, WOOD_D)
    s.cone(0, 0, 9, 28, 17, PINE)
    s.cone(0, 0, 21, 16, 13, SNOW)
    s.cone(0, 0, 26, 24, 13, PINE)
    s.cone(0, 0, 37, 14, 10, SNOW)
    s.cone(0, 0, 42, 22, 9, PINE)
    s.cone(0, 0, 52, 12, 6, SNOW)
    return s


def chene_neige():
    s = Pr()
    s.ground(-18, -18, 20, 20, 0.22)
    s.cyl(0, 0, 0, 22, 5, WOOD_D)
    s.circle2(-12, 6, 34, 15, LEAF, 0.85)
    s.circle2(10, -6, 36, 16, LEAF, 0.85)
    s.circle2(0, 0, 46, 21, LEAF)
    s.circle2(-10, 5, 41, 10, SNOW)
    s.circle2(9, -5, 43, 11, SNOW)
    s.circle2(0, 0, 55, 14, SNOW)
    return s


def sapin_noel():  # grand sapin décoré, planté près du donjon pendant l'événement
    s = Pr()
    s.ground(-22, -22, 24, 24, 0.22)
    s.cyl(0, 0, 0, 14, 5, WOOD_D)
    s.cone(0, 0, 10, 36, 23, PINE)
    s.cone(0, 0, 32, 30, 17, PINE)
    s.cone(0, 0, 52, 26, 11, PINE)
    for x, y, z, c in ((-14, 8, 16, '#d8452f'), (12, 12, 15, '#e8b93a'), (0, 18, 14, '#4f8fd0'), (-9, 6, 36, '#e8b93a'), (9, 8, 35, '#d8452f'), (-5, 4, 55, '#4f8fd0'), (5, 5, 54, '#e8b93a'), (16, -2, 18, '#eef4f6'), (-2, 9, 40, '#eef4f6')):
        s.circle2(x, y, z, 3.4, c)
    s.circle2(0, 0, 80, 5.5, '#f2cf4a')
    return s


def cadeaux():  # trois cadeaux au pied du sapin
    s = Pr()
    s.ground(-14, -14, 16, 16, 0.2)
    s.box(-11, -3, 0, -1, 7, 9, '#c8452f')
    s.box(2, -9, 0, 10, -1, 7, '#3f7fbf')
    s.box(1, 3, 0, 8, 10, 6, '#4f9d57')
    s.circle2(-6, 2, 10, 2.4, '#f2cf4a')
    s.circle2(6, -5, 8, 2.2, '#f2cf4a')
    s.circle2(4.5, 6.5, 7, 2, '#f2cf4a')
    return s


def chene():
    s = Pr()
    s.ground(-18, -18, 20, 20, 0.22)
    s.cyl(0, 0, 0, 22, 5, WOOD_D)
    s.circle2(-12, 6, 34, 15, LEAF, 0.85)
    s.circle2(10, -6, 36, 16, LEAF, 0.85)
    s.circle2(0, 0, 46, 21, LEAF)
    s.raw('<circle cx="%g" cy="%g" r="9" fill="#fff" opacity=".16"/>' % s.P(4, 6, 58))
    return s


def rocher():
    s = Pr()
    s.ground(-22, -22, 26, 26, 0.22)
    s.rock(-4, -4, 21, 26, STONE_D, 2)
    s.rock(15, 12, 10, 10, STONE_D, 4)
    return s


def tas_bois():
    s = Pr()
    s.ground(-20, -14, 22, 16, 0.22)
    for y in (-10, 0, 10):
        s.log(-18, 18, y, 5, 5)
    for y in (-5, 5):
        s.log(-18, 18, y, 13.5, 5)
    return s


def tas_pierre():
    s = Pr()
    s.ground(-20, -18, 22, 20, 0.22)
    s.box(-18, -14, 0, -2, 0, 10, STONE)
    s.box(0, -14, 0, 16, 0, 10, STONE)
    s.box(-18, 2, 0, -2, 16, 10, STONE)
    s.box(0, 2, 0, 16, 16, 10, STONE)
    s.box(-9, -6, 10, 8, 8, 20, STONE)
    return s


def caisse():
    s = Pr()
    s.ground(-15, -15, 17, 17, 0.22)
    s.box(-13, -13, 0, 13, 13, 24, WOOD)
    s.quadL(-9, 9, 4, 20, 13, WOOD, 1.1, sw=2)
    s.quadR(-9, 9, 4, 20, 13, WOOD, 0.85, sw=2)
    s.line((-9, 13, 4), (9, 13, 20), WOOD_D, 1.5)
    s.line((13, -9, 4), (13, 9, 20), WOOD_D, 1.5)
    return s


def tonneau():
    s = Pr()
    s.ground(-13, -13, 15, 15, 0.22)
    s.cyl(0, 0, 0, 28, 10.5, WOOD)
    s.cyl(0, 0, 5, 8, 10.8, METAL, cap=False)
    s.cyl(0, 0, 19, 22, 10.8, METAL, cap=False)
    s.raw('<ellipse cx="%g" cy="%g" rx="10" ry="5" fill="%s" stroke="%s" stroke-width="1.5"/>' % (s.P(0, 0, 28) + (WOOD_D, INK)))
    return s


def coffre():
    s = Pr()
    s.ground(-17, -13, 19, 15, 0.22)
    s.box(-14, -10, 0, 14, 10, 12, WOOD)
    s.arch(-14, 14, 0, 12, 10, 9, WOOD_D)
    for x in (-10, 8):
        s.box(x, -10.5, 0, x + 3, 10.5, 12.5, GOLD)
    s.quadL(-3, 3, 7, 14, 10.5, GOLD, sw=1.5)
    for (x, y) in ((-22, 16), (-15, 21), (-18, 12)):
        s.cyl(x, y, 0, 2, 3, GOLD)
    return s


def puits():
    s = Pr()
    s.ground(-18, -18, 20, 20, 0.22)
    s.cyl(0, 0, 0, 15, 13, STONE, '#2f5a6a')
    s.raw('<ellipse cx="%g" cy="%g" rx="18.4" ry="9.2" fill="none" stroke="%s" stroke-width="5"/>' % (s.P(0, 0, 15) + (INK,)))
    s.raw('<ellipse cx="%g" cy="%g" rx="18.4" ry="9.2" fill="none" stroke="%s" stroke-width="2.5"/>' % (s.P(0, 0, 15) + (STONE,)))
    s.line((-13, 0, 14), (-13, 0, 40), WOOD_D, 3)
    s.line((13, 0, 14), (13, 0, 40), WOOD_D, 3)
    s.line((0, 0, 38), (0, 0, 24), CREAM, 1)
    s.cyl(0, 0, 18, 25, 4, WOOD)
    s.gable(-15, -9, 15, 9, 40, 10, WOOD, 'x', None, 3)
    return s


def feu():
    s = Pr()
    s.ground(-18, -18, 20, 20, 0.22)
    stones = sorted([(16 * math.cos(a), 16 * math.sin(a)) for a in [math.radians(20 + 60 * i) for i in range(6)]], key=lambda p: p[0] + p[1])
    for i, (x, y) in enumerate(stones[:3]):
        s.rock(x, y, 6.5, 6, STONE, i + 1)
    s.line((-9, -4, 2), (9, 4, 6), WOOD, 4)
    s.line((-4, 9, 2), (4, -9, 6), WOOD, 4)
    cx, cy = s.P(0, 0, 6)
    s.raw('<path d="M%g,%g q-13,-14 -3,-26 q3,8 7,5 q-3,-14 5,-22 q2,12 9,20 q7,11 -4,23z" fill="#f08a2c" stroke="%s" stroke-width="3" stroke-linejoin="round"/>' % (cx - 5, cy + 4, INK))
    s.raw('<path d="M%g,%g q-6,-8 0,-15 q5,5 6,12 q0,5 -6,3z" fill="#ffd35a"/>' % (cx - 1, cy + 1))
    for i, (x, y) in enumerate(stones[3:]):
        s.rock(x, y, 6.5, 6, STONE, i + 5)
    return s


def banniere():
    s = Pr()
    s.ground(-10, -10, 12, 12, 0.22)
    s.cyl(0, 0, 0, 5, 7, STONE_D)
    s.line((0, 0, 5), (0, 0, 84), WOOD_D, 3)
    s.poly([(0, 0, 82), (30, 0, 82), (30, 0, 50), (15, 0, 58), (0, 0, 50)], FACTION)
    s.disc(15, 0, 70, 6, 'y', GOLD, sw=2)
    s.circle2(0, 0, 86, 3.5, GOLD)
    return s


def cloture():
    s = Pr()
    s.ground(-30, -4, 30, 6, 0.22)
    s.sw = 2
    s.box(-28, -2, 5, 28, 2, 10, WOOD)
    s.box(-28, -2, 15, 28, 2, 20, WOOD)
    for x in (-31, -3, 25):
        s.box(x, -3, 0, x + 6, 3, 26, WOOD)
    return s


# ---------------------------------------------------------------- ennemis et carte du monde
DARK, NIGHT, BONE = '#77738a', '#3d3350', '#e9e4d4'


def camp():
    s = B()
    s.ground(-30, -30, 30, 30)
    for x in range(-26, 27, 8):
        s.cyl(x, -26, 0, 22, 3, WOOD_D)
    for y in range(-18, 27, 8):
        s.cyl(-26, y, 0, 22, 3, WOOD_D)
    s.gable(-16, -14, 8, 10, 0, 30, '#a39a84', 'x', NIGHT, 0)
    s.box(12, -20, 0, 24, -8, 11, WOOD)
    flag(s, 14, 14, 0, 52, 20, '#2f2a36')
    s.raw('<circle cx="%g" cy="%g" r="3.2" fill="%s"/>' % (s.P(24, 14, 44) + (BONE,)))
    for y in (-18, -10, 18, 26):
        s.cyl(26, y, 0, 18, 3, WOOD_D)
    for x in (-18, -10, -2, 18):
        s.cyl(x, 26, 0, 18, 3, WOOD_D)
    return s


def forteresse():
    s = Sprite(320, 368, 160, 272)
    s.ground(-62, -62, 64, 64)
    def tower(x, y):
        s.box(x, y, 0, x + 22, y + 22, 66, DARK)
        s.quadL(x + 8, x + 14, 40, 54, y + 22, '#241f2a')
        s.hip(x, y, x + 22, y + 22, 66, 24, NIGHT, 3)
    tower(-54, -54)
    s.box(-46, -46, 0, 46, 46, 36, DARK)
    s.quadL(-12, 12, 0, 26, 46, '#241f2a')
    for x in (-40, -24, 24):
        s.box(x, 40, 36, x + 10, 46, 43, DARK)
    for y in (-40, -24, -8, 8, 24):
        s.box(40, y, 36, 46, y + 10, 43, DARK)
    s.box(-22, -22, 36, 22, 22, 92, DARK)
    s.quadL(-6, 6, 60, 78, 22, '#241f2a')
    s.quadR(-6, 6, 60, 78, 22, '#241f2a', 0.8)
    s.hip(-22, -22, 22, 22, 92, 30, NIGHT, 4)
    flag(s, 0, 0, 122, 156, 24, '#2f2a36')
    tower(32, -54)
    tower(-54, 32)
    tower(32, 32)
    return s


def montagne():
    s = B()
    s.ground(-30, -30, 32, 32, 0.22)
    s.rock(14, -14, 18, 34, STONE_D, 11)
    s.rock(-6, -2, 28, 62, STONE_D, 8)
    s.rock(-9, -5, 13, 14, '#eef3f4', 8, 54)
    s.rock(12, 16, 12, 16, STONE_D, 6)
    return s


def filon():
    s = Pr()
    s.ground(-22, -22, 26, 26, 0.22)
    s.rock(-4, -4, 20, 22, '#7a7368', 12)
    s.rock(14, 12, 10, 9, '#7a7368', 4)
    s.sw = 1.5
    for (x, y, z, r) in ((-12, 8, 12, 7), (3, 12, 8, 6.5), (8, -2, 19, 6), (16, 18, 6, 5), (-3, -6, 23, 5.5)):
        s.rock(x, y, r, r * 0.9, GOLD, int(x + 30), z)
    return s


def baies():
    s = Pr()
    s.ground(-18, -18, 20, 20, 0.22)
    s.circle2(-10, 4, 10, 12, LEAF, 0.85)
    s.circle2(10, -4, 11, 13, LEAF, 0.85)
    s.circle2(0, 2, 16, 16, LEAF)
    for (x, y, z) in ((-8, 6, 14), (2, 8, 20), (8, 0, 12), (-2, 2, 26), (12, 6, 16), (-12, 10, 8)):
        cx, cy = s.P(x, y, z)
        s.raw('<circle cx="%g" cy="%g" r="3.6" fill="#b8324a" stroke="%s" stroke-width="1.5"/>' % (cx, cy, INK))
    return s


# ---------------------------------------------------------------- murs (une tuile pleine : les segments voisins se raccordent)
def palissade():
    s = B()
    s.ground(-32, -32, 34, 34, 0.2)
    s.box(-32, -32, 0, 32, 32, 24, WOOD)
    for x in (-21, 0, 21):
        s.line((x, 32, 2), (x, 32, 22), WOOD_D, 1)
    for y in (-21, 0, 21):
        s.line((32, y, 2), (32, y, 22), WOOD_D, 1)
    for (x, y) in ((-32, -32), (0, -32), (-32, 0), (0, 0)):
        s.hip(x, y, x + 32, y + 32, 24, 12, WOOD, 0)
    return s


def mur():
    s = B()
    s.ground(-32, -32, 34, 34, 0.2)
    s.box(-32, -32, 0, 32, 32, 30, STONE)
    s.line((-32, 32, 15), (32, 32, 15), STONE_D, 1)
    s.line((32, -32, 15), (32, 32, 15), STONE_D, 1)
    for (x, y) in ((-32, -32), (18, -32), (-32, 18), (18, 18)):
        s.box(x, y, 30, x + 14, y + 14, 39, STONE)
    return s


def porte():
    s = B()
    s.ground(-32, -32, 34, 34, 0.2)
    s.box(-32, -32, 0, 32, 32, 34, STONE)
    s.quadL(-16, 16, 0, 24, 32, WOOD_D)
    s.quadR(-16, 16, 0, 24, 32, WOOD_D, 0.8)
    s.line((0, 32, 0), (0, 32, 24), INK, 0.5)
    s.line((32, 0, 0), (32, 0, 24), INK, 0.5)
    for (x, y) in ((-32, -32), (18, -32), (-32, 18), (18, 18)):
        s.box(x, y, 34, x + 14, y + 14, 43, STONE)
    flag(s, 0, 0, 34, 62, 16)
    return s


CATALOG = [
    # id, fonction, categorie, nom, role, ancre (ox, oy), emprise en tuiles
    ('donjon', donjon, 'batiments', 'Donjon', 'Centre de l\'empire · 2 × 2 tuiles', 2),
    ('maison', maison, 'batiments', 'Maison', 'Population +4', 1),
    ('ferme', ferme, 'batiments', 'Ferme', 'Produit la nourriture', 1),
    ('scierie', scierie, 'batiments', 'Scierie', 'Produit le bois', 1),
    ('carriere', carriere, 'batiments', 'Carrière', 'Produit la pierre', 1),
    ('caserne', caserne, 'batiments', 'Caserne', 'Forme les troupes', 1),
    ('tour', tour, 'batiments', 'Tour de guet', 'Défense · vision', 1),
    ('chantier', chantier, 'batiments', 'Chantier', 'État en construction', 1),
    ('camp', camp, 'batiments', 'Camp de brigands', 'Ennemi · carte du monde', 1),
    ('forteresse', forteresse, 'batiments', 'Forteresse noire', 'Ennemi · 2 × 2 tuiles', 2),
    ('palissade', palissade, 'batiments', 'Palissade', 'Mur de bois', 1),
    ('mur', mur, 'batiments', 'Mur de pierre', 'Fortification', 1),
    ('porte', porte, 'batiments', 'Porte', 'Passage réservé au joueur', 1),
    ('charrette', charrette, 'vehicules', 'Charrette à bras', 'Transport léger des ressources', 1),
    ('chariot', chariot, 'vehicules', 'Chariot bâché', 'Convoi de ravitaillement', 1),
    ('charrette_dos', lambda: charrette(True), 'vehicules', 'Charrette à bras (dos)', 'Vue arrière pour les déplacements', 1),
    ('chariot_dos', lambda: chariot(True), 'vehicules', 'Chariot bâché (dos)', 'Vue arrière pour les déplacements', 1),
    ('catapulte', catapulte, 'vehicules', 'Catapulte', 'Siège · dégâts de zone', 1),
    ('belier', belier, 'vehicules', 'Bélier', 'Siège · brise les portes', 1),
    ('sapin', sapin, 'props', 'Sapin', 'Bois', 1),
    ('chene', chene, 'props', 'Chêne', 'Bois', 1),
    ('sapin_neige', sapin_neige, 'props', 'Sapin enneigé', 'Noël au royaume', 1),
    ('chene_neige', chene_neige, 'props', 'Chêne enneigé', 'Noël au royaume', 1),
    ('sapin_noel', sapin_noel, 'props', 'Sapin de Noël', 'Noël au royaume', 1),
    ('cadeaux', cadeaux, 'props', 'Cadeaux', 'Noël au royaume', 1),
    ('rocher', rocher, 'props', 'Rocher', 'Pierre', 1),
    ('tas_bois', tas_bois, 'props', 'Tas de bois', 'Stock', 1),
    ('tas_pierre', tas_pierre, 'props', 'Tas de pierre', 'Stock', 1),
    ('caisse', caisse, 'props', 'Caisse', 'Décor · butin', 1),
    ('tonneau', tonneau, 'props', 'Tonneau', 'Décor · butin', 1),
    ('coffre', coffre, 'props', 'Coffre d\'or', 'Récompense', 1),
    ('puits', puits, 'props', 'Puits', 'Décor de village', 1),
    ('feu', feu, 'props', 'Feu de camp', 'Point de ralliement', 1),
    ('banniere', banniere, 'props', 'Bannière', 'Marqueur de faction', 1),
    ('cloture', cloture, 'props', 'Clôture', 'Délimitation', 1),
    ('montagne', montagne, 'props', 'Montagne', 'Relief de la carte du monde', 1),
    ('filon', filon, 'props', 'Filon d\'or', 'Or', 1),
    ('baies', baies, 'props', 'Buisson à baies', 'Nourriture', 1),
]

PERSOS = [
    ('villageois', 'Villageois', 'Récolte · nourriture'),
    ('batisseur', 'Bâtisseur', 'Construit · répare'),
    ('lancier', 'Lancier', 'Infanterie de base'),
    ('archer', 'Archer', 'Tir à distance'),
    ('chevalier', 'Chevalier', 'Héros · commandant'),
    ('marchand', 'Marchand', 'Commerce · or'),
    ('brigand', 'Brigand', 'Ennemi · pillard'),
    ('brute', 'Brute', 'Ennemi · élite'),
]


def main():
    os.makedirs(OUT, exist_ok=True)
    manifest = {'faction': FACTION, 'tile': [128, 64], 'sprites': {}}
    for pid, name, role in PERSOS:  # dessines a la main, deja presents dans le dossier
        manifest['sprites'][pid] = {'file': pid + '.svg', 'cat': 'personnages', 'name': name, 'role': role,
                                    'w': 120, 'h': 165, 'ax': 60, 'ay': 138, 'size': 1}
    for sid, fn, cat, name, role, size in CATALOG:
        s = fn()
        with open(os.path.join(OUT, sid + '.svg'), 'w', encoding='utf-8') as f:
            f.write(s.svg())
        manifest['sprites'][sid] = {'file': sid + '.svg', 'cat': cat, 'name': name, 'role': role,
                                    'w': s.w, 'h': s.h, 'ax': s.ox, 'ay': s.oy, 'size': size}
    with open(os.path.join(ROOT, 'assets', 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    with open(os.path.join(ROOT, 'assets', 'manifest.js'), 'w', encoding='utf-8') as f:
        f.write('window.MANIFEST = ' + json.dumps(manifest, ensure_ascii=False) + ';\n')
    print('%d sprites generes' % len(CATALOG))


if __name__ == '__main__':
    main()
