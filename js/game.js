/* Warlike – Rise of Empire · prototype 0.4
 * Jeu de stratégie/gestion isométrique pour navigateur, sur PC et sur Android. Rien à installer.
 * Aucune dépendance, aucun build : HTML + canvas 2D + JavaScript. Les sprites viennent de assets/ (tools/gen_assets.py).
 * index.html?test lance les scénarios de tests/scenarios.js dans la page.
 * Deux scènes : le royaume (construction, raids en temps réel) et la carte du monde (expéditions).
 */
(() => {
'use strict';

const M = window.MANIFEST;
const N = 22;            // royaume : N x N tuiles
const WN = 30;           // carte du monde : WN x WN tuiles
const HOME = [15, 15];   // position du royaume sur la carte du monde (2 x 2)
const HW = 64, HH = 32;  // demi-tuile en px monde
const RS = 2;            // sur-échantillonnage des sprites
const SAVE_KEY = 'warlike-roe-save-v1';
const FACTIONS = ['#c8452f', '#2f6fc8', '#e0a021', '#7a4cc2'];
const RES = ['food', 'wood', 'stone', 'gold'];
const RES_NAME = { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' };
const MAX_LVL = 5;
const TEST = /[?&]test\b/.test(location.search); // mode test : pas de sauvegarde, le temps est piloté par les scénarios

// ------------------------------------------------------------------ données de jeu
const B = {
  donjon:   { name: 'Donjon', size: 2, cost: { wood: 150, stone: 100, gold: 50 }, time: 20, prod: { gold: 0.4, food: 0.3 }, pop: 6, hit: 175 },
  maison:   { name: 'Maison', size: 1, cost: { wood: 40 }, time: 6, pop: 4, hit: 80 },
  ferme:    { name: 'Ferme', size: 1, cost: { wood: 50 }, time: 8, prod: { food: 1.2 }, workers: 2, hit: 70 },
  scierie:  { name: 'Scierie', size: 1, cost: { wood: 30, food: 30 }, time: 8, prod: { wood: 1.0 }, workers: 2, hit: 70 },
  carriere: { name: 'Carrière', size: 1, cost: { wood: 60, food: 40 }, time: 10, prod: { stone: 0.7 }, workers: 2, hit: 75 },
  caserne:  { name: 'Caserne', size: 1, cost: { wood: 120, stone: 80 }, time: 15, train: ['lancier', 'archer', 'catapulte'], hit: 85 },
  tour:     { name: 'Tour de guet', size: 1, cost: { wood: 40, stone: 120 }, time: 12, hit: 150 },
};
const BUILD_ORDER = ['maison', 'ferme', 'scierie', 'carriere', 'caserne', 'tour'];
const U = {
  lancier:   { name: 'Lancier', plural: 'lanciers', cost: { food: 40, gold: 15 }, time: 5, pop: 1 },
  archer:    { name: 'Archer', plural: 'archers', cost: { food: 35, wood: 25, gold: 10 }, time: 6, pop: 1 },
  catapulte: { name: 'Catapulte', plural: 'catapultes', cost: { wood: 120, stone: 40, gold: 40 }, time: 12, pop: 2, need: 2 },
};
const UNITS = ['lancier', 'archer', 'catapulte'];
// combat : points de vie, dégâts par coup, portée en tuiles, délai entre deux coups (s)
const STAT = {
  lancier:   { hp: 60, atk: 9, range: 1.0, cd: 1.0 },
  archer:    { hp: 40, atk: 7, range: 3.4, cd: 1.2 },
  catapulte: { hp: 90, atk: 3, range: 0, cd: 9, siege: 30 },
  chevalier: { hp: 220, atk: 18, range: 1.0, cd: 1.0 },
  brigand:   { hp: 45, atk: 6, range: 1.0, cd: 1.1 },
  brute:     { hp: 150, atk: 15, range: 1.1, cd: 1.6 },
};
const HARVEST = { sapin: { wood: 25 }, chene: { wood: 30 }, rocher: { stone: 30 } };
const QUESTS = [
  { t: 'Construisez une ferme pour nourrir le royaume', ok: () => count('ferme') >= 1, gold: 20 },
  { t: 'Construisez une scierie', ok: () => count('scierie') >= 1, gold: 20 },
  { t: 'Logez vos sujets : construisez une maison', ok: () => count('maison') >= 1, gold: 25 },
  { t: 'Ouvrez une carrière de pierre', ok: () => count('carriere') >= 1, gold: 30 },
  { t: 'Bâtissez une caserne', ok: () => count('caserne') >= 1, gold: 40 },
  { t: 'Formez 3 soldats à la caserne', ok: () => armyTotal() >= 3, gold: 50 },
  { t: 'Élevez une tour de guet', ok: () => count('tour') >= 1, gold: 50 },
  { t: 'Améliorez le donjon au niveau 2', ok: () => S.b[0].lvl >= 2, gold: 100 },
  { t: 'Repoussez un raid de brigands', ok: () => (S.raid.rep || 0) >= 1, gold: 80 },
  { t: 'Carte du monde : détruisez un camp de brigands', ok: () => (S.w.wins || 0) >= 1, gold: 120 },
  { t: 'Rasez la Forteresse noire', ok: () => (S.w.fort || 0) >= 1, gold: 500 },
];

// ------------------------------------------------------------------ état
let S, props = [], occ = new Map(), actors = [];
let sel = null, placing = null, confirmDemolish = 0;
let scene = 'home';
let foes = [], shots = [], raidOn = false, raidLoot = 0, raidFled = false;
let W = null, pick = {};
let trader = null; // marchand itinérant (non sauvegardé)
const cam = { x: 0, y: 0, z: 0.7 };
const camSaved = { home: null, world: null };
let vw = 0, vh = 0, dpr = 1;

const $ = (q) => document.querySelector(q);
const cv = $('#map'), ctx = cv.getContext('2d');
const key = (i, j) => i * N + j;
const inMap = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
const count = (type) => S.b.filter((b) => b.type === type && !b.left).length;
const sumUnits = (u) => UNITS.reduce((n, k) => n + (u[k] || 0), 0);
const unitsPop = (u) => UNITS.reduce((n, k) => n + (u[k] || 0) * U[k].pop, 0);
const armyTotal = () => sumUnits(S.army) + S.w.marches.reduce((n, m) => n + sumUnits(m.units), 0);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mmss = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function newState() {
  return migrate({ v: 1, seed: (Math.random() * 1e9) | 0, res: { food: 150, wood: 220, stone: 90, gold: 40 },
    b: [{ id: 1, type: 'donjon', x: 10, y: 10, lvl: 1, left: 0, total: 0, q: [] }], nid: 2, gone: [],
    army: { lancier: 0, archer: 0 }, quest: 0, faction: FACTIONS[0], t: Date.now() });
}
function migrate(s) { // complète les sauvegardes des versions précédentes
  s.army = Object.assign({ lancier: 0, archer: 0, catapulte: 0 }, s.army);
  s.raid = Object.assign({ t: 120, n: 0, rep: 0 }, s.raid);
  s.w = Object.assign({ nodes: {}, marches: [], wins: 0, fort: 0 }, s.w);
  s.hero = Object.assign({ lvl: 1, xp: 0, away: false, down: 0 }, s.hero);
  s.hero.away = s.w.marches.some((m) => m.hero);
  s.trade = Object.assign({ t: 90 }, s.trade);
  s.marks = s.marks || [];
  return s;
}
function save() { if (TEST) return; S.t = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* stockage indisponible */ } }
function load() {
  if (TEST) return null;
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.v === 1 && Array.isArray(s.b) && s.b[0].type === 'donjon') return migrate(s); } catch (e) { /* ignore */ }
  return null;
}

function buildWorld() {
  const r = rng(S.seed), gone = new Set(S.gone);
  props = []; occ = new Map();
  const fixed = { [key(12, 12)]: 'banniere', [key(8, 11)]: 'puits', [key(12, 13)]: 'feu', [key(13, 9)]: 'tonneau', [key(9, 8)]: 'caisse' };
  const cl = new Map();
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = r(), b = r(), ck = (i >> 2) * 64 + (j >> 2);
    if (!cl.has(ck)) cl.set(ck, r());
    let type = fixed[key(i, j)];
    if (!type) {
      const d = Math.hypot(i - 10.5, j - 10.5);
      if (d < 4.3) continue;
      const dens = cl.get(ck) > 0.55 ? 0.5 : 0.09;
      if (a < dens) type = b < 0.55 ? 'sapin' : 'chene';
      else if (a > 0.955) type = 'rocher';
    }
    if (type && !gone.has(key(i, j))) props.push({ kind: 'prop', type, x: i, y: j });
  }
  const marks = new Set(S.marks);
  for (const p of props) { occ.set(key(p.x, p.y), p); if (marks.has(key(p.x, p.y))) p.mark = true; }
  for (const b of S.b) mark(b, b);
}
function mark(b, v) {
  const n = B[b.type].size;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) v ? occ.set(key(b.x + i, b.y + j), v) : occ.delete(key(b.x + i, b.y + j));
}
function free(type, x, y) {
  const n = B[type].size;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!inMap(x + i, y + j) || occ.has(key(x + i, y + j))) return false;
  return true;
}

// ------------------------------------------------------------------ économie
const lvlMul = (b) => 1 + 0.5 * (b.lvl - 1);
const active = (b) => !(b.left && !b.up);
function rates() {
  const r = { food: 0, wood: 0, stone: 0, gold: 0 };
  for (const b of S.b) { const d = B[b.type]; if (d.prod && active(b)) for (const k in d.prod) r[k] += d.prod[k] * lvlMul(b); }
  return r;
}
function popCap() { let c = 0; for (const b of S.b) { const d = B[b.type]; if (d.pop && active(b)) c += d.pop + 2 * (b.lvl - 1); } return c; }
function popUsed() {
  let u = unitsPop(S.army);
  for (const m of S.w.marches) u += unitsPop(m.units);
  for (const b of S.b) { u += B[b.type].workers || 0; if (b.q) for (const q of b.q) u += U[q.u].pop; }
  return u;
}
const afford = (c) => RES.every((k) => (S.res[k] || 0) >= (c[k] || 0));
function pay(c) { for (const k in c) S.res[k] -= c[k]; }
function upCost(b) { const c = {}, base = B[b.type].cost; for (const k in base) c[k] = Math.round(base[k] * Math.pow(1.7, b.lvl) / 5) * 5; return c; }
const upTime = (b) => Math.round(B[b.type].time * b.lvl * 1.2);
const builderCount = () => Math.min(6, 1 + S.b[0].lvl);
const gathererCount = () => Math.min(10, 2 + count('maison'));
const storeCap = (b) => Math.round(120 * lvlMul(b));
const stored = (b) => { let n = 0; if (b.store) for (const k in b.store) n += b.store[k]; return n; };
const heroUnlocked = () => S.b[0].lvl >= 2;
const heroReady = () => heroUnlocked() && !S.hero.away && !(S.hero.down > Date.now());
const heroBonus = () => 0.2 + 0.05 * (S.hero.lvl - 1);

function tick(dt, quiet) {
  let jobs = 0;
  for (const b of S.b) {
    const d = B[b.type];
    if (d.prod && active(b)) for (const k in d.prod) { // le donjon encaisse directement ; les autres stockent en attendant la charrette
      const n = d.prod[k] * lvlMul(b) * dt;
      if (b.type === 'donjon' || quiet) S.res[k] += n;
      else { if (!b.store) b.store = {}; b.store[k] = Math.min(storeCap(b), (b.store[k] || 0) + n); }
    }
    if (b.left > 0 && (quiet ? jobs++ < builderCount() : actors.some((a) => a.job === b.id && a.at))) { // un chantier n'avance qu'avec un bâtisseur sur place
      b.left -= dt;
      if (b.left <= 0) { b.left = 0; if (b.up) { b.up = false; b.lvl++; toast(B[b.type].name + ' niveau ' + b.lvl); } else toast(B[b.type].name + ' : construction terminée'); syncActors(); refresh(); }
    }
    if (b.q && b.q.length && !b.left) {
      b.q[0].left -= dt;
      if (b.q[0].left <= 0) { const u = b.q.shift().u; S.army[u]++; toast(U[u].name + ' : formation terminée'); syncActors(); refresh(); }
    }
  }
  tickMarches(dt, quiet);
  const q = QUESTS[S.quest];
  if (q && q.ok()) { S.res.gold += q.gold; S.quest++; toast('Objectif atteint · +' + q.gold + ' or'); showQuest(); }
}

// ------------------------------------------------------------------ sprites
const SPR = {};
async function loadSprites() {
  const inline = window.SPRITE_SRC || null;
  await Promise.all(Object.keys(M.sprites).map(async (id) => {
    const m = M.sprites[id];
    let url = 'assets/sprites/' + m.file;
    try {
      let txt = inline ? inline[id] : await (await fetch(url)).text();
      if (!txt || txt.indexOf('<svg') < 0) throw new Error('svg');
      txt = txt.split(M.faction).join(S.faction);
      url = URL.createObjectURL(new Blob([txt], { type: 'image/svg+xml' }));
    } catch (e) { /* file:// : on garde l'URL directe, sans teinte de faction */ }
    const img = new Image();
    await new Promise((ok) => { img.onload = ok; img.onerror = ok; img.src = url; });
    const c = document.createElement('canvas');
    c.width = m.w * RS; c.height = m.h * RS;
    try { c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); } catch (e) { /* image manquante */ }
    let thumb = url;
    if (m.cat === 'batiments') try { // vignette recadrée sur le dessin pour la barre de construction
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3] > 110) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const w = x1 - x0, h = y1 - y0, sz = Math.max(w, h) + 8, t = document.createElement('canvas');
      t.width = t.height = sz; t.getContext('2d').drawImage(c, x0, y0, w, h, (sz - w) / 2, (sz - h) / 2, w, h);
      thumb = t.toDataURL();
    } catch (e) { /* canvas non lisible : vignette brute */ }
    SPR[id] = { c, m, url, thumb };
  }));
}
const SCALE = { personnages: 0.42, vehicules: 0.8, props: 1, batiments: 1 };
function blit(id, wx, wy, sc = 1, flip = false) {
  const s = SPR[id]; if (!s) return;
  const k = sc * (SCALE[s.m.cat] || 1);
  if (flip) { ctx.save(); ctx.translate(wx, wy); ctx.scale(-1, 1); ctx.drawImage(s.c, -s.m.ax * k, -s.m.ay * k, s.m.w * k, s.m.h * k); ctx.restore(); }
  else ctx.drawImage(s.c, wx - s.m.ax * k, wy - s.m.ay * k, s.m.w * k, s.m.h * k);
}

// ------------------------------------------------------------------ sol du royaume
let ground;
function paintGround(n, color, seed) {
  const c = document.createElement('canvas');
  c.width = n * HW * 2; c.height = n * HH * 2 + 40;
  const g = c.getContext('2d'), r = rng(seed);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = (i - j) * HW + n * HW, y = (i + j) * HH + HH;
    g.beginPath(); g.moveTo(x - HW, y); g.lineTo(x, y - HH); g.lineTo(x + HW, y); g.lineTo(x, y + HH); g.closePath();
    g.fillStyle = color(i, j, r); g.fill(); g.strokeStyle = 'rgba(20,32,28,.10)'; g.lineWidth = 1; g.stroke();
  }
  g.fillStyle = '#3b5a3a'; // tranche de la carte (bord sud)
  g.beginPath(); g.moveTo(0, n * HH + HH); g.lineTo(n * HW, n * HH * 2 + HH); g.lineTo(n * HW * 2, n * HH + HH);
  g.lineTo(n * HW * 2, n * HH + HH + 22); g.lineTo(n * HW, n * HH * 2 + HH + 22); g.lineTo(0, n * HH + HH + 22); g.closePath();
  g.globalCompositeOperation = 'destination-over'; g.fill();
  return c;
}
const GRASS = ['#5f9950', '#639d53', '#5b944d', '#67a257'];
function buildGround() {
  ground = paintGround(N, (i, j, r) => {
    const d = Math.hypot(i - 10.5, j - 10.5);
    return d < 2.6 ? '#b59a6a' : d < 3.4 && r() < 0.5 ? '#8fa860' : GRASS[(r() * 4) | 0];
  }, S.seed ^ 0x9e3779b9);
}

// ------------------------------------------------------------------ déplacements : chemins sur la grille
const isFree = (x, y) => inMap(x, y) && !occ.has(key(x, y));
const pickOne = (a) => a[(Math.random() * a.length) | 0];
function freeAround(x0, y0, n, r0, r1) { // tuiles libres à une distance r0..r1 d'une emprise n x n
  const out = [];
  for (let i = -r1; i < n + r1; i++) for (let j = -r1; j < n + r1; j++) {
    const d = Math.max(i < 0 ? -i : i >= n ? i - n + 1 : 0, j < 0 ? -j : j >= n ? j - n + 1 : 0);
    if (d >= r0 && d <= r1 && isFree(x0 + i, y0 + j)) out.push([x0 + i, y0 + j]);
  }
  return out;
}
function nearFree(x, y) { for (let r = 0; r < N; r++) { const c = freeAround(x, y, 1, r, r); if (c.length) return pickOne(c); } return [x, y]; }
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
function findPath(sx, sy, gx, gy, soft) { // parcours en largeur ; soft : traverse arbres et rochers, jamais les bâtiments
  if (sx === gx && sy === gy) return [];
  if (!inMap(sx, sy) || !inMap(gx, gy)) return null;
  const prev = new Int16Array(N * N).fill(-1), q = [key(sx, sy)], goal = key(gx, gy);
  prev[q[0]] = q[0];
  for (let h = 0; h < q.length && prev[goal] < 0; h++) {
    const k = q[h], x = (k / N) | 0, y = k % N;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, nk = key(nx, ny);
      if (!inMap(nx, ny) || prev[nk] >= 0) continue;
      const o = occ.get(nk);
      if (o && nk !== goal && !(soft && o.kind === 'prop')) continue;
      prev[nk] = k; q.push(nk);
    }
  }
  if (prev[goal] < 0) return null;
  const path = [];
  for (let k = goal; k !== q[0]; k = prev[k]) path.unshift([(k / N) | 0, k % N]);
  return path;
}
// avance o vers la tuile (gx, gy) en contournant les obstacles ; true à l'arrivée, null s'il n'y a pas de chemin (strict)
function walk(o, gx, gy, sp, soft, strict) {
  gx = Math.max(0, Math.min(N - 1, Math.round(gx))); gy = Math.max(0, Math.min(N - 1, Math.round(gy)));
  const gk = key(gx, gy);
  if (o.gk !== gk || o.path === undefined || o.path === null && !o.nopath) {
    o.gk = gk; o.path = findPath(Math.round(o.x), Math.round(o.y), gx, gy, soft); o.nopath = !o.path;
  }
  if (!o.path) return strict ? null : step(o, gx, gy, sp);
  const w = o.path.length ? o.path[0] : [gx, gy], dx = w[0] - o.x, dy = w[1] - o.y;
  if (Math.abs(dx) + Math.abs(dy) > 0.05) o.dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
  if (step(o, w[0], w[1], sp)) { if (!o.path.length) return true; o.path.shift(); }
  return false;
}
function repath() { // après une construction, une démolition ou une récolte
  for (const o of actors.concat(foes)) { o.path = undefined; o.gk = -1; }
  for (const a of actors.concat(trader ? [trader] : [])) {
    if (!isFree(Math.round(a.x), Math.round(a.y))) [a.x, a.y] = nearFree(Math.round(a.x), Math.round(a.y));
    if (a.job || a.task || a.carry || a.role === 'cart' || a.kind === 'trader') aim(a); // reprend son travail depuis la nouvelle disposition
    else if (!(foes.length && a.role === 'army')) { a.go = false; a.wait = Math.random(); }
  }
}

// ------------------------------------------------------------------ acteurs (vie du village)
function syncActors() {
  const want = [];
  for (let i = 0; i < builderCount(); i++) want.push({ type: 'batisseur', role: 'builder' });
  for (let i = 0; i < gathererCount(); i++) want.push({ type: 'villageois', role: 'civil' });
  for (const u of UNITS) for (let i = 0; i < S.army[u]; i++) want.push({ type: u, role: u === 'catapulte' ? 'siege' : 'army' });
  if (heroReady()) want.push({ type: 'chevalier', role: 'army' });
  const prod = S.b.filter((b) => B[b.type].prod && b.type !== 'donjon' && !b.left);
  prod.slice(0, 8).forEach((b, i) => want.push({ type: i % 2 ? 'chariot' : 'charrette', role: 'cart', home: b.id }));
  const next = [];
  for (const w of want) {
    const i = actors.findIndex((a) => a.type === w.type && a.role === w.role && a.home === w.home);
    if (i >= 0) next.push(actors.splice(i, 1)[0]);
    else {
      const k = S.b.find((x) => x.type === 'caserne'), wide = w.role === 'cart' || w.role === 'siege';
      const p = w.role === 'siege' && k ? pickOne(freeAround(k.x, k.y, 1, 1, 2)) || nearFree(k.x, k.y) : nearFree(11, 13);
      next.push({ ...w, x: p[0], y: p[1], gx: p[0], gy: p[1], wait: Math.random() * 2, go: false, ph: Math.random() * 6, flip: false, leg: 0, dir: 0, fresh: true,
        ox: wide ? 0 : (Math.random() - 0.5) * 0.5, oy: wide ? 0 : (Math.random() - 0.5) * 0.5, hp: STAT[w.type] ? STAT[w.type].hp : 1, cd: 0 });
    }
  }
  actors = next;
}
function retarget(a) { // flânerie : une tuile libre au pied d'un bâtiment
  let c;
  if (a.role === 'army') {
    const k = S.b.find((x) => x.type === 'caserne') || S.b[0];
    c = freeAround(k.x, k.y, B[k.type].size, 1, 2);
  } else {
    const b = pickOne(S.b);
    c = freeAround(b.x, b.y, B[b.type].size, 1, 1);
  }
  if (!c.length) { a.wait = 2; return; }
  [a.gx, a.gy] = pickOne(c); a.path = undefined; a.gk = -1; a.go = true;
}
// --- métiers : chaque personnage a un travail
function setDest(a, list, x, y) { // vise la tuile libre la plus proche de la liste, sinon près de (x, y)
  let best = null, bd = 1e9;
  for (const c of list) { const d = Math.abs(c[0] - a.x) + Math.abs(c[1] - a.y); if (d < bd) { bd = d; best = c; } }
  if (!best) best = nearFree(x, y);
  a.gx = best[0]; a.gy = best[1]; a.path = undefined; a.gk = -1; a.at = false;
}
const ringOf = (b) => freeAround(b.x, b.y, B[b.type].size, 1, 1);
function aim(a) { // (re)calcule la destination selon le travail en cours
  if (a.role === 'builder' && a.job) { const b = S.b.find((x) => x.id === a.job); if (b) setDest(a, ringOf(b), b.x, b.y); }
  else if (a.role === 'cart') { const b = a.leg ? S.b[0] : S.b.find((x) => x.id === a.home) || S.b[0]; setDest(a, ringOf(b), b.x, b.y); }
  else if (a.carry) setDest(a, ringOf(S.b[0]), 11, 12);
  else if (a.task) setDest(a, freeAround(a.task.x, a.task.y, 1, 1, 1), a.task.x, a.task.y);
  else if (a.kind === 'trader') { if (a.state === 'out') setDest(a, [], a.sx, a.sy); else setDest(a, ringOf(S.b[0]), 12, 12); }
}
function arrive(a, sp) { // marche vers la destination ; true une fois sur place
  if (a.at) return true;
  let r = walk(a, a.gx, a.gy, sp, false, true);
  if (r === null) r = step(a, a.gx, a.gy, sp); // aucun chemin dégagé : coupe tout droit
  if (r) a.at = true;
  return a.at;
}
function assignBuilders() {
  for (const b of S.b) {
    if (!(b.left > 0) || actors.some((a) => a.job === b.id)) continue;
    let best = null, bd = 1e9;
    for (const a of actors) if (a.role === 'builder' && !a.job) { const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y); if (d < bd) { bd = d; best = a; } }
    if (!best) return;
    best.job = b.id; aim(best);
  }
}
function removeProp(p) {
  S.gone.push(key(p.x, p.y)); S.marks = S.marks.filter((k) => k !== key(p.x, p.y));
  occ.delete(key(p.x, p.y)); props.splice(props.indexOf(p), 1);
  if (sel === p) select(null);
  repath();
}
function civil(a, dt) { // villageois : récolte les arbres et rochers désignés, puis rapporte au donjon
  if (a.carry) {
    if (arrive(a, 1.1 * dt)) { for (const k in a.carry) S.res[k] += a.carry[k]; a.carry = null; a.go = false; a.wait = 0.5; }
    return true;
  }
  if (a.task) {
    const p = a.task;
    if (!p.mark || !props.includes(p)) { a.task = null; return false; }
    if (!arrive(a, 1.2 * dt)) return true;
    p.work = (p.work || 0) + dt; a.ph += dt * 10;
    if (p.work >= 4) { a.task = null; a.carry = { ...HARVEST[p.type] }; removeProp(p); aim(a); }
    return true;
  }
  let best = null, bd = 1e9;
  for (const p of props) if (p.mark && !actors.some((b) => b.task === p)) { const d = Math.abs(p.x - a.x) + Math.abs(p.y - a.y); if (d < bd) { bd = d; best = p; } }
  if (!best) return false;
  a.task = best; a.go = false; aim(a);
  return true;
}
function cart(a, dt) { // charrette : charge la production du bâtiment et la livre au donjon
  const home = S.b.find((x) => x.id === a.home); if (!home) return;
  if (a.fresh) { a.fresh = false; aim(a); }
  if (a.wait > 0 && a.at) { a.wait -= dt; return; }
  if (!arrive(a, 0.9 * dt)) return;
  if (a.leg === 0) {
    if (stored(home) < 15) return; // attend un chargement suffisant
    a.cargo = {};
    for (const k in home.store) { a.cargo[k] = Math.floor(home.store[k]); home.store[k] -= a.cargo[k]; }
    a.leg = 1;
  } else {
    if (a.cargo) for (const k in a.cargo) S.res[k] += a.cargo[k];
    a.cargo = null; a.leg = 0;
  }
  aim(a); a.wait = 0;
}
// --- marchand itinérant
const VAL = { food: 1, wood: 1, stone: 1.6, gold: 3 };
function spawnTrader() {
  const p = nearFree(N - 1, 7 + ((Math.random() * 8) | 0)), offers = [];
  for (let t = 0; t < 40 && offers.length < 3; t++) {
    const a = pickOne(RES), b = pickOne(RES);
    if (a === b || offers.some((o) => o.a === a && o.b === b)) continue;
    const n = a === 'gold' ? 50 : 100;
    offers.push({ a, n, b, m: Math.max(5, Math.round(n * VAL[a] / VAL[b] * 0.8 / 5) * 5), left: 3 });
  }
  trader = { kind: 'trader', type: 'marchand', x: p[0], y: p[1], sx: p[0], sy: p[1], state: 'in', t: 75, offers, ph: 0, flip: false };
  aim(trader);
}
function doTrade(o) {
  if (!o || o.left <= 0 || S.res[o.a] < o.n) return false;
  S.res[o.a] -= o.n; S.res[o.b] += o.m; o.left--;
  return true;
}
function tradeTick(dt) {
  if (!trader) { S.trade.t -= dt; if (S.trade.t <= 0) spawnTrader(); return; }
  if (trader.state === 'stay') {
    trader.t -= dt;
    if (trader.t <= 0) { trader.state = 'out'; if (sel === trader) select(null); aim(trader); }
  } else if (arrive(trader, 1.1 * dt)) {
    if (trader.state === 'in') { trader.state = 'stay'; toast('Un marchand est arrivé près du donjon'); hud(); }
    else { if (sel === trader) select(null); trader = null; S.trade.t = 150 + Math.random() * 90; }
  }
}
function step(o, tx, ty, sp) { // avance o vers (tx, ty) ; renvoie true à l'arrivée
  const dx = tx - o.x, dy = ty - o.y, d = Math.hypot(dx, dy);
  if (d <= sp) { o.x = tx; o.y = ty; return true; }
  o.x += dx / d * sp; o.y += dy / d * sp; o.ph = (o.ph || 0) + sp * 9;
  if (Math.abs(dx - dy) > 0.01) o.flip = dx - dy < 0;
  return false;
}
function moveActors(dt) {
  assignBuilders();
  for (const a of actors) {
    if (a.down > 0) { a.down -= dt; continue; }
    if (a.role === 'siege') continue; // les engins de siège restent garés près de la caserne
    if (a.role === 'cart') { cart(a, dt); continue; }
    if (a.role === 'builder' && a.job) {
      const b = S.b.find((x) => x.id === a.job);
      if (!b || !(b.left > 0)) { a.job = null; a.at = false; a.go = false; a.wait = 0.5; }
      else if (arrive(a, 1.3 * dt)) a.ph += dt * 10;
      continue;
    }
    if (a.role === 'civil' && civil(a, dt)) continue;
    const st = STAT[a.type];
    if (a.role === 'army' && st) {
      if (foes.length && st.range > 0) continue; // au combat : géré par fight()
      if (a.hp < st.hp) a.hp = Math.min(st.hp, a.hp + 3 * dt);
    }
    if (!a.go) { a.wait -= dt; if (a.wait <= 0) retarget(a); continue; }
    if (walk(a, a.gx, a.gy, 1.2 * dt, false, true) !== false) { a.go = false; a.wait = 1 + Math.random() * 3; }
  }
  tradeTick(dt);
}

// ------------------------------------------------------------------ raids et combat en temps réel
function nearest(list, o, max) {
  let best = null, bd = max;
  for (const t of list) { const d = dist(t, o); if (d < bd) { bd = d; best = t; } }
  return best;
}
function startRaid() {
  const n = ++S.raid.n, side = (Math.random() * 4) | 0, c = 4 + Math.random() * (N - 8);
  const cnt = Math.min(2 + n, 14), brutes = Math.min(Math.floor(n / 3), 4);
  foes = [];
  for (let i = 0; i < cnt + brutes; i++) {
    const type = i < cnt ? 'brigand' : 'brute', o = c + (Math.random() - 0.5) * 5, e = Math.random() * 1.5;
    const p = side === 0 ? [e, o] : side === 1 ? [N - 1 - e, o] : side === 2 ? [o, e] : [o, N - 1 - e];
    foes.push({ type, x: p[0], y: p[1], sx: p[0], sy: p[1], hp: STAT[type].hp, cd: Math.random(), state: 'go', lootT: 0, ph: Math.random() * 6 });
  }
  const ring = freeAround(10, 10, 2, 1, 1), ring2 = ring.length ? ring : freeAround(10, 10, 2, 1, 3);
  for (const f of foes) [f.gx, f.gy] = ring2.length ? pickOne(ring2) : [12, 12];
  raidOn = true; raidLoot = 0; raidFled = false;
  toast('Raid ! ' + (cnt + brutes) + ' brigands attaquent le royaume');
}
function endRaid() {
  raidOn = false; S.raid.t = 150 + Math.random() * 70; shots = [];
  if (raidFled || raidLoot > 0) toast('Raid terminé : ' + Math.floor(raidLoot) + ' ressources pillées');
  else { const g = 15 * S.raid.n; S.res.gold += g; S.raid.rep = (S.raid.rep || 0) + 1; toast('Raid repoussé · +' + g + ' or'); }
  save();
}
function shoot(x0, y0, z0, t) { shots.push({ x0, y0, z0, x1: t.x, y1: t.y, t: 0 }); }
function fight(dt) {
  if (!raidOn && count('caserne') >= 1) {
    const before = S.raid.t; S.raid.t -= dt;
    if (before > 20 && S.raid.t <= 20) toast('Des brigands approchent du royaume');
    if (S.raid.t <= 0) startRaid();
  }
  for (const s of shots) s.t += dt;
  shots = shots.filter((s) => s.t < 0.22);
  if (!foes.length) { if (raidOn) endRaid(); return; }
  const army = actors.filter((a) => a.role === 'army' && STAT[a.type] && STAT[a.type].range > 0 && !(a.down > 0));
  const convoys = actors.filter((a) => a.role === 'cart' && a.cargo);

  for (const f of foes) {
    const st = STAT[f.type]; f.cd -= dt;
    if (f.state === 'flee') { if (walk(f, f.sx, f.sy, 1.7 * dt, true)) f.gone = true; continue; }
    const t = nearest(army, f, 3.5);
    if (t) {
      f.at = false;
      if (dist(f, t) <= st.range) { if (f.cd <= 0) { f.cd = st.cd; t.hp -= st.atk; } }
      else walk(f, t.x, t.y, 1.1 * dt, true);
    } else if ((f.prey = nearest(convoys, f, 4)) && f.prey.cargo) { // attaque un convoi chargé
      f.at = false;
      if (dist(f, f.prey) > 1.2) walk(f, f.prey.x, f.prey.y, 1.3 * dt, true);
      else { for (const k in f.prey.cargo) raidLoot += f.prey.cargo[k]; f.prey.cargo = null; f.prey.leg = 0; aim(f.prey); toast('Un convoi a été pillé par les brigands'); }
    } else if (!f.at) f.at = walk(f, f.gx, f.gy, 1.1 * dt, true); // contourne les bâtiments jusqu'au pied du donjon
    else { // pillage du donjon
      f.lootT += dt;
      const k = RES.reduce((a, b) => (S.res[a] > S.res[b] ? a : b)), take = Math.min(S.res[k], 3 * dt);
      S.res[k] -= take; raidLoot += take;
      if (f.lootT > 12) { f.state = 'flee'; raidFled = true; }
    }
  }
  for (const a of army) {
    const st = STAT[a.type]; a.cd -= dt; a.go = false;
    const t = nearest(foes, a, 99); if (!t) continue;
    if (dist(a, t) <= st.range) { if (a.cd <= 0) { a.cd = st.cd; t.hp -= st.atk; if (st.range > 1.5) shoot(a.x, a.y, 26, t); } }
    else walk(a, t.x, t.y, 1.9 * dt, false);
  }
  for (const b of S.b) {
    const range = b.type === 'tour' ? 4.8 : b.type === 'donjon' ? 3.6 : 0;
    if (!range || !active(b)) continue;
    b.cd = (b.cd || 0) - dt; if (b.cd > 0) continue;
    const n = B[b.type].size, c = { x: b.x + (n - 1) / 2, y: b.y + (n - 1) / 2 }, t = nearest(foes, c, range);
    if (t) { b.cd = 1.2; t.hp -= (b.type === 'tour' ? 10 : 5) * lvlMul(b); shoot(c.x, c.y, B[b.type].hit * 0.75, t); }
  }
  for (const f of foes) if (f.hp <= 0 && !f.gone) S.res.gold += 5;
  foes = foes.filter((f) => f.hp > 0 && !f.gone);
  let lost = false;
  for (const a of army) if (a.hp <= 0) {
    if (a.type === 'chevalier') { a.down = 30; a.hp = STAT.chevalier.hp; toast('Le chevalier est blessé et se replie'); }
    else { S.army[a.type] = Math.max(0, S.army[a.type] - 1); a.dead = true; lost = true; }
  }
  if (lost) { actors = actors.filter((a) => !a.dead); refresh(); }
}

// ------------------------------------------------------------------ carte du monde
const wk = (i, j) => i * WN + j;
function genWorld() {
  const r = rng(S.seed ^ 0x51ed270b), terr = new Uint8Array(WN * WN), c = HOME[0] + 0.5;
  for (let k = 0; k < 5; k++) {
    let cx, cy, t = 0;
    do { cx = 3 + r() * (WN - 6); cy = 3 + r() * (WN - 6); } while (Math.hypot(cx - c, cy - c) < 6.5 && ++t < 30);
    const rad = 1.6 + r() * 1.9;
    for (let i = 0; i < WN; i++) for (let j = 0; j < WN; j++) {
      const d = Math.hypot(i - cx, j - cy) + (r() - 0.5) * 0.9;
      if (d < rad) terr[wk(i, j)] = 1; else if (d < rad + 1 && !terr[wk(i, j)]) terr[wk(i, j)] = 2;
    }
  }
  const nodes = [], corners = [[3, 3], [WN - 5, 3], [3, WN - 5], [WN - 5, WN - 5]], fc = corners[(r() * 4) | 0];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) terr[wk(fc[0] + i, fc[1] + j)] = 0;
  nodes.push({ kind: 'node', id: 'f', type: 'forteresse', x: fc[0], y: fc[1], size: 2, base: 6 });
  for (let t = 0; t < 600 && nodes.length < 12; t++) {
    const i = 1 + ((r() * (WN - 2)) | 0), j = 1 + ((r() * (WN - 2)) | 0), d = Math.hypot(i - c, j - c);
    if (terr[wk(i, j)] || d < 3.4 || nodes.some((n) => Math.hypot(n.x + (n.size - 1) / 2 - i, n.y + (n.size - 1) / 2 - j) < 3.3)) continue;
    nodes.push({ kind: 'node', id: 'c' + nodes.length, type: 'camp', x: i, y: j, size: 1, base: Math.max(1, Math.min(6, Math.round(d / 2.4))) });
  }
  const busy = (i, j) => Math.hypot(i - c, j - c) < 2.2 || nodes.some((n) => Math.hypot(n.x + (n.size - 1) / 2 - i, n.y + (n.size - 1) / 2 - j) < n.size + 0.6);
  const wprops = [], cl = new Map();
  for (let i = 0; i < WN; i++) for (let j = 0; j < WN; j++) {
    const a = r(), b = r(), ck = ((i / 3) | 0) * 64 + ((j / 3) | 0);
    if (!cl.has(ck)) cl.set(ck, r());
    if (terr[wk(i, j)] || busy(i, j)) continue;
    const v = cl.get(ck);
    let type = null;
    if (v > 0.62) { if (a < 0.6) type = b < 0.6 ? 'sapin' : 'chene'; }
    else if (v < 0.16) { if (a < 0.42) type = 'montagne'; }
    else if (a < 0.05) type = 'chene'; else if (a > 0.975) type = 'rocher';
    if (type) wprops.push({ type, x: i, y: j });
  }
  const g = paintGround(WN, (i, j, rr) => {
    const t = terr[wk(i, j)];
    return t === 1 ? (rr() < 0.5 ? '#3f7fa6' : '#4487ad') : t === 2 ? '#d3c184' : GRASS[(rr() * 4) | 0];
  }, S.seed ^ 0x1234567);
  W = { terr, nodes, props: wprops, ground: g };
}
const nodeState = (n) => S.w.nodes[n.id] || {};
const nodeLvl = (n) => Math.min(9, n.base + (nodeState(n).k || 0));
const nodeAlive = (n) => !(nodeState(n).until > Date.now());
const nodeName = (n) => (n.type === 'camp' ? 'Camp de brigands' : 'Forteresse noire');
const nodeC = (n) => ({ x: n.x + (n.size - 1) / 2, y: n.y + (n.size - 1) / 2 });
function garrison(n) {
  const L = nodeLvl(n), fort = n.type === 'forteresse';
  return { brigand: fort ? 6 + 2 * L : 2 + 2 * L, brute: fort ? L - 2 : Math.floor(L / 2), wall: fort ? 200 + 40 * L : 0 };
}
function lootOf(n) {
  const L = nodeLvl(n), k = n.type === 'forteresse' ? 4 : 1;
  return { food: 40 * L * k, wood: 40 * L * k, stone: 25 * L * k, gold: 30 * L * k + (k > 1 ? 200 : 0) };
}
const travelTime = (n) => Math.round(Math.hypot(nodeC(n).x - HOME[0] - 0.5, nodeC(n).y - HOME[1] - 0.5) * 2.2);

function battle(units, n, hero) { // résolution par tours : renvoie survivants, pertes, victoire
  const g = garrison(n), our = {}, foe = { brigand: g.brigand * STAT.brigand.hp, brute: g.brute * STAT.brute.hp };
  for (const u of UNITS) our[u] = (units[u] || 0) * STAT[u].hp;
  let wall = g.wall;
  const alive = (pool, id) => Math.ceil(Math.max(0, pool[id]) / STAT[id].hp);
  const hit = (pool, order, dmg) => { for (const id of order) { const d = Math.min(pool[id], dmg); pool[id] -= d; dmg -= d; if (dmg <= 0) break; } };
  for (let round = 1; round <= 120; round++) {
    const L = alive(our, 'lancier'), A = alive(our, 'archer'), C = alive(our, 'catapulte');
    if (L + A + C === 0) break;
    let dmg = (L * STAT.lancier.atk + A * STAT.archer.atk * (round === 1 ? 2 : 1) + C * STAT.catapulte.atk) * (0.9 + Math.random() * 0.2) * (hero ? 1 + heroBonus() : 1);
    if (wall > 0) { wall -= C * STAT.catapulte.siege + (L + A) * 1.5; dmg *= 0.5; }
    hit(foe, ['brigand', 'brute'], dmg);
    const fb = alive(foe, 'brigand'), ft = alive(foe, 'brute');
    if (fb + ft === 0) break;
    hit(our, ['lancier', 'archer', 'catapulte'], (fb * STAT.brigand.atk + ft * STAT.brute.atk) * (0.9 + Math.random() * 0.2) * (wall > 0 ? 1.1 : 1) * (hero ? 0.9 : 1));
  }
  const left = {}, lost = {};
  for (const u of UNITS) { left[u] = alive(our, u); lost[u] = (units[u] || 0) - left[u]; }
  const win = alive(foe, 'brigand') + alive(foe, 'brute') === 0;
  return { win, left, lost, killed: { brigand: g.brigand - alive(foe, 'brigand'), brute: g.brute - alive(foe, 'brute') } };
}
function sendMarch(n) {
  const units = {};
  for (const u of UNITS) { units[u] = Math.min(pick[u] || 0, S.army[u]); S.army[u] -= units[u]; }
  if (!sumUnits(units)) return toast('Aucune troupe sélectionnée');
  const hero = !!pick.hero && heroReady();
  if (hero) S.hero.away = true;
  S.w.marches.push({ id: S.nid++, node: n.id, units, hero, t: 0, total: travelTime(n), phase: 'go', loot: null });
  syncActors(); toast('Armée en marche vers ' + nodeName(n).toLowerCase()); select(null); save();
}
const listUnits = (u, names) => Object.keys(u).filter((k) => u[k] > 0).map((k) => u[k] + ' ' + (names[k] || k)).join(', ') || 'aucune';
function tickMarches(dt, quiet) {
  for (const m of S.w.marches.slice()) {
    m.t += dt; if (m.t < m.total) continue;
    const n = W.nodes.find((x) => x.id === m.node);
    if (m.phase === 'go') {
      if (!n || !nodeAlive(n)) { m.phase = 'back'; m.t = 0; continue; }
      const L = nodeLvl(n), res = battle(m.units, n, m.hero), loot = res.win ? lootOf(n) : null;
      res.hero = m.hero ? { lvl: S.hero.lvl, bonus: Math.round(heroBonus() * 100) } : null;
      if (res.win) {
        S.w.nodes[n.id] = { k: (nodeState(n).k || 0) + 1, until: Date.now() + (n.type === 'forteresse' ? 900 : 300) * 1000 };
        S.w.wins = (S.w.wins || 0) + 1; if (n.type === 'forteresse') S.w.fort = (S.w.fort || 0) + 1;
        if (m.hero) { S.hero.xp += L; while (S.hero.lvl < 10 && S.hero.xp >= 4 * S.hero.lvl) { S.hero.xp -= 4 * S.hero.lvl; S.hero.lvl++; res.hero.up = S.hero.lvl; } }
      }
      m.units = res.left; m.loot = loot; m.phase = 'back'; m.t = 0;
      if (!sumUnits(res.left) && !m.hero) S.w.marches.splice(S.w.marches.indexOf(m), 1);
      if (quiet) toast(res.win ? 'Victoire en expédition' : 'Défaite en expédition'); else report(n, L, res, loot);
      refresh();
    } else {
      for (const u of UNITS) S.army[u] += m.units[u] || 0;
      if (m.loot) for (const k in m.loot) S.res[k] += m.loot[k];
      if (m.hero) { S.hero.away = false; if (!sumUnits(m.units)) S.hero.down = Date.now() + 60000; }
      S.w.marches.splice(S.w.marches.indexOf(m), 1);
      toast(m.loot ? 'Armée de retour avec le butin' : 'Armée de retour au royaume');
      syncActors(); refresh();
    }
  }
}
function report(n, L, res, loot) {
  const UN = { lancier: 'lancier(s)', archer: 'archer(s)', catapulte: 'catapulte(s)' }, FN = { brigand: 'brigand(s)', brute: 'brute(s)' };
  $('#report h2').textContent = res.win ? 'Victoire' : 'Défaite';
  $('#report h2').className = res.win ? 'win' : 'lose';
  $('#reportBody').innerHTML = '<p>' + nodeName(n) + ' · niv. ' + L + '</p>' +
    '<dl><dt>Ennemis vaincus</dt><dd>' + listUnits(res.killed, FN) + '</dd>' +
    '<dt>Pertes</dt><dd>' + listUnits(res.lost, UN) + '</dd>' +
    '<dt>Survivants</dt><dd>' + listUnits(res.left, UN) + '</dd>' +
    (res.hero ? '<dt>Héros</dt><dd>Chevalier niv. ' + res.hero.lvl + ' · +' + res.hero.bonus + ' % de dégâts' + (res.hero.up ? ' · passe niv. ' + res.hero.up : '') + '</dd>' : '') +
    (loot ? '<dt>Butin</dt><dd>' + costHTML(loot).replace('Coût', 'Butin') + '</dd>' : '') + '</dl>' +
    '<p class="muted">' + (res.win ? (sumUnits(res.left) ? 'L\'armée rentre avec le butin.' : '') : sumUnits(res.left) ? 'Les survivants battent en retraite.' : 'Aucun survivant.') + '</p>';
  const d = $('#report'); if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
}
$('#closeReport').addEventListener('click', () => $('#report').close());

function setScene(s) {
  if (s === scene) return;
  camSaved[scene] = { ...cam };
  scene = s; stopPlacing(); select(null);
  if (camSaved[s]) Object.assign(cam, camSaved[s]); else centerCam();
  document.body.classList.toggle('world', s === 'world');
  $('#worldBtn span').textContent = s === 'world' ? 'Royaume' : 'Monde';
  clampCam(); hud();
}
$('#worldBtn').addEventListener('click', () => setScene(scene === 'home' ? 'world' : 'home'));

// ------------------------------------------------------------------ rendu
function diamond(wx, wy, n) { ctx.beginPath(); ctx.moveTo(wx - HW * n, wy); ctx.lineTo(wx, wy - HH * n); ctx.lineTo(wx + HW * n, wy); ctx.lineTo(wx, wy + HH * n); ctx.closePath(); }
const tw = (x, y) => [(x - y) * HW, (x + y) * HH];
const bCenter = (b) => { const n = B[b.type].size, cx = b.x + (n - 1) / 2, cy = b.y + (n - 1) / 2; return [(cx - cy) * HW, (cx + cy) * HH, n]; };
function bar(wx, y, w, p, col, h = 8) {
  ctx.fillStyle = '#14201c'; ctx.fillRect(wx - w / 2 - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#31443f'; ctx.fillRect(wx - w / 2, y, w, h);
  ctx.fillStyle = col; ctx.fillRect(wx - w / 2, y, w * Math.max(0, Math.min(1, p)), h);
}
function badge(wx, wy, text, col = '#e8b93a', fg = '#14201c', k = 1) {
  if (k !== 1) { ctx.save(); ctx.translate(wx, wy); ctx.scale(k, k); badge(0, 0, text, col, fg); ctx.restore(); return; }
  ctx.font = 'bold 15px system-ui,sans-serif';
  const w = Math.max(24, ctx.measureText(text).width + 14);
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(wx - w / 2, wy - 12, w, 24, 12) : ctx.rect(wx - w / 2, wy - 12, w, 24);
  ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#14201c'; ctx.stroke();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, wx, wy + 1);
}
function begin(n, g) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#16221f'; ctx.fillRect(0, 0, cv.width, cv.height);
  const z = cam.z * dpr;
  ctx.setTransform(z, 0, 0, z, cv.width / 2 - cam.x * z, cv.height / 2 - cam.y * z);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(g, -n * HW, -HH);
  const pad = 200, x0 = cam.x - vw / 2 / cam.z - pad, x1 = cam.x + vw / 2 / cam.z + pad, y0 = cam.y - vh / 2 / cam.z - pad, y1 = cam.y + vh / 2 / cam.z + pad + 150;
  return (wx, wy) => wx > x0 && wx < x1 && wy > y0 && wy < y1;
}
function draw() {
  if (scene === 'world') return drawWorld();
  const vis = begin(N, ground);

  if (sel) {
    const [wx, wy, n] = sel.kind === 'prop' || sel.kind === 'trader' ? [(sel.x - sel.y) * HW, (sel.x + sel.y) * HH, 1] : sel.kind === 'node' ? [0, 0, 0] : bCenter(sel);
    diamond(wx, wy, n); ctx.fillStyle = 'rgba(232,185,58,.28)'; ctx.fill(); ctx.strokeStyle = '#e8b93a'; ctx.lineWidth = 3; ctx.stroke();
  }
  if (placing) {
    const n = B[placing.type].size, cx = placing.x + (n - 1) / 2, cy = placing.y + (n - 1) / 2;
    diamond((cx - cy) * HW, (cx + cy) * HH, n);
    ctx.fillStyle = placing.ok ? 'rgba(127,210,106,.45)' : 'rgba(255,110,90,.5)'; ctx.fill();
    ctx.strokeStyle = placing.ok ? '#d8ffd0' : '#ffd0c8'; ctx.lineWidth = 3; ctx.stroke();
  }

  const list = [];
  ctx.setLineDash([8, 6]); ctx.lineWidth = 3; ctx.strokeStyle = '#e8b93a';
  for (const p of props) if (p.mark) { const [wx, wy] = tw(p.x, p.y); diamond(wx, wy, 0.8); ctx.stroke(); } // récoltes demandées
  ctx.setLineDash([]);
  for (const p of props) { const [wx, wy] = tw(p.x, p.y); if (vis(wx, wy)) list.push([p.x + p.y, 0, p, wx, wy]); }
  for (const b of S.b) { const [wx, wy, n] = bCenter(b); list.push([b.x + b.y + (n - 1), 1, b, wx, wy]); }
  if (trader) { const [wx, wy] = tw(trader.x, trader.y); list.push([trader.x + trader.y, 5, trader, wx, wy]); }
  for (const a of actors) { if (a.down > 0) continue; const [wx, wy] = tw(a.x + (a.ox || 0), a.y + (a.oy || 0)); if (vis(wx, wy)) list.push([a.x + a.y, 2, a, wx, wy]); }
  for (const f of foes) { const [wx, wy] = tw(f.x, f.y); list.push([f.x + f.y, 4, f, wx, wy]); }
  if (placing) { const n = B[placing.type].size, cx = placing.x + (n - 1) / 2, cy = placing.y + (n - 1) / 2; list.push([placing.x + placing.y + n - 1 + 0.01, 3, placing, (cx - cy) * HW, (cx + cy) * HH]); }
  list.sort((a, b) => a[0] - b[0]);

  for (const [, kind, o, wx, wy] of list) {
    if (kind === 0) { blit(o.type, wx, wy); if (o.work > 0) bar(wx, wy - 96, 40, o.work / 4, '#e8b93a', 5); }
    else if (kind === 5) { blit('marchand', wx, wy - (o.state !== 'stay' ? Math.abs(Math.sin(o.ph || 0)) * 3 : 0), 1.15, o.flip); if (o.state === 'stay') badge(wx, wy - 92, 'Marchand'); }
    else if (kind === 2 || kind === 4) {
      const walking = kind === 4 ? o.state !== 'loot' : (o.go || o.job || o.task || o.carry || (foes.length && o.role === 'army')), k = o.type === 'brute' ? 1.25 : 1;
      const cart = o.role === 'cart'; // véhicules : vue de face vers +x/+y, vue de dos vers -x/-y, miroir pour l'axe y
      blit(cart && o.dir >= 2 ? o.type + '_dos' : o.type, wx, wy - (walking && !cart && o.role !== 'siege' ? Math.abs(Math.sin(o.ph || 0)) * 3 : 0), k, cart ? o.dir % 2 === 1 : o.flip);
      const st = STAT[o.type];
      if (st && o.hp < st.hp && (kind === 4 || o.role === 'army')) bar(wx, wy - 76 * k, 30, o.hp / st.hp, kind === 4 ? '#ff6e5a' : '#7fd26a', 4);
      if (o.carry) blit(o.carry.stone ? 'tas_pierre' : 'tas_bois', wx + (o.flip ? -12 : 12), wy - 4, 0.3);
    }
    else if (kind === 3) { ctx.globalAlpha = 0.75; blit(o.type, wx, wy); ctx.globalAlpha = 1; }
    else {
      const d = B[o.type], building = o.left > 0 && !o.up;
      blit(building ? 'chantier' : o.type, wx, wy, building ? d.size : 1);
      if (o.left > 0) bar(wx, wy - (building ? 70 * d.size : d.hit) - 6, 70 * d.size, 1 - o.left / (o.total || 1), '#e8b93a');
      if (o.q && o.q.length && !o.left) bar(wx, wy - d.hit - 6, 56, 1 - o.q[0].left / U[o.q[0].u].time, '#7fd26a', 6);
      if (o.lvl > 1) badge(wx - HW * d.size * 0.62, wy + 4, String(o.lvl));
      if (stored(o) >= 15) badge(wx + HW * d.size * 0.55, wy - d.hit * 0.55, String(Math.floor(stored(o))), stored(o) >= storeCap(o) - 1 ? '#ff8a73' : '#f3ead2', '#14201c', 0.85);
    }
  }
  ctx.lineCap = 'round';
  for (const s of shots) { // flèches
    const p = s.t / 0.22, q = Math.max(0, p - 0.25), [ax, ay] = tw(s.x0, s.y0), [bx, by] = tw(s.x1, s.y1);
    const X = (k) => ax + (bx - ax) * k, Y = (k) => ay - s.z0 + (by - 14 - ay + s.z0) * k - Math.sin(k * Math.PI) * 14;
    ctx.beginPath(); ctx.moveTo(X(q), Y(q)); ctx.lineTo(X(p), Y(p)); ctx.strokeStyle = '#14201c'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = '#f3ead2'; ctx.lineWidth = 2; ctx.stroke();
  }
}
function drawWorld() {
  const vis = begin(WN, W.ground), hc = [HOME[0] + 0.5, HOME[1] + 0.5], [hx, hy] = tw(hc[0], hc[1]);
  if (sel && sel.kind === 'node') {
    const c = nodeC(sel), [wx, wy] = tw(c.x, c.y);
    diamond(wx, wy, sel.size); ctx.fillStyle = 'rgba(232,185,58,.3)'; ctx.fill(); ctx.strokeStyle = '#e8b93a'; ctx.lineWidth = 3; ctx.stroke();
  }
  diamond(hx, hy, 2); ctx.fillStyle = 'rgba(181,154,106,.9)'; ctx.fill();
  ctx.setLineDash([10, 10]); ctx.lineWidth = 4; ctx.strokeStyle = S.faction;
  for (const m of S.w.marches) {
    const n = W.nodes.find((x) => x.id === m.node); if (!n) continue;
    const c = nodeC(n), [nx, ny] = tw(c.x, c.y);
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(nx, ny); ctx.stroke();
  }
  ctx.setLineDash([]);
  const list = [];
  for (const p of W.props) { const [wx, wy] = tw(p.x, p.y); if (vis(wx, wy)) list.push([p.x + p.y, 0, p, wx, wy]); }
  for (const n of W.nodes) { const c = nodeC(n), [wx, wy] = tw(c.x, c.y); list.push([c.x + c.y, 1, n, wx, wy]); }
  list.push([hc[0] + hc[1], 2, null, hx, hy]);
  for (const m of S.w.marches) {
    const n = W.nodes.find((x) => x.id === m.node); if (!n) continue;
    const c = nodeC(n), p = m.phase === 'go' ? m.t / m.total : 1 - m.t / m.total, x = hc[0] + (c.x - hc[0]) * p, y = hc[1] + (c.y - hc[1]) * p, [wx, wy] = tw(x, y);
    list.push([x + y, 3, m, wx, wy, (c.x - c.y < hc[0] - hc[1]) !== (m.phase !== 'go')]);
  }
  list.sort((a, b) => a[0] - b[0]);
  for (const [, kind, o, wx, wy, flip] of list) {
    if (kind === 0) blit(o.type, wx, wy);
    else if (kind === 2) blit('donjon', wx, wy);
    else if (kind === 3) { blit('banniere', wx - 14, wy, 0.6); blit(o.hero ? 'chevalier' : o.units.lancier ? 'lancier' : o.units.archer ? 'archer' : 'catapulte', wx, wy, 1.5, flip); }
    else if (nodeAlive(o)) blit(o.type, wx, wy);
    else { ctx.globalAlpha = 0.55; blit('tas_bois', wx, wy); ctx.globalAlpha = 1; blit('feu', wx + 10, wy + 6, 0.8); }
  }
  const ks = Math.max(1, 0.85 / cam.z); // étiquettes lisibles quel que soit le zoom
  for (const n of W.nodes) {
    const c = nodeC(n), [wx, wy] = tw(c.x, c.y);
    if (!vis(wx, wy)) continue;
    if (nodeAlive(n)) badge(wx, wy - (n.size === 2 ? 190 : 78), 'Niv. ' + nodeLvl(n), '#2f2a36', '#f3ead2', ks);
    else badge(wx, wy - 60, mmss((nodeState(n).until - Date.now()) / 1000), '#31443f', '#b7c9bf', ks);
  }
  badge(hx, hy - 196, 'Votre royaume', '#f3ead2', '#14201c', ks);
}

// ------------------------------------------------------------------ caméra et entrées tactiles
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  vw = window.innerWidth; vh = window.innerHeight;
  cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
  clampCam();
}
function clampCam() {
  const n = scene === 'world' ? WN : N;
  cam.z = Math.max(0.3, Math.min(1.7, cam.z));
  cam.x = Math.max(-n * HW, Math.min(n * HW, cam.x));
  cam.y = Math.max(-HH, Math.min(n * HH * 2, cam.y));
}
function toTile(px, py) {
  const wx = (px - vw / 2) / cam.z + cam.x, wy = (py - vh / 2) / cam.z + cam.y;
  return { i: Math.round((wx / HW + wy / HH) / 2), j: Math.round((wy / HH - wx / HW) / 2), wx, wy };
}
function zoomAt(px, py, f) {
  const wx = (px - vw / 2) / cam.z + cam.x, wy = (py - vh / 2) / cam.z + cam.y;
  cam.z = Math.max(0.3, Math.min(1.7, cam.z * f));
  cam.x = wx - (px - vw / 2) / cam.z; cam.y = wy - (py - vh / 2) / cam.z; clampCam();
}
const ptrs = new Map(); let moved = 0, pinch = 0;
cv.addEventListener('pointerdown', (e) => {
  try { cv.setPointerCapture(e.pointerId); } catch (err) { /* pointeur synthétique */ }
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) moved = 0;
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); moved = 99; }
});
cv.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (ptrs.size === 1) {
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 10) { cam.x -= dx / cam.z; cam.y -= dy / cam.z; clampCam(); }
    p.x = e.clientX; p.y = e.clientY;
  } else if (ptrs.size === 2) {
    p.x = e.clientX; p.y = e.clientY;
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch > 0 && d > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
    cam.x -= dx / 2 / cam.z; cam.y -= dy / 2 / cam.z; clampCam();
    pinch = d;
  }
});
function up(e) {
  const had = ptrs.has(e.pointerId); ptrs.delete(e.pointerId);
  if (had && ptrs.size === 0 && moved <= 10 && e.type === 'pointerup') tap(e.clientX, e.clientY);
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 0.89); }, { passive: false });
window.addEventListener('resize', resize);

function tap(px, py) {
  const t = toTile(px, py);
  if (scene === 'world') {
    let hit = null, bd = 1e9;
    for (const n of W.nodes) {
      const c = nodeC(n), [wx, wy] = tw(c.x, c.y), d = Math.hypot(t.wx - wx, (t.wy - wy + 30 * n.size) * 1.4);
      if (d < 80 * n.size && d < bd) { bd = d; hit = n; }
    }
    const [hx, hy] = tw(HOME[0] + 0.5, HOME[1] + 0.5);
    if (!hit && Math.abs(t.wx - hx) < 110 && t.wy < hy + 60 && t.wy > hy - 180) return setScene('home');
    return select(hit);
  }
  if (placing) { setGhost(t.i, t.j); return; }
  if (trader && trader.state === 'stay') { const [wx, wy] = tw(trader.x, trader.y); if (Math.abs(t.wx - wx) < 34 && t.wy < wy + 16 && t.wy > wy - 90) return select(trader); }
  let hit = null;
  const bs = S.b.slice().sort((a, b) => (b.x + b.y) - (a.x + a.y));
  for (const b of bs) {
    const [wx, wy, n] = bCenter(b), d = B[b.type];
    if (Math.abs(t.wx - wx) < 46 * n && t.wy < wy + HH * n * 0.8 && t.wy > wy - d.hit) { hit = b; break; }
  }
  if (!hit && inMap(t.i, t.j)) hit = occ.get(key(t.i, t.j)) || null;
  if (!hit && inMap(t.i + 1, t.j + 1)) { const p = occ.get(key(t.i + 1, t.j + 1)); if (p && p.kind === 'prop' && (p.type === 'sapin' || p.type === 'chene')) hit = p; }
  select(hit);
}

// ------------------------------------------------------------------ interface
const fmt = (n) => n >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(Math.floor(n));
function costHTML(c) {
  const parts = RES.filter((k) => c[k]).map((k) => '<span class="' + (S.res[k] >= c[k] ? '' : 'no') + '"><i class="dot ' + k + '"></i>' + c[k] + '</span>');
  return '<span class="cost" aria-label="Coût">' + (parts.join('') || 'Gratuit') + '</span>';
}
function hud() {
  const r = rates();
  let h = RES.map((k) => '<div class="chip" title="' + RES_NAME[k] + '"><i class="dot ' + k + '"></i>' + fmt(S.res[k]) +
    (r[k] ? '<small>+' + r[k].toFixed(1) + '/s</small>' : '') + '</div>').join('') +
    '<div class="chip" title="population"><i class="dot pop"></i>' + popUsed() + '/' + popCap() + '</div>';
  if (armyTotal()) h += '<div class="chip" title="armée au royaume"><i class="dot army"></i>' + sumUnits(S.army) + (S.w.marches.length ? '<small>+' + (armyTotal() - sumUnits(S.army)) + ' en marche</small>' : '') + '</div>';
  if (count('caserne') >= 1) h += '<div class="chip raid' + (raidOn || S.raid.t < 30 ? ' hot' : '') + '">' + (raidOn ? 'Raid en cours · ' + foes.length : 'Raid dans ' + mmss(Math.max(0, S.raid.t))) + '</div>';
  if (trader && trader.state === 'stay') h += '<button class="chip trade" data-act="trader">Marchand · ' + mmss(trader.t) + '</button>';
  $('#res').innerHTML = h;
  document.querySelectorAll('.bbtn').forEach((el) => {
    const d = B[el.dataset.type];
    el.classList.toggle('off', !afford(d.cost));
    el.querySelector('.cost').outerHTML = costHTML(d.cost);
  });
  if (sel && !$('#panel').hidden) document.querySelectorAll('#panel [data-cost]:not([data-lock])').forEach((el) => { el.disabled = !afford(JSON.parse(el.dataset.cost)); });
}
function buildBar() {
  $('#build').innerHTML = BUILD_ORDER.map((t) => '<button class="bbtn" data-type="' + t + '"><img alt="" src="' + SPR[t].thumb + '"><b>' + B[t].name + '</b>' + costHTML(B[t].cost) + '</button>').join('');
}
$('#res').addEventListener('click', (e) => { if (e.target.closest('[data-act=trader]') && trader) { if (scene !== 'home') setScene('home'); select(trader); } });
$('#build').addEventListener('click', (e) => {
  const el = e.target.closest('.bbtn'); if (!el) return;
  startPlacing(el.dataset.type);
});
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }
function showQuest() {
  const q = QUESTS[S.quest], el = $('#quest');
  el.hidden = false;
  el.innerHTML = q ? '<b>Objectif ' + (S.quest + 1) + '/' + QUESTS.length + '</b> · ' + q.t + ' <span class="cost"><span><i class="dot gold"></i>+' + q.gold + '</span></span>'
    : '<b>Empire établi</b> · continuez à développer votre royaume';
}

function startPlacing(type) {
  const d = B[type];
  if (!afford(d.cost)) { toast('Ressources insuffisantes'); return; }
  if (d.workers && popUsed() + d.workers > popCap()) { toast('Population insuffisante : construisez une maison'); return; }
  select(null);
  const c = toTile(vw / 2, vh / 2 - 40);
  placing = { type, x: 0, y: 0, ok: false };
  let best = null;
  for (let r = 0; r < 8 && !best; r++) for (let i = -r; i <= r && !best; i++) for (let j = -r; j <= r && !best; j++) if (free(type, c.i + i, c.j + j)) best = [c.i + i, c.j + j];
  setGhost(best ? best[0] : c.i, best ? best[1] : c.j);
  $('#place').hidden = false;
  document.querySelectorAll('.bbtn').forEach((el) => el.classList.toggle('sel', el.dataset.type === type));
}
function setGhost(i, j) {
  placing.x = Math.max(0, Math.min(N - 1, i)); placing.y = Math.max(0, Math.min(N - 1, j));
  placing.ok = free(placing.type, placing.x, placing.y);
  const idle = actors.filter((a) => a.role === 'builder' && !a.job).length;
  const m = $('#placeMsg'); m.textContent = placing.ok ? B[placing.type].name + ' · ' + (idle ? idle + ' bâtisseur' + (idle > 1 ? 's' : '') + ' libre' + (idle > 1 ? 's' : '') : 'chantier mis en attente : bâtisseurs occupés') : 'Emplacement occupé';
  m.classList.toggle('bad', !placing.ok); $('#placeOk').disabled = !placing.ok;
}
function stopPlacing() { placing = null; $('#place').hidden = true; document.querySelectorAll('.bbtn').forEach((el) => el.classList.remove('sel')); }
$('#placeCancel').addEventListener('click', stopPlacing);
$('#placeOk').addEventListener('click', () => {
  if (!placing || !placing.ok) return;
  const d = B[placing.type];
  if (!afford(d.cost)) { toast('Ressources insuffisantes'); return; }
  pay(d.cost);
  const b = { id: S.nid++, type: placing.type, x: placing.x, y: placing.y, lvl: 1, left: d.time, total: d.time, q: [] };
  S.b.push(b); mark(b, b); repath(); stopPlacing(); hud(); save();
  if (!actors.some((a) => a.role === 'builder' && !a.job)) toast('Chantier en attente : tous les bâtisseurs sont occupés');
});

function select(o) {
  sel = o; confirmDemolish = 0;
  if (o && o.kind === 'node') { pick = { hero: heroReady() }; for (const u of UNITS) pick[u] = S.army[u]; }
  refresh();
}
function nodePanel(n) {
  let h = '<h2>' + nodeName(n) + ' · niv. ' + nodeLvl(n) + '</h2>';
  if (!nodeAlive(n)) return h + '<p>Détruit. Les brigands reviendront, plus nombreux, dans ' + mmss((nodeState(n).until - Date.now()) / 1000) + '.</p>';
  const g = garrison(n);
  h += '<p>Défenseurs : ' + g.brigand + ' brigands' + (g.brute ? ', ' + g.brute + ' brute' + (g.brute > 1 ? 's' : '') : '') + (g.wall ? ' derrière des remparts (catapultes conseillées)' : '') +
    '. Trajet : ' + travelTime(n) + ' s. Butin : ' + costHTML(lootOf(n)).replace('Coût', 'Butin') + '</p>';
  if (S.w.marches.some((m) => m.node === n.id && m.phase === 'go')) return h + '<p>Une armée est déjà en route.</p>';
  if (!sumUnits(S.army)) return h + '<p>Aucune troupe disponible : formez des soldats à la caserne du royaume.</p>';
  h += '<div class="steps">';
  for (const u of UNITS) if (S.army[u] > 0) {
    pick[u] = Math.min(pick[u] || 0, S.army[u]);
    h += '<div class="stepper"><button class="btn" data-act="minus" data-u="' + u + '" aria-label="Moins de ' + U[u].plural + '">−</button><span><b>' + pick[u] + '</b>/' + S.army[u] + ' ' + U[u].plural +
      '</span><button class="btn" data-act="plus" data-u="' + u + '" aria-label="Plus de ' + U[u].plural + '">+</button></div>';
  }
  h += '</div>';
  if (heroReady()) h += '<div class="acts"><button class="btn toggle' + (pick.hero ? ' on' : '') + '" data-act="hero" aria-pressed="' + !!pick.hero + '">Chevalier niv. ' + S.hero.lvl + '<small>' + (pick.hero ? 'mène l\'armée · +' + Math.round(heroBonus() * 100) + ' % de dégâts' : 'reste au royaume') + '</small></button></div>';
  else if (heroUnlocked()) h += '<p>Chevalier indisponible (' + (S.hero.away ? 'déjà en expédition' : 'blessé, de retour dans ' + mmss((S.hero.down - Date.now()) / 1000)) + ').</p>';
  else h += '<p>Donjon niveau 2 : débloque le chevalier, un héros qui mène l\'armée.</p>';
  return h + '<div class="acts"><button class="btn primary" data-act="attack"' + (sumUnits(pick) ? '' : ' disabled') + '>Attaquer</button></div>';
}
const jobText = (b) => (b.up ? 'Amélioration' : 'Construction') + (actors.some((a) => a.job === b.id && a.at) ? ' en cours…' : actors.some((a) => a.job === b.id) ? ' : un bâtisseur est en route…' : ' en attente d\'un bâtisseur libre.');
function refresh() {
  const el = $('#panel');
  if (sel && sel.kind === 'trader' && sel !== trader) sel = null;
  if (sel && sel.kind !== 'prop' && sel.kind !== 'node' && sel.kind !== 'trader' && !S.b.includes(sel)) sel = null;
  if (!sel) { el.hidden = true; return; }
  let h = '<button class="x" data-act="close" aria-label="Fermer">×</button>';
  if (sel.kind === 'node') h += nodePanel(sel);
  else if (sel.kind === 'trader') {
    h += '<h2>Marchand itinérant</h2><p>Il échange une ressource contre une autre. Repart dans <span id="pstat">' + mmss(Math.max(0, sel.t)) + '</span>.</p><div class="acts">';
    sel.offers.forEach((o, i) => {
      h += '<button class="btn" data-act="trade" data-i="' + i + '"' + (o.left && S.res[o.a] >= o.n ? '' : ' disabled') + '><span class="cost"><span><i class="dot ' + o.a + '"></i>' + o.n + '</span><span>→</span><span><i class="dot ' + o.b + '"></i>' + o.m + '</span></span><small>' + (o.left ? 'encore ' + o.left + ' fois' : 'épuisé') + '</small></button>';
    });
    h += '</div>';
  }
  else if (sel.kind === 'prop') {
    const m = M.sprites[sel.type], g = HARVEST[sel.type];
    h += '<h2>' + m.name + '</h2><p>' + (!g ? 'Décor du village.' : sel.mark ? 'Récolte demandée : un villageois s\'en charge dès qu\'il est libre.' : 'Un villageois peut venir la récolter et rapporter le tout au donjon.') + '</p><div class="acts">';
    h += !g ? '<button class="btn" data-act="harvest">Retirer</button>' : sel.mark ? '<button class="btn" data-act="unmark">Annuler la récolte</button>'
      : '<button class="btn primary" data-act="mark">Envoyer un villageois ' + costHTML(g).replace('Coût', 'Gain') + '</button>';
    h += '</div>';
  } else {
    const b = sel, d = B[b.type], busy = b.left > 0;
    h += '<h2>' + d.name + ' · niv. ' + b.lvl + '</h2><p>';
    if (busy) h += '<span id="pstat">' + jobText(b) + '</span>';
    else if (d.prod) h += 'Produit ' + Object.keys(d.prod).map((k) => '+' + (d.prod[k] * lvlMul(b)).toFixed(1) + ' ' + RES_NAME[k] + '/s').join(', ') + (d.pop ? ' · population +' + (d.pop + 2 * (b.lvl - 1)) : '') + '.' + (b.type === 'donjon' ? ' Tire sur les assaillants proches. ' + builderCount() + ' bâtisseurs' + (heroUnlocked() ? ', chevalier niv. ' + S.hero.lvl + ' (' + S.hero.xp + '/' + 4 * S.hero.lvl + ' xp)' : '') + '.' : ' En réserve : ' + Math.floor(stored(b)) + '/' + storeCap(b) + ', livré au donjon par charrette.');
    else if (d.pop) h += 'Population +' + (d.pop + 2 * (b.lvl - 1)) + '.';
    else if (d.train) h += 'Armée : ' + UNITS.map((u) => S.army[u] + ' ' + U[u].plural).join(', ') + (b.q.length ? ' · file : ' + b.q.length : '') + '.';
    else h += 'Tire des flèches sur les brigands à portée (' + Math.round(10 * lvlMul(b)) + ' dégâts).';
    h += '</p><div class="acts">';
    if (!busy) {
      if (d.train) for (const u of d.train) {
        const lock = U[u].need && b.lvl < U[u].need;
        h += '<button class="btn" data-act="train" data-u="' + u + '" data-cost=\'' + JSON.stringify(U[u].cost) + '\'' + (lock ? ' data-lock="1" disabled' : '') + '>' + U[u].name + (lock ? '<small>caserne niv. ' + U[u].need + '</small>' : costHTML(U[u].cost)) + '</button>';
      }
      if (b.lvl < MAX_LVL) { const c = upCost(b); h += '<button class="btn primary" data-act="up" data-cost=\'' + JSON.stringify(c) + '\'>Améliorer' + costHTML(c) + '</button>'; }
      if (b.type !== 'donjon') h += '<button class="btn ghost danger" data-act="demolish">' + (confirmDemolish === b.id ? 'Confirmer ?' : 'Démolir') + '</button>';
    }
    h += '</div>';
  }
  el.innerHTML = h; el.hidden = false; hud();
}
$('#panel').addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el || !sel) return;
  const act = el.dataset.act;
  if (act === 'close') return select(null);
  if (sel.kind === 'node') {
    const u = el.dataset.u;
    if (act === 'minus') pick[u] = Math.max(0, (pick[u] || 0) - 1);
    else if (act === 'plus') pick[u] = Math.min(S.army[u], (pick[u] || 0) + 1);
    else if (act === 'hero') pick.hero = !pick.hero;
    else if (act === 'attack') return sendMarch(sel);
    return refresh();
  }
  if (sel.kind === 'trader') {
    if (act === 'trade' && doTrade(sel.offers[+el.dataset.i])) { toast('Échange conclu'); save(); }
    return refresh();
  }
  if (act === 'mark' || act === 'unmark') {
    sel.mark = act === 'mark'; sel.work = 0;
    S.marks = S.marks.filter((k) => k !== key(sel.x, sel.y)); if (sel.mark) S.marks.push(key(sel.x, sel.y));
    if (sel.mark && !actors.some((a) => a.role === 'civil' && !a.task && !a.carry)) toast('Tous les villageois sont occupés : récolte mise en attente');
    refresh(); save(); return;
  }
  if (act === 'harvest') {
    if (HARVEST[sel.type]) return; // les ressources se récoltent par un villageois
    removeProp(sel); save(); return;
  }
  const b = sel;
  if (act === 'up') {
    const c = upCost(b); if (!afford(c)) return toast('Ressources insuffisantes');
    pay(c); b.up = true; b.left = b.total = upTime(b);
  } else if (act === 'train') {
    const u = el.dataset.u;
    if (U[u].need && b.lvl < U[u].need) return toast('Améliorez la caserne au niveau ' + U[u].need);
    if (!afford(U[u].cost)) return toast('Ressources insuffisantes');
    if (popUsed() + U[u].pop > popCap()) return toast('Population insuffisante : construisez une maison');
    if (b.q.length >= 5) return toast('File de formation pleine');
    pay(U[u].cost); b.q.push({ u, left: U[u].time });
  } else if (act === 'demolish') {
    if (confirmDemolish !== b.id) { confirmDemolish = b.id; return refresh(); }
    const d = B[b.type];
    if (d.pop && popUsed() > popCap() - (d.pop + 2 * (b.lvl - 1))) return toast('Ces logements sont occupés');
    for (const k in d.cost) S.res[k] += Math.floor(d.cost[k] / 2);
    mark(b, null); S.b.splice(S.b.indexOf(b), 1); sel = null; syncActors(); repath();
  }
  refresh(); save();
});

// menu
const menu = $('#menu');
function factionRow() {
  $('#factions').innerHTML = FACTIONS.map((c) => '<button class="sw' + (c === S.faction ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="Faction ' + c + '"></button>').join('');
}
$('#menuBtn').addEventListener('click', () => { factionRow(); if (menu.showModal) menu.showModal(); else menu.setAttribute('open', ''); });
$('#closeMenu').addEventListener('click', () => menu.close());
$('#factions').addEventListener('click', async (e) => {
  const el = e.target.closest('.sw'); if (!el) return;
  S.faction = el.dataset.c; factionRow(); await loadSprites(); buildBar(); hud(); save();
});
// PC : flèches ou ZQSD/WASD pour déplacer la carte, +/- pour zoomer, Échap pour fermer, M pour la carte du monde
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (placing) stopPlacing(); else if (sel) select(null); return; }
  if (k === 'm') return setScene(scene === 'home' ? 'world' : 'home');
  if (k === '+' || k === '=') return zoomAt(vw / 2, vh / 2, 1.15);
  if (k === '-') return zoomAt(vw / 2, vh / 2, 0.87);
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'z', 'q', 's', 'd', 'w', 'a'].includes(k)) { keys.add(k); if (k.startsWith('arrow')) e.preventDefault(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
function keyPan(dt) {
  if (!keys.size) return;
  const v = 700 * dt / cam.z, has = (...k) => k.some((x) => keys.has(x));
  if (has('arrowleft', 'q', 'a')) cam.x -= v; if (has('arrowright', 'd')) cam.x += v;
  if (has('arrowup', 'z', 'w')) cam.y -= v; if (has('arrowdown', 's')) cam.y += v;
  clampCam();
}
let resetArmed = false;
$('#resetBtn').addEventListener('click', () => {
  if (!resetArmed) { resetArmed = true; $('#resetBtn').textContent = 'Tout effacer ?'; setTimeout(() => { resetArmed = false; $('#resetBtn').textContent = 'Nouvelle partie'; }, 3000); return; }
  const f = S.faction; S = newState(); S.faction = f; actors = []; foes = []; shots = []; raidOn = false; trader = null; sel = null; placing = null; $('#place').hidden = true;
  camSaved.home = camSaved.world = null;
  buildWorld(); buildGround(); genWorld(); syncActors(); setScene('home'); centerCam(); showQuest(); refresh(); hud(); save(); menu.close();
});

// ------------------------------------------------------------------ boucle
function centerCam() {
  if (scene === 'world') { const [x, y] = tw(HOME[0] + 0.5, HOME[1] + 0.5); cam.x = x; cam.y = y - 40; cam.z = Math.max(0.4, Math.min(0.8, Math.min(vw, vh) / 760)); }
  else { cam.x = 0; cam.y = 21 * HH; cam.z = Math.max(0.45, Math.min(1, Math.min(vw, vh) / 620)); }
  clampCam();
}
let last = 0, hudT = 0, saveT = 0;
function frame(t) {
  const dt = Math.min(0.25, (t - last) / 1000 || 0); last = t;
  if (!TEST) { tick(dt); fight(dt); moveActors(dt); }
  keyPan(dt); draw();
  hudT += dt;
  if (hudT > 0.3) {
    hudT = 0; hud();
    if (sel && sel.kind === 'node' && !nodeAlive(sel)) refresh();
    const ps = document.getElementById('pstat'); // texte vivant du panneau, sans le reconstruire
    if (ps && sel) ps.textContent = sel.kind === 'trader' ? mmss(Math.max(0, sel.t)) : sel.left > 0 ? jobText(sel) : ps.textContent;
  }
  saveT += dt; if (saveT > 10) { saveT = 0; save(); }
  requestAnimationFrame(frame);
}
function offline() {
  const dt = Math.min(3600, Math.max(0, (Date.now() - (S.t || Date.now())) / 1000));
  if (dt < 20) return;
  const before = { ...S.res };
  for (let left = dt; left > 0; left -= 5) tick(Math.min(5, left), true);
  const gain = RES.map((k) => [k, Math.floor(S.res[k] - before[k])]).filter((g) => g[1] > 0).map((g) => '+' + fmt(g[1]) + ' ' + RES_NAME[g[0]]);
  if (gain.length) setTimeout(() => toast('Pendant votre absence : ' + gain.join(', ')), 600);
}

async function start() {
  const hot = window.claude && window.claude.hot; // hébergement en artifact : garde la partie lors d'une mise à jour de la page
  S = (hot && hot.data && hot.data.v === 1 && Array.isArray(hot.data.b) ? migrate(hot.data) : null) || load() || newState();
  if (hot && hot.snapshot) hot.snapshot(() => S);
  resize(); buildWorld(); buildGround(); genWorld();
  await loadSprites();
  buildBar(); syncActors(); centerCam(); offline(); showQuest(); hud();
  $('#loading').remove();
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else last = performance.now(); });
  window.addEventListener('pagehide', save);
  requestAnimationFrame(frame);
  window.__roe = { // crochets pour tests/scenarios.js
    S: () => S, W: () => W, actors: () => actors, foes: () => foes, props: () => props, occ: () => occ, trader: () => trader,
    B, U, N, key, cam, toTile, select, setScene, startRaid, spawnTrader, doTrade, sendMarch, migrate, draw, storeCap, stored, builderCount,
    sync: syncActors, pick: (p) => { pick = p; },
    sim(sec, each) { for (let t = 0; t < sec; t += 0.1) { tick(0.1); fight(0.1); moveActors(0.1); if (each && each() === false) return; } },
    reset(seed) {
      S = newState(); S.seed = seed; S.raid.t = 1e9; S.trade.t = 1e9;
      actors = []; foes = []; shots = []; raidOn = false; trader = null; sel = null; placing = null; scene = 'home';
      buildWorld(); buildGround(); genWorld(); syncActors();
    },
    place(type, done) { // pose un bâtiment sur la première tuile libre près du donjon
      for (let r = 2; r < 9; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (free(type, 11 + i, 11 + j)) {
        const d = B[type], b = { id: S.nid++, type, x: 11 + i, y: 11 + j, lvl: 1, left: done ? 0 : d.time, total: d.time, q: [] };
        S.b.push(b); mark(b, b); repath(); if (done) syncActors();
        return b;
      }
      return null;
    },
  };
  if (TEST) { const sc = document.createElement('script'); sc.src = 'tests/scenarios.js'; document.body.appendChild(sc); }
}
start();
})();
