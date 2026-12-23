/* Warlike – Rise of Empire · prototype 0.1
 * Jeu de stratégie/gestion isométrique pour écran tactile (web + Android via Capacitor).
 * Aucune dépendance : canvas 2D + DOM. Les sprites viennent de www/assets (tools/gen_assets.py).
 */
(() => {
'use strict';

const M = window.MANIFEST;
const N = 22;            // carte N x N tuiles
const HW = 64, HH = 32;  // demi-tuile en px monde
const RS = 2;            // sur-échantillonnage des sprites
const SAVE_KEY = 'warlike-roe-save-v1';
const FACTIONS = ['#c8452f', '#2f6fc8', '#e0a021', '#7a4cc2'];
const RES = ['food', 'wood', 'stone', 'gold'];
const RES_NAME = { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' };
const MAX_LVL = 5;

// ------------------------------------------------------------------ données de jeu
const B = {
  donjon:   { name: 'Donjon', size: 2, cost: { wood: 150, stone: 100, gold: 50 }, time: 20, prod: { gold: 0.4, food: 0.3 }, pop: 6, hit: 175 },
  maison:   { name: 'Maison', size: 1, cost: { wood: 40 }, time: 6, pop: 4, hit: 80 },
  ferme:    { name: 'Ferme', size: 1, cost: { wood: 50 }, time: 8, prod: { food: 1.2 }, workers: 2, hit: 70 },
  scierie:  { name: 'Scierie', size: 1, cost: { wood: 30, food: 30 }, time: 8, prod: { wood: 1.0 }, workers: 2, hit: 70 },
  carriere: { name: 'Carrière', size: 1, cost: { wood: 60, food: 40 }, time: 10, prod: { stone: 0.7 }, workers: 2, hit: 75 },
  caserne:  { name: 'Caserne', size: 1, cost: { wood: 120, stone: 80 }, time: 15, train: ['lancier', 'archer'], hit: 85 },
  tour:     { name: 'Tour de guet', size: 1, cost: { wood: 40, stone: 120 }, time: 12, hit: 150 },
};
const BUILD_ORDER = ['maison', 'ferme', 'scierie', 'carriere', 'caserne', 'tour'];
const U = {
  lancier: { name: 'Lancier', cost: { food: 40, gold: 15 }, time: 5 },
  archer:  { name: 'Archer', cost: { food: 35, wood: 25, gold: 10 }, time: 6 },
};
const HARVEST = { sapin: { wood: 25 }, chene: { wood: 30 }, rocher: { stone: 30 } };
const QUESTS = [
  { t: 'Construisez une ferme pour nourrir le royaume', ok: () => count('ferme') >= 1, gold: 20 },
  { t: 'Construisez une scierie', ok: () => count('scierie') >= 1, gold: 20 },
  { t: 'Logez vos sujets : construisez une maison', ok: () => count('maison') >= 1, gold: 25 },
  { t: 'Ouvrez une carrière de pierre', ok: () => count('carriere') >= 1, gold: 30 },
  { t: 'Bâtissez une caserne', ok: () => count('caserne') >= 1, gold: 40 },
  { t: 'Formez 3 soldats à la caserne', ok: () => armySize() >= 3, gold: 50 },
  { t: 'Élevez une tour de guet', ok: () => count('tour') >= 1, gold: 50 },
  { t: 'Améliorez le donjon au niveau 2', ok: () => S.b[0].lvl >= 2, gold: 100 },
];

// ------------------------------------------------------------------ état
let S, props = [], occ = new Map(), actors = [];
let sel = null, placing = null, confirmDemolish = 0;
const cam = { x: 0, y: 0, z: 0.7 };
let vw = 0, vh = 0, dpr = 1;

const $ = (q) => document.querySelector(q);
const cv = $('#map'), ctx = cv.getContext('2d');
const key = (i, j) => i * N + j;
const inMap = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
const count = (type) => S.b.filter((b) => b.type === type && !b.left).length;
const armySize = () => S.army.lancier + S.army.archer;

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function newState() {
  return { v: 1, seed: (Math.random() * 1e9) | 0, res: { food: 150, wood: 220, stone: 90, gold: 40 },
    b: [{ id: 1, type: 'donjon', x: 10, y: 10, lvl: 1, left: 0, total: 0, q: [] }], nid: 2, gone: [],
    army: { lancier: 0, archer: 0 }, quest: 0, faction: FACTIONS[0], t: Date.now() };
}
function save() { S.t = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* stockage indisponible */ } }
function load() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.v === 1 && Array.isArray(s.b) && s.b[0].type === 'donjon') return s; } catch (e) { /* ignore */ }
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
  for (const p of props) occ.set(key(p.x, p.y), p);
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
function rates() {
  const r = { food: 0, wood: 0, stone: 0, gold: 0 };
  for (const b of S.b) { const d = B[b.type]; if (d.prod && !(b.left && !b.up)) for (const k in d.prod) r[k] += d.prod[k] * lvlMul(b); }
  return r;
}
function popCap() { let c = 0; for (const b of S.b) { const d = B[b.type]; if (d.pop && !(b.left && !b.up)) c += d.pop + 2 * (b.lvl - 1); } return c; }
function popUsed() { let u = armySize(); for (const b of S.b) { u += B[b.type].workers || 0; u += b.q ? b.q.length : 0; } return u; }
const afford = (c) => RES.every((k) => (S.res[k] || 0) >= (c[k] || 0));
function pay(c) { for (const k in c) S.res[k] -= c[k]; }
function upCost(b) { const c = {}, base = B[b.type].cost; for (const k in base) c[k] = Math.round(base[k] * Math.pow(1.7, b.lvl) / 5) * 5; return c; }
const upTime = (b) => Math.round(B[b.type].time * b.lvl * 1.2);

function tick(dt) {
  const r = rates();
  for (const k of RES) S.res[k] += r[k] * dt;
  for (const b of S.b) {
    if (b.left > 0) {
      b.left -= dt;
      if (b.left <= 0) { b.left = 0; if (b.up) { b.up = false; b.lvl++; toast(B[b.type].name + ' niveau ' + b.lvl); } else toast(B[b.type].name + ' : construction terminée'); syncActors(); refresh(); }
    }
    if (b.q && b.q.length && !b.left) {
      b.q[0].left -= dt;
      if (b.q[0].left <= 0) { const u = b.q.shift().u; S.army[u]++; toast(U[u].name + ' prêt au combat'); syncActors(); refresh(); }
    }
  }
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

// ------------------------------------------------------------------ sol
let ground;
function buildGround() {
  ground = document.createElement('canvas');
  ground.width = N * HW * 2; ground.height = N * HH * 2 + 40;
  const g = ground.getContext('2d'), r = rng(S.seed ^ 0x9e3779b9);
  const cols = ['#5f9950', '#639d53', '#5b944d', '#67a257'];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = (i - j) * HW + N * HW, y = (i + j) * HH + HH;
    g.beginPath(); g.moveTo(x - HW, y); g.lineTo(x, y - HH); g.lineTo(x + HW, y); g.lineTo(x, y + HH); g.closePath();
    const d = Math.hypot(i - 10.5, j - 10.5);
    g.fillStyle = d < 2.6 ? '#b59a6a' : d < 3.4 && r() < 0.5 ? '#8fa860' : cols[(r() * 4) | 0];
    g.fill(); g.strokeStyle = 'rgba(20,32,28,.10)'; g.lineWidth = 1; g.stroke();
    if (r() < 0.12 && d > 3) { g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x - 10 + r() * 20, y - 4 + r() * 8, 3, 3); }
  }
  // tranche de la carte (bord sud)
  g.fillStyle = '#3b5a3a';
  g.beginPath(); g.moveTo(0, N * HH + HH); g.lineTo(N * HW, N * HH * 2 + HH); g.lineTo(N * HW * 2, N * HH + HH);
  g.lineTo(N * HW * 2, N * HH + HH + 22); g.lineTo(N * HW, N * HH * 2 + HH + 22); g.lineTo(0, N * HH + HH + 22); g.closePath();
  g.globalCompositeOperation = 'destination-over'; g.fill();
}

// ------------------------------------------------------------------ acteurs (vie du village)
function syncActors() {
  const want = [];
  const houses = count('maison');
  for (let i = 0; i < Math.min(2 + houses * 2, 12); i++) want.push({ type: i % 4 === 1 ? 'batisseur' : i % 7 === 3 ? 'marchand' : 'villageois', role: 'civil' });
  for (let i = 0; i < S.army.lancier; i++) want.push({ type: 'lancier', role: 'army' });
  for (let i = 0; i < S.army.archer; i++) want.push({ type: 'archer', role: 'army' });
  if (S.b[0].lvl >= 2) want.push({ type: 'chevalier', role: 'army' });
  const prod = S.b.filter((b) => B[b.type].prod && b.type !== 'donjon' && !b.left);
  prod.slice(0, 4).forEach((b, i) => want.push({ type: i % 2 ? 'chariot' : 'charrette', role: 'cart', home: b.id }));
  const next = [];
  for (const w of want) {
    const i = actors.findIndex((a) => a.type === w.type && a.role === w.role && a.home === w.home);
    if (i >= 0) next.push(actors.splice(i, 1)[0]);
    else next.push({ ...w, x: 10.5 + Math.random() * 2, y: 12.2 + Math.random(), tx: 11, ty: 12.5, wait: Math.random() * 2, go: false, ph: Math.random() * 6, flip: false, leg: 0 });
  }
  actors = next;
}
function retarget(a) {
  let tx, ty;
  if (a.role === 'cart') {
    const b = S.b.find((x) => x.id === a.home) || S.b[0];
    a.leg ^= 1;
    const t = a.leg ? b : S.b[0];
    tx = t.x + B[t.type].size + 0.1; ty = t.y + B[t.type].size * 0.5;
  } else if (a.role === 'army') {
    const c = S.b.find((x) => x.type === 'caserne') || S.b[0];
    tx = c.x + 0.5 + (Math.random() - 0.5) * 4; ty = c.y + 1.4 + Math.random() * 2;
  } else {
    const b = S.b[(Math.random() * S.b.length) | 0], n = B[b.type].size;
    tx = b.x + n + Math.random() * 0.8; ty = b.y - 0.5 + Math.random() * (n + 1);
    if (Math.random() < 0.5) { const s = tx; tx = b.x - 0.5 + Math.random() * (n + 1); ty = b.y + n + (s - b.x - n); }
  }
  a.tx = Math.max(0, Math.min(N - 1, tx)); a.ty = Math.max(0, Math.min(N - 1, ty)); a.go = true;
}
function moveActors(dt) {
  for (const a of actors) {
    if (!a.go) { a.wait -= dt; if (a.wait <= 0) retarget(a); continue; }
    const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy), sp = (a.role === 'cart' ? 0.9 : 1.2) * dt;
    if (d <= sp) { a.x = a.tx; a.y = a.ty; a.go = false; a.wait = 1 + Math.random() * 3; continue; }
    a.x += dx / d * sp; a.y += dy / d * sp; a.ph += dt * 11;
    if (Math.abs(dx - dy) > 0.01) a.flip = dx - dy < 0;
  }
}

// ------------------------------------------------------------------ rendu
function diamond(wx, wy, n) { ctx.beginPath(); ctx.moveTo(wx - HW * n, wy); ctx.lineTo(wx, wy - HH * n); ctx.lineTo(wx + HW * n, wy); ctx.lineTo(wx, wy + HH * n); ctx.closePath(); }
const bCenter = (b) => { const n = B[b.type].size, cx = b.x + (n - 1) / 2, cy = b.y + (n - 1) / 2; return [(cx - cy) * HW, (cx + cy) * HH, n]; };
function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#16221f'; ctx.fillRect(0, 0, cv.width, cv.height);
  const z = cam.z * dpr;
  ctx.setTransform(z, 0, 0, z, cv.width / 2 - cam.x * z, cv.height / 2 - cam.y * z);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(ground, -N * HW, -HH);

  if (sel) {
    const [wx, wy, n] = sel.kind === 'prop' ? [(sel.x - sel.y) * HW, (sel.x + sel.y) * HH, 1] : bCenter(sel);
    diamond(wx, wy, n); ctx.fillStyle = 'rgba(232,185,58,.28)'; ctx.fill(); ctx.strokeStyle = '#e8b93a'; ctx.lineWidth = 3; ctx.stroke();
  }
  if (placing) {
    const n = B[placing.type].size, cx = placing.x + (n - 1) / 2, cy = placing.y + (n - 1) / 2;
    diamond((cx - cy) * HW, (cx + cy) * HH, n);
    ctx.fillStyle = placing.ok ? 'rgba(127,210,106,.45)' : 'rgba(255,110,90,.5)'; ctx.fill();
    ctx.strokeStyle = placing.ok ? '#d8ffd0' : '#ffd0c8'; ctx.lineWidth = 3; ctx.stroke();
  }

  const list = [];
  const pad = 200, x0 = cam.x - vw / 2 / cam.z - pad, x1 = cam.x + vw / 2 / cam.z + pad, y0 = cam.y - vh / 2 / cam.z - pad, y1 = cam.y + vh / 2 / cam.z + pad + 150;
  const vis = (wx, wy) => wx > x0 && wx < x1 && wy > y0 && wy < y1;
  for (const p of props) { const wx = (p.x - p.y) * HW, wy = (p.x + p.y) * HH; if (vis(wx, wy)) list.push([p.x + p.y, 0, p, wx, wy]); }
  for (const b of S.b) { const [wx, wy, n] = bCenter(b); list.push([b.x + b.y + (n - 1), 1, b, wx, wy]); }
  for (const a of actors) { const wx = (a.x - a.y) * HW, wy = (a.x + a.y) * HH; if (vis(wx, wy)) list.push([a.x + a.y, 2, a, wx, wy]); }
  if (placing) { const n = B[placing.type].size, cx = placing.x + (n - 1) / 2, cy = placing.y + (n - 1) / 2; list.push([placing.x + placing.y + n - 1 + 0.01, 3, placing, (cx - cy) * HW, (cx + cy) * HH]); }
  list.sort((a, b) => a[0] - b[0]);

  for (const [, kind, o, wx, wy] of list) {
    if (kind === 0) blit(o.type, wx, wy);
    else if (kind === 2) blit(o.type, wx, wy - (o.go && o.role !== 'cart' ? Math.abs(Math.sin(o.ph)) * 3 : 0), 1, o.flip);
    else if (kind === 3) { ctx.globalAlpha = 0.75; blit(o.type, wx, wy); ctx.globalAlpha = 1; }
    else {
      const d = B[o.type], building = o.left > 0 && !o.up;
      blit(building ? 'chantier' : o.type, wx, wy, building ? d.size : 1);
      if (o.left > 0) {
        const w = 70 * d.size, p = 1 - o.left / (o.total || 1), y = wy - (building ? 70 * d.size : d.hit) - 6;
        ctx.fillStyle = '#14201c'; ctx.fillRect(wx - w / 2 - 2, y - 2, w + 4, 12);
        ctx.fillStyle = '#31443f'; ctx.fillRect(wx - w / 2, y, w, 8);
        ctx.fillStyle = '#e8b93a'; ctx.fillRect(wx - w / 2, y, w * Math.max(0, Math.min(1, p)), 8);
      }
      if (o.q && o.q.length && !o.left) {
        const w = 56, p = 1 - o.q[0].left / U[o.q[0].u].time, y = wy - d.hit - 6;
        ctx.fillStyle = '#14201c'; ctx.fillRect(wx - w / 2 - 2, y - 2, w + 4, 10);
        ctx.fillStyle = '#7fd26a'; ctx.fillRect(wx - w / 2, y, w * Math.max(0, Math.min(1, p)), 6);
      }
      if (o.lvl > 1) {
        const bx = wx - HW * d.size * 0.62, by = wy + 4;
        ctx.beginPath(); ctx.arc(bx, by, 12, 0, 7); ctx.fillStyle = '#e8b93a'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#14201c'; ctx.stroke();
        ctx.fillStyle = '#14201c'; ctx.font = 'bold 15px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.lvl, bx, by + 1);
      }
    }
  }
}

// ------------------------------------------------------------------ caméra et entrées tactiles
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  vw = window.innerWidth; vh = window.innerHeight;
  cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
  clampCam();
}
function clampCam() {
  cam.z = Math.max(0.3, Math.min(1.7, cam.z));
  cam.x = Math.max(-N * HW, Math.min(N * HW, cam.x));
  cam.y = Math.max(-HH, Math.min(N * HH * 2, cam.y));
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
  if (placing) { setGhost(t.i, t.j); return; }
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
  $('#res').innerHTML = RES.map((k) => '<div class="chip" title="' + RES_NAME[k] + '"><i class="dot ' + k + '"></i>' + fmt(S.res[k]) +
    (r[k] ? '<small>+' + r[k].toFixed(1) + '/s</small>' : '') + '</div>').join('') +
    '<div class="chip" title="population"><i class="dot pop"></i>' + popUsed() + '/' + popCap() + '</div>';
  document.querySelectorAll('.bbtn').forEach((el) => {
    const d = B[el.dataset.type];
    el.classList.toggle('off', !afford(d.cost));
    el.querySelector('.cost').outerHTML = costHTML(d.cost);
  });
  if (sel && !$('#panel').hidden) document.querySelectorAll('#panel [data-cost]').forEach((el) => { el.disabled = !afford(JSON.parse(el.dataset.cost)); });
}
function buildBar() {
  $('#build').innerHTML = BUILD_ORDER.map((t) => '<button class="bbtn" data-type="' + t + '"><img alt="" src="' + SPR[t].thumb + '"><b>' + B[t].name + '</b>' + costHTML(B[t].cost) + '</button>').join('');
}
$('#build').addEventListener('click', (e) => {
  const el = e.target.closest('.bbtn'); if (!el) return;
  startPlacing(el.dataset.type);
});
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200); }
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
  const m = $('#placeMsg'); m.textContent = placing.ok ? B[placing.type].name + ' · touchez une autre tuile pour déplacer' : 'Emplacement occupé';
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
  S.b.push(b); mark(b, b); stopPlacing(); hud(); save();
});

function select(o) { sel = o; confirmDemolish = 0; refresh(); }
function refresh() {
  const el = $('#panel');
  if (sel && sel.kind !== 'prop' && !S.b.includes(sel)) sel = null;
  if (!sel) { el.hidden = true; return; }
  let h = '<button class="x" data-act="close" aria-label="Fermer">×</button>';
  if (sel.kind === 'prop') {
    const m = M.sprites[sel.type], g = HARVEST[sel.type];
    h += '<h2>' + m.name + '</h2><p>' + (g ? 'Ressource à récolter.' : 'Décor du village.') + '</p><div class="acts">';
    h += g ? '<button class="btn primary" data-act="harvest">Récolter ' + costHTML(g).replace('Coût', 'Gain') + '</button>' : '<button class="btn" data-act="harvest">Retirer</button>';
    h += '</div>';
  } else {
    const b = sel, d = B[b.type], busy = b.left > 0;
    h += '<h2>' + d.name + ' · niv. ' + b.lvl + '</h2><p>';
    if (busy) h += (b.up ? 'Amélioration' : 'Construction') + ' en cours…';
    else if (d.prod) h += 'Produit ' + Object.keys(d.prod).map((k) => '+' + (d.prod[k] * lvlMul(b)).toFixed(1) + ' ' + RES_NAME[k] + '/s').join(', ') + (d.pop ? ' · population +' + (d.pop + 2 * (b.lvl - 1)) : '') + '.';
    else if (d.pop) h += 'Population +' + (d.pop + 2 * (b.lvl - 1)) + '.';
    else if (d.train) h += 'Armée : ' + S.army.lancier + ' lancier(s), ' + S.army.archer + ' archer(s)' + (b.q.length ? ' · file : ' + b.q.length : '') + '.';
    else h += 'Surveille les environs du royaume.';
    h += '</p><div class="acts">';
    if (!busy) {
      if (d.train) for (const u of d.train) h += '<button class="btn" data-act="train" data-u="' + u + '" data-cost=\'' + JSON.stringify(U[u].cost) + '\'>' + U[u].name + costHTML(U[u].cost) + '</button>';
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
  if (act === 'harvest') {
    const g = HARVEST[sel.type] || {};
    for (const k in g) S.res[k] += g[k];
    S.gone.push(key(sel.x, sel.y)); occ.delete(key(sel.x, sel.y)); props.splice(props.indexOf(sel), 1);
    if (HARVEST[sel.type]) toast('+' + Object.keys(g).map((k) => g[k] + ' ' + RES_NAME[k]).join(', '));
    select(null); save(); return;
  }
  const b = sel;
  if (act === 'up') {
    const c = upCost(b); if (!afford(c)) return toast('Ressources insuffisantes');
    pay(c); b.up = true; b.left = b.total = upTime(b);
  } else if (act === 'train') {
    const u = el.dataset.u;
    if (!afford(U[u].cost)) return toast('Ressources insuffisantes');
    if (popUsed() + 1 > popCap()) return toast('Population insuffisante : construisez une maison');
    if (b.q.length >= 5) return toast('File de formation pleine');
    pay(U[u].cost); b.q.push({ u, left: U[u].time });
  } else if (act === 'demolish') {
    if (confirmDemolish !== b.id) { confirmDemolish = b.id; return refresh(); }
    const d = B[b.type];
    if (d.pop && popUsed() > popCap() - (d.pop + 2 * (b.lvl - 1))) return toast('Ces logements sont occupés');
    for (const k in d.cost) S.res[k] += Math.floor(d.cost[k] / 2);
    mark(b, null); S.b.splice(S.b.indexOf(b), 1); sel = null; syncActors();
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
let resetArmed = false;
$('#resetBtn').addEventListener('click', () => {
  if (!resetArmed) { resetArmed = true; $('#resetBtn').textContent = 'Tout effacer ?'; setTimeout(() => { resetArmed = false; $('#resetBtn').textContent = 'Nouvelle partie'; }, 3000); return; }
  const f = S.faction; S = newState(); S.faction = f; actors = []; sel = null; placing = null; $('#place').hidden = true;
  buildWorld(); buildGround(); syncActors(); centerCam(); showQuest(); refresh(); hud(); save(); menu.close();
});

// ------------------------------------------------------------------ boucle
function centerCam() { cam.x = 0; cam.y = 21 * HH; cam.z = Math.max(0.45, Math.min(1, Math.min(vw, vh) / 620)); clampCam(); }
let last = 0, hudT = 0, saveT = 0;
function frame(t) {
  const dt = Math.min(0.25, (t - last) / 1000 || 0); last = t;
  tick(dt); moveActors(dt); draw();
  hudT += dt; if (hudT > 0.3) { hudT = 0; hud(); }
  saveT += dt; if (saveT > 10) { saveT = 0; save(); }
  requestAnimationFrame(frame);
}
function offline() {
  const dt = Math.min(3600, Math.max(0, (Date.now() - (S.t || Date.now())) / 1000));
  if (dt < 20) return;
  const before = { ...S.res };
  for (let left = dt; left > 0; left -= 5) { tick(Math.min(5, left)); }
  const gain = RES.map((k) => [k, Math.floor(S.res[k] - before[k])]).filter((g) => g[1] > 0).map((g) => '+' + fmt(g[1]) + ' ' + RES_NAME[g[0]]);
  if (gain.length) setTimeout(() => toast('Pendant votre absence : ' + gain.join(', ')), 600);
}

async function start() {
  const hot = window.claude && window.claude.hot; // hébergement en artifact : garde la partie lors d'une mise à jour de la page
  S = (hot && hot.data && hot.data.v === 1 && Array.isArray(hot.data.b) ? hot.data : null) || load() || newState();
  if (hot && hot.snapshot) hot.snapshot(() => S);
  if (!S.army) S.army = { lancier: 0, archer: 0 };
  resize(); buildWorld(); buildGround();
  await loadSprites();
  buildBar(); syncActors(); centerCam(); offline(); showQuest(); hud();
  $('#loading').remove();
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else last = performance.now(); });
  window.addEventListener('pagehide', save);
  requestAnimationFrame(frame);
  window.__roe = { S: () => S, cam, startPlacing, select, toTile }; // pour les tests
}
start();
})();
