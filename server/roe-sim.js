// FICHIER GÉNÉRÉ par tools/build_engine.mjs à partir de js/game.js : ne pas modifier à la main.
/* eslint-disable */
export async function makeEngine() {
  // Faux écran : tout appel au navigateur est absorbé sans effet. Le moteur ne lit jamais ces valeurs pour simuler.
  const dom = new Proxy(function () {}, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'hidden' || k === 'open' ? false : dom),
    set: () => true, apply: () => dom, construct: () => dom, has: () => true,
  });
  const window = { MANIFEST: { sprites: {}, faction: '#c8452f' }, HEADLESS: true, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, addEventListener() {} };
  const document = dom, location = { search: '?test' }, localStorage = undefined, navigator = {}, performance = { now: () => 0 };
  const innerWidth = 800, innerHeight = 600;
  const requestAnimationFrame = () => 0, setTimeout = () => 0, clearTimeout = () => {};
  const Image = dom, URL = dom, Blob = dom, fetch = async () => { throw new Error('hors ligne'); };
/* Warlike – Rise of Empire · prototype 0.9.3
 * Stratégie temps réel isométrique pour navigateur, sur PC et sur Android. Rien à installer.
 * Aucune dépendance, aucun build : HTML + canvas 2D + JavaScript. Les sprites viennent de assets/ (tools/gen_assets.py).
 * Principes repris des jeux de stratégie classiques : unités sélectionnées et commandées directement, villageois qui
 * récoltent et construisent, âges à franchir, brouillard de guerre, civilisation ennemie sur la même carte.
 * index.html?test lance les scénarios de tests/scenarios.js dans la page.
 */
(() => {
'use strict';

const M = window.MANIFEST;
const HEADLESS = !!window.HEADLESS; // moteur chargé sans écran par le service en ligne, pour rejouer un assaut (tools/build_engine.mjs)
const N = 36;            // royaume : N x N tuiles
const WN = 30;           // carte du monde : WN x WN tuiles
const HOME = [15, 15];   // position du royaume sur la carte du monde (2 x 2)
const PC = [10, 10];     // donjon du joueur
const EC = [25, 25];     // forteresse de la civilisation ennemie
const HW = 64, HH = 32;  // demi-tuile en px monde
const RS = 2;            // sur-échantillonnage des sprites
const GK = 0.5;          // résolution du sol (les grands canvas sont refusés par certains téléphones)
const SAVE_KEY = 'warlike-roe-save-v2';
const FACTIONS = ['#c8452f', '#2f6fc8', '#e0a021', '#7a4cc2'];
const RES = ['food', 'wood', 'stone', 'gold'];
const RES_NAME = { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' };
const DUEL = /[?&]duel\b/.test(location.search); // essai en ligne de bout en bout : tests/duel.js
const TEST = DUEL || /[?&]test\b/.test(location.search); // mode test : pas de sauvegarde, le temps est piloté par les scénarios

// ------------------------------------------------------------------ données de jeu
const AGES = ['Âge des Pionniers', 'Âge des Seigneurs', 'Âge des Forteresses', 'Âge de l\'Empire'];
const AGE_COST = [null, { food: 400, gold: 150 }, { food: 800, gold: 400, stone: 200 }, { food: 1400, gold: 900, stone: 500 }];
const AGE_TIME = [0, 40, 70, 100];
const B = {
  donjon:     { name: 'Donjon', size: 2, hp: 2400, pop: 5, hit: 175, sight: 7, train: ['villageois'], drop: RES, shoot: [4, 6] },
  maison:     { name: 'Maison', size: 1, cost: { wood: 30 }, time: 10, hp: 500, pop: 5, hit: 80, sight: 3, age: 1 },
  ferme:      { name: 'Ferme', size: 1, cost: { wood: 60 }, time: 12, hp: 400, hit: 70, sight: 3, age: 1, farm: 2 },
  scierie:    { name: 'Scierie', size: 1, cost: { wood: 80 }, time: 12, hp: 500, hit: 70, sight: 4, age: 1, drop: ['wood'] },
  carriere:   { name: 'Carrière', size: 1, cost: { wood: 80 }, time: 12, hp: 500, hit: 75, sight: 4, age: 1, drop: ['stone', 'gold'] },
  caserne:    { name: 'Caserne', size: 1, cost: { wood: 150 }, time: 18, hp: 1200, hit: 85, sight: 5, age: 1, train: ['lancier', 'archer', 'catapulte'] },
  tour:       { name: 'Tour de guet', size: 1, cost: { wood: 40, stone: 120 }, time: 16, hp: 1000, hit: 150, sight: 8, age: 2, shoot: [5.5, 10] },
  palissade:  { name: 'Palissade', size: 1, cost: { wood: 8 }, time: 4, hp: 350, hit: 50, sight: 2, age: 1, wall: 1 },
  mur:        { name: 'Mur de pierre', size: 1, cost: { stone: 12 }, time: 6, hp: 1400, hit: 60, sight: 2, age: 2, wall: 1 },
  porte:      { name: 'Porte', size: 1, cost: { stone: 40, wood: 20 }, time: 10, hp: 1200, hit: 70, sight: 3, age: 2, wall: 1, gate: 1 },
  bivouac:    { name: 'Camp de siège', size: 1, hp: 99999, hit: 60, sight: 6 },
  forteresse: { name: 'Forteresse ennemie', size: 2, hp: 2600, hit: 190, shoot: [5, 8] },
  camp:       { name: 'Camp ennemi', size: 1, hp: 700, hit: 80 },
};
const BUILD_ORDER = ['maison', 'ferme', 'scierie', 'carriere', 'caserne', 'tour', 'palissade', 'mur', 'porte'];
// recherches : achetées dans un bâtiment, acquises pour toute la partie
const TECH = {
  haches:      { name: 'Haches doubles', at: 'scierie', age: 1, cost: { food: 100, gold: 50 }, time: 25, d: 'bois récolté 25 % plus vite' },
  charrue:     { name: 'Charrue', at: 'ferme', age: 1, cost: { food: 80, wood: 80 }, time: 25, d: 'fermes 30 % plus productives' },
  pics:        { name: 'Pics d\'acier', at: 'carriere', age: 2, cost: { food: 120, gold: 80 }, time: 30, d: 'pierre et or récoltés 25 % plus vite' },
  maconnerie:  { name: 'Maçonnerie', at: 'carriere', age: 3, cost: { stone: 200, gold: 100 }, time: 40, d: 'bâtiments et murs 20 % plus solides' },
  brouette:    { name: 'Brouette', at: 'donjon', age: 2, cost: { food: 150, wood: 100 }, time: 35, d: 'villageois : charge de 15, 10 % plus rapides' },
  lames:       { name: 'Lames trempées', at: 'caserne', age: 2, cost: { food: 120, gold: 100 }, time: 30, d: 'lanciers et chevalier : +2 dégâts' },
  cuir:        { name: 'Armures de cuir', at: 'caserne', age: 2, cost: { food: 150, gold: 80 }, time: 30, d: 'soldats : +20 % de points de vie' },
  empennage:   { name: 'Flèches empennées', at: 'caserne', age: 3, cost: { wood: 150, gold: 120 }, time: 35, d: 'archers : +1 portée, +1 dégât' },
  ingenierie:  { name: 'Ingénierie de siège', at: 'caserne', age: 4, cost: { wood: 250, gold: 250 }, time: 45, d: 'catapultes : +25 % de dégâts' },
  meurtrieres: { name: 'Meurtrières', at: 'tour', age: 3, cost: { stone: 150, gold: 100 }, time: 35, d: 'tours et donjon : +50 % de dégâts' },
};
// pv, dégâts, portée (tuiles), délai entre deux coups (s), vitesse (tuiles/s), vue (tuiles)
const U = {
  villageois: { name: 'Villageois', plural: 'villageois', cost: { food: 50 }, time: 10, pop: 1, hp: 35, atk: 3, range: 1, cd: 1.5, speed: 1.3, sight: 4, age: 1 },
  lancier:    { name: 'Lancier', plural: 'lanciers', cost: { food: 45, gold: 15 }, time: 9, pop: 1, hp: 60, atk: 9, range: 1, cd: 1, speed: 1.4, sight: 5, age: 1, army: 1 },
  archer:     { name: 'Archer', plural: 'archers', cost: { wood: 30, gold: 30 }, time: 10, pop: 1, hp: 40, atk: 7, range: 3.4, cd: 1.2, speed: 1.4, sight: 6, age: 2, army: 1 },
  catapulte:  { name: 'Catapulte', plural: 'catapultes', cost: { wood: 160, gold: 100 }, time: 20, pop: 2, hp: 90, atk: 40, range: 5, cd: 4, speed: 0.7, sight: 6, age: 3, army: 1, siege: 1 },
  chevalier:  { name: 'Chevalier', plural: 'chevaliers', pop: 0, hp: 220, atk: 18, range: 1, cd: 1, speed: 1.6, sight: 6, army: 1, hero: 1 },
  brigand:    { name: 'Brigand', hp: 45, atk: 6, range: 1, cd: 1.1, speed: 1.15, sight: 4 },
  brute:      { name: 'Brute', hp: 150, atk: 15, range: 1.1, cd: 1.6, speed: 1.0, sight: 4 },
};
const UNITS = ['lancier', 'archer', 'catapulte']; // troupes envoyées en expédition
const EXP = { lancier: { hp: 60, atk: 9 }, archer: { hp: 40, atk: 7 }, catapulte: { hp: 90, atk: 3, siege: 30 }, brigand: { hp: 45, atk: 6 }, brute: { hp: 150, atk: 15 } };
const NODE = { sapin: ['wood', 100], chene: ['wood', 120], rocher: ['stone', 200], filon: ['gold', 300], baies: ['food', 150] };
const CARRY = { wood: 'tas_bois', stone: 'tas_pierre', gold: 'coffre', food: 'caisse' };
const QUESTS = [
  { t: 'Sélectionnez un villageois puis touchez un arbre pour récolter du bois', ok: () => S.stat.wood >= 10, gold: 20 },
  { t: 'Construisez une maison (villageois sélectionné, puis barre du bas)', ok: () => count('maison') >= 1, gold: 20 },
  { t: 'Formez un villageois au donjon', ok: () => S.stat.trained >= 1, gold: 20 },
  { t: 'Construisez une ferme et mettez-y un villageois', ok: () => S.stat.farm >= 5, gold: 30 },
  { t: 'Construisez une scierie près de la forêt', ok: () => count('scierie') >= 1, gold: 30 },
  { t: 'Bâtissez une caserne et formez 3 lanciers', ok: () => armyCount('lancier') >= 3, gold: 50 },
  { t: 'Passez à l\'Âge des Seigneurs depuis le donjon', ok: () => age() >= 2, gold: 100 },
  { t: 'Repoussez un raid ennemi', ok: () => S.raid.rep >= 1, gold: 80 },
  { t: 'Explorez la carte et trouvez la forteresse ennemie', ok: () => explored[key(EC[0], EC[1])] === 1, gold: 80 },
  { t: 'Carte du monde : détruisez un camp de brigands', ok: () => S.w.wins >= 1, gold: 120 },
  { t: 'Détruisez la forteresse ennemie de votre royaume', ok: () => S.foe.kills >= 1, gold: 400 },
  { t: 'Carte du monde : rasez la Forteresse noire', ok: () => S.w.fort >= 1, gold: 500 },
];

// ------------------------------------------------------------------ état
let S, props = [], occ = new Map(), units = [], carts = [], foes = [], shots = [], pings = [];
let sel = null, selU = [], placing = null, confirmDemolish = 0, scene = 'home';
let raidOn = false, raidLoot = 0, W = null, pick = {}, trader = null, uid = 1, clock = 0;
let siege = null; // assaut en cours sur le royaume d'un autre joueur : l'état du royaume est mis de côté
let net = null, netNote = ''; // identité en ligne { id, token, name }
let explored = new Uint8Array(N * N), visible = new Uint8Array(N * N), fogCv = null, fogT = 0;
const cam = { x: 0, y: 0, z: 0.7 };
const camSaved = { home: null, world: null };
let vw = 0, vh = 0, dpr = 1;

const $ = (q) => document.querySelector(q);
const cv = $('#map'), ctx = cv.getContext('2d');
const key = (i, j) => i * N + j;
const inMap = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
const age = () => S.b[0].lvl;
const done = (b) => !(b.left > 0 && !b.up);
const count = (type) => S.b.filter((b) => b.type === type && done(b)).length;
const sumUnits = (u) => UNITS.reduce((n, k) => n + (u[k] || 0), 0);
const armyCount = (t) => units.filter((u) => u.type === t).length;
// Distances : racine d'une somme de carrés, que tous les navigateurs calculent au bit près (Math.hypot, lui, varie d'un moteur à l'autre).
const hyp = (dx, dy) => Math.sqrt(dx * dx + dy * dy);
const dist = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); };
const mmss = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const bc = (b) => { const n = B[b.type].size; return { x: b.x + (n - 1) / 2, y: b.y + (n - 1) / 2 }; };
let rng0 = null; // pendant un assaut : tirage à graine, identique chez le joueur et sur le serveur
const rnd = () => (rng0 ? rng0() : Math.random());
const pickOne = (a) => a[(rnd() * a.length) | 0];
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const foeColor = () => FACTIONS[(FACTIONS.indexOf(S.faction) + 2) % 4];

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function newState() {
  return { v: 2, seed: (Math.random() * 1e9) | 0, res: { food: 200, wood: 200, stone: 100, gold: 100 },
    b: [{ id: 1, type: 'donjon', x: PC[0], y: PC[1], lvl: 1, hp: B.donjon.hp, left: 0, total: 0, q: [] }], units: null, nid: 2, gone: [], amt: {},
    quest: 0, faction: FACTIONS[0], t: Date.now(), raid: { t: 240, n: 0, rep: 0 }, w: { nodes: {}, marches: [], wins: 0, fort: 0 },
    hero: { lvl: 1, xp: 0, away: false, down: 0 }, trade: { t: 120 }, foe: null, fog: null, tech: {}, stat: { food: 0, wood: 0, stone: 0, gold: 0, farm: 0, trained: 0 } };
}
function snapshot() { // fige les unités et la carte explorée dans l'état sauvegardé
  S.t = Date.now();
  S.units = units.map((u) => ({ type: u.type, x: Math.round(u.x), y: Math.round(u.y), hp: Math.round(u.hp),
    o: u.ord.k === 'gather' && props.includes(u.ord.p) ? ['g', key(u.ord.p.x, u.ord.p.y)] : u.ord.k === 'farm' ? ['f', u.ord.b.id] : null }));
  S.fog = Array.from(explored).join('');
  return S;
}
// La sauvegarde vit dans le stockage du navigateur. Trois protections : toute sauvegarde lue est réparée avant d'être
// installée, une copie de secours de la dernière sauvegarde saine est gardée, et le joueur peut exporter un fichier.
// Deux royaumes distincts dans ce navigateur : « local » se joue hors ligne et n'est jamais publié ; « online » est le royaume
// compétitif, né au moment de rejoindre le jeu en ligne. Rien ne passe de l'un à l'autre.
let slot = 'local';
const slotKey = (k) => k + (slot === 'online' ? '-online' : slot === 'serveur' ? '-serveur' : '');
let lien = null; // mode connecté expérimental (js/connecte.js) : reçoit les commandes du joueur pour les soumettre au serveur autoritaire
const BAK_KEY = SAVE_KEY + '-bak', BROKEN_KEY = SAVE_KEY + '-abimee', SLOT_KEY = 'warlike-roe-slot';
let store = null, bakT = 0, saveWarned = false, bootNote = '';
try { if (!TEST) { localStorage.getItem(SAVE_KEY); store = { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) }; } } catch (e) { store = null; }
const num = (v, d, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
function repair(s) { // complète une sauvegarde ancienne ou abîmée ; null si elle est irrécupérable
  if (!s || typeof s !== 'object' || s.v !== 2 || !Array.isArray(s.b)) return null;
  const d = newState(), obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  s.b = s.b.filter((b) => obj(b) && B[b.type] && Number.isInteger(b.x) && Number.isInteger(b.y) && inMap(b.x, b.y) && inMap(b.x + B[b.type].size - 1, b.y + B[b.type].size - 1));
  if (!s.b.length || s.b[0].type !== 'donjon') return null;
  let top = 1;
  for (const b of s.b) {
    b.id = num(b.id, 0, 1, 1e9); b.lvl = num(b.lvl, 1, 1, 4); b.left = num(b.left, 0, 0, 1e5); b.total = num(b.total, 0, 0, 1e5); b.hp = num(b.hp, B[b.type].hp, 1, 1e6);
    b.q = Array.isArray(b.q) ? b.q.filter((q) => obj(q) && U[q.u] && Number.isFinite(q.left)) : [];
    if (b.r && !(TECH[b.r.id] && Number.isFinite(b.r.left))) delete b.r;
    top = Math.max(top, b.id);
  }
  if (new Set(s.b.map((b) => b.id)).size !== s.b.length) s.b.forEach((b, i) => { b.id = i + 1; top = s.b.length; });
  for (const k of ['res', 'raid', 'w', 'hero', 'trade', 'stat']) { // sous-objets : champ manquant ou illisible = valeur de départ
    if (!obj(s[k])) s[k] = d[k];
    for (const f in d[k]) if (typeof s[k][f] !== typeof d[k][f] || (typeof d[k][f] === 'number' && !Number.isFinite(s[k][f])) || Array.isArray(s[k][f]) !== Array.isArray(d[k][f])) s[k][f] = d[k][f];
  }
  for (const k of RES) s.res[k] = Math.max(0, s.res[k]);
  s.w.marches = s.w.marches.filter((m) => obj(m) && obj(m.units) && Number.isFinite(m.t) && Number.isFinite(m.total) && ['go', 'back', 'ready', 'judge'].includes(m.phase));
  s.seed = num(s.seed, d.seed, 0, 2e9) | 0; s.nid = Math.max(num(s.nid, 2, 2, 1e9), top + 1); s.quest = num(s.quest, 0, 0, QUESTS.length) | 0; s.t = num(s.t, Date.now(), 0, Date.now());
  if (!Array.isArray(s.gone)) s.gone = [];
  if (!obj(s.amt)) s.amt = {};
  if (!obj(s.tech)) s.tech = {};
  for (const k in s.tech) if (!TECH[k]) delete s.tech[k];
  if (!FACTIONS.includes(s.faction)) s.faction = FACTIONS[0];
  if (typeof s.fog !== 'string' || s.fog.length !== N * N) s.fog = null;
  if (Array.isArray(s.units)) s.units = s.units.filter((u) => obj(u) && U[u.type] && Number.isFinite(u.x) && Number.isFinite(u.y) && inMap(u.x, u.y) && Number.isFinite(u.hp) && u.hp > 0); else s.units = null;
  if (s.foe != null) { // base ennemie illisible : une nouvelle s'installera
    const f = s.foe;
    if (!obj(f) || !Array.isArray(f.b)) s.foe = null;
    else { f.b = f.b.filter((b) => obj(b) && B[b.type] && Number.isInteger(b.x) && Number.isInteger(b.y) && inMap(b.x, b.y) && Number.isFinite(b.hp)); f.lvl = num(f.lvl, 1, 1, 99); f.deadUntil = num(f.deadUntil, 0, 0, 1e15); f.growT = num(f.growT, 70, 0, 1e9); f.guardT = num(f.guardT, 9, 0, 1e9); f.kills = num(f.kills, 0, 0, 1e9); }
  }
  return s;
}
function parseSave(text) { try { return repair(JSON.parse(text)); } catch (e) { return null; } }
function save() {
  if (!store || !S || siege) return false; // jamais pendant un assaut : l'état courant n'est pas le royaume
  try {
    if (Date.now() - bakT > 300e3) { const old = store.get(slotKey(SAVE_KEY)); if (old && parseSave(old)) { store.set(slotKey(BAK_KEY), old); bakT = Date.now(); } } // copie de secours : la dernière sauvegarde relue saine
    store.set(slotKey(SAVE_KEY), JSON.stringify(snapshot()));
    return true;
  } catch (e) {
    if (!saveWarned) { saveWarned = true; toast('Sauvegarde impossible dans ce navigateur (navigation privée ou stockage plein)'); }
    return false;
  }
}
function boot() { // installe la sauvegarde du royaume courant, sinon sa copie de secours, sinon une partie neuve
  try { if (store) { const v = store.get(SLOT_KEY); slot = v === 'online' || v === 'serveur' ? v : 'local'; } } catch (e) { slot = 'local'; }
  const raws = [];
  if (store) for (const k of [SAVE_KEY, BAK_KEY]) { try { raws.push(store.get(slotKey(k))); } catch (e) { raws.push(null); } }
  bootNote = '';
  for (let i = 0; i < raws.length; i++) {
    const st = raws[i] && parseSave(raws[i]); if (!st) continue;
    try { init(st); simulate(0); } catch (e) { continue; } // une sauvegarde qui fait planter le jeu est écartée
    if (i === 1) { bootNote = 'Sauvegarde abîmée : la copie de secours a été reprise'; try { store.set(slotKey(BROKEN_KEY), raws[0] || ''); } catch (e) { /* ignore */ } }
    else { try { store.set(slotKey(BAK_KEY), raws[0]); bakT = Date.now(); } catch (e) { /* ignore */ } }
    return i === 0 ? 'save' : 'backup';
  }
  if (raws[0]) { bootNote = 'Sauvegarde illisible : nouvelle partie (l\'ancienne est gardée de côté)'; try { store.set(slotKey(BROKEN_KEY), raws[0]); } catch (e) { /* ignore */ } }
  init(newState());
  return 'new';
}
function switchSlot(to) { // passe du royaume hors ligne au royaume en ligne, ou l'inverse
  if (siege || to === slot || !['local', 'online', 'serveur'].includes(to)) return false;
  save();
  try { if (store) store.set(SLOT_KEY, to); } catch (e) { /* ignore */ }
  slot = to; if (!store) { init(newState()); return true; }
  boot(); offline();
  return true;
}
function importSave(text) { // remplace le royaume hors ligne par un fichier exporté ; l'actuel reste en copie de secours
  if (siege || slot !== 'local') return false; // seuls les royaumes hors ligne s'importent
  const st = parseSave(text), before = S ? JSON.stringify(snapshot()) : null;
  if (!st) return false;
  try { init(st); simulate(0); } catch (e) { if (before) init(JSON.parse(before)); return false; }
  try { if (store && before) { store.set(slotKey(BAK_KEY), before); bakT = Date.now(); } } catch (e) { /* ignore */ }
  save();
  return true;
}

// ------------------------------------------------------------------ carte du royaume
function buildWorld() {
  const r = rng(S.seed), gone = new Set(S.gone);
  props = []; occ = new Map();
  const fixed = { [key(12, 12)]: 'banniere', [key(8, 11)]: 'puits', [key(12, 13)]: 'feu', [key(13, 9)]: 'tonneau', [key(9, 8)]: 'caisse' };
  for (const [x, y] of [[14, 7], [15, 7], [14, 8], [15, 8]]) fixed[key(x, y)] = 'baies';
  for (const [x, y] of [[6, 13], [5, 13], [6, 14], [18, 17], [18, 18], [17, 18], [29, 21], [30, 21]]) fixed[key(x, y)] = 'filon';
  for (const [x, y] of [[14, 14], [15, 14], [15, 15], [20, 10], [21, 10], [12, 22], [13, 22]]) fixed[key(x, y)] = 'rocher';
  const cl = new Map();
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = r(), b = r(), ck = (i >> 2) * 64 + (j >> 2);
    if (!cl.has(ck)) cl.set(ck, r());
    let type = fixed[key(i, j)];
    if (!type) {
      if (hyp(i - PC[0] - 0.5, j - PC[1] - 0.5) < 4.3 || hyp(i - EC[0] - 0.5, j - EC[1] - 0.5) < 5.2) continue;
      const dens = cl.get(ck) > 0.55 ? 0.5 : 0.08;
      if (a < dens) type = b < 0.55 ? 'sapin' : 'chene';
      else if (a > 0.97) type = 'rocher';
    }
    if (type && !gone.has(key(i, j))) {
      const k = key(i, j), p = { kind: 'prop', type, x: i, y: j };
      if (NODE[type]) p.amt = S.amt[k] != null ? S.amt[k] : NODE[type][1];
      props.push(p); occ.set(k, p);
    }
  }
  // Sur une carte sur vingt environ, arbres et rochers coupaient le royaume de la base adverse : aucune armée ne passait.
  // Un passage est alors ouvert le long du plus court trajet, en retirant seulement arbres et rochers (jamais baies ni filons).
  const de = [PC[0] + 1, PC[1] + 3], vers = [EC[0] - 2, EC[1] - 2];
  if (!findPath(de[0], de[1], vers[0], vers[1], false)) {
    const prev = new Int16Array(N * N).fill(-1), q = [key(de[0], de[1])], but = key(vers[0], vers[1]); prev[q[0]] = q[0];
    for (let h = 0; h < q.length && prev[but] < 0; h++) {
      const x = (q[h] / N) | 0, y = q[h] % N;
      for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy, nk = key(nx, ny); if (!inMap(nx, ny) || prev[nk] >= 0) continue; const o = occ.get(nk); if (o && !['sapin', 'chene', 'rocher'].includes(o.type)) continue; prev[nk] = q[h]; q.push(nk); }
    }
    for (let k = but; prev[k] >= 0 && k !== q[0]; k = prev[k]) { const o = occ.get(k); if (o) { occ.delete(k); props.splice(props.indexOf(o), 1); } }
  }
  for (const b of S.b) mark(b, b);
  if (S.foe) for (const b of S.foe.b) { b.kind = 'fb'; mark(b, b); }
  explored = new Uint8Array(N * N); visible = new Uint8Array(N * N);
  if (S.fog && S.fog.length === N * N) for (let i = 0; i < N * N; i++) explored[i] = S.fog.charCodeAt(i) === 49 ? 1 : 0;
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
function removeProp(p) {
  const k = key(p.x, p.y);
  S.gone.push(k); delete S.amt[k];
  occ.delete(k); props.splice(props.indexOf(p), 1);
  if (sel === p) select(null);
  repath();
}

// ------------------------------------------------------------------ économie
function popCap() { let c = 0; for (const b of S.b) if (B[b.type].pop && done(b)) c += B[b.type].pop; return Math.min(80, c); }
function popUsed() {
  let u = 0;
  for (const x of units) u += U[x.type].pop;
  for (const m of S.w.marches) for (const k of UNITS) u += (m.units[k] || 0) * U[k].pop;
  for (const b of S.b) for (const q of b.q) u += U[q.u].pop;
  return u;
}
const afford = (c) => RES.every((k) => (S.res[k] || 0) >= (c[k] || 0));
function pay(c) { for (const k in c) S.res[k] -= c[k]; }
const storeCap = () => 200;
// ------------------------------------------------------------------ régulateurs économiques (ROE.06)
// Capacité de stockage : au-delà, les récoltes ne rentrent plus (rien d'autre n'est limité, et un stock déjà supérieur n'est jamais repris).
// Elle grandit avec l'âge et avec les bâtiments qui entreposent. Entretien des armées : chaque soldat présent au royaume mange un peu
// de nourriture par minute de jeu ; jamais pendant une absence, jamais en dessous d'une réserve gardée pour former des villageois, et aucun soldat ne part.
// Les mêmes fonctions servent au serveur en mode connecté.
const STOCK = { base: 2000, parAge: 1500, entrepots: { ferme: { food: 500 }, scierie: { wood: 2000 }, carriere: { stone: 1500, gold: 1500 } } };
const ENTRETIEN = { lancier: 2, archer: 2, catapulte: 4 }; // nourriture par minute de jeu
const ENTRETIEN_GARDE = 100; // l'armée ne touche jamais aux 100 dernières unités de nourriture : de quoi toujours former deux villageois et repartir
function stockMaxDe(ageN, types, k) { let n = STOCK.base + STOCK.parAge * (Math.max(1, ageN) - 1); for (const t of types) if (STOCK.entrepots[t] && STOCK.entrepots[t][k]) n += STOCK.entrepots[t][k]; return n; }
const stockMax = (k) => stockMaxDe(age(), S.b.filter((b) => done(b)).map((b) => b.type), k);
const entretienParMinute = (compte) => Object.keys(ENTRETIEN).reduce((q, u) => q + (compte[u] || 0) * ENTRETIEN[u], 0);
let pleinT = {}, entF = 0;
function rentrer(k, n) { // une récolte arrive au royaume : elle n'entre que s'il reste de la place
  const pris = Math.max(0, Math.min(n, stockMax(k) - S.res[k]));
  if (pris > 0) { S.res[k] += pris; if (lien) lien.recolte(k, pris); }
  if (pris < n && !siege && clock - (pleinT[k] || -1e9) > 90) { pleinT[k] = clock; toast('Réserve de ' + { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' }[k] + ' pleine (' + stockMax(k) + ') : dépensez, ou agrandissez vos entrepôts'); }
  return pris;
}
const stored = (b) => { let n = 0; if (b.store) for (const k in b.store) n += b.store[k]; return n; };
const heroUnlocked = () => age() >= 2;
const heroReady = () => heroUnlocked() && !S.hero.away && !(S.hero.down > Date.now());
const heroBonus = () => 0.2 + 0.05 * (S.hero.lvl - 1);
const T = (id) => !!S.tech[id];
const hpOf = (t) => Math.round(U[t].hp * (U[t].army && T('cuir') ? 1.2 : 1));
const atkOf = (t) => (U[t].atk + ((t === 'lancier' || t === 'chevalier') && T('lames') ? 2 : 0) + (t === 'archer' && T('empennage') ? 1 : 0)) * (t === 'catapulte' && T('ingenierie') ? 1.25 : 1);
const rangeOf = (t) => U[t].range + (t === 'archer' && T('empennage') ? 1 : 0);
const bmax = (b) => Math.round(B[b.type].hp * (T('maconnerie') ? 1.2 : 1));
const carryCap = () => (T('brouette') ? 15 : 10);
const gatherTime = (res) => 0.8 / ((res === 'wood' && T('haches')) || ((res === 'stone' || res === 'gold') && T('pics')) ? 1.25 : 1);
const farmRate = () => 0.45 * (T('charrue') ? 1.3 : 1);
const buildersAt = (b) => units.filter((u) => u.ord.k === 'build' && u.ord.b === b && u.at).length;

let rescueT = 0;
function tick(dt, quiet) {
  clock += dt;
  if (!siege && S.res.food < U.villageois.cost.food && !units.some((u) => u.type === 'villageois') && !S.b.some((b) => b.q.some((q) => q.u === 'villageois'))) {
    rescueT += dt;
    if (rescueT >= 20) { // royaume bloqué : un réfugié se présente
      rescueT = 0; const p = nearFree(PC[0] + 1, PC[1] + 2); spawn('villageois', p[0], p[1]); if (lien) lien.cmd({ k: 'refugie' });
      if (!quiet) toast('Un réfugié rejoint votre royaume');
    }
  } else rescueT = 0;
  if (!quiet) autoTravail(dt);
  if (!quiet && !siege) { // entretien des armées : seulement en jeu, jamais pendant une absence
    const c = {}; for (const u of units) if (ENTRETIEN[u.type]) c[u.type] = (c[u.type] || 0) + 1;
    entF += entretienParMinute(c) * dt / 60;
    if (entF >= 1) { const n = Math.max(0, Math.min(Math.floor(entF), Math.floor(S.res.food) - ENTRETIEN_GARDE)); entF -= Math.floor(entF); if (n > 0) { S.res.food -= n; S.stat.entretien = (S.stat.entretien || 0) + n; } }
  }
  for (const b of S.b.slice()) {
    if (b.left > 0) { // l'âge progresse seul ; un chantier n'avance qu'avec des villageois sur place
      const n = b.up || quiet ? 1 : Math.min(3, buildersAt(b));
      if (n) {
        b.left -= dt * n;
        if (b.left <= 0) {
          b.left = 0;
          if (b.up) { b.up = false; b.lvl++; toast(AGES[b.lvl - 1] + ' atteint'); sfx('win'); }
          else { b.hp = bmax(b); if (!B[b.type].wall) toast(B[b.type].name + ' : construction terminée'); sfx('done'); for (const u of units) if (u.ord.k === 'build' && u.ord.b === b) afterBuild(u, b); }
          syncCarts(); refresh();
        }
      }
    } else if (b.q.length) {
      b.q[0].left -= dt;
      if (b.q[0].left <= 0) { const t = b.q.shift().u, p = pickOne(ringOf(b)) || nearFree(b.x, b.y); spawn(t, p[0], p[1]); S.stat.trained++; toast(U[t].name + ' : formation terminée'); sfx('done'); refresh(); }
    }
    if (b.r && done(b)) { // recherche en cours
      b.r.left -= dt;
      if (b.r.left <= 0) {
        const id = b.r.id; b.r = null; S.tech[id] = true;
        if (id === 'cuir') for (const u of units) if (U[u.type].army) u.hp = Math.round(u.hp * 1.2);
        if (id === 'maconnerie') for (const x of S.b) if (done(x)) x.hp = Math.round(x.hp * 1.2);
        toast('Recherche terminée : ' + TECH[id].name); sfx('done'); refresh();
      }
    }
    if (done(b) && b.hp < bmax(b) && clock - (b.hitT || -99) > 10) b.hp = Math.min(bmax(b), b.hp + 3 * dt);
  }
  tickMarches(dt, quiet);
  if (!quiet) { regrow(dt); syncHero(); }
  const q = QUESTS[S.quest];
  if (q && q.ok()) { S.res.gold += q.gold; if (lien) lien.cmd({ k: 'quete', n: S.quest }); S.quest++; toast('Objectif atteint · +' + q.gold + ' or'); sfx('coin'); showQuest(); }
}
let regrowT = 0;
function regrow(dt) { // les arbres coupés repoussent lentement, loin des bâtiments
  regrowT += dt; if (regrowT < 40 || !S.gone.length) return;
  regrowT = 0;
  const k = pickOne(S.gone), x = (k / N) | 0, y = k % N;
  if (occ.has(k) || S.b.some((b) => hyp(b.x - x, b.y - y) < 3.5) || units.some((u) => Math.round(u.x) === x && Math.round(u.y) === y)) return;
  S.gone.splice(S.gone.indexOf(k), 1);
  const p = { kind: 'prop', type: 'sapin', x, y, amt: NODE.sapin[1] };
  props.push(p); occ.set(k, p); repath();
}

// ------------------------------------------------------------------ son : bruitages synthétisés, aucun fichier audio
let AC = null, muted = false;
try { muted = localStorage.getItem('warlike-roe-mute') === '1'; } catch (e) { /* stockage indisponible */ }
const sndLast = {}, sndCount = {};
function audioOn() { // les navigateurs n'autorisent le son qu'après un premier geste
  if (AC || TEST) return;
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; }
}
window.addEventListener('pointerdown', () => { audioOn(); if (AC && AC.state === 'suspended') AC.resume(); }, true);
function tone(f0, f1, dur, type, vol, delay = 0) {
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
let noiseBuf = null;
function noise(dur, vol, freq, delay = 0) {
  if (!noiseBuf) { noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = AC.currentTime + delay, src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  src.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.9;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(AC.destination); src.start(t, Math.random() * 0.5, dur + 0.02);
}
const SND = {
  chop: () => { noise(0.06, 0.3, 1700); tone(190, 90, 0.07, 'triangle', 0.18); },
  mine: () => { tone(1500, 950, 0.05, 'square', 0.06); noise(0.04, 0.18, 4200); },
  pick: () => noise(0.05, 0.12, 3200),
  build: () => { tone(230, 140, 0.06, 'square', 0.09); noise(0.03, 0.18, 1100); },
  arrow: () => noise(0.11, 0.1, 5200),
  hit: () => { noise(0.07, 0.22, 650); tone(130, 60, 0.08, 'sine', 0.22); },
  destroy: () => { noise(0.45, 0.35, 260); tone(95, 35, 0.4, 'sine', 0.3); },
  raid: () => { tone(196, 196, 0.5, 'sawtooth', 0.14); tone(147, 147, 0.8, 'sawtooth', 0.14, 0.5); },
  done: () => { tone(660, 660, 0.12, 'triangle', 0.14); tone(880, 880, 0.2, 'triangle', 0.14, 0.12); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.15, i * 0.13)),
  order: () => tone(520, 640, 0.06, 'sine', 0.09),
  select: () => tone(430, 430, 0.04, 'sine', 0.07),
  coin: () => { tone(1250, 1250, 0.05, 'square', 0.05); tone(1660, 1660, 0.09, 'square', 0.05, 0.05); },
};
function sfx(name, x, y) {
  if (HEADLESS) return; // (x, y) en tuiles : un bruit hors de l'écran ne s'entend pas
  sndCount[name] = (sndCount[name] || 0) + 1;
  if (!AC || muted || AC.state !== 'running' || document.hidden) return;
  if (x != null) {
    if (scene !== 'home') return;
    const [sx, sy] = toScreen(x, y); if (sx < -80 || sx > vw + 80 || sy < -80 || sy > vh + 80) return;
  }
  const now = AC.currentTime; if (now - (sndLast[name] || -1) < 0.07) return;
  sndLast[name] = now;
  try { SND[name](); } catch (e) { /* audio indisponible */ }
}

// ------------------------------------------------------------------ sprites
const SPR = {};
async function loadSprites() {
  await Promise.all(Object.keys(M.sprites).map(async (id) => { // eslint-disable-line
    const m = M.sprites[id];
    let url = 'assets/sprites/' + m.file, raw = null;
    try {
      let txt = await (await fetch(url)).text();
      if (!txt || txt.indexOf('<svg') < 0) throw new Error('svg');
      raw = txt;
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
    SPR['e_' + id] = SPR[id];
    if (raw && raw.indexOf(M.faction) >= 0) { // même sprite aux couleurs d'un autre joueur
      const u2 = URL.createObjectURL(new Blob([raw.split(M.faction).join(foeColor())], { type: 'image/svg+xml' })), i2 = new Image();
      await new Promise((ok) => { i2.onload = ok; i2.onerror = ok; i2.src = u2; });
      const c2 = document.createElement('canvas'); c2.width = c.width; c2.height = c.height;
      try { c2.getContext('2d').drawImage(i2, 0, 0, c2.width, c2.height); SPR['e_' + id] = { c: c2, m, url: u2, thumb: u2 }; } catch (e) { /* garde la couleur du joueur */ }
    }
  }));
}
const SCALE = { personnages: 0.42, vehicules: 0.8, props: 1, batiments: 1 };
function blit(id, wx, wy, sc = 1, flip = false) {
  const s = SPR[id]; if (!s) return;
  const k = sc * (SCALE[s.m.cat] || 1);
  if (flip) { ctx.save(); ctx.translate(wx, wy); ctx.scale(-1, 1); ctx.drawImage(s.c, -s.m.ax * k, -s.m.ay * k, s.m.w * k, s.m.h * k); ctx.restore(); }
  else ctx.drawImage(s.c, wx - s.m.ax * k, wy - s.m.ay * k, s.m.w * k, s.m.h * k);
}

// ------------------------------------------------------------------ sol et brouillard de guerre
let ground;
function paintGround(n, color, seed) {
  const c = document.createElement('canvas');
  c.width = n * HW * 2 * GK; c.height = (n * HH * 2 + 40) * GK;
  const g = c.getContext('2d'), r = rng(seed);
  g.scale(GK, GK);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = (i - j) * HW + n * HW, y = (i + j) * HH + HH;
    g.beginPath(); g.moveTo(x - HW, y); g.lineTo(x, y - HH); g.lineTo(x + HW, y); g.lineTo(x, y + HH); g.closePath();
    g.fillStyle = color(i, j, r); g.fill(); g.strokeStyle = 'rgba(20,32,28,.12)'; g.lineWidth = 1.5; g.stroke();
  }
  g.fillStyle = '#3b5a3a'; // tranche de la carte (bord sud)
  g.beginPath(); g.moveTo(0, n * HH + HH); g.lineTo(n * HW, n * HH * 2 + HH); g.lineTo(n * HW * 2, n * HH + HH);
  g.lineTo(n * HW * 2, n * HH + HH + 22); g.lineTo(n * HW, n * HH * 2 + HH + 22); g.lineTo(0, n * HH + HH + 22); g.closePath();
  g.globalCompositeOperation = 'destination-over'; g.fill();
  return c;
}
const GRASS = ['#5f9950', '#639d53', '#5b944d', '#67a257'];
// ------------------------------------------------------------------ événements de saison (ROE.EVENT)
// Chaque événement définit ses dates, son décor, ses objectifs, ses récompenses et ses éléments cosmétiques. Un seul à la fois.
// Le décor ne vit qu'à l'écran ; les objectifs se gagnent en jouant, une fois par édition. Rien ici ne touche aux combats ni au tirage du jeu.
// Pour ajouter un événement : une entrée ci-dessous, et ses décorations dans tools/gen_assets.py (elles restent dans assets/sprites).
//   du, au : [mois, jour] en temps universel, bornes comprises ; l'événement peut passer le Nouvel An
//   decor  : sol (quatre teintes + chemin, base adverse, lisière), arbres (sprite de remplacement), monument (sprites posés devant le donjon), meteo
const EVENTS = [
  { id: 'noel', nom: 'Noël au royaume', court: 'Noël', du: [12, 20], au: [1, 6], couleur: '#7a1f1f',
    texte: 'Jusqu\'au 6 janvier, le royaume est sous la neige. Trois cadeaux attendent sous le sapin : ils se gagnent en jouant, à votre rythme, une fois cet hiver.',
    mots: { un: 'cadeau', des: 'cadeaux', ouvrir: 'Ouvrir le cadeau', ouvert: 'Cadeau ouvert' },
    decor: { sol: ['#e6eef1', '#edf3f5', '#dfe8ec', '#f2f6f7'], chemin: '#c9bfa8', adverse: '#9a968e', lisiere: '#d5dfd2', arbres: { sapin: 'sapin_neige', chene: 'chene_neige' }, monument: [['sapin_noel', 0, 0, 1], ['cadeaux', 30, 12, 0.9]], meteo: 'neige' },
    objectifs: [
      { t: 'Rentrez 150 de bois pour la veillée', stat: 'wood', n: 150, gain: { food: 80, gold: 40 } },
      { t: 'Rentrez 150 de nourriture pour le festin', stat: 'food', n: 150, gain: { wood: 80, gold: 40 } },
      { t: 'Formez 3 unités pour la garde de Noël', stat: 'trained', n: 3, gain: { stone: 60, gold: 60 } }] },
];
// Calendrier préparé (ROE.EVENT.02) : rendez-vous annuels à venir. Ce sont des fiches, pas des événements : rien ne s'active tant qu'une fiche
// n'a pas rejoint EVENTS avec son décor et ses objectifs. Dates en temps universel ; null = à fixer par le propriétaire ; « mobile » = calculée chaque année.
// Règles communes : récompenses gagnées en jouant, sans paiement, sans obligation de connexion quotidienne, rouvertes chaque année.
const CALENDRIER = [
  { id: 'noel', nom: 'Noël au royaume', theme: 'Royaume enneigé', du: [12, 20], au: [1, 6], etat: 'livré' },
  { id: 'nouvelan', nom: 'Festival royal', theme: 'Nouvel An : lanternes, banquet et feux de joie', du: [12, 31], au: [1, 2], etat: 'prévu', note: 'tombe pendant Noël : à traiter comme un temps fort de Noël, ou à déplacer' },
  { id: 'printemps', nom: 'Festival des récoltes', theme: 'Printemps : vergers en fleurs, pétales', du: [3, 20], au: [4, 20], etat: 'prévu', decor: { meteo: 'petales' } },
  { id: 'paques', nom: 'Pâques au royaume', theme: 'Œufs cachés dans le royaume', du: null, au: null, mobile: 'paques', etat: 'prévu', note: 'date mobile ; ne doit pas chevaucher le printemps' },
  { id: 'ete', nom: 'Tournoi royal', theme: 'Été : lices, bannières et joutes', du: [7, 10], au: [8, 10], etat: 'prévu' },
  { id: 'halloween', nom: 'Royaume maudit', theme: 'Halloween : brume, citrouilles, feuilles mortes', du: [10, 24], au: [11, 2], etat: 'prévu', decor: { meteo: 'feuilles' } },
  { id: 'anniversaire', nom: 'Anniversaire WarLike', theme: 'Récompenses exclusives, cosmétiques', du: null, au: null, etat: 'prévu', note: 'date à fixer par le propriétaire' },
  { id: 'civilisations', nom: 'Fêtes des civilisations', theme: 'Un rendez-vous par civilisation', du: null, au: null, etat: 'prévu', note: 'après les civilisations (ROE.07)' },
];
const EV_STATS = ['food', 'wood', 'stone', 'gold', 'trained']; // compteurs sur lesquels un objectif peut porter
function evenementLe(ms) { // événement en cours à cette date, ou null
  const d = new Date(ms), v = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
  return EVENTS.find((e) => { const a = e.du[0] * 100 + e.du[1], b = e.au[0] * 100 + e.au[1]; return a <= b ? v >= a && v <= b : v >= a || v <= b; }) || null;
}
function evenementAn(e, ms) { const d = new Date(ms), a = e.du[0] * 100 + e.du[1], b = e.au[0] * 100 + e.au[1]; return a > b && (d.getUTCMonth() + 1) * 100 + d.getUTCDate() <= b ? d.getUTCFullYear() - 1 : d.getUTCFullYear(); } // une édition porte l'année de son début
// ?evenement=<id> montre un événement hors saison, ?evenement=non retire le décor (?noel=oui et ?noel=non restent compris)
const EV = (() => {
  if (HEADLESS || TEST) return null;
  const q = (location.search.match(/[?&]evenement=([a-z]+)/) || [])[1] || (/[?&]noel=oui\b/.test(location.search) ? 'noel' : /[?&]noel=non\b/.test(location.search) ? 'non' : '');
  return q === 'non' ? null : q ? EVENTS.find((e) => e.id === q) || null : evenementLe(Date.now());
})();
let evOff = null; // mode connecté : compteurs et base tenus par le serveur, seuls à faire foi
function evEtat() { // progression de cette édition, comptée depuis le premier jour joué pendant l'événement
  const an = evenementAn(EV, Date.now());
  if (S.noel && EV.id === 'noel' && !S.ev) { S.ev = { id: 'noel', an: S.noel.an, base: S.noel.base, pris: S.noel.pris }; delete S.noel; } // sauvegardes du 24 décembre 2026
  if (!S.ev || S.ev.id !== EV.id || S.ev.an !== an) { S.ev = { id: EV.id, an, base: {}, pris: [] }; for (const k of EV_STATS) S.ev.base[k] = S.stat[k] || 0; }
  return S.ev;
}
function evAvance() { // où en est chaque objectif ; en mode connecté, d'après les compteurs du serveur
  const e = evEtat(), off = lien && evOff && evOff.id === EV.id && evOff.an === e.an ? evOff : null;
  return EV.objectifs.map((c, i) => ({ c, i, pris: e.pris.includes(i) || !!(off && off.pris.includes(i)), n: Math.max(0, Math.min(c.n, Math.floor(off ? (off.stat[c.stat] || 0) - (off.base[c.stat] || 0) : (S.stat[c.stat] || 0) - (e.base[c.stat] || 0)))), attente: !!lien && !off }));
}
function evPrendre(i) { // réclame une récompense gagnée ; en mode connecté, le serveur vérifie lui-même l'objectif
  if (!EV || siege) return false;
  const x = evAvance()[i]; if (!x || x.pris || x.attente || x.n < x.c.n) return false;
  evEtat().pris.push(i); for (const k in x.c.gain) S.res[k] += x.c.gain[k];
  if (lien) lien.cmd({ k: 'evenement', id: EV.id, n: i });
  toast(EV.court + ' · ' + Object.keys(x.c.gain).map((k) => '+' + x.c.gain[k] + ' ' + { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' }[k]).join(', ')); save(); return true;
}
function buildGround() {
  if (HEADLESS) return;
  ground = paintGround(N, (i, j, r) => {
    const d = hyp(i - PC[0] - 0.5, j - PC[1] - 0.5), e = hyp(i - EC[0] - 0.5, j - EC[1] - 0.5);
    if (EV && EV.decor.sol) { const c = EV.decor; return d < 2.6 ? c.chemin : e < 3.2 ? c.adverse : d < 3.4 && r() < 0.5 ? c.lisiere : c.sol[(r() * 4) | 0]; } // sol aux couleurs de l'événement
    return d < 2.6 ? '#b59a6a' : e < 3.2 ? '#8a8272' : d < 3.4 && r() < 0.5 ? '#8fa860' : GRASS[(r() * 4) | 0];
  }, S.seed ^ 0x9e3779b9);
}
function see() { // recalcule ce que voient unités et bâtiments du joueur
  visible.fill(0);
  const lit = (cx, cy, r) => {
    const rr = (r + 0.4) * (r + 0.4);
    for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(N - 1, Math.ceil(cx + r)); i++)
      for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(N - 1, Math.ceil(cy + r)); j++)
        { const dx = i - cx, dy = j - cy; if (dx * dx + dy * dy <= rr) { const k = i * N + j; visible[k] = 1; explored[k] = 1; } }
  };
  for (const u of units) lit(u.x, u.y, U[u.type].sight);
  for (const c of carts) lit(c.x, c.y, 2);
  for (const b of S.b) { const c = bc(b); lit(c.x, c.y, done(b) ? B[b.type].sight : 2); }
  if (HEADLESS) return; // sans écran : la visibilité suffit, pas de brouillard à peindre
  if (!fogCv) { fogCv = document.createElement('canvas'); fogCv.width = N * HW * 2 * 0.25; fogCv.height = (N * HH * 2 + 40) * 0.25; }
  const g = fogCv.getContext('2d');
  g.setTransform(0.25, 0, 0, 0.25, 0, 0); g.clearRect(0, 0, N * HW * 2, N * HH * 2 + 40);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const k = key(i, j); if (visible[k]) continue;
    const x = (i - j) * HW + N * HW, y = (i + j) * HH + HH;
    g.fillStyle = explored[k] ? 'rgba(8,14,12,.42)' : '#0c1412';
    g.beginPath(); g.moveTo(x - HW - 3, y); g.lineTo(x, y - HH - 2); g.lineTo(x + HW + 3, y); g.lineTo(x, y + HH + 2); g.closePath(); g.fill();
  }
}
const seen = (o) => visible[key(Math.max(0, Math.min(N - 1, Math.round(o.x))), Math.max(0, Math.min(N - 1, Math.round(o.y))))] === 1;

// ------------------------------------------------------------------ déplacements : chemins sur la grille
const isFree = (x, y) => inMap(x, y) && !occ.has(key(x, y));
function freeAround(x0, y0, n, r0, r1) { // tuiles libres à une distance r0..r1 d'une emprise n x n
  const out = [];
  for (let i = -r1; i < n + r1; i++) for (let j = -r1; j < n + r1; j++) {
    const d = Math.max(i < 0 ? -i : i >= n ? i - n + 1 : 0, j < 0 ? -j : j >= n ? j - n + 1 : 0);
    if (d >= r0 && d <= r1 && isFree(x0 + i, y0 + j)) out.push([x0 + i, y0 + j]);
  }
  return out;
}
function nearFree(x, y) { for (let r = 0; r < N; r++) { const c = freeAround(x, y, 1, r, r); if (c.length) return pickOne(c); } return [x, y]; }
const ringOf = (b) => freeAround(b.x, b.y, b.kind === 'prop' ? 1 : B[b.type].size, 1, 1);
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
      if (o && nk !== goal && !(soft && o.kind === 'prop') && !(!soft && o.type === 'porte' && !o.left && !o.kind)) continue; // ses propres portes laissent passer le joueur
      prev[nk] = k; q.push(nk);
    }
  }
  if (prev[goal] < 0) return null;
  const path = [];
  for (let k = goal; k !== q[0]; k = prev[k]) path.unshift([(k / N) | 0, k % N]);
  return path;
}
function step(o, tx, ty, sp) { // avance o vers (tx, ty) ; renvoie true à l'arrivée
  const dx = tx - o.x, dy = ty - o.y, d = hyp(dx, dy);
  if (d <= sp) { o.x = tx; o.y = ty; return true; }
  o.x += dx / d * sp; o.y += dy / d * sp; o.ph = (o.ph || 0) + sp * 9; o.mv = clock;
  if (Math.abs(dx - dy) > 0.01) o.flip = dx - dy < 0;
  return false;
}
// avance o vers la tuile (gx, gy) en contournant les obstacles ; true à l'arrivée, null s'il n'y a pas de chemin (strict)
function walk(o, gx, gy, sp, soft, strict) {
  gx = Math.max(0, Math.min(N - 1, Math.round(gx))); gy = Math.max(0, Math.min(N - 1, Math.round(gy)));
  const gk = key(gx, gy);
  if (o.gk !== gk || o.path === undefined) { o.gk = gk; o.path = findPath(Math.round(o.x), Math.round(o.y), gx, gy, soft); }
  if (!o.path) return strict ? null : step(o, gx, gy, sp);
  const w = o.path.length ? o.path[0] : [gx, gy], dx = w[0] - o.x, dy = w[1] - o.y;
  if (Math.abs(dx) + Math.abs(dy) > 0.05) o.dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
  if (step(o, w[0], w[1], sp)) { if (!o.path.length) return true; o.path.shift(); }
  return false;
}
function flood(o, soft) { // tuiles atteignables depuis o (mêmes règles que findPath)
  const ok = new Uint8Array(N * N), q = [key(Math.max(0, Math.min(N - 1, Math.round(o.x))), Math.max(0, Math.min(N - 1, Math.round(o.y))))];
  ok[q[0]] = 1;
  for (let h = 0; h < q.length; h++) {
    const x = (q[h] / N) | 0, y = q[h] % N;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, nk = key(nx, ny);
      if (!inMap(nx, ny) || ok[nk]) continue;
      const b = occ.get(nk);
      if (b && !(soft && b.kind === 'prop') && !(!soft && b.type === 'porte' && !b.left && !b.kind)) continue;
      ok[nk] = 1; q.push(nk);
    }
  }
  return ok;
}
function setDest(a, list, x, y) { // vise la tuile libre la plus proche de la liste (accessible, pour une unité du joueur), sinon près de (x, y)
  if (a.hard && list.length > 1) { const ok = flood(a, false), r = list.filter((c) => ok[key(c[0], c[1])]); if (r.length) list = r; }
  let best = null, bd = 1e9;
  for (const c of list) { const d = Math.abs(c[0] - a.x) + Math.abs(c[1] - a.y); if (d < bd) { bd = d; best = c; } }
  if (!best) best = nearFree(x, y);
  a.gx = best[0]; a.gy = best[1]; a.path = undefined; a.gk = -1; a.at = false;
}
function arrive(a, sp) { // marche vers la destination ; true une fois sur place
  if (a.at) return true;
  let r = walk(a, a.gx, a.gy, sp, !!a.soft, true);
  if (r === null) { // aucun chemin : une unité du joueur renonce (murs, forêt fermée), les autres coupent tout droit
    if (a.hard) { a.blocked = true; return false; }
    r = step(a, a.gx, a.gy, sp);
  }
  if (r) a.at = true;
  return a.at;
}
function reach(a, t, sp) { // va se placer au pied d'un bâtiment ou d'une ressource
  if (a.dt !== t) { a.dt = t; setDest(a, ringOf(t), t.x, t.y); }
  return arrive(a, sp);
}
function repath() { // après une construction, une destruction ou une récolte : tout le monde recalcule
  for (const o of units.concat(carts, foes, trader ? [trader] : [])) {
    o.path = undefined; o.gk = -1; o.dt = null; o.at = false;
    const here = occ.get(key(Math.round(o.x), Math.round(o.y)));
    if (!o.soft && here && !(here.type === 'porte' && !here.left && !here.kind) && inMap(Math.round(o.x), Math.round(o.y))) [o.x, o.y] = nearFree(Math.round(o.x), Math.round(o.y));
  }
  for (const c of carts) aimCart(c);
  if (trader) aimTrader();
}

// ------------------------------------------------------------------ unités du joueur
function spawn(type, x, y) {
  const u = { id: uid++, type, x, y, hp: hpOf(type), hard: true, cd: 0, ord: { k: 'idle' }, ph: rnd() * 6, flip: false, dir: 0,
    ox: (rnd() - 0.5) * 0.5, oy: (rnd() - 0.5) * 0.5 };
  units.push(u);
  return u;
}
function syncHero() {
  if (siege) return;
  const h = units.find((u) => u.type === 'chevalier');
  if (heroReady() && !h) { const p = pickOne(ringOf(S.b[0])) || nearFree(PC[0], PC[1] + 2); spawn('chevalier', p[0], p[1]); }
  else if (!heroReady() && h && S.hero.away) kill(h, true);
}
function kill(u, silent) {
  units.splice(units.indexOf(u), 1);
  const i = selU.indexOf(u); if (i >= 0) { selU.splice(i, 1); refresh(); }
  if (u.type === 'chevalier' && !silent) { S.hero.down = Date.now() + 60000; toast('Le chevalier est tombé : il sera de retour dans une minute'); }
}
const nearestOf = (list, o, max) => { let best = null, bd = max; for (const t of list) { const d = dist(t, o); if (d < bd) { bd = d; best = t; } } return best; };
function nearestDrop(u, res) {
  let best = null, bd = 1e9;
  for (const b of S.b) if (done(b) && B[b.type].drop && B[b.type].drop.includes(res)) { const c = bc(b), d = Math.abs(c.x - u.x) + Math.abs(c.y - u.y); if (d < bd) { bd = d; best = b; } }
  return best;
}
function nearestNode(o, res, max) { return nearestOf(props.filter((p) => NODE[p.type] && NODE[p.type][0] === res), o, max); }
const farmers = (b) => units.filter((u) => u.ord.k === 'farm' && u.ord.b === b).length;
const orderGather = (u, p) => { u.ord = { k: 'gather', p, res: NODE[p.type][0], px: p.x, py: p.y }; u.dt = null; };
function orderFarm(u, b) { if (farmers(b) >= B.ferme.farm) return false; u.ord = { k: 'farm', b }; u.dt = null; return true; }
function afterBuild(u, b) { // une fois le chantier fini, le villageois enchaîne : chantier voisin sans personne, sinon le travail logique
  u.dt = null; u.ord = { k: 'idle' };
  const next = nearestOf(S.b.filter((x) => x.left > 0 && !x.up && !units.some((v) => v.ord.k === 'build' && v.ord.b === x)).map((x) => ({ x: x.x, y: x.y, b: x })), u, 8);
  if (next) { u.ord = { k: 'build', b: next.b }; return; }
  if (!S.b.includes(b)) return;
  if (b.type === 'ferme') orderFarm(u, b);
  else if (B[b.type].drop && b.type !== 'donjon') { const p = nearestNode(u, B[b.type].drop[0], 7); if (p) orderGather(u, p); }
}
// ------------------------------------------------------------------ villageois autonomes : la ville vit sans attendre le joueur
// Un villageois resté sans tâche quelques secondes se met de lui-même au travail, sur la ressource la plus basse par rapport à sa réserve.
// Il ne touche jamais à un ordre du joueur : seuls les villageois sans tâche sont concernés. Réglage dans le menu (activé par défaut).
let autoVill = true, autoT = 0, autoEssai = false;
try { autoVill = localStorage.getItem('warlike-roe-auto') !== '0'; } catch (e) { /* stockage indisponible */ }
const AUTO = { attente: 3, rayon: 16, voisinage: 10, ecart: 9 }; // secondes sans tâche avant de partir ; distance au donjon ; alentours connus des villageois même sans exploration ; distance de sécurité à la base ennemie
function autoSource(u, k) { // ferme libre d'abord pour la nourriture ; sinon une source explorée, proche du donjon, loin de la base ennemie et des assaillants
  if (k === 'food') { const f = nearestOf(S.b.filter((b) => b.type === 'ferme' && done(b) && farmers(b) < B.ferme.farm).map((b) => ({ x: b.x, y: b.y, b })), u, 99); if (f) return { ferme: f.b }; }
  if (!nearestDrop(u, k)) return null;
  const pc = { x: PC[0], y: PC[1] }, ec = { x: EC[0], y: EC[1] }, menace = foes.filter((f) => !f.gone);
  const p = nearestOf(props.filter((x) => NODE[x.type] && NODE[x.type][0] === k && (explored[key(x.x, x.y)] || dist(x, pc) <= AUTO.voisinage) && dist(x, pc) <= AUTO.rayon && dist(x, ec) > AUTO.ecart && !menace.some((f) => dist(f, x) < 6)), u, 99);
  return p ? { noeud: p } : null;
}
function autoTravail(dt) {
  if (!autoVill || siege || ((TEST || HEADLESS) && !autoEssai)) return;
  autoT += dt; if (autoT < 1) return; const pas = autoT; autoT = 0;
  const n = { food: 0, wood: 0, stone: 0, gold: 0 }, libres = [];
  for (const u of units) {
    if (u.type !== 'villageois') continue;
    if (u.ord.k === 'farm') n.food++; else if (u.ord.k === 'gather' && n[u.ord.res] !== undefined) n[u.ord.res]++;
    if (u.ord.k !== 'idle') { u.libre = 0; continue; }
    u.libre = (u.libre || 0) + pas; if (u.libre >= AUTO.attente) libres.push(u);
  }
  for (const u of libres) { // la plus basse d'abord ; ceux qui y travaillent déjà comptent, pour ne pas envoyer tout le monde au même endroit
    const ordre = RES.filter((k) => S.res[k] < stockMax(k)).sort((a, b) => (S.res[a] + n[a] * 40) / stockMax(a) - (S.res[b] + n[b] * 40) / stockMax(b));
    for (const k of ordre) { const s = autoSource(u, k); if (!s) continue; if (s.ferme) { if (!orderFarm(u, s.ferme)) continue; } else orderGather(u, s.noeud); n[k]++; u.libre = 0; break; }
  }
}
function deposit(u, b) {
  const { res, n } = u.carry;
  if (b.type === 'donjon') rentrer(res, n); else { if (!b.store) b.store = {}; b.store[res] = (b.store[res] || 0) + n; }
  S.stat[res] += n; u.carry = null;
}
function hit(a, t) { // a frappe t (unité ou bâtiment)
  const d = U[a.type], isB = !!t.type && !!B[t.type];
  let dmg = atkOf(a.type);
  if (isB) dmg *= d.siege ? 1 : d.range > 1.5 ? 0.3 : 0.5; else if (d.siege) dmg *= 0.3;
  if (a.type === 'chevalier') dmg *= 1 + heroBonus();
  if (d.range > 1.5) { const c = isB ? bc(t) : t; shots.push({ x0: a.x, y0: a.y, z0: 26, x1: c.x, y1: c.y, t: 0 }); sfx(d.siege ? 'destroy' : 'arrow', a.x, a.y); }
  else sfx('hit', a.x, a.y);
  t.hp -= dmg; t.hitT = clock; if (!isB) t.by = a;
}
function actUnit(u, dt) {
  const d = U[u.type], o = u.ord, sp = d.speed * dt * (u.type === 'villageois' && T('brouette') ? 1.1 : 1);
  u.cd -= dt;
  if (u.blocked) { // la destination est inaccessible
    u.blocked = false; u.dt = null;
    if (o.k === 'gather' && !o.drop) { // essaie une autre ressource du même type à côté
      o.skip = (o.skip || []).concat([o.p]);
      const np = nearestOf(props.filter((p) => NODE[p.type] && NODE[p.type][0] === o.res && !o.skip.includes(p)), { x: o.px, y: o.py }, 6);
      if (np && o.skip.length < 6) { o.p = np; return; }
    }
    u.ord = { k: 'idle' }; return;
  }
  if (o.k === 'move') { if (walk(u, o.x, o.y, sp, false, true) !== false) u.ord = { k: 'idle' }; return; }
  if (o.k === 'build') {
    if (!S.b.includes(o.b) || !(o.b.left > 0) || o.b.up) return afterBuild(u, o.b);
    if (reach(u, o.b, sp)) { u.ph += dt * 10; u.snd = (u.snd || 0) + dt; if (u.snd > 0.55) { u.snd = 0; sfx('build', u.x, u.y); } }
    return;
  }
  if (o.k === 'farm') {
    if (!S.b.includes(o.b)) { u.ord = { k: 'idle' }; return; }
    if (!done(o.b) || !reach(u, o.b, sp)) return;
    u.ph += dt * 8;
    const b = o.b; if (!b.store) b.store = {};
    if ((b.store.food || 0) < storeCap()) { const n = farmRate() * dt; b.store.food = (b.store.food || 0) + n; S.stat.farm += n; S.stat.food += n; }
    return;
  }
  if (o.k === 'gather') {
    if (o.drop) {
      if (!S.b.includes(o.drop)) { o.drop = nearestDrop(u, o.res); u.dt = null; if (!o.drop) u.ord = { k: 'idle' }; return; }
      if (!reach(u, o.drop, sp)) return;
      deposit(u, o.drop); o.drop = null; u.dt = null;
    }
    if (!props.includes(o.p)) { // ressource épuisée : cherche la même à proximité
      const np = nearestNode({ x: o.px, y: o.py }, o.res, 8);
      if (np) { o.p = np; u.dt = null; }
      else if (u.carry && u.carry.n) { o.drop = nearestDrop(u, o.res); u.dt = null; if (!o.drop) u.ord = { k: 'idle' }; }
      else u.ord = { k: 'idle' };
      return;
    }
    if (!reach(u, o.p, sp)) return;
    u.ph += dt * 10; o.w = (o.w || 0) + dt;
    if (o.w >= gatherTime(o.res)) {
      o.w = 0; sfx(o.res === 'wood' ? 'chop' : o.res === 'food' ? 'pick' : 'mine', u.x, u.y);
      if (!u.carry || u.carry.res !== o.res) u.carry = { res: o.res, n: 0 };
      u.carry.n++; o.p.amt--; S.amt[key(o.p.x, o.p.y)] = o.p.amt;
      const empty = o.p.amt <= 0;
      if (empty) removeProp(o.p);
      if (u.carry.n >= carryCap() || empty) { o.drop = nearestDrop(u, o.res); u.dt = null; if (!o.drop) u.ord = { k: 'idle' }; }
    }
    return;
  }
  if (o.k === 'attack') {
    const t = o.t, isB = t.kind === 'fb';
    if (isB ? !S.foe.b.includes(t) : !foes.includes(t)) { // cible détruite : reprend l'assaut interrompu, sinon repos
      u.ord = o.then && S.foe.b.includes(o.then) ? { k: 'attack', t: o.then } : { k: 'idle' }; u.dt = null; return;
    }
    if (isB && !d.siege) { // pendant un assaut, les soldats se défendent contre la garnison qui approche, puis reprennent
      const g = nearestOf(foes.filter(seen), u, 2.6);
      if (g) { u.ord = { k: 'attack', t: g, then: t }; u.dt = null; return; }
    }
    const c = isB ? bc(t) : t, gap = dist(u, c) - (isB ? B[t.type].size * 0.5 : 0);
    if (gap <= rangeOf(u.type) + 0.1) { if (u.cd <= 0) { u.cd = d.cd; hit(u, t); } }
    else if (isB && d.range < 1.5) reach(u, t, sp);
    else if (walk(u, c.x, c.y, sp, false, true) === null && o.auto) u.ord = { k: 'idle' }; // cible derrière un mur sans porte
    return;
  }
  // inactif : les soldats engagent d'eux-mêmes les ennemis en vue, les blessés récupèrent
  if (d.army) {
    const t = nearestOf(foes.filter(seen), u, d.sight);
    if (t) { u.ord = { k: 'attack', t, auto: true }; u.dt = null; }
    else if (u.hp < hpOf(u.type)) u.hp = Math.min(hpOf(u.type), u.hp + 1.5 * dt);
  }
}
// ordres donnés par le joueur à la sélection
function spread(x, y, n) { // n tuiles libres distinctes autour de (x, y) pour un déplacement de groupe
  const out = [];
  for (let r = 0; r < 8 && out.length < n; r++) for (const c of freeAround(x, y, 1, r, r)) if (out.length < n) out.push(c);
  return out;
}
function orderMove(list, x, y) {
  const t = spread(x, y, list.length);
  list.forEach((u, i) => { const c = t[i] || [x, y]; u.ord = { k: 'move', x: c[0], y: c[1] }; u.path = undefined; u.gk = -1; u.dt = null; });
}
// Pendant un assaut, chaque ordre du joueur est daté par son tour de simulation et journalisé : le service en ligne
// rejoue ce journal avec ce même moteur et fait foi sur le résultat.
const STEP = 0.05, SIEGE_TICKS = 3600, LOG_MAX = 600; // 20 tours par seconde, 3 minutes
function applyCmd(c) { // ordre rejoué : tout ce qui est invalide est ignoré
  if (!c || !Array.isArray(c.u)) return false;
  const list = units.filter((u) => c.u.includes(u.id)); if (!list.length) return false;
  if (c.k === 's') { for (const u of list) { u.ord = { k: 'idle' }; u.dt = null; } return true; }
  if (c.k === 'm' && Number.isInteger(c.x) && Number.isInteger(c.y) && inMap(c.x, c.y)) { orderMove(list, c.x, c.y); return true; }
  if (c.k === 'a') { const t = c.f != null ? foes.find((f) => f.id === c.f) : S.foe.b.find((b) => b.id === c.b); if (t) { orderAttack(list, t); return true; } }
  return false;
}
function issue(c) { // ordre donné par le joueur
  if (siege) { if (siege.log.length >= LOG_MAX) { toast('Trop d\'ordres pour cet assaut'); return false; } c.t = siege.tick; siege.log.push(c); }
  return applyCmd(c);
}
function replaySiege(o) { // rejoue un assaut entier sans écran ; o = { snap, loot, army, hero, tech, age, heroLvl, seed, log }
  const st = newState(); st.seed = 1; st.raid.t = 1e9; st.trade.t = 1e9; st.b[0].lvl = o.age; st.hero.lvl = o.heroLvl;
  for (const k of o.tech) if (TECH[k]) st.tech[k] = 1;
  siege = null; scene = 'home'; init(st);
  const m = { id: 1, units: o.army, hero: o.hero, rival: { kind: 'rival', id: 'x', name: '', x: 0, y: 0, size: 2 } };
  S.w.marches.push(m);
  beginSiege(m, o.snap, o.loot, o.seed, null, o);
  const log = (Array.isArray(o.log) ? o.log : []).filter((c) => c && Number.isInteger(c.t) && c.t >= 0).slice(0, LOG_MAX).sort((a, b) => a.t - b.t);
  let i = 0, quit = false;
  while (siege && !quit) {
    for (; i < log.length && log[i].t <= siege.tick; i++) { if (log[i].k === 'end') { quit = true; break; } applyCmd(log[i]); }
    if (quit) { endSiege(); break; }
    simulate(STEP);
  }
  if (siege) endSiege();
  return lastSiege;
}
function orderAttack(list, t) { for (const u of list) { u.ord = { k: 'attack', t }; u.dt = null; u.path = undefined; u.gk = -1; } }
function orderBuild(list, b) { for (const u of list) if (u.type === 'villageois') { u.ord = { k: 'build', b }; u.dt = null; } }

// ------------------------------------------------------------------ charrettes : livrent au donjon ce que les villageois déposent aux camps
function syncCarts() {
  const want = S.b.filter((b) => done(b) && b.type !== 'donjon' && (B[b.type].drop || B[b.type].farm));
  carts = carts.filter((c) => want.some((b) => b.id === c.home));
  want.forEach((b, i) => {
    if (carts.some((c) => c.home === b.id)) return;
    const p = pickOne(ringOf(b)) || nearFree(b.x, b.y);
    const c = { type: i % 2 ? 'chariot' : 'charrette', role: 'cart', home: b.id, x: p[0], y: p[1], leg: 0, dir: 0, ph: 0, flip: false };
    carts.push(c); aimCart(c);
  });
}
function aimCart(c) { const b = c.leg ? S.b[0] : S.b.find((x) => x.id === c.home) || S.b[0]; setDest(c, ringOf(b), b.x, b.y); }
function actCart(c, dt) {
  const home = S.b.find((x) => x.id === c.home); if (!home) return;
  if (!arrive(c, 0.9 * dt)) return;
  if (c.leg === 0) {
    if (stored(home) < 15) return; // attend un chargement suffisant
    c.cargo = {};
    for (const k in home.store) { c.cargo[k] = Math.floor(home.store[k]); home.store[k] -= c.cargo[k]; }
    c.leg = 1;
  } else {
    if (c.cargo) for (const k in c.cargo) rentrer(k, c.cargo[k]);
    c.cargo = null; c.leg = 0;
  }
  aimCart(c);
}

// ------------------------------------------------------------------ marchand itinérant
const VAL = { food: 1, wood: 1, stone: 1.6, gold: 3 };
function aimTrader() { if (trader.state === 'out') setDest(trader, [], trader.sx, trader.sy); else setDest(trader, ringOf(S.b[0]), 12, 12); }
function tradeOffers() { // trois offres du marchand, tirées au hasard courant
  const offers = [];
  for (let t = 0; t < 40 && offers.length < 3; t++) {
    const a = pickOne(RES), b = pickOne(RES);
    if (a === b || offers.some((o) => o.a === a && o.b === b)) continue;
    const n = a === 'gold' ? 50 : 100;
    offers.push({ a, n, b, m: Math.max(5, Math.round(n * VAL[a] / VAL[b] * 0.8 / 5) * 5), left: 3 });
  }
  return offers;
}
function spawnTrader() {
  const p = nearFree(1, 6 + ((rnd() * 8) | 0)), offers = lien ? lien.offres() : tradeOffers(); // mode connecté : les offres sont celles du serveur
  if (!offers) { S.trade.t = 20; return; }
  trader = { kind: 'trader', type: 'marchand', x: p[0], y: p[1], sx: p[0], sy: p[1], state: 'in', t: 75, offers, ph: 0, flip: false };
  aimTrader();
}
function doTrade(o) {
  if (!o || o.left <= 0 || S.res[o.a] < o.n) return false;
  S.res[o.a] -= o.n; S.res[o.b] += o.m; o.left--;
  if (lien && o.i !== undefined) lien.cmd({ k: 'echange', i: o.i, passage: o.passage });
  return true;
}
function tradeTick(dt) {
  if (!trader) { S.trade.t -= dt; if (S.trade.t <= 0) spawnTrader(); return; }
  if (trader.state === 'stay') {
    trader.t -= dt;
    if (trader.t <= 0) { trader.state = 'out'; if (sel === trader) select(null); aimTrader(); }
  } else if (arrive(trader, 1.1 * dt)) {
    if (trader.state === 'in') { trader.state = 'stay'; toast('Un marchand est arrivé près du donjon'); hud(); }
    else { if (sel === trader) select(null); trader = null; S.trade.t = 170 + rnd() * 90; }
  }
}

// ------------------------------------------------------------------ civilisation ennemie : base, gardes, raids
function foundFoe() {
  const lvl = S.foe ? S.foe.lvl : 1;
  S.foe = { lvl, b: [], deadUntil: 0, growT: 60, guardT: 5, kills: S.foe ? S.foe.kills : 0 };
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const p = occ.get(key(EC[0] + i, EC[1] + j)); if (p && p.kind === 'prop') { occ.delete(key(p.x, p.y)); props.splice(props.indexOf(p), 1); } }
  addFoeB('forteresse', EC[0], EC[1]);
  for (let i = 0; i < 2 + lvl; i++) growFoe();
  S.raid.t = Math.max(S.raid.t, 120);
}
function addFoeB(type, x, y) { const b = { kind: 'fb', id: S.nid++, type, x, y, hp: B[type].hp * (1 + 0.15 * (S.foe.lvl - 1)) }; b.max = b.hp; S.foe.b.push(b); mark(b, b); return b; }
function growFoe() {
  if (S.foe.b.length - 1 >= Math.min(8, 3 + S.foe.lvl)) return;
  const c = freeAround(EC[0], EC[1], 2, 2, 4).filter(([x, y]) => !units.some((u) => hyp(u.x - x, u.y - y) < 2));
  if (c.length) { const p = pickOne(c); addFoeB('camp', p[0], p[1]); repath(); }
}
const guardCap = () => Math.min(22, 3 + 2 * (S.foe.b.length - 1) + S.foe.lvl);
function addFoe(type, x, y, mode) {
  const f = { id: uid++, type, x, y, hx: x, hy: y, hp: U[type].hp, cd: rnd(), mode, soft: true, ph: rnd() * 6, flip: false };
  foes.push(f); return f;
}
function tickFoe(dt) {
  if (siege) return; // pas de croissance ni de raid pendant un assaut
  if (!S.foe.b.length) { if (Date.now() > S.foe.deadUntil) { foundFoe(); toast('Une nouvelle civilisation ennemie s\'est installée'); } return; }
  S.foe.growT -= dt; if (S.foe.growT <= 0) { S.foe.growT = 70; growFoe(); }
  S.foe.guardT -= dt;
  if (S.foe.guardT <= 0) {
    S.foe.guardT = 9;
    if (foes.filter((f) => f.mode === 'guard').length < guardCap()) {
      const p = pickOne(freeAround(EC[0], EC[1], 2, 1, 4)) || nearFree(EC[0] + 2, EC[1] + 2);
      addFoe(rnd() < 0.18 ? 'brute' : 'brigand', p[0], p[1], 'guard');
    }
  }
  if (!raidOn) {
    const before = S.raid.t; S.raid.t -= dt;
    if (before > 25 && S.raid.t <= 25) toast('Une troupe ennemie quitte sa forteresse');
    if (S.raid.t <= 0) startRaid();
  } else if (!foes.some((f) => f.mode === 'raid')) endRaid();
}
function startRaid() {
  const n = ++S.raid.n, cnt = Math.min(2 + n, 14), brutes = Math.min(Math.floor(n / 3), 4), ring = freeAround(EC[0], EC[1], 2, 1, 2);
  for (let i = 0; i < cnt + brutes; i++) { const p = pickOne(ring) || nearFree(EC[0] - 1, EC[1] - 1); addFoe(i < cnt ? 'brigand' : 'brute', p[0], p[1], 'raid'); }
  raidOn = true; raidLoot = 0; sfx('raid');
  toast('Raid ! ' + (cnt + brutes) + ' ennemis marchent sur le royaume');
}
function endRaid() {
  raidOn = false; S.raid.t = 190 + rnd() * 80;
  if (raidLoot > 0) toast('Raid terminé : ' + Math.floor(raidLoot) + ' ressources pillées');
  else { const g = 15 * Math.min(S.raid.n, 12); /* la prime suit la taille du raid, qui cesse de grossir à la douzième vague ; sans ce plafond, l'or enflait sans fin (ROE.06) */ S.res.gold += g; if (lien) lien.prime(g); S.raid.rep++; toast('Raid repoussé · +' + g + ' or'); }
  save();
}
function destroyB(b) { // un bâtiment du joueur tombe
  if (b.type === 'donjon') { // le donjon ne tombe pas : il est mis à sac, puis les pillards repartent
    for (const k of RES) { const l = S.res[k] * 0.25; S.res[k] -= l; raidLoot += l; if (lien) lien.perte(k, l); }
    b.hp = bmax(b) * 0.5; sfx('destroy');
    for (const f of foes) if (f.mode === 'raid') f.mode = 'flee';
    toast('Le donjon a été mis à sac'); return;
  }
  if (lien && !siege) lien.cmd({ k: 'ruine' }, b); // le royaume officiel perd aussi ce bâtiment
  mark(b, null); S.b.splice(S.b.indexOf(b), 1);
  if (sel === b) select(null);
  toast((B[b.type].wall ? 'Brèche dans les défenses : ' : 'Bâtiment perdu : ') + B[b.type].name.toLowerCase());
  sfx('destroy', b.x, b.y);
  syncCarts(); repath();
}
function destroyFoeB(b) {
  mark(b, null); S.foe.b.splice(S.foe.b.indexOf(b), 1);
  if (sel === b) select(null);
  if (siege) { sfx('destroy', b.x, b.y); repath(); if (b.type === 'donjon') siege.donjon = true; if (siege.donjon || !S.foe.b.length) siege.over = true; return; } // le bilan se fait en fin de tour de simulation
  sfx('destroy', b.x, b.y);
  if (b.type === 'camp') { S.res.gold += 60; if (lien) lien.prime(60); toast('Camp ennemi détruit · +60 or'); repath(); return; }
  for (const c of S.foe.b.slice()) { mark(c, null); } // la forteresse tombe : toute la base s'effondre
  S.foe.b = []; foes = []; raidOn = false;
  S.foe.kills++; S.foe.lvl++; S.foe.deadUntil = Date.now() + 15 * 60000;
  for (const k of RES) S.res[k] += 400;
  repath(); save();
  victory();
}
function pickTarget(f) { // bâtiment du joueur le plus proche qu'on peut atteindre ; à défaut, le mur à abattre pour passer
  const ok = flood(f, true);
  let best = null, bd = 1e9, wall = null, wd = 1e9;
  for (const b of S.b) {
    const n = B[b.type].size; let open = false;
    for (let i = -1; i <= n && !open; i++) for (let j = -1; j <= n && !open; j++) if ((i < 0 || i >= n || j < 0 || j >= n) && inMap(b.x + i, b.y + j) && ok[key(b.x + i, b.y + j)]) open = true;
    if (!open) continue;
    const dd = dist(f, bc(b));
    if (B[b.type].wall) { if (dd < wd) { wd = dd; wall = b; } } else if (dd < bd) { bd = dd; best = b; }
  }
  return best || wall;
}
const FC_SIEGE = { x: PC[0] + 0.5, y: PC[1] + 0.5 }, FC_HOME = { x: EC[0] + 0.5, y: EC[1] + 0.5 };
function actFoe(f, dt) {
  const d = U[f.type], sp = d.speed * dt, fc = siege ? FC_SIEGE : FC_HOME;
  f.cd -= dt;
  if (f.mode === 'flee') { if (walk(f, EC[0] - 1, EC[1] - 1, 1.6 * sp, true) || dist(f, fc) < 3) f.gone = true; return; }
  let t = nearestOf(units, f, f.mode === 'guard' ? 4.5 : 3.5);
  if (f.by && units.includes(f.by)) t = t || f.by; // riposte à celui qui l'attaque de loin
  if (!t && f.mode === 'guard') t = nearestOf(units, fc, 6.5); // la garnison défend sa base
  if (t) {
    if (dist(f, t) <= d.range + 0.1) { f.dt = null; if (f.cd <= 0) { f.cd = d.cd; t.hp -= d.atk; t.hitT = clock; t.by = f; sfx('hit', f.x, f.y); } return; }
    if (walk(f, t.x, t.y, sp, true, true) !== null) { f.dt = null; return; }
    // cible à l'abri derrière un mur : on s'en prend aux bâtiments
  }
  if (f.mode === 'guard') { if (dist(f, { x: f.hx, y: f.hy }) > 0.3) walk(f, f.hx, f.hy, sp, true); return; }
  const prey = nearestOf(carts.filter((c) => c.cargo), f, 4); // raid : convoi chargé, puis bâtiment le plus proche
  if (prey) {
    f.dt = null;
    if (dist(f, prey) > 1.2) walk(f, prey.x, prey.y, 1.2 * sp, true);
    else { for (const k in prey.cargo) raidLoot += prey.cargo[k]; prey.cargo = null; prey.leg = 0; aimCart(prey); toast('Un convoi a été pillé'); }
    return;
  }
  if (!f.tb || !S.b.includes(f.tb)) { f.tb = pickTarget(f); f.dt = null; }
  if (!f.tb) return;
  if (dist(f, bc(f.tb)) - B[f.tb.type].size * 0.5 <= d.range + 0.1 || reach(f, f.tb, sp)) {
    if (f.cd <= 0) { f.cd = d.cd; f.tb.hp -= d.atk; f.tb.hitT = clock; sfx('hit', f.x, f.y); if (f.tb.hp <= 0) destroyB(f.tb); }
  }
}
function fight(dt) { // tirs des bâtiments, morts
  if (shots.length) { for (const s of shots) s.t += dt; shots = shots.filter((s) => s.t < 0.22); }
  const fire = (b, targets, max) => {
    const sh = B[b.type].shoot; if (!sh || (max ? false : !done(b))) return;
    const mul = !max && T('meurtrieres') ? 1.5 : 1;
    b.cd = (b.cd || 0) - dt; if (b.cd > 0) return;
    const c = bc(b), t = nearestOf(targets, c, sh[0]);
    if (t) { b.cd = 1.3; t.hp -= sh[1] * mul; t.hitT = clock; sfx('arrow', c.x, c.y); shots.push({ x0: c.x, y0: c.y, z0: B[b.type].hit * 0.75, x1: t.x, y1: t.y, t: 0 }); }
  };
  if (foes.length) for (const b of S.b) fire(b, foes);
  for (const b of S.foe.b) fire(b, units, true);
  let dead = false; // on ne recopie les listes que le tour où quelque chose tombe
  for (const f of foes) { if (f.hp <= 0 && !f.gone) { S.res.gold += 5; if (lien && !siege) lien.prime(5); } if (f.hp <= 0 || f.gone) dead = true; }
  if (dead) foes = foes.filter((f) => f.hp > 0 && !f.gone);
  dead = false; for (const u of units) if (u.hp <= 0) { dead = true; break; }
  if (dead) for (const u of units.slice()) if (u.hp <= 0) kill(u);
  dead = false; for (const b of S.foe.b) if (b.hp <= 0) { dead = true; break; }
  if (dead) for (const b of S.foe.b.slice()) if (b.hp <= 0) destroyFoeB(b);
}
function victory() {
  sfx('win');
  $('#report h2').textContent = 'Forteresse ennemie détruite'; $('#report h2').className = 'win';
  $('#reportBody').innerHTML = '<p>La civilisation voisine est vaincue. Vous récupérez 400 de chaque ressource.</p><p class="muted">Le royaume continue : dans un quart d\'heure, un ennemi plus fort viendra s\'installer sur ces ruines.</p>';
  const d = $('#report'); if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
}

// ------------------------------------------------------------------ carte du monde
const wk = (i, j) => i * WN + j;
function genWorld() {
  const r = rng(S.seed ^ 0x51ed270b), terr = new Uint8Array(WN * WN), c = HOME[0] + 0.5;
  for (let k = 0; k < 5; k++) {
    let cx, cy, t = 0;
    do { cx = 3 + r() * (WN - 6); cy = 3 + r() * (WN - 6); } while (hyp(cx - c, cy - c) < 6.5 && ++t < 30);
    const rad = 1.6 + r() * 1.9;
    for (let i = 0; i < WN; i++) for (let j = 0; j < WN; j++) {
      const d = hyp(i - cx, j - cy) + (r() - 0.5) * 0.9;
      if (d < rad) terr[wk(i, j)] = 1; else if (d < rad + 1 && !terr[wk(i, j)]) terr[wk(i, j)] = 2;
    }
  }
  const nodes = [], corners = [[3, 3], [WN - 5, 3], [3, WN - 5], [WN - 5, WN - 5]], fc = corners[(r() * 4) | 0];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) terr[wk(fc[0] + i, fc[1] + j)] = 0;
  nodes.push({ kind: 'node', id: 'f', type: 'forteresse', x: fc[0], y: fc[1], size: 2, base: 6 });
  for (let t = 0; t < 600 && nodes.length < 12; t++) {
    const i = 1 + ((r() * (WN - 2)) | 0), j = 1 + ((r() * (WN - 2)) | 0), d = hyp(i - c, j - c);
    if (terr[wk(i, j)] || d < 3.4 || nodes.some((n) => hyp(n.x + (n.size - 1) / 2 - i, n.y + (n.size - 1) / 2 - j) < 3.3)) continue;
    nodes.push({ kind: 'node', id: 'c' + nodes.length, type: 'camp', x: i, y: j, size: 1, base: Math.max(1, Math.min(6, Math.round(d / 2.4))) });
  }
  const slots = [];
  for (let t = 0; t < 900 && slots.length < 9; t++) { // emplacements réservés aux royaumes d'autres joueurs
    const i = 2 + ((r() * (WN - 5)) | 0), j = 2 + ((r() * (WN - 5)) | 0), d = hyp(i + 0.5 - c, j + 0.5 - c);
    if (d < 4.2 || d > 11 || terr[wk(i, j)] || terr[wk(i + 1, j)] || terr[wk(i, j + 1)] || terr[wk(i + 1, j + 1)]) continue;
    if (nodes.some((n) => hyp(n.x + (n.size - 1) / 2 - i - 0.5, n.y + (n.size - 1) / 2 - j - 0.5) < 3.4) || slots.some((q) => hyp(q[0] - i, q[1] - j) < 3.4)) continue;
    slots.push([i, j]);
  }
  const busy = (i, j) => hyp(i - c, j - c) < 2.2 || slots.some((q) => hyp(q[0] + 0.5 - i, q[1] + 0.5 - j) < 2.2) || nodes.some((n) => hyp(n.x + (n.size - 1) / 2 - i, n.y + (n.size - 1) / 2 - j) < n.size + 0.6);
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
  W = { terr, nodes, props: wprops, ground: g, slots, rivals: [], remote: [] };
  setRivals();
}
const nodeState = (n) => S.w.nodes[n.id] || {};
const nodeLvl = (n) => Math.min(9, n.base + (nodeState(n).k || 0));
const nodeAlive = (n) => !(nodeState(n).until > Date.now());
const nodeName = (n) => (n.kind === 'rival' ? (n.bot ? 'Royaume d\'entraînement niv. ' + n.lvl : 'Royaume de ' + n.name) : n.type === 'camp' ? 'Camp de brigands' : 'Forteresse noire');
const nodeOf = (m) => m.rival || W.nodes.find((x) => x.id === m.node);
const nodeC = (n) => ({ x: n.x + (n.size - 1) / 2, y: n.y + (n.size - 1) / 2 });
function garrison(n) {
  const L = nodeLvl(n), fort = n.type === 'forteresse';
  return { brigand: fort ? 6 + 2 * L : 2 + 2 * L, brute: fort ? L - 2 : Math.floor(L / 2), wall: fort ? 200 + 40 * L : 0 };
}
function lootOf(n) {
  const L = nodeLvl(n), k = n.type === 'forteresse' ? 4 : 1;
  return { food: 40 * L * k, wood: 40 * L * k, stone: 25 * L * k, gold: 30 * L * k + (k > 1 ? 200 : 0) };
}
const travelTime = (n) => Math.round(hyp(nodeC(n).x - HOME[0] - 0.5, nodeC(n).y - HOME[1] - 0.5) * 2.2);

function battle(army, n, hero) { // résolution par tours : renvoie survivants, pertes, victoire
  const g = garrison(n), our = {}, foe = { brigand: g.brigand * EXP.brigand.hp, brute: g.brute * EXP.brute.hp };
  for (const u of UNITS) our[u] = (army[u] || 0) * EXP[u].hp;
  let wall = g.wall;
  const alive = (pool, id) => Math.ceil(Math.max(0, pool[id]) / EXP[id].hp);
  const strike = (pool, order, dmg) => { for (const id of order) { const d = Math.min(pool[id], dmg); pool[id] -= d; dmg -= d; if (dmg <= 0) break; } };
  for (let round = 1; round <= 120; round++) {
    const L = alive(our, 'lancier'), A = alive(our, 'archer'), C = alive(our, 'catapulte');
    if (L + A + C === 0) break;
    let dmg = (L * EXP.lancier.atk + A * EXP.archer.atk * (round === 1 ? 2 : 1) + C * EXP.catapulte.atk) * (0.9 + rnd() * 0.2) * (hero ? 1 + heroBonus() : 1);
    if (wall > 0) { wall -= C * EXP.catapulte.siege + (L + A) * 1.5; dmg *= 0.5; }
    strike(foe, ['brigand', 'brute'], dmg);
    const fb = alive(foe, 'brigand'), ft = alive(foe, 'brute');
    if (fb + ft === 0) break;
    strike(our, ['lancier', 'archer', 'catapulte'], (fb * EXP.brigand.atk + ft * EXP.brute.atk) * (0.9 + rnd() * 0.2) * (wall > 0 ? 1.1 : 1) * (hero ? 0.9 : 1));
  }
  const left = {}, lost = {};
  for (const u of UNITS) { left[u] = alive(our, u); lost[u] = (army[u] || 0) - left[u]; }
  const win = alive(foe, 'brigand') + alive(foe, 'brute') === 0;
  return { win, left, lost, killed: { brigand: g.brigand - alive(foe, 'brigand'), brute: g.brute - alive(foe, 'brute') } };
}
function sendMarch(n) {
  const army = {};
  for (const u of UNITS) {
    army[u] = Math.min(pick[u] || 0, armyCount(u));
    const c = { x: PC[0], y: PC[1] };
    units.filter((x) => x.type === u).sort((a, b) => dist(a, c) - dist(b, c)).slice(0, army[u]).forEach((x) => kill(x, true));
  }
  if (!sumUnits(army)) return toast('Aucune troupe sélectionnée');
  const hero = !!pick.hero && heroReady();
  if (hero) { S.hero.away = true; syncHero(); }
  S.w.marches.push({ id: S.nid++, node: n.id, units: army, hero, t: 0, total: travelTime(n), phase: 'go', loot: null,
    rival: n.kind === 'rival' ? { kind: 'rival', id: n.id, name: n.name, bot: !!n.bot, lvl: n.lvl, age: n.age, x: n.x, y: n.y, size: 2 } : null });
  if (lien && n.kind !== 'rival') { const m = S.w.marches[S.w.marches.length - 1]; m.srv = 1; lien.cmd({ k: 'expedition', noeud: n.id, armee: army, heros: hero }, null, { marche: m.id }); } // le serveur calcule la bataille
  toast('Armée en marche vers ' + nodeName(n).toLowerCase()); select(null); save();
}
const listUnits = (u, names) => Object.keys(u).filter((k) => u[k] > 0).map((k) => u[k] + ' ' + (names[k] || k)).join(', ') || 'aucune';
function tickMarches(dt, quiet) {
  for (const m of S.w.marches.slice()) {
    if (m.phase === 'ready' || m.phase === 'judge') continue; // l'armée attend l'ordre d'assaut, ou le résultat officiel
    if (m.srv) { marchSrv(m, quiet); continue; }
    m.t += dt; if (m.t < m.total) continue;
    const n = W.nodes.find((x) => x.id === m.node);
    if (m.phase === 'go' && m.rival) {
      m.phase = 'ready'; m.t = m.total;
      if (!quiet) { toast('Votre armée est devant ' + nodeName(m.rival).toLowerCase() + ' : lancez l\'assaut'); sfx('done'); }
      refresh(); continue;
    }
    if (m.phase === 'go') {
      if (!n || !nodeAlive(n)) { m.phase = 'back'; m.t = 0; continue; }
      const L = nodeLvl(n), res = battle(m.units, n, m.hero), loot = res.win ? lootOf(n) : null;
      res.hero = m.hero ? { lvl: S.hero.lvl, bonus: Math.round(heroBonus() * 100) } : null;
      if (res.win) {
        S.w.nodes[n.id] = { k: (nodeState(n).k || 0) + 1, until: Date.now() + (n.type === 'forteresse' ? 900 : 300) * 1000 };
        S.w.wins++; if (n.type === 'forteresse') S.w.fort++;
        if (m.hero) { S.hero.xp += L; while (S.hero.lvl < 10 && S.hero.xp >= 4 * S.hero.lvl) { S.hero.xp -= 4 * S.hero.lvl; S.hero.lvl++; res.hero.up = S.hero.lvl; } }
      }
      m.units = res.left; m.loot = loot; m.phase = 'back'; m.t = 0;
      if (!sumUnits(res.left) && !m.hero) S.w.marches.splice(S.w.marches.indexOf(m), 1);
      if (quiet) toast(res.win ? 'Victoire en expédition' : 'Défaite en expédition'); else report(n, L, res, loot);
      refresh();
    } else {
      const ring = ringOf(S.b[0]);
      for (const u of UNITS) for (let i = 0; i < (m.units[u] || 0); i++) { const p = pickOne(ring) || nearFree(PC[0], PC[1] + 2); spawn(u, p[0], p[1]); }
      if (m.loot) for (const k in m.loot) S.res[k] += m.loot[k];
      if (m.hero) { S.hero.away = false; if (!sumUnits(m.units)) S.hero.down = Date.now() + 60000; }
      S.w.marches.splice(S.w.marches.indexOf(m), 1);
      toast(m.loot ? 'Armée de retour avec le butin' : 'Armée de retour au royaume');
      refresh();
    }
  }
}
function heroGain(L, res) { S.hero.xp += L; while (S.hero.lvl < 10 && S.hero.xp >= 4 * S.hero.lvl) { S.hero.xp -= 4 * S.hero.lvl; S.hero.lvl++; if (res && res.hero) res.hero.up = S.hero.lvl; } }
function marchHome(m, note) { // l'armée d'une expédition retrouve le royaume
  const ring = ringOf(S.b[0]);
  for (const u of UNITS) for (let i = 0; i < (m.units[u] || 0); i++) { const p = pickOne(ring) || nearFree(PC[0], PC[1] + 2); spawn(u, p[0], p[1]); }
  if (m.loot) for (const k in m.loot) S.res[k] += m.loot[k];
  if (m.hero) { S.hero.away = false; if (!sumUnits(m.units) && !note) S.hero.down = Date.now() + 60000; }
  const i = S.w.marches.indexOf(m); if (i >= 0) S.w.marches.splice(i, 1);
  toast(note || (m.loot ? 'Armée de retour avec le butin' : 'Armée de retour au royaume'));
  syncHero(); refresh();
}
function marchSrv(m, quiet) { // mode connecté : la bataille est celle du serveur, et c'est son horloge qui règle le trajet
  const o = m.off, now = lien ? lien.maintenant() : Date.now(), part = (a, b) => Math.max(0, Math.min(1, (now - a) / Math.max(1, b - a)));
  if (!o) { m.t = Math.min(m.total * 0.05, m.t + 0.02); return; } // ordre pas encore validé : l'armée attend aux portes
  if (m.phase === 'go') {
    m.t = m.total * part(o.depart, o.arrivee); if (now < o.arrivee) return;
    const n = W.nodes.find((x) => x.id === m.node), res = { win: o.victoire, left: { ...o.restants }, lost: o.pertes || {}, killed: o.tues || {}, hero: m.hero ? { lvl: S.hero.lvl, bonus: Math.round(heroBonus() * 100) } : null };
    if (res.win && n) { S.w.nodes[n.id] = { k: (nodeState(n).k || 0) + 1, until: Date.now() + (n.type === 'forteresse' ? 900 : 300) * 1000 }; S.w.wins++; if (n.type === 'forteresse') S.w.fort++; if (m.hero) heroGain(o.niveau || 1, res); }
    m.units = res.left; m.loot = res.win ? o.butin : null; m.phase = 'back'; m.t = 0;
    if (!sumUnits(res.left) && !m.hero) S.w.marches.splice(S.w.marches.indexOf(m), 1);
    if (quiet || !n) toast(res.win ? 'Victoire en expédition' : 'Défaite en expédition'); else report(n, o.niveau || 1, res, m.loot);
    refresh();
  } else {
    m.t = m.total * part(o.arrivee, o.retour); if (now < o.retour) return;
    marchHome(m); if (lien) lien.sync();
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
  if (s === scene || siege) return;
  if (s === 'world') loadRivals();
  camSaved[scene] = { ...cam };
  scene = s; stopPlacing(); select(null); selU = []; setBox(false);
  if (camSaved[s]) Object.assign(cam, camSaved[s]); else centerCam();
  document.body.classList.toggle('world', s === 'world');
  $('#worldBtn span').textContent = s === 'world' ? 'Royaume' : 'Monde';
  clampCam(); hud();
}
$('#worldBtn').addEventListener('click', () => setScene(scene === 'home' ? 'world' : 'home'));

// ------------------------------------------------------------------ autres joueurs : royaumes rivaux et assauts en différé
const LOOT_CAP = [0, 300, 600, 1000, 1500];
function botSnap(lvl) { // royaume d'entraînement tenu par l'ordinateur
  const b = [['donjon', 10, 10], ['maison', 13, 10], ['maison', 13, 11], ['ferme', 8, 13], ['scierie', 7, 9]];
  if (lvl >= 2) b.push(['caserne', 11, 14], ['tour', 13, 13], ['maison', 9, 13]);
  if (lvl >= 3) { b.push(['tour', 8, 8], ['caserne', 8, 10]); for (let k = 6; k <= 15; k++) b.push([lvl >= 4 ? 'mur' : 'palissade', k, 15], [lvl >= 4 ? 'mur' : 'palissade', 15, k - 1]); }
  const res = {}; for (const k of RES) res[k] = 1600 * lvl;
  return { soft: [1, 0.5, 0.75, 1, 1][lvl], seed: 9000 + lvl, gone: [], b, army: { lancier: [0, 2, 4, 6, 9][lvl], archer: [0, 0, 1, 3, 6][lvl], catapulte: 0 }, res, tech: lvl >= 3 ? ['cuir', 'lames'] : [], age: Math.min(4, lvl) };
}
const lootable = (snap) => { const o = {}; for (const k of RES) o[k] = Math.min(Math.floor(snap.res[k] * 0.25), LOOT_CAP[snap.age]); return o; };
function setRivals() { // entraînements d'abord, puis les joueurs proposés par le serveur
  const list = [], lv = [1, 2, 3].map((k) => Math.min(4, k + Math.max(0, age() - 2)));
  lv.forEach((lvl, i) => { const q = W.slots[i]; if (q) list.push({ kind: 'rival', id: 'bot' + (i + 1), bot: true, lvl, age: Math.min(4, lvl), name: 'Entraînement', x: q[0], y: q[1], size: 2 }); });
  W.remote.forEach((c, i) => { const q = W.slots[3 + i]; if (q) list.push({ kind: 'rival', id: c.id, name: c.name, age: c.age, power: c.power, x: q[0], y: q[1], size: 2 }); });
  W.rivals = list;
}
async function api(route, body) {
  const r = await fetch('api/' + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
  const d = await r.json().catch(() => ({ error: 'Service en ligne injoignable' }));
  if (!r.ok || d.error) { const e = new Error(d.error || 'Service en ligne injoignable'); e.status = r.status; throw e; }
  return d;
}
try { net = JSON.parse(localStorage.getItem('warlike-roe-net')); } catch (e) { net = null; }
const power = () => S.b.filter(done).length * 10 + units.reduce((n, u) => n + (U[u.type].army ? 12 : 3), 0) + age() * 50;
function snapNet() { // photo du royaume publiée pour les autres joueurs
  const res = {}; for (const k of RES) res[k] = Math.floor(S.res[k]);
  return { seed: S.seed, gone: S.gone.slice(-300), b: S.b.filter(done).map((b) => [b.type, b.x, b.y]), army: { lancier: armyCount('lancier'), archer: armyCount('archer'), catapulte: armyCount('catapulte') }, res, tech: Object.keys(S.tech), age: age(), hero: S.hero.lvl };
}
let netT = 0, lastSnap = '', lastSiege = null;
async function netSync(force) {
  if (!net || siege || TEST || slot !== 'online') return; // seul le royaume en ligne est publié
  const snap = snapNet(), js = JSON.stringify(snap);
  try {
    const d = await api('sync', { id: net.id, token: net.token, name: net.name, power: power(), faction: S.faction, snap, changed: js !== lastSnap, force: !!force });
    lastSnap = js; net.trophies = d.trophies; net.shield = d.shield; netNote = 'Synchronisé à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (d.inbox && d.inbox.length && !siege) applyInbox(d.inbox);
  } catch (e) { netNote = e.message; if (/inconnu/.test(e.message)) { net = null; try { localStorage.removeItem('warlike-roe-net'); } catch (err) { /* ignore */ } } }
  netBox();
}
function applyInbox(list) { // attaques subies pendant l'absence
  const tot = {};
  for (const a of list) for (const k of RES) { const l = Math.min(Math.floor(S.res[k]), (a.loot && a.loot[k]) || 0); S.res[k] -= l; tot[k] = (tot[k] || 0) + l; }
  $('#report h2').textContent = 'Votre royaume a été attaqué'; $('#report h2').className = 'lose';
  $('#reportBody').innerHTML = '<dl>' + list.map((a) => '<dt>' + esc(a.from) + '</dt><dd>' + (a.stars > 0 ? a.stars + ' étoile' + (a.stars > 1 ? 's' : '') + ' sur 3' : 'assaut repoussé') + '</dd>').join('') +
    '<dt>Pillé</dt><dd>' + (RES.some((k) => tot[k] > 0) ? costHTML(tot).replace('Coût', 'Pillé') : 'rien') + '</dd></dl><p class="muted">Un bouclier protège votre royaume pendant une heure après une attaque réussie.</p>';
  const d = $('#report'); if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  sfx('raid'); save();
}
async function loadRivals() {
  if (lien) { W.remote = lien.cibles(); setRivals(); return; } // mode connecté : les rivaux sont les autres royaumes du serveur autoritaire
  if (!net || TEST || slot !== 'online') { if (W && W.remote.length) { W.remote = []; setRivals(); } return; }
  try { const d = await api('targets', { id: net.id, token: net.token }); W.remote = d.targets || []; setRivals(); } catch (e) { netNote = e.message; }
}
function netBox() {
  const el = $('#netBox'); if (!el) return;
  const note = netNote ? '<p class="muted">' + esc(netNote) + '</p>' : '';
  el.innerHTML = !net
    ? '<p class="muted">Rejoindre crée un second royaume, neuf, réservé au jeu en ligne : les autres joueurs peuvent l\'attaquer en votre absence. Votre royaume hors ligne reste à part, il n\'est jamais publié ni attaqué.</p><div class="row"><input id="netName" maxlength="20" placeholder="Nom du royaume" aria-label="Nom du royaume"><button class="btn primary" data-net="join">Rejoindre</button></div>' + note
    : '<p>' + (slot === 'online' ? 'Vous jouez votre royaume en ligne' : 'Vous jouez votre royaume hors ligne. Royaume en ligne') + ' : <b>' + esc(net.name) + '</b> · ' + (net.trophies || 0) + ' trophées' + (net.shield > Date.now() ? ' · bouclier actif' : '') + '</p>' + note +
      '<div class="row"><button class="btn primary" data-net="' + (slot === 'online' ? 'local">Jouer hors ligne' : 'online">Jouer en ligne') + '</button><button class="btn ghost danger" data-net="leave">Quitter le jeu en ligne</button></div>';
  $('#importBtn').disabled = slot === 'online'; // le royaume en ligne ne s'importe pas
}
function afterSwitch() { // l'écran repart du royaume qui vient d'être chargé
  camSaved.home = camSaved.world = null; scene = 'world'; setScene('home'); centerCam(); showQuest(); hudHtml = ''; hud(); refresh(); netBox();
}
$('#netBox').addEventListener('click', async (e) => {
  const el = e.target.closest('[data-net]'); if (!el) return;
  if (siege) return toast('Impossible pendant un assaut');
  el.disabled = true;
  try {
    if (el.dataset.net === 'join') {
      const name = $('#netName').value.trim();
      if (name.length < 3) throw new Error('Nom trop court (3 caractères au moins)');
      const d = await api('register', { name });
      net = { id: d.id, token: d.token, name: d.name }; netNote = '';
      try { localStorage.setItem('warlike-roe-net', JSON.stringify(net)); } catch (err) { /* stockage indisponible */ }
      try { if (store) { store.set(SAVE_KEY + '-online', ''); store.set(BAK_KEY + '-online', ''); } } catch (err) { /* ignore */ } // le royaume en ligne naît neuf
      switchSlot('online'); afterSwitch();
      await netSync(true); loadRivals();
      toast('Royaume en ligne créé : il part de zéro');
    } else if (el.dataset.net === 'leave') {
      await api('leave', { id: net.id, token: net.token });
      net = null; netNote = 'Vous avez quitté le jeu en ligne.';
      try { localStorage.removeItem('warlike-roe-net'); } catch (err) { /* ignore */ }
      if (slot === 'online') { switchSlot('local'); afterSwitch(); }
      W.remote = []; setRivals();
    } else {
      switchSlot(el.dataset.net); afterSwitch(); lastSnap = '';
      if (slot === 'online') { await netSync(true); loadRivals(); } else { W.remote = []; setRivals(); }
    }
  } catch (err) { netNote = err.message; }
  netBox();
});
async function launchSiege(m) {
  if (siege) return;
  if (lien) { // mode connecté : le serveur ouvre la session, y compris contre un royaume d'entraînement
    if (m.busy) return; m.busy = true;
    const d = await lien.ouvrir(m); delete m.busy;
    if (siege || !S.w.marches.includes(m)) return;
    if (d && d.sid) { if (m.hero && !d.hero) { m.hero = false; S.hero.away = false; syncHero(); } return beginSiege(m, d.snap, d.loot, d.seed, d.sid, d); }
    if (!d || !d.status) return toast('Serveur injoignable : l\'armée attend, réessayez');
    toast((d.error || 'Assaut refusé') + ' · l\'armée rentre'); m.phase = 'back'; m.t = 0; return refresh();
  }
  if (m.rival.bot) return beginSiege(m, botSnap(m.rival.lvl), lootable(botSnap(m.rival.lvl)));
  if (!net || slot !== 'online') { toast('Rejoignez le jeu en ligne pour attaquer un joueur · l\'armée rentre'); m.phase = 'back'; m.t = 0; return refresh(); }
  try { // le serveur ouvre la session : il fige la cible, valide l'armée et fournit la graine du hasard
    const d = await api('assault/start', { id: net.id, token: net.token, target: m.rival.id, army: m.units, hero: !!m.hero, snap: snapNet() });
    beginSiege(m, d.snap, d.loot, d.seed, d.sid, d);
  } catch (e) { toast(e.message + ' · l\'armée rentre'); m.phase = 'back'; m.t = 0; refresh(); }
}
function beginSiege(m, snap, loot, seed, sid, ov) { // met le royaume de côté et charge celui de la cible
  const stash = { uid, S, units, carts, foes, shots, pings, props, occ, explored, visible, ground, raidOn, raidLoot, trader, clock, W, scene, cam: { ...cam } };
  const T = newState();
  const tech = {}; if (ov) for (const k of ov.tech) tech[k] = 1; // contre un joueur : recherches, âge et niveau du héros tels que le serveur les a retenus
  Object.assign(T, { seed: snap.seed, gone: snap.gone || [], faction: S.faction, quest: QUESTS.length, tech: ov ? tech : { ...S.tech }, hero: { ...S.hero, lvl: ov ? ov.heroLvl : S.hero.lvl, away: false, down: 0 }, units: [],
    foe: { lvl: 1, b: [], deadUntil: 0, growT: 1e9, guardT: 1e9, kills: 0 } });
  T.raid.t = 1e9; T.trade.t = 1e9;
  T.b = [{ id: 1, type: 'bivouac', x: EC[0], y: EC[1], lvl: ov ? ov.age : age(), hp: 99999, left: 0, total: 0, q: [] }];
  siege = { stash, mid: m.id, rival: m.rival, left: SIEGE_TICKS * STEP, loot, donjon: false, total: 1, sent: { ...m.units }, tick: 0, acc: 0, log: [], sid: sid || null, seed: seed || 1 };
  rng0 = rng(siege.seed); uid = 1; fogT = 0; // rien ne doit dépendre de ce qui précédait l'assaut
  scene = 'home'; document.body.classList.remove('world'); document.body.classList.add('siege');
  init(T);
  const solid = ((snap.tech || []).includes('maconnerie') ? 1.2 : 1) * (snap.soft || 1); // les royaumes d'entraînement faibles ont des murs moins solides
  for (const [type, x, y] of snap.b) if (B[type] && free(type, x, y)) { const b = addFoeB(type, x, y); b.hp = b.max = Math.round(B[type].hp * solid); }
  siege.total = Math.max(1, S.foe.b.length);
  const posts = freeAround(PC[0], PC[1], 2, 1, 4);
  for (const t of ['lancier', 'archer']) for (let i = 0; i < Math.min(20, snap.army[t] || 0); i++) { const p = pickOne(posts) || nearFree(PC[0] + 2, PC[1] + 2); addFoe(t, p[0], p[1], 'guard'); }
  const mine = []; for (const u of UNITS) for (let i = 0; i < (m.units[u] || 0); i++) mine.push(u);
  if (m.hero) mine.push('chevalier');
  spread(EC[0] - 1, EC[1] - 1, mine.length).forEach((c, i) => spawn(mine[i], c[0], c[1]));
  explored.fill(1); repath(); see();
  [cam.x, cam.y] = tw(EC[0] - 2, EC[1] - 2); cam.z = Math.max(0.4, Math.min(0.75, Math.min(vw, vh) / 700)); clampCam();
  hudHtml = ''; hud(); refresh();
  toast('Assaut lancé : abattez le donjon avant la fin du temps'); sfx('raid');
}
function endSiege() { // retour au royaume ; le bilan est local contre l'ordinateur, rendu par le serveur contre un joueur
  const sg = siege, frac = 1 - S.foe.b.length / sg.total, stars = sg.donjon ? (frac >= 0.6 ? 3 : 2) : frac >= 0.4 ? 1 : 0;
  const left = {}, loot = {};
  for (const u of UNITS) left[u] = armyCount(u);
  for (const k of RES) loot[k] = Math.floor((sg.loot[k] || 0) * stars / 3);
  const heroAlive = units.some((u) => u.type === 'chevalier');
  lastSiege = { stars, loot, left, frac, hero: heroAlive, ticks: sg.tick };
  siege = null; rng0 = null;
  ({ uid, S, units, carts, foes, shots, pings, props, occ, explored, visible, ground, raidOn, raidLoot, trader, clock, W, scene } = sg.stash);
  Object.assign(cam, sg.stash.cam); sel = null; selU = []; placing = null;
  document.body.classList.remove('siege'); document.body.classList.toggle('world', scene === 'world');
  const m = S.w.marches.find((x) => x.id === sg.mid);
  if (m && sg.sid) { // contre un joueur : l'armée attend le résultat officiel
    m.phase = 'judge'; m.sid = sg.sid; m.log = sg.log; m.sent = sg.sent; m.tries = 0;
    see(); hudHtml = ''; hud(); refresh(); save();
    toast('Assaut terminé : le service vérifie le résultat…');
    judge(m);
  } else {
    if (m) settle(m, sg.rival, sg.sent, lastSiege, false);
    else { see(); hudHtml = ''; hud(); refresh(); }
  }
  return lastSiege;
}
function settle(m, rival, sent, res, official) { // applique un résultat à l'armée et l'affiche
  const lost = {}; for (const u of UNITS) lost[u] = Math.max(0, (sent[u] || 0) - (res.left[u] || 0));
  m.units = { ...res.left }; m.loot = res.stars > 0 ? res.loot : null; m.phase = 'back'; m.t = 0;
  delete m.sid; delete m.log; delete m.sent; delete m.tries;
  if (m.hero && !res.hero) { m.hero = false; S.hero.away = false; S.hero.down = Date.now() + 60000; }
  if (!sumUnits(m.units) && !m.hero) S.w.marches.splice(S.w.marches.indexOf(m), 1);
  S.stat.pvp = (S.stat.pvp || 0) + (res.stars > 0 ? 1 : 0);
  see(); hudHtml = ''; hud(); refresh(); save();
  if (HEADLESS) return;
  const UN = { lancier: 'lancier(s)', archer: 'archer(s)', catapulte: 'catapulte(s)' }, stars = res.stars;
  $('#report h2').textContent = stars > 0 ? 'Assaut réussi · ' + stars + ' étoile' + (stars > 1 ? 's' : '') + ' sur 3' : 'Assaut repoussé';
  $('#report h2').className = stars > 0 ? 'win' : 'lose';
  $('#reportBody').innerHTML = '<p>' + esc(nodeName(rival)) + (official ? ' · résultat vérifié par le service' : '') + '</p><dl><dt>Détruit</dt><dd>' + Math.round(res.frac * 100) + ' %' + (stars >= 2 ? ', donjon abattu' : '') + '</dd><dt>Pertes</dt><dd>' + listUnits(lost, UN) + '</dd><dt>Survivants</dt><dd>' + listUnits(res.left, UN) + '</dd>' +
    (stars > 0 ? '<dt>Butin</dt><dd>' + costHTML(res.loot).replace('Coût', 'Butin') + '</dd>' : '') + '</dl><p class="muted">' + (sumUnits(res.left) ? 'L\'armée rentre au royaume' + (stars > 0 ? ' avec le butin.' : '.') : 'Aucun survivant.') + '</p>';
  const d = $('#report'); if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  sfx(stars > 0 ? 'win' : 'destroy');
}
async function judge(m) { // demande le résultat officiel ; sans lui, ni butin ni effet sur le royaume attaqué
  if (m.busy || (!lien && (!net || slot !== 'online'))) return;
  m.busy = true;
  try {
    const r = lien ? await lien.conclure(m) : await api('assault/finish', { id: net.id, token: net.token, sid: m.sid, log: m.log });
    delete m.busy; if (!lien) { net.trophies = r.trophies; netBox(); }
    if (S.w.marches.includes(m)) settle(m, m.rival, m.sent || m.units, r, true);
  } catch (e) {
    delete m.busy; m.tries = (m.tries || 0) + 1;
    if (!S.w.marches.includes(m)) return;
    if ((e.status >= 400 && e.status < 500 && e.status !== 429) || m.tries >= 6) { // refus définitif : l'armée rentre sans rien
      toast('Assaut non validé : ' + e.message + ' · l\'armée rentre sans butin');
      m.units = { ...(m.sent || m.units) }; m.loot = null; m.phase = 'back'; m.t = 0; delete m.sid; delete m.log; delete m.sent; delete m.tries;
      refresh(); save();
    }
  }
}

// ------------------------------------------------------------------ rendu
function diamond(wx, wy, n) { ctx.beginPath(); ctx.moveTo(wx - HW * n, wy); ctx.lineTo(wx, wy - HH * n); ctx.lineTo(wx + HW * n, wy); ctx.lineTo(wx, wy + HH * n); ctx.closePath(); }
const tw = (x, y) => [(x - y) * HW, (x + y) * HH];
const bCenter = (b) => { const c = bc(b); return [(c.x - c.y) * HW, (c.x + c.y) * HH, B[b.type].size]; };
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
  ctx.fillStyle = '#0c1412'; ctx.fillRect(0, 0, cv.width, cv.height);
  const z = cam.z * dpr;
  ctx.setTransform(z, 0, 0, z, cv.width / 2 - cam.x * z, cv.height / 2 - cam.y * z);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(g, -n * HW, -HH, n * HW * 2, n * HH * 2 + 40);
  const pad = 200, x0 = cam.x - vw / 2 / cam.z - pad, x1 = cam.x + vw / 2 / cam.z + pad, y0 = cam.y - vh / 2 / cam.z - pad, y1 = cam.y + vh / 2 / cam.z + pad + 150;
  return (wx, wy) => wx > x0 && wx < x1 && wy > y0 && wy < y1;
}
function draw() {
  if (scene === 'world') return drawWorld();
  const vis = begin(N, ground);

  if (sel && sel.kind !== 'node' && sel.kind !== 'rival') {
    const [wx, wy, n] = sel.kind === 'prop' || sel.kind === 'trader' ? [(sel.x - sel.y) * HW, (sel.x + sel.y) * HH, 1] : bCenter(sel);
    diamond(wx, wy, n); ctx.fillStyle = sel.kind === 'fb' ? 'rgba(255,110,90,.3)' : 'rgba(232,185,58,.28)'; ctx.fill(); ctx.strokeStyle = sel.kind === 'fb' ? '#ff8a73' : '#e8b93a'; ctx.lineWidth = 3; ctx.stroke();
  }
  if (placing) for (const [gx, gy, good] of ghostTiles()) {
    const n = B[placing.type].size, cx = gx + (n - 1) / 2, cy = gy + (n - 1) / 2;
    diamond((cx - cy) * HW, (cx + cy) * HH, n);
    ctx.fillStyle = good ? 'rgba(127,210,106,.45)' : 'rgba(255,110,90,.5)'; ctx.fill();
    ctx.strokeStyle = good ? '#d8ffd0' : '#ffd0c8'; ctx.lineWidth = 3; ctx.stroke();
  }
  for (const p of pings) { // repère d'ordre
    const [wx, wy] = tw(p.x, p.y), k = p.t / 0.6;
    ctx.beginPath(); ctx.ellipse(wx, wy, 34 * (1 - k * 0.6), 17 * (1 - k * 0.6), 0, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = p.col; ctx.globalAlpha = 1 - k; ctx.stroke(); ctx.globalAlpha = 1;
  }

  const list = [];
  for (const p of props) { if (!explored[key(p.x, p.y)]) continue; const [wx, wy] = tw(p.x, p.y); if (vis(wx, wy)) list.push([p.x + p.y, 0, p, wx, wy]); }
  for (const b of S.b) { const [wx, wy, n] = bCenter(b); list.push([b.x + b.y + (n - 1), 1, b, wx, wy]); }
  for (const b of S.foe.b) { if (!explored[key(b.x, b.y)]) continue; const [wx, wy, n] = bCenter(b); list.push([b.x + b.y + (n - 1), 6, b, wx, wy]); }
  for (const a of units) { const [wx, wy] = tw(a.x + a.ox, a.y + a.oy); if (vis(wx, wy)) list.push([a.x + a.y, 2, a, wx, wy]); }
  for (const a of carts) { const [wx, wy] = tw(a.x, a.y); if (vis(wx, wy)) list.push([a.x + a.y, 7, a, wx, wy]); }
  for (const f of foes) { if (!seen(f)) continue; const [wx, wy] = tw(f.x, f.y); list.push([f.x + f.y, 4, f, wx, wy]); }
  if (trader) { const [wx, wy] = tw(trader.x, trader.y); list.push([trader.x + trader.y, 5, trader, wx, wy]); }
  if (placing) for (const [gx, gy, good] of ghostTiles()) { if (!good) continue; const n = B[placing.type].size, cx = gx + (n - 1) / 2, cy = gy + (n - 1) / 2; list.push([gx + gy + n - 1 + 0.01, 3, placing, (cx - cy) * HW, (cx + cy) * HH]); }
  if (EV && EV.decor.monument && !siege) { const x = PC[0] - 1, y = PC[1] + 2; if (inMap(x, y) && !occ.get(key(x, y)) && explored[key(x, y)]) { const [wx, wy] = tw(x, y); list.push([x + y, 8, null, wx, wy]); } } // monument de l'événement devant le donjon, tant que la case est libre
  list.sort((a, b) => a[0] - b[0]);

  for (const [, kind, o, wx, wy] of list) {
    if (kind === 8) { for (const [id, dx, dy, k] of EV.decor.monument) blit(id, wx + dx, wy + dy, k); continue; }
    if (kind === 0) blit((EV && EV.decor.arbres && EV.decor.arbres[o.type]) || o.type, wx, wy);
    else if (kind === 5) { blit('marchand', wx, wy - (o.state !== 'stay' ? Math.abs(Math.sin(o.ph || 0)) * 3 : 0), 1.15, o.flip); if (o.state === 'stay') badge(wx, wy - 92, 'Marchand'); }
    else if (kind === 7) blit(o.dir >= 2 ? o.type + '_dos' : o.type, wx, wy, 1, o.dir % 2 === 1);
    else if (kind === 2 || kind === 4) {
      const k = o.type === 'brute' ? 1.25 : 1, mine = kind === 2, max = mine ? hpOf(o.type) : U[o.type].hp, picked = mine && selU.includes(o);
      if (picked) { ctx.beginPath(); ctx.ellipse(wx, wy, 22, 11, 0, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = '#f3ead2'; ctx.stroke(); }
      if (o.type === 'catapulte') blit('catapulte', wx, wy, 1, o.flip);
      else blit(kind === 4 && siege ? 'e_' + o.type : o.type, wx, wy - (clock - (o.mv || -9) < 0.2 || (mine && o.at && o.ord.k !== 'idle') ? Math.abs(Math.sin(o.ph || 0)) * 3 : 0), k, o.flip);
      if (o.hp < max || picked) bar(wx, wy - 76 * k, 30, o.hp / max, mine ? '#7fd26a' : '#ff6e5a', 4);
      if (o.carry && o.carry.n) blit(CARRY[o.carry.res], wx + (o.flip ? -12 : 12), wy - 4, 0.3);
    }
    else if (kind === 3) { ctx.globalAlpha = 0.75; blit(o.type, wx, wy); ctx.globalAlpha = 1; }
    else {
      const d = B[o.type], building = kind === 1 && o.left > 0 && !o.up, max = kind === 6 ? o.max : bmax(o);
      blit(building ? 'chantier' : o.type === 'bivouac' ? 'feu' : kind === 6 && siege ? 'e_' + o.type : o.type, wx, wy, building ? d.size : 1);
      if (o.type === 'bivouac') blit('banniere', wx + 26, wy + 6, 0.8);
      if (kind === 1 && o.r && !o.left) bar(wx, wy - d.hit - 18, 56, 1 - o.r.left / o.r.total, '#c9a2ff', 6);
      if (kind === 1 && o.left > 0) bar(wx, wy - (building ? 70 * d.size : d.hit) - 6, 70 * d.size, 1 - o.left / (o.total || 1), '#e8b93a');
      else if (o.hp < max - 1) bar(wx, wy - d.hit - 6, 60 * d.size, o.hp / max, kind === 6 ? '#ff6e5a' : '#7fd26a', 6);
      if (kind === 1 && o.q.length && !o.left) bar(wx, wy - d.hit - 18, 56, 1 - o.q[0].left / U[o.q[0].u].time, '#8fc7ff', 6);
      if (kind === 1 && stored(o) >= 15) badge(wx + HW * d.size * 0.55, wy - d.hit * 0.55, String(Math.floor(stored(o))), '#f3ead2', '#14201c', 0.85);
    }
  }
  ctx.lineCap = 'round';
  for (const s of shots) { // flèches et projectiles
    const p = s.t / 0.22, q = Math.max(0, p - 0.25), [ax, ay] = tw(s.x0, s.y0), [bx, by] = tw(s.x1, s.y1);
    const X = (k) => ax + (bx - ax) * k, Y = (k) => ay - s.z0 + (by - 14 - ay + s.z0) * k - Math.sin(k * Math.PI) * 14;
    ctx.beginPath(); ctx.moveTo(X(q), Y(q)); ctx.lineTo(X(p), Y(p)); ctx.strokeStyle = '#14201c'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = '#f3ead2'; ctx.lineWidth = 2; ctx.stroke();
  }
  if (fogCv) { ctx.imageSmoothingEnabled = true; ctx.drawImage(fogCv, -N * HW, -HH, N * HW * 2, N * HH * 2 + 40); }
  if (box) { // cadre de sélection, en pixels écran
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = 'rgba(243,234,210,.12)'; ctx.strokeStyle = '#f3ead2'; ctx.lineWidth = 2;
    ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  }
}
function drawWorld() {
  const vis = begin(WN, W.ground), hc = [HOME[0] + 0.5, HOME[1] + 0.5], [hx, hy] = tw(hc[0], hc[1]);
  if (sel && (sel.kind === 'node' || sel.kind === 'rival')) {
    const c = nodeC(sel), [wx, wy] = tw(c.x, c.y);
    diamond(wx, wy, sel.size); ctx.fillStyle = 'rgba(232,185,58,.3)'; ctx.fill(); ctx.strokeStyle = '#e8b93a'; ctx.lineWidth = 3; ctx.stroke();
  }
  diamond(hx, hy, 2); ctx.fillStyle = 'rgba(181,154,106,.9)'; ctx.fill();
  ctx.setLineDash([10, 10]); ctx.lineWidth = 4; ctx.strokeStyle = S.faction;
  for (const m of S.w.marches) {
    const n = nodeOf(m); if (!n) continue;
    const c = nodeC(n), [nx, ny] = tw(c.x, c.y);
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(nx, ny); ctx.stroke();
  }
  ctx.setLineDash([]);
  const list = [];
  for (const p of W.props) { const [wx, wy] = tw(p.x, p.y); if (vis(wx, wy)) list.push([p.x + p.y, 0, p, wx, wy]); }
  for (const n of W.nodes) { const c = nodeC(n), [wx, wy] = tw(c.x, c.y); list.push([c.x + c.y, 1, n, wx, wy]); }
  list.push([hc[0] + hc[1], 2, null, hx, hy]);
  for (const n of W.rivals) { const c = nodeC(n), [wx, wy] = tw(c.x, c.y); list.push([c.x + c.y, 4, n, wx, wy]); }
  for (const m of S.w.marches) {
    const n = nodeOf(m); if (!n) continue;
    const c = nodeC(n), p = m.phase === 'ready' || m.phase === 'judge' ? 0.86 : m.phase === 'go' ? m.t / m.total : 1 - m.t / m.total, x = hc[0] + (c.x - hc[0]) * p, y = hc[1] + (c.y - hc[1]) * p, [wx, wy] = tw(x, y);
    list.push([x + y, 3, m, wx, wy, (c.x - c.y < hc[0] - hc[1]) !== (m.phase !== 'go')]);
  }
  list.sort((a, b) => a[0] - b[0]);
  for (const [, kind, o, wx, wy, flip] of list) {
    if (kind === 0) blit(o.type, wx, wy);
    else if (kind === 2) blit('donjon', wx, wy);
    else if (kind === 4) blit('e_donjon', wx, wy);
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
  for (const n of W.rivals) { const c = nodeC(n), [wx, wy] = tw(c.x, c.y); if (vis(wx, wy)) badge(wx, wy - 190, n.bot ? 'Entraînement ' + n.lvl : n.name, n.bot ? '#31443f' : foeColor(), '#fff', ks); }
  badge(hx, hy - 196, 'Votre royaume', '#f3ead2', '#14201c', ks);
}

// ------------------------------------------------------------------ caméra et entrées (souris et tactile)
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
const toScreen = (x, y) => { const [wx, wy] = tw(x, y); return [(wx - cam.x) * cam.z + vw / 2, (wy - cam.y) * cam.z + vh / 2]; };
function zoomAt(px, py, f) {
  const wx = (px - vw / 2) / cam.z + cam.x, wy = (py - vh / 2) / cam.z + cam.y;
  cam.z = Math.max(0.3, Math.min(1.7, cam.z * f));
  cam.x = wx - (px - vw / 2) / cam.z; cam.y = wy - (py - vh / 2) / cam.z; clampCam();
}
// Souris : glisser gauche = cadre de sélection, clic droit = ordre, glisser droit ou molette appuyée = déplacer la carte.
// Tactile : glisser = déplacer la carte, pincer = zoomer, toucher = sélectionner ou ordonner, bouton « Cadre » pour entourer.
const ptrs = new Map(); let moved = 0, pinch = 0, drag = 'pan', boxMode = false, box = null, lastTap = { t: 0, type: '' };
function setBox(on) { boxMode = on; $('#boxBtn').classList.toggle('on', on); }
$('#boxBtn').addEventListener('click', () => setBox(!boxMode));
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  try { cv.setPointerCapture(e.pointerId); } catch (err) { /* pointeur synthétique */ }
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
  if (ptrs.size === 1) {
    moved = 0;
    const canBox = scene === 'home' && !placing;
    drag = e.pointerType === 'mouse' ? (e.button === 0 && canBox ? 'box' : 'pan') : (boxMode && canBox ? 'box' : 'pan');
  }
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = hyp(a.x - b.x, a.y - b.y); moved = 99; drag = 'pan'; box = null; }
});
cv.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (ptrs.size === 1) {
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 10) {
      if (drag === 'box') box = { x0: Math.min(p.sx, e.clientX), y0: Math.min(p.sy, e.clientY), x1: Math.max(p.sx, e.clientX), y1: Math.max(p.sy, e.clientY) };
      else { cam.x -= dx / cam.z; cam.y -= dy / cam.z; clampCam(); }
    }
    p.x = e.clientX; p.y = e.clientY;
  } else if (ptrs.size === 2) {
    p.x = e.clientX; p.y = e.clientY;
    const [a, b] = [...ptrs.values()], d = hyp(a.x - b.x, a.y - b.y);
    if (pinch > 0 && d > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
    cam.x -= dx / 2 / cam.z; cam.y -= dy / 2 / cam.z; clampCam();
    pinch = d;
  }
});
function up(e) {
  const had = ptrs.has(e.pointerId); ptrs.delete(e.pointerId);
  if (!had || ptrs.size) return;
  if (box) { selectBox(box); box = null; setBox(false); return; }
  if (moved > 10 || e.type !== 'pointerup') return;
  const mouse = e.pointerType === 'mouse';
  if (mouse && e.button === 2) { if (scene === 'home' && selU.length) order(e.clientX, e.clientY, true); return; }
  tap(e.clientX, e.clientY, mouse);
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 0.89); }, { passive: false });
window.addEventListener('resize', resize);

function unitAt(list, t) { // unité sous le pointeur (la plus proche de l'écran d'abord)
  let best = null;
  for (const u of list) {
    const [wx, wy] = tw(u.x + (u.ox || 0), u.y + (u.oy || 0)), k = u.type === 'brute' ? 1.25 : 1;
    if (Math.abs(t.wx - wx) < 20 * k && t.wy < wy + 12 && t.wy > wy - 66 * k && (!best || u.x + u.y > best.x + best.y)) best = u;
  }
  return best;
}
function buildingAt(list, t) {
  for (const b of list.slice().sort((a, c) => (c.x + c.y) - (a.x + a.y))) {
    const [wx, wy, n] = bCenter(b);
    if (Math.abs(t.wx - wx) < 46 * n && t.wy < wy + HH * n * 0.8 && t.wy > wy - B[b.type].hit) return b;
  }
  return null;
}
function propAt(t) {
  if (inMap(t.i, t.j)) { const p = occ.get(key(t.i, t.j)); if (p && p.kind === 'prop' && explored[key(p.x, p.y)]) return p; }
  if (inMap(t.i + 1, t.j + 1)) { const p = occ.get(key(t.i + 1, t.j + 1)); if (p && p.kind === 'prop' && (p.type === 'sapin' || p.type === 'chene') && explored[key(p.x, p.y)]) return p; }
  return null;
}
function selectBox(r) {
  const inb = units.filter((u) => { const [sx, sy] = toScreen(u.x + u.ox, u.y + u.oy); return sx >= r.x0 && sx <= r.x1 && sy - 20 * cam.z >= r.y0 - 30 && sy - 20 * cam.z <= r.y1 + 10; });
  if (!inb.length) return;
  sel = null; selU = inb; refresh();
}
function ping(x, y, col) { if (HEADLESS) return; pings.push({ x, y, t: 0, col }); sfx('order'); }
// donne un ordre à la sélection selon ce qui est visé ; renvoie false s'il n'y a rien à ordonner ici
function siegeOrder(t) { // ordre donné pendant un assaut : toujours par issue(), pour être rejouable
  const u = selU.map((x) => x.id), f = unitAt(foes.filter(seen), t);
  if (f) { issue({ k: 'a', u, f: f.id }); ping(f.x, f.y, '#ff6e5a'); return true; }
  const fb = buildingAt(S.foe.b, t);
  if (fb) { issue({ k: 'a', u, b: fb.id }); const c = bc(fb); ping(c.x, c.y, '#ff6e5a'); return true; }
  if (!inMap(t.i, t.j)) return false;
  issue({ k: 'm', u, x: t.i, y: t.j }); ping(t.i, t.j, '#f3ead2');
  return true;
}
function order(px, py, force) {
  if (siege) return siegeOrder(toTile(px, py));
  const t = toTile(px, py), vil = selU.filter((u) => u.type === 'villageois'), army = selU.filter((u) => u.type !== 'villageois');
  const f = unitAt(foes.filter(seen), t);
  if (f) { orderAttack(selU, f); ping(f.x, f.y, '#ff6e5a'); return true; }
  const fb = buildingAt(S.foe.b.filter((b) => explored[key(b.x, b.y)]), t);
  if (fb) { orderAttack(selU, fb); const c = bc(fb); ping(c.x, c.y, '#ff6e5a'); return true; }
  const b = buildingAt(S.b, t);
  if (b) {
    const c = bc(b);
    if (vil.length && b.left > 0 && !b.up) { orderBuild(vil, b); ping(c.x, c.y, '#e8b93a'); return true; }
    if (vil.length && b.type === 'ferme' && done(b)) {
      let n = 0; for (const u of vil) if (orderFarm(u, b)) n++;
      if (!n) toast('Cette ferme a déjà ses ' + B.ferme.farm + ' cultivateurs'); else ping(c.x, c.y, '#e8b93a');
      return true;
    }
    if (!force) return false;
    orderMove(selU, Math.round(c.x), Math.round(c.y) + B[b.type].size); return true;
  }
  const p = propAt(t);
  if (p && NODE[p.type] && vil.length) {
    for (const u of vil) orderGather(u, p);
    if (army.length) orderMove(army, p.x, p.y);
    ping(p.x, p.y, '#e8b93a'); return true;
  }
  if (!inMap(t.i, t.j)) return false;
  orderMove(selU, t.i, t.j); ping(t.i, t.j, '#f3ead2');
  return true;
}
function tap(px, py, mouse) {
  const t = toTile(px, py);
  if (scene === 'world') {
    let hit = null, bd = 1e9;
    for (const n of W.nodes.concat(W.rivals)) {
      const c = nodeC(n), [wx, wy] = tw(c.x, c.y), d = hyp(t.wx - wx, (t.wy - wy + 30 * n.size) * 1.4);
      if (d < 80 * n.size && d < bd) { bd = d; hit = n; }
    }
    const [hx, hy] = tw(HOME[0] + 0.5, HOME[1] + 0.5);
    if (!hit && Math.abs(t.wx - hx) < 110 && t.wy < hy + 60 && t.wy > hy - 180) return setScene('home');
    return select(hit);
  }
  if (placing) { setGhost(t.i, t.j); return; }
  const u = unitAt(units, t);
  if (u) { // toucher une unité la sélectionne ; deux fois de suite : toutes celles du même type à l'écran
    const now = performance.now(), twice = now - lastTap.t < 400 && lastTap.type === u.type;
    lastTap = { t: now, type: u.type };
    sel = null; sfx('select');
    selU = twice ? units.filter((x) => { if (x.type !== u.type) return false; const [sx, sy] = toScreen(x.x, x.y); return sx > 0 && sx < vw && sy > 0 && sy < vh; }) : [u];
    return refresh();
  }
  if (!mouse && selU.length && order(px, py, false)) return; // tactile : avec une sélection, toucher donne l'ordre
  if (trader && trader.state === 'stay') { const [wx, wy] = tw(trader.x, trader.y); if (Math.abs(t.wx - wx) < 34 && t.wy < wy + 16 && t.wy > wy - 90) return select(trader); }
  const hit = buildingAt(S.b, t) || buildingAt(S.foe.b.filter((b) => explored[key(b.x, b.y)]), t) || propAt(t);
  if (!hit && mouse) selU = []; // souris : cliquer dans le vide désélectionne
  select(hit);
}

// ------------------------------------------------------------------ interface
const fmt = (n) => n >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(Math.floor(n));
function costHTML(c) {
  const parts = RES.filter((k) => c[k]).map((k) => '<span class="' + (S.res[k] >= c[k] ? '' : 'no') + '"><i class="dot ' + k + '"></i>' + c[k] + '</span>');
  return '<span class="cost" aria-label="Coût">' + (parts.join('') || 'Gratuit') + '</span>';
}
const idleVillagers = () => units.filter((u) => u.type === 'villageois' && u.ord.k === 'idle');
let hudHtml = '';
function hud() { if (HEADLESS) return; // sans écran : rien à afficher
  hudDom();
}
function hudDom() { // ne touche au DOM que si quelque chose a changé : un bouton recréé sous le doigt perd le toucher
  const ready = !siege && S.w.marches.some((m) => m.phase === 'ready');
  $('#retreatBtn').hidden = !siege; $('#siegeBtn').hidden = !ready;
  if (siege) {
    const h = '<div class="chip raid hot">Assaut · ' + mmss(Math.max(0, siege.left)) + '</div><div class="chip">Détruit ' + Math.round((1 - S.foe.b.length / siege.total) * 100) + ' %</div><div class="chip"><i class="dot army"></i>' + units.length + '</div>';
    if (h !== hudHtml) { hudHtml = h; $('#res').innerHTML = h; }
    $('#idleBtn').hidden = true; $('#traderBtn').hidden = true;
    return;
  }
  // réserves : un toucher donne le stock et la capacité ; la pastille change d'aspect quand la réserve est pleine (les récoltes ne rentrent plus)
  let h = RES.map((k) => { const max = stockMax(k), plein = S.res[k] >= max; return '<button class="chip res' + (plein ? ' plein' : '') + '" data-res="' + k + '" aria-label="' + RES_NAME[k] + ' : ' + Math.floor(S.res[k]) + ' sur ' + max + (plein ? ', réserve pleine' : '') + '"><i class="dot ' + k + '"></i>' + fmt(S.res[k]) + (plein ? '<small>max</small>' : '') + '</button>'; }).join('') +
    '<div class="chip" title="population"><i class="dot pop"></i>' + popUsed() + '/' + popCap() + '</div>' +
    '<div class="chip age" title="' + AGES[age() - 1] + '">Âge ' + ['I', 'II', 'III', 'IV'][age() - 1] + '</div>';
  if (S.foe.b.length) h += '<div class="chip raid' + (raidOn || S.raid.t < 30 ? ' hot' : '') + '">' + (raidOn ? 'Raid en cours' : 'Raid dans ' + mmss(Math.max(0, S.raid.t))) + '</div>';
  if (h !== hudHtml) { hudHtml = h; $('#res').innerHTML = h; }
  const idle = scene === 'home' ? idleVillagers().length : 0, ib = $('#idleBtn'), tb = $('#traderBtn'), here = !!trader && trader.state === 'stay';
  ib.hidden = !idle; if (idle) { const t = 'Inactifs · ' + idle; if (ib.textContent !== t) ib.textContent = t; }
  tb.hidden = !here; if (here) { const t = 'Marchand · ' + mmss(trader.t); if (tb.textContent !== t) tb.textContent = t; }
  document.querySelectorAll('.bbtn').forEach((el) => {
    const d = B[el.dataset.type], lock = d.age > age(), c = lock ? '<span class="cost">Âge ' + ['I', 'II', 'III', 'IV'][d.age - 1] + '</span>' : costHTML(d.cost);
    el.classList.toggle('off', lock || !afford(d.cost));
    if (el.dataset.c !== c) { el.dataset.c = c; el.querySelector('.cost').outerHTML = c; }
  });
  if (!$('#panel').hidden) document.querySelectorAll('#panel [data-cost]:not([data-lock])').forEach((el) => { el.disabled = !afford(JSON.parse(el.dataset.cost)); });
}
let idleI = 0;
$('#traderBtn').addEventListener('click', () => { if (!trader) return; if (scene !== 'home') setScene('home'); selU = []; select(trader); });
$('#retreatBtn').addEventListener('click', () => { if (siege) endSiege(); });
$('#siegeBtn').addEventListener('click', () => {
  const m = S.w.marches.find((x) => x.phase === 'ready'); if (!m) return;
  if (scene !== 'world') setScene('world');
  select(W.rivals.find((r) => r.id === m.rival.id) || m.rival);
});
$('#idleBtn').addEventListener('click', () => { // passe d'un villageois inactif au suivant et centre la carte dessus
  const l = idleVillagers(); if (!l.length) return;
  const u = l[idleI++ % l.length]; sel = null; selU = [u]; [cam.x, cam.y] = tw(u.x, u.y); clampCam(); refresh();
});
function buildBar() {
  $('#build').innerHTML = BUILD_ORDER.map((t) => '<button class="bbtn" data-type="' + t + '"><img alt="" src="' + SPR[t].thumb + '"><b>' + B[t].name + '</b>' + costHTML(B[t].cost) + '</button>').join('');
}
$('#build').addEventListener('click', (e) => {
  const el = e.target.closest('.bbtn'); if (!el) return;
  startPlacing(el.dataset.type);
});
let toastT = 0, questMini = Math.min(innerWidth, innerHeight) < 400; // objectif replié d'office sur petit écran ; un toucher le déplie
$('#quest').addEventListener('click', () => { questMini = !questMini; $('#quest').classList.toggle('mini', questMini); });
function toast(msg) { if (HEADLESS) return; const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
function showQuest() {
  const q = QUESTS[S.quest], el = $('#quest');
  el.hidden = false; el.classList.toggle('mini', questMini);
  el.innerHTML = q ? '<b>Objectif ' + (S.quest + 1) + '/' + QUESTS.length + '</b> · ' + q.t + ' <span class="cost"><span><i class="dot gold"></i>+' + q.gold + '</span></span>'
    : '<b>Empire établi</b> · continuez à développer votre royaume';
}

function ghostTiles() { // tuiles du fantôme : une seule, ou la ligne d'un mur
  if (!placing) return [];
  if (placing.tiles) return placing.tiles.map(([x, y]) => [x, y, free(placing.type, x, y) && explored[key(x, y)] === 1]);
  return placing.a ? [[placing.x, placing.y, placing.ok]] : [];
}
function lineTiles(a, b) { // segment de tuiles sans trou en diagonale
  const out = [[a[0], a[1]]]; let [x, y] = a;
  const dx = Math.abs(b[0] - x), dy = Math.abs(b[1] - y), sx = b[0] > x ? 1 : -1, sy = b[1] > y ? 1 : -1; let e = dx - dy;
  while ((x !== b[0] || y !== b[1]) && out.length < 60) { if (e > 0) { x += sx; e -= dy; } else { y += sy; e += dx; } out.push([x, y]); }
  return out;
}
function startPlacing(type) {
  const d = B[type];
  if (d.age > age()) { toast('Disponible à l\'' + AGES[d.age - 1]); return; }
  if (!afford(d.cost)) { toast('Ressources insuffisantes'); return; }
  if (!units.some((u) => u.type === 'villageois')) { toast('Il faut un villageois pour construire'); return; }
  sel = null; refresh();
  placing = { type, x: 0, y: 0, ok: false, a: null, tiles: null };
  $('#place').hidden = false;
  document.querySelectorAll('.bbtn').forEach((el) => el.classList.toggle('sel', el.dataset.type === type));
  if (d.wall && !d.gate) { // mur : on désigne le début puis la fin
    const m = $('#placeMsg'); m.textContent = 'Touchez le début du mur, puis sa fin'; m.classList.remove('bad'); $('#placeOk').disabled = true;
    return;
  }
  const c = toTile(vw / 2, vh / 2 - 40);
  let best = null;
  for (let r = 0; r < 8 && !best; r++) for (let i = -r; i <= r && !best; i++) for (let j = -r; j <= r && !best; j++) if (free(type, c.i + i, c.j + j) && explored[key(c.i + i, c.j + j)]) best = [c.i + i, c.j + j];
  setGhost(best ? best[0] : c.i, best ? best[1] : c.j);
}
function setGhost(i, j) {
  const d = B[placing.type], m = $('#placeMsg');
  i = Math.max(0, Math.min(N - 1, i)); j = Math.max(0, Math.min(N - 1, j));
  if (d.wall && !d.gate) {
    if (!placing.a) placing.a = [i, j];
    placing.tiles = lineTiles(placing.a, [i, j]);
    const good = ghostTiles().filter((t) => t[2]).length, cost = {};
    for (const k in d.cost) cost[k] = d.cost[k] * good;
    placing.ok = good > 0 && afford(cost);
    m.innerHTML = good ? good + ' segment' + (good > 1 ? 's' : '') + ' · ' + costHTML(cost) + (placing.tiles.length < 2 ? ' · touchez la fin du mur' : '') : 'Emplacement occupé';
    m.classList.toggle('bad', !placing.ok); $('#placeOk').disabled = !placing.ok;
    return;
  }
  placing.a = [i, j]; placing.x = i; placing.y = j;
  placing.ok = free(placing.type, i, j) && explored[key(i, j)] === 1;
  m.textContent = placing.ok ? d.name + ' · touchez une autre tuile pour déplacer' : explored[key(i, j)] ? 'Emplacement occupé' : 'Zone inexplorée';
  m.classList.toggle('bad', !placing.ok); $('#placeOk').disabled = !placing.ok;
}
function stopPlacing() { placing = null; $('#place').hidden = true; document.querySelectorAll('.bbtn').forEach((el) => el.classList.remove('sel')); }
$('#placeCancel').addEventListener('click', stopPlacing);
function placeBuilding(type, x, y, nobody) { // crée le chantier et y envoie les villageois sélectionnés, sinon le plus proche disponible
  const d = B[type], b = { id: S.nid++, type, x, y, lvl: 1, hp: Math.round(d.hp * 0.25), left: d.time, total: d.time, q: [] };
  S.b.push(b); mark(b, b); repath();
  if (lien) lien.cmd({ k: 'construire', type, x, y });
  let who = nobody ? [] : selU.filter((u) => u.type === 'villageois');
  if (!who.length && !nobody) { const v = units.filter((u) => u.type === 'villageois'), idle = v.filter((u) => u.ord.k === 'idle'), one = nearestOf(idle.length ? idle : v, b, 1e9); if (one) who = [one]; }
  orderBuild(who, b);
  return b;
}
function confirmPlacing() {
  if (!placing || !placing.ok) return;
  const d = B[placing.type], tiles = ghostTiles().filter((t) => t[2]);
  let first = null;
  for (const [x, y] of tiles) {
    if (!afford(d.cost) || !free(placing.type, x, y)) continue;
    pay(d.cost);
    if (!first) first = placeBuilding(placing.type, x, y); else placeBuilding(placing.type, x, y, true); // les suivants sont enchaînés par afterBuild
  }
  sfx('order'); stopPlacing(); hud(); save();
}
$('#placeOk').addEventListener('click', confirmPlacing);

function select(o) {
  sel = o; confirmDemolish = 0;
  if (o) selU = [];
  if (o && (o.kind === 'node' || o.kind === 'rival')) { pick = { hero: heroReady() }; for (const u of UNITS) pick[u] = armyCount(u); }
  refresh();
}
const ORD = { idle: 'inactif', move: 'en déplacement', gather: 'récolte', build: 'construit', farm: 'cultive', attack: 'au combat' };
function unitsPanel() { // bandeau étroit : il ne doit pas cacher la carte, c'est elle qu'on vise pour donner l'ordre
  const by = {}; for (const u of selU) by[u.type] = (by[u.type] || 0) + 1;
  const names = Object.keys(by).map((k) => by[k] + ' ' + (by[k] > 1 ? U[k].plural : U[k].name.toLowerCase())).join(', ');
  const one = selU.length === 1 ? selU[0] : null;
  return '<div class="slim"><div><b>' + (one ? U[one.type].name : names) + '</b><small id="pstat">' + (one ? Math.ceil(one.hp) + '/' + hpOf(one.type) + ' PV · ' + ORD[one.ord.k] : 'visez la carte pour donner un ordre') + '</small></div>' +
    '<button class="btn" data-act="stop">Arrêter</button></div>';
}
function nodePanel(n) {
  let h = '<h2>' + nodeName(n) + ' · niv. ' + nodeLvl(n) + '</h2>';
  if (!nodeAlive(n)) return h + '<p>Détruit. Les brigands reviendront, plus nombreux, dans ' + mmss((nodeState(n).until - Date.now()) / 1000) + '.</p>';
  const g = garrison(n);
  h += '<p>Défenseurs : ' + g.brigand + ' brigands' + (g.brute ? ', ' + g.brute + ' brute' + (g.brute > 1 ? 's' : '') : '') + (g.wall ? ' derrière des remparts (catapultes conseillées)' : '') +
    '. Trajet : ' + travelTime(n) + ' s. Butin : ' + costHTML(lootOf(n)).replace('Coût', 'Butin') + '</p>';
  if (S.w.marches.some((m) => m.node === n.id && m.phase === 'go')) return h + '<p>Une armée est déjà en route.</p>';
  if (!UNITS.some((u) => armyCount(u))) return h + '<p>Aucune troupe disponible : formez des soldats à la caserne du royaume.</p>';
  h += '<div class="steps">';
  for (const u of UNITS) if (armyCount(u) > 0) {
    pick[u] = Math.min(pick[u] || 0, armyCount(u));
    h += '<div class="stepper"><button class="btn" data-act="minus" data-u="' + u + '" aria-label="Moins de ' + U[u].plural + '">−</button><span><b>' + pick[u] + '</b>/' + armyCount(u) + ' ' + U[u].plural +
      '</span><button class="btn" data-act="plus" data-u="' + u + '" aria-label="Plus de ' + U[u].plural + '">+</button></div>';
  }
  h += '</div>';
  if (heroReady()) h += '<div class="acts"><button class="btn toggle' + (pick.hero ? ' on' : '') + '" data-act="hero" aria-pressed="' + !!pick.hero + '">Chevalier niv. ' + S.hero.lvl + '<small>' + (pick.hero ? 'mène l\'armée · +' + Math.round(heroBonus() * 100) + ' % de dégâts' : 'reste au royaume') + '</small></button></div>';
  else if (heroUnlocked()) h += '<p>Chevalier indisponible (' + (S.hero.away ? 'déjà en expédition' : 'blessé, de retour dans ' + mmss((S.hero.down - Date.now()) / 1000)) + ').</p>';
  else h += '<p>L\'' + AGES[1] + ' débloque le chevalier, un héros qui mène l\'armée.</p>';
  return h + '<div class="acts"><button class="btn primary" data-act="attack"' + (sumUnits(pick) ? '' : ' disabled') + '>Attaquer</button></div>';
}
function pickerHTML() { // choix des troupes à envoyer
  if (!UNITS.some((u) => armyCount(u))) return '<p>Aucune troupe disponible : formez des soldats à la caserne du royaume.</p>';
  let h = '<div class="steps">';
  for (const u of UNITS) if (armyCount(u) > 0) {
    pick[u] = Math.min(pick[u] || 0, armyCount(u));
    h += '<div class="stepper"><button class="btn" data-act="minus" data-u="' + u + '" aria-label="Moins de ' + U[u].plural + '">−</button><span><b>' + pick[u] + '</b>/' + armyCount(u) + ' ' + U[u].plural +
      '</span><button class="btn" data-act="plus" data-u="' + u + '" aria-label="Plus de ' + U[u].plural + '">+</button></div>';
  }
  h += '</div>';
  if (heroReady()) h += '<div class="acts"><button class="btn toggle' + (pick.hero ? ' on' : '') + '" data-act="hero" aria-pressed="' + !!pick.hero + '">Chevalier niv. ' + S.hero.lvl + '<small>' + (pick.hero ? 'mène l\'armée' : 'reste au royaume') + '</small></button></div>';
  return h + '<div class="acts"><button class="btn primary" data-act="attack"' + (sumUnits(pick) ? '' : ' disabled') + '>Envoyer l\'armée</button></div>';
}
function rivalPanel(n) {
  const m = S.w.marches.find((x) => x.rival && x.rival.id === n.id), UN = { lancier: 'lancier(s)', archer: 'archer(s)', catapulte: 'catapulte(s)' };
  let h = '<h2>' + esc(nodeName(n)) + '</h2>';
  if (m && m.phase === 'ready') return h + '<p>Votre armée est en position : ' + listUnits(m.units, UN) + (m.hero ? ', menée par le chevalier' : '') + '. L\'assaut dure 3 minutes au plus ; abattre le donjon donne la victoire.</p><div class="acts"><button class="btn primary" data-act="assault">Lancer l\'assaut</button><button class="btn ghost" data-act="recall">Rappeler l\'armée</button></div>';
  if (m && m.phase === 'judge') return h + '<p>L\'assaut est terminé. Le service en ligne rejoue vos ordres pour établir le résultat ; l\'armée rentrera ensuite.</p>';
  if (m) return h + '<p>Votre armée est ' + (m.phase === 'go' ? 'en route.' : 'sur le chemin du retour.') + '</p>';
  h += '<p>' + (n.bot ? 'Tenu par l\'ordinateur : il sert à s\'exercer' + (lien ? '. Le serveur valide l\'assaut et son butin.' : ' et ne dépend pas du jeu en ligne.') : 'Royaume d\'un autre joueur · âge ' + n.age + (lien ? ' · ' + n.power + ' trophées' : ' · puissance ' + n.power) + '. Il sera attaqué en son absence, défendu par ses tours, ses murs et sa garnison.') + ' Trajet : ' + travelTime(n) + ' s.</p>';
  return h + pickerHTML();
}
const jobText = (b) => b.up ? 'Passage à l\'' + AGES[b.lvl] + ' : ' + Math.ceil(b.left) + ' s' : 'Construction' + (buildersAt(b) ? ' en cours…' : units.some((u) => u.ord.k === 'build' && u.ord.b === b) ? ' : un villageois est en route…' : ' arrêtée : envoyez-y un villageois.');
function refresh() {
  if (HEADLESS) return;
  const el = $('#panel');
  if (sel && sel.kind === 'trader' && sel !== trader) sel = null;
  if (sel && sel.kind === 'rival' && scene !== 'world') sel = null;
  if (sel && sel.kind === 'fb' && !S.foe.b.includes(sel)) sel = null;
  if (sel && !sel.kind && !S.b.includes(sel)) sel = null;
  if (!sel && !selU.length) { el.hidden = true; return; }
  let h = '<button class="x" data-act="close" aria-label="Fermer">×</button>';
  if (!sel) h += unitsPanel();
  else if (sel.kind === 'node') h += nodePanel(sel);
  else if (sel.kind === 'rival') h += rivalPanel(sel);
  else if (sel.kind === 'trader') {
    h += '<h2>Marchand itinérant</h2><p>Il échange une ressource contre une autre. Repart dans <span id="pstat">' + mmss(Math.max(0, sel.t)) + '</span>.</p><div class="acts">';
    sel.offers.forEach((o, i) => {
      h += '<button class="btn" data-act="trade" data-i="' + i + '"' + (o.left && S.res[o.a] >= o.n ? '' : ' disabled') + '><span class="cost"><span><i class="dot ' + o.a + '"></i>' + o.n + '</span><span>→</span><span><i class="dot ' + o.b + '"></i>' + o.m + '</span></span><small>' + (o.left ? 'encore ' + o.left + ' fois' : 'épuisé') + '</small></button>';
    });
    h += '</div>';
  }
  else if (sel.kind === 'fb') h += '<h2>' + B[sel.type].name + '</h2><p><span id="pstat">' + Math.ceil(sel.hp) + '/' + Math.round(sel.max) + ' PV</span>. ' + (siege ? (sel.type === 'donjon' ? 'L\'abattre donne la victoire.' : B[sel.type].wall ? 'Il faut ouvrir une brèche pour passer.' : 'Chaque bâtiment détruit compte pour le butin.') : sel.type === 'forteresse' ? 'Cœur de la civilisation ennemie : la détruire fait tomber toute sa base. Les catapultes y sont les plus efficaces.' : 'Chaque camp renforce la garnison ennemie.') + ' Sélectionnez vos soldats puis visez ce bâtiment pour l\'attaquer.</p>';
  else if (sel.kind === 'prop') {
    const m = M.sprites[sel.type], g = NODE[sel.type];
    h += '<h2>' + m.name + '</h2><p>' + (g ? 'Reste ' + sel.amt + ' ' + RES_NAME[g[0]] + '. Sélectionnez un villageois puis visez cette ressource.' : 'Décor du village.') + '</p><div class="acts">';
    h += g ? '<button class="btn primary" data-act="send">Envoyer un villageois inactif</button>' : '<button class="btn" data-act="harvest">Retirer</button>';
    h += '</div>';
  } else {
    const b = sel, d = B[b.type], busy = b.left > 0;
    h += '<h2>' + d.name + (b.type === 'donjon' ? ' · ' + AGES[age() - 1] : '') + '</h2><p>';
    if (busy) h += '<span id="pstat">' + jobText(b) + '</span>';
    else if (b.type === 'donjon') h += 'Forme les villageois, reçoit toutes les ressources et tire sur les assaillants.' + (heroUnlocked() ? ' Chevalier niv. ' + S.hero.lvl + ' (' + S.hero.xp + '/' + 4 * S.hero.lvl + ' xp).' : '');
    else if (d.farm) h += 'Cultivée par ' + farmers(b) + '/' + d.farm + ' villageois. En réserve : ' + Math.floor(stored(b)) + ', livré au donjon par charrette.';
    else if (d.drop) h += 'Dépôt de ' + d.drop.map((k) => RES_NAME[k]).join(' et de ') + ' : les villageois y déposent leur récolte. En réserve : ' + Math.floor(stored(b)) + ', livré au donjon par charrette.';
    else if (d.pop) h += 'Population +' + d.pop + '.';
    else if (d.train) h += 'Forme les troupes.';
    else if (d.gate) h += 'Vos unités la franchissent, pas l\'ennemi. ' + Math.ceil(b.hp) + '/' + bmax(b) + ' PV.';
    else if (d.wall) h += 'Bloque le passage : l\'ennemi doit l\'abattre. ' + Math.ceil(b.hp) + '/' + bmax(b) + ' PV.';
    else if (b.type === 'bivouac') h += 'Point de départ de votre armée pour cet assaut.';
    else h += 'Tire des flèches sur les ennemis à portée.';
    if (!busy && b.r) h += ' <span id="pstat">Recherche : ' + TECH[b.r.id].name + ', ' + Math.ceil(b.r.left) + ' s</span>.';
    if (!busy && b.q.length) h += ' File : ' + b.q.map((q) => U[q.u].name.toLowerCase()).join(', ') + '.';
    h += '</p><div class="acts">';
    if (!busy) {
      if (d.train) for (const u of d.train) {
        const lock = U[u].age > age();
        h += '<button class="btn" data-act="train" data-u="' + u + '" data-cost=\'' + JSON.stringify(U[u].cost) + '\'' + (lock ? ' data-lock="1" disabled' : '') + '>' + U[u].name + (lock ? '<small>' + AGES[U[u].age - 1] + '</small>' : costHTML(U[u].cost)) + '</button>';
      }
      if (!b.r) for (const id in TECH) if (TECH[id].at === b.type && !T(id)) {
        const t = TECH[id], lock = t.age > age();
        h += '<button class="btn tech" data-act="tech" data-t="' + id + '" data-cost=\'' + JSON.stringify(t.cost) + '\'' + (lock ? ' data-lock="1" disabled' : '') + '>' + t.name + '<small>' + (lock ? AGES[t.age - 1] : t.d) + '</small>' + (lock ? '' : costHTML(t.cost)) + '</button>';
      }
      if (b.type === 'donjon' && age() < 4) { const c = AGE_COST[age()]; h += '<button class="btn primary" data-act="age" data-cost=\'' + JSON.stringify(c) + '\'>' + AGES[age()] + costHTML(c) + '</button>'; }
      if (b.type !== 'donjon' && b.type !== 'bivouac') h += '<button class="btn ghost danger" data-act="demolish">' + (confirmDemolish === b.id ? 'Confirmer ?' : 'Démolir') + '</button>';
    } else if (!b.up) h += '<button class="btn ghost danger" data-act="demolish">' + (confirmDemolish === b.id ? 'Confirmer ?' : 'Annuler le chantier') + '</button>';
    h += '</div>';
  }
  el.innerHTML = h; el.hidden = false; el.classList.toggle('units', !sel); hud();
}
$('#panel').addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act;
  if (act === 'close') { selU = []; return select(null); }
  if (act === 'stop') { if (siege) issue({ k: 's', u: selU.map((u) => u.id) }); else for (const u of selU) { u.ord = { k: 'idle' }; u.dt = null; } return refresh(); }
  if (!sel) return;
  if (sel.kind === 'rival' && act === 'assault') { const m = S.w.marches.find((x) => x.rival && x.rival.id === sel.id && x.phase === 'ready'); if (m) launchSiege(m); return; }
  if (sel.kind === 'rival' && act === 'recall') { const m = S.w.marches.find((x) => x.rival && x.rival.id === sel.id && x.phase === 'ready'); if (m) { m.phase = 'back'; m.t = 0; } return refresh(); }
  if (sel.kind === 'node' || sel.kind === 'rival') {
    const u = el.dataset.u;
    if (act === 'minus') pick[u] = Math.max(0, (pick[u] || 0) - 1);
    else if (act === 'plus') pick[u] = Math.min(armyCount(u), (pick[u] || 0) + 1);
    else if (act === 'hero') pick.hero = !pick.hero;
    else if (act === 'attack') return sendMarch(sel);
    return refresh();
  }
  if (sel.kind === 'trader') {
    if (act === 'trade' && doTrade(sel.offers[+el.dataset.i])) { toast('Échange conclu'); sfx('coin'); save(); }
    return refresh();
  }
  if (sel.kind === 'prop') {
    if (act === 'send') {
      const v = nearestOf(idleVillagers(), sel, 1e9);
      if (!v) return toast('Aucun villageois inactif : sélectionnez-en un puis visez la ressource');
      orderGather(v, sel); ping(sel.x, sel.y, '#e8b93a'); return select(null);
    }
    if (act === 'harvest' && !NODE[sel.type]) { removeProp(sel); save(); }
    return;
  }
  const b = sel;
  if (act === 'age') { const refus = actions.age(); if (refus) return toast(refus); }
  else if (act === 'tech') { const refus = actions.rechercher(b, el.dataset.t); if (refus === '') return; if (refus) return toast(refus); sfx('order'); }
  else if (act === 'train') { const refus = actions.former(b, el.dataset.u); if (refus) return toast(refus); }
  else if (act === 'demolish') {
    if (confirmDemolish !== b.id) { confirmDemolish = b.id; return refresh(); }
    const d = B[b.type];
    if (d.pop && done(b) && popUsed() > popCap() - d.pop) return toast('Ces logements sont occupés');
    for (const k in d.cost) S.res[k] += Math.floor(d.cost[k] * (done(b) ? 0.5 : 1));
    if (lien) lien.cmd({ k: 'demolir' }, b);
    mark(b, null); S.b.splice(S.b.indexOf(b), 1); sel = null; syncCarts(); repath();
  }
  refresh(); save();
});

// Actions du joueur, avec leurs règles. L'interface et l'intelligence économique (js/ia-eco.js) passent par ces mêmes fonctions :
// une action renvoie null si elle est faite, sinon le motif du refus. Rien d'autre ne permet de payer, bâtir, former ou chercher.
const actions = {
  construire(type, x, y) {
    const d = B[type]; if (!d || !d.cost || !BUILD_ORDER.includes(type)) return 'Bâtiment inconnu';
    if ((d.age || 1) > age()) return 'Disponible à l\'' + AGES[d.age - 1];
    if (!afford(d.cost)) return 'Ressources insuffisantes';
    if (!free(type, x, y)) return 'Emplacement occupé';
    pay(d.cost); placeBuilding(type, x, y); return null;
  },
  former(b, u) {
    if (!b || !U[u] || !(B[b.type].train || []).includes(u) || !done(b)) return 'Ce bâtiment ne forme pas cette unité';
    if (U[u].age > age()) return 'Disponible à l\'' + AGES[U[u].age - 1];
    if (!afford(U[u].cost)) return 'Ressources insuffisantes';
    if (popUsed() + U[u].pop > popCap()) return 'Population insuffisante : construisez une maison';
    if (b.q.length >= 5) return 'File de formation pleine';
    pay(U[u].cost); b.q.push({ u, left: U[u].time });
    if (lien) lien.cmd({ k: 'former', u }, b);
    return null;
  },
  rechercher(b, id) { // '' : rien à faire (déjà acquise, ou une recherche est en cours ici)
    const t = TECH[id];
    if (!b || !t || T(id) || b.r || t.at !== b.type || !done(b)) return '';
    if (t.age > age()) return 'Disponible à l\'' + AGES[t.age - 1];
    if (!afford(t.cost)) return 'Ressources insuffisantes';
    pay(t.cost); b.r = { id, left: t.time, total: t.time };
    if (lien) lien.cmd({ k: 'rechercher', id }, b);
    return null;
  },
  age() {
    const b = S.b[0], c = AGE_COST[age()]; if (!c || b.up) return 'Passage d\'âge impossible';
    if (!afford(c)) return 'Ressources insuffisantes';
    pay(c); b.up = true; b.left = b.total = AGE_TIME[age()];
    if (lien) lien.cmd({ k: 'age' });
    return null;
  },
};

// réserves : toucher une ressource explique son stock, sa capacité et ce qui l'agrandit
$('#res').addEventListener('click', (e) => {
  const el = e.target.closest('[data-res]'); if (!el || siege) return;
  const k = el.dataset.res, plus = Object.keys(STOCK.entrepots).filter((t) => STOCK.entrepots[t][k]).map((t) => B[t].name.toLowerCase() + ' +' + STOCK.entrepots[t][k]).join(', ');
  let t = RES_NAME[k][0].toUpperCase() + RES_NAME[k].slice(1) + ' : ' + Math.floor(S.res[k]) + ' sur ' + stockMax(k) + ' · ' + plus + ', âge suivant +' + STOCK.parAge;
  if (k === 'food') { const c = {}; for (const u of units) if (ENTRETIEN[u.type]) c[u.type] = (c[u.type] || 0) + 1; const m = entretienParMinute(c); if (m) t += ' · l\'armée mange ' + m + ' par minute'; }
  toast(t);
});

// menu
const menu = $('#menu');
function factionRow() {
  $('#factions').innerHTML = FACTIONS.map((c) => '<button class="sw' + (c === S.faction ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="Faction ' + c + '"></button>').join('');
}
$('#menuBtn').addEventListener('click', () => { factionRow(); netBox(); if (menu.showModal) menu.showModal(); else menu.setAttribute('open', ''); });
$('#closeMenu').addEventListener('click', () => menu.close());
function autoLabel() { $('#autoBtn').textContent = autoVill ? 'Villageois autonomes : oui' : 'Villageois autonomes : non'; }
$('#autoBtn').addEventListener('click', () => {
  autoVill = !autoVill; autoLabel();
  try { localStorage.setItem('warlike-roe-auto', autoVill ? '1' : '0'); } catch (e) { /* stockage indisponible */ }
  toast(autoVill ? 'Les villageois sans tâche se mettent au travail d\'eux-mêmes' : 'Les villageois attendent vos ordres');
});
autoLabel();
function soundLabel() { $('#soundBtn').textContent = muted ? 'Son : coupé' : 'Son : activé'; }
$('#soundBtn').addEventListener('click', () => {
  muted = !muted; soundLabel();
  try { localStorage.setItem('warlike-roe-mute', muted ? '1' : '0'); } catch (e) { /* stockage indisponible */ }
  if (!muted) { audioOn(); sfx('done'); }
});
soundLabel();
$('#factions').addEventListener('click', async (e) => {
  const el = e.target.closest('.sw'); if (!el) return;
  S.faction = el.dataset.c; factionRow(); await loadSprites(); buildBar(); hud(); save();
});
// PC : flèches ou ZQSD/WASD pour déplacer la carte, +/- pour zoomer, Échap pour désélectionner, M pour la carte du monde
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (placing) stopPlacing(); else { selU = []; select(null); } return; }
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
$('#exportBtn').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot())], { type: 'application/json' }));
  a.download = 'warlike-rise-of-empire-sauvegarde.json'; document.body.appendChild(a); a.click(); a.remove();
  toast('Sauvegarde exportée dans vos téléchargements');
});
$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (siege) return toast('Impossible pendant un assaut');
  if (slot === 'online') return toast('Le royaume en ligne ne s\'importe pas : passez d\'abord au royaume hors ligne');
  const okI = f.size < 2e6 && importSave(await f.text());
  if (okI) { camSaved.home = camSaved.world = null; scene = 'world'; setScene('home'); centerCam(); showQuest(); refresh(); hudHtml = ''; hud(); menu.close(); }
  toast(okI ? 'Sauvegarde importée' : 'Ce fichier n\'est pas une sauvegarde lisible : rien n\'a changé');
});
let resetArmed = false;
$('#resetBtn').addEventListener('click', () => {
  if (siege) return toast('Impossible pendant un assaut');
  if (!resetArmed) { resetArmed = true; $('#resetBtn').textContent = 'Tout effacer ?'; setTimeout(() => { resetArmed = false; $('#resetBtn').textContent = 'Nouvelle partie'; }, 3000); return; }
  const f = S.faction; init(newState()); S.faction = f;
  camSaved.home = camSaved.world = null; scene = 'world'; setScene('home'); centerCam(); showQuest(); refresh(); hud(); save(); menu.close();
});

// ------------------------------------------------------------------ boucle
function init(state) { // installe une partie (neuve ou chargée)
  S = state; units = []; carts = []; foes = []; shots = []; pings = []; raidOn = false; trader = null; sel = null; selU = []; placing = null; clock = 0;
  $('#place').hidden = true;
  buildWorld();
  if (!S.foe) foundFoe(); // après buildWorld : la base ennemie s'installe sur la carte
  buildGround(); genWorld();
  if (S.units) for (const s of S.units) {
    const u = spawn(s.type, s.x, s.y); u.hp = s.hp;
    if (s.o && s.o[0] === 'g') { const p = props.find((x) => key(x.x, x.y) === s.o[1]); if (p) orderGather(u, p); }
    if (s.o && s.o[0] === 'f') { const b = S.b.find((x) => x.id === s.o[1]); if (b) orderFarm(u, b); }
  } else for (const p of [[11, 12], [12, 11], [10, 12]]) spawn('villageois', p[0], p[1]);
  if (S.foe.b.length) for (let i = 0; i < guardCap(); i++) { const p = pickOne(freeAround(EC[0], EC[1], 2, 1, 4)) || nearFree(EC[0] + 2, EC[1] + 2); addFoe(i % 4 === 3 ? 'brute' : 'brigand', p[0], p[1], 'guard'); }
  syncCarts(); syncHero(); see();
}
const turnU = [], turnF = [];
function simulate(dt) {
  if (siege) { if (siege.over || siege.tick >= SIEGE_TICKS || !units.length) { endSiege(); return; } siege.tick++; siege.left = (SIEGE_TICKS - siege.tick) * STEP; }
  tick(dt);
  // copies de travail réutilisées d'un tour à l'autre (même ordre de parcours qu'une copie neuve, sans rien allouer)
  let n = units.length; for (let i = 0; i < n; i++) turnU[i] = units[i];
  for (let i = 0; i < n; i++) actUnit(turnU[i], dt);
  for (const c of carts) actCart(c, dt);
  tickFoe(dt);
  n = foes.length; for (let i = 0; i < n; i++) turnF[i] = foes[i];
  for (let i = 0; i < n; i++) actFoe(turnF[i], dt);
  fight(dt); tradeTick(dt);
  if (pings.length) { for (const p of pings) p.t += dt; pings = pings.filter((p) => p.t < 0.6); }
  fogT += dt; if (fogT > 0.25) { fogT = 0; see(); }
}
function centerCam() {
  if (scene === 'world') { const [x, y] = tw(HOME[0] + 0.5, HOME[1] + 0.5); cam.x = x; cam.y = y - 40; cam.z = Math.max(0.4, Math.min(0.8, Math.min(vw, vh) / 760)); }
  else { cam.x = 0; cam.y = (PC[0] + PC[1] + 1) * HH; cam.z = Math.max(0.45, Math.min(1, Math.min(vw, vh) / 620)); }
  const top = $('#top').getBoundingClientRect().bottom, bar = scene === 'world' ? vh : $('#build').getBoundingClientRect().top || vh;
  if (bar - top > 80) cam.y -= ((top + bar) / 2 - vh / 2) / cam.z; // centre la vue dans la partie de l'écran que l'interface laisse libre
  clampCam();
}
// ------------------------------------------------------------------ outils de test (?triche, js/triche.js)
// Réservés au royaume hors ligne : jamais le royaume en ligne ni le mode connecté, où ils fausseraient le classement des autres joueurs
// (et où le serveur refuserait de toute façon ce qu'il n'a pas validé). Un royaume qui s'en est servi garde la marque S.triche.
let VITESSE = 1;
const triche = {
  ok: () => slot === 'local' && !siege && !lien,
  marque: () => !!S.triche,
  vitesse: (n) => { if (n !== undefined && triche.ok()) VITESSE = Math.max(1, Math.min(20, Math.round(n))); return VITESSE; },
  faire(quoi, n) {
    if (!triche.ok()) return 'Les outils de test ne servent que dans le royaume hors ligne, hors assaut';
    const pres = () => nearFree(PC[0] + 1, PC[1] + 2);
    const F = {
      ressources: () => { for (const k of RES) S.res[k] += n || 1000; },
      remplir: () => { for (const k of RES) S.res[k] = Math.max(S.res[k], stockMax(k)); },
      vider: () => { for (const k of RES) S.res[k] = 0; },
      villageois: () => { for (let i = 0; i < (n || 5); i++) { const c = pres(); spawn('villageois', c[0], c[1]); } },
      lancier: () => { for (let i = 0; i < (n || 5); i++) { const c = pres(); spawn('lancier', c[0], c[1]); } },
      archer: () => { for (let i = 0; i < (n || 5); i++) { const c = pres(); spawn('archer', c[0], c[1]); } },
      catapulte: () => { for (let i = 0; i < (n || 2); i++) { const c = pres(); spawn('catapulte', c[0], c[1]); } },
      finir: () => { for (let t = 0; t < 1800 && S.b.some((b) => b.left > 0 || b.q.length || b.r); t += 5) tick(5, true); }, // chantiers, formations, recherches et âge en cours
      recherches: () => { for (const id of Object.keys(TECH)) S.tech[id] = true; for (const u of units) if (U[u.type].army) u.hp = hpOf(u.type); for (const b of S.b) if (done(b)) b.hp = bmax(b); },
      age: () => { const d = S.b[0]; if (d.lvl < 4) { d.up = false; d.left = 0; d.lvl++; } },
      soigner: () => { for (const u of units) u.hp = Math.max(u.hp, hpOf(u.type)); for (const b of S.b) if (done(b)) b.hp = bmax(b); },
      raid: () => { if (!raidOn && S.foe.b.length) S.raid.t = 0.1; },
      paix: () => { foes = foes.filter((f) => f.mode === 'guard'); S.raid.t = Math.max(S.raid.t, 600); },
      carte: () => { explored.fill(1); fogCv = null; },
      heros: () => { S.hero.down = 0; if (S.hero.lvl < 10) { S.hero.lvl++; S.hero.xp = 0; } },
      absence: () => { save(); S.t = Date.now() - (n || 1) * 3600e3; offline(); toast(absenceNote || 'Absence de ' + (n || 1) + ' h : rien à créditer'); },
    };
    if (!F[quoi]) return 'Outil inconnu';
    F[quoi](); S.triche = true; syncCarts(); see(); refresh(); hud(); save(); return null;
  },
};
let last = 0, hudT = 0, saveT = 0;
function frame(t) {
  const dt = Math.min(0.25, (t - last) / 1000 || 0); last = t;
  if (!TEST) { if (siege) { siege.acc += dt; while (siege && siege.acc >= STEP) { siege.acc -= STEP; simulate(STEP); } } else for (let i = 0, n = slot === 'local' && !lien ? VITESSE : 1; i < n; i++) simulate(dt); } // un assaut avance à pas fixe ; VITESSE : outils de test, 1 en temps normal
  keyPan(dt); draw();
  hudT += dt;
  if (hudT > 0.3) {
    hudT = 0; hud();
    if (sel && sel.kind === 'node' && !nodeAlive(sel)) refresh();
    const ps = document.getElementById('pstat'); // texte vivant du panneau, sans le reconstruire
    if (ps) {
      if (!sel && selU.length > 1) { /* texte fixe */ }
      else if (!sel && selU.length === 1) ps.textContent = Math.ceil(selU[0].hp) + '/' + hpOf(selU[0].type) + ' PV · ' + ORD[selU[0].ord.k];
      else if (sel && sel.kind === 'trader') ps.textContent = mmss(Math.max(0, sel.t));
      else if (sel && sel.kind === 'fb') ps.textContent = Math.ceil(sel.hp) + '/' + Math.round(sel.max) + ' PV';
      else if (sel && sel.left > 0) ps.textContent = jobText(sel);
      else if (sel && sel.r) ps.textContent = 'Recherche : ' + TECH[sel.r.id].name + ', ' + Math.ceil(sel.r.left) + ' s';
    }
  }
  saveT += dt; if (saveT > 10) { saveT = 0; save(); netT += 10; if (netT >= 120) { netT = 0; netSync(); } if (!siege) for (const m of S.w.marches) if (m.phase === 'judge') judge(m); }
  requestAnimationFrame(frame);
}
// Progression hors ligne (ROE.05). Navigateur fermé, les villageois restés à la récolte et les fermes produisent au ralenti :
// 1 % de leur cadence de pointe, à partir de 5 minutes d'absence et pour 8 heures au plus. Pas de raid pendant l'absence.
// La même règle sert au serveur en mode connecté (worker/src/economie.mjs), qui l'applique avec ses propres chiffres.
const HORS_LIGNE = { min: 300, max: 8 * 3600, part: 0.01 };
function gainAbsence(sec, cadences, travail) { // travail : villageois par ressource, et fermes ; renvoie le gain par ressource
  const t = Math.min(HORS_LIGNE.max, sec), g = {};
  if (!(t >= HORS_LIGNE.min)) return g;
  for (const k of RES) { const n = Math.floor(((travail[k] || 0) * cadences[k] + (k === 'food' ? (travail.farm || 0) * cadences.farm : 0)) * HORS_LIGNE.part * t); if (n > 0) g[k] = n; }
  return g;
}
const dureeTexte = (sec) => (sec >= 3600 ? Math.floor(sec / 3600) + ' h ' + String(Math.floor(sec % 3600 / 60)).padStart(2, '0') : Math.max(1, Math.round(sec / 60)) + ' min');
const gainTexte = (g) => Object.keys(g).map((k) => '+' + g[k] + ' ' + { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' }[k]).join(', ');
let absenceNote = '';
function offline() { // pendant l'absence : chantiers, âges, formations et expéditions avancent (1 h max), et l'économie tourne au ralenti (8 h max)
  const absent = Math.max(0, (Date.now() - (S.t || Date.now())) / 1000), dt = Math.min(3600, absent);
  for (let left = dt; left > 0; left -= 5) tick(Math.min(5, left), true);
  absenceNote = '';
  if (slot === 'serveur' || TEST || HEADLESS || siege) return; // en mode connecté, c'est le serveur qui crédite l'absence
  const travail = { farm: 0 }; for (const u of units) { if (u.type !== 'villageois') continue; if (u.ord.k === 'gather' && u.ord.p && NODE[u.ord.p.type]) { const k = NODE[u.ord.p.type][0]; travail[k] = (travail[k] || 0) + 1; } else if (u.ord.k === 'farm') travail.farm++; }
  const g = gainAbsence(absent, { food: 1 / gatherTime('food'), wood: 1 / gatherTime('wood'), stone: 1 / gatherTime('stone'), gold: 1 / gatherTime('gold'), farm: farmRate() }, travail);
  for (const k of Object.keys(g)) { g[k] = Math.min(g[k], Math.max(0, stockMax(k) - Math.floor(S.res[k]))); if (!(g[k] > 0)) delete g[k]; } // l'absence remplit les réserves, elle ne les dépasse pas
  if (!Object.keys(g).length) return;
  for (const k in g) { S.res[k] += g[k]; S.stat[k] = (S.stat[k] || 0) + g[k]; }
  absenceNote = 'Pendant vos ' + dureeTexte(Math.min(HORS_LIGNE.max, absent)) + ' d\'absence · ' + gainTexte(g);
  S.t = Date.now(); save();
}

async function start() {
  resize(); boot();
  if (!HEADLESS) { await loadSprites(); buildBar(); }
  centerCam(); offline(); showQuest(); hud();
  $('#loading').remove();
  if (bootNote) setTimeout(() => toast(bootNote), 600);
  if (absenceNote) setTimeout(() => toast(absenceNote), bootNote ? 3400 : 600);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else last = performance.now(); });
  window.addEventListener('pagehide', save);
  netSync(true);
  requestAnimationFrame(frame);
  window.__roe = { // crochets pour tests/scenarios.js
    S: () => S, W: () => W, units: () => units, carts: () => carts, foes: () => foes, props: () => props, occ: () => occ, trader: () => trader,
    explored: () => explored, visible: () => visible, sel: () => ({ sel, selU }),
    B, U, N, PC, EC, NODE, TECH, T, hpOf, atkOf, bmax, sndCount, SND, lineTiles, startPlacing, setGhost, confirmPlacing, findPath, isMuted: () => muted, key, cam, toTile, toScreen, select, setScene, startRaid, spawnTrader, doTrade, sendMarch, draw, stored, tap, order, selectBox,
    spawn, spread, addFoe, placeBuilding, orderGather, orderFarm, orderMove, orderAttack, orderBuild, see, age, popUsed, popCap, armyCount, snapshot,
    issue, applyCmd, replaySiege, settle, judge, AGE_COST, AGE_TIME, BUILD_ORDER,
    // mode connecté : branchement du lien, application des stocks officiels, recensement des troupes, passage au royaume « serveur »
    STOCK, ENTRETIEN, ENTRETIEN_GARDE, stockMaxDe, stockMax, entretienParMinute, absent: (sec) => { for (let t = sec; t > 0; t -= 5) tick(Math.min(5, t), true); }, // essais : le temps d'une absence (chantiers et formations avancent, rien d'autre)
    autonomie: (on, essai) => { if (on !== undefined) autoVill = !!on; if (essai !== undefined) autoEssai = !!essai; return autoVill; }, AUTO,
    triche, actions, free, done: (b) => done(b), afford, farmers, idleVillagers, TECH_ACQUISE: (id) => !!T(id),
    EVENTS, CALENDRIER, EV_STATS, evenementLe, evenementAn, HORS_LIGNE, gainAbsence, dureeTexte, gainTexte, absenceNote: () => absenceNote,
    evenement: { actif: EV, etat: () => evEtat(), avance: evAvance, prendre: evPrendre,
      officiel(e) { // mode connecté : compteurs, base et récompenses déjà prises, tels que le serveur les tient
        if (!EV || !e) return; const o = e.ev && e.ev.id === EV.id ? e.ev : null;
        evOff = o ? { id: o.id, an: o.an, base: o.base, pris: o.pris, stat: e.stat || {} } : null;
        if (o) { const l = evEtat(); if (l.an === o.an) for (const i of o.pris) if (!l.pris.includes(i)) l.pris.push(i); }
      } },
    lier(o) { lien = o; }, afterSwitch, toast,
    depuisOfficiel(e, maintenant) { // rebâtit le royaume affiché à partir de l'état officiel : même carte, mêmes bâtiments, mêmes effectifs sur tous les appareils
      const st = newState(); st.seed = e.graine; st.faction = S.faction; st.quest = S.quest; st.raid = S.raid; st.stat = S.stat;
      for (const k of RES) st.res[k] = e.res[k];
      for (const k of e.tech || []) if (TECH[k]) st.tech[k] = 1;
      st.b = e.b.filter((b) => B[b.type]).map((b, i) => { const reste = Math.max(0, (b.fin - maintenant) / 1000), d = B[b.type]; return { id: i + 1, type: b.type, x: b.x, y: b.y, lvl: 1, hp: reste > 0 ? Math.round(d.hp * 0.25) : d.hp, left: reste > 0 ? Math.min(d.time, reste * 3) : 0, total: d.time || 0, q: [] }; });
      st.b.sort((a, b) => (b.type === 'donjon') - (a.type === 'donjon')); st.b.forEach((b, i) => { b.id = i + 1; }); st.nid = st.b.length + 1; st.b[0].lvl = e.age;
      st.hero.lvl = (e.heros && e.heros.niv) || 1; st.hero.xp = (e.heros && e.heros.xp) || 0;
      st.quest = Math.max(S.quest, e.quete || 0); st.w.wins = e.victoires || 0; st.w.fort = e.forts || 0;
      for (const k in e.vaincus || {}) st.w.nodes[k] = { k: e.vaincus[k], until: (e.repos && e.repos[k]) || 0 };
      const liste = []; for (const u of ['villageois', 'lancier', 'archer', 'catapulte']) for (let i = 0; i < (e.unites[u] || 0); i++) liste.push(u);
      st.units = [];
      const veille = lien; lien = null; // la reconstruction ne doit émettre aucune commande
      init(st); spread(PC[0] + 1, PC[1] + 3, liste.length).forEach((c, i) => spawn(liste[i], c[0], c[1]));
      lien = veille; syncCarts(); see(); afterSwitch(); save();
    },
    detruire: (b) => destroyB(b),
    rivaux(l) { if (W) { W.remote = l; setRivals(); if (scene === 'world') refresh(); } },
    marches: () => S.w.marches,
    marche(id, off) { // réponse du serveur à un ordre d'expédition : résultat officiel, ou refus (l'armée rentre aussitôt)
      const m = S.w.marches.find((x) => x.id === id && x.srv); if (!m) return;
      if (off) { m.off = off; m.total = Math.max(1, Math.round((off.arrivee - off.depart) / 1000)); save(); } else marchHome(m, 'Expédition refusée par le serveur : l\'armée rentre');
    },
    heros(h) { if (h && !S.w.marches.some((m) => m.hero)) { S.hero.lvl = h.niv || 1; S.hero.xp = h.xp || 0; } },
    reconcilier(e, maintenant, o) { // aligne bâtiments, recherches, âge et effectifs sur l'état officiel, sans déplacer ce qui est déjà juste
      if (siege) return { manque: false, n: 0 };
      let n = 0, manque = false;
      const cle = (b) => b.type + ':' + b.x + ':' + b.y, off = new Map(e.b.filter((b) => B[b.type]).map((b) => [cle(b), b])), ici = new Map(S.b.map((b) => [cle(b), b]));
      for (const b of S.b.slice()) if (!off.has(cle(b)) && b.type !== 'donjon') { mark(b, null); S.b.splice(S.b.indexOf(b), 1); if (sel === b) sel = null; n++; }
      for (const [k, ob] of off) if (!ici.has(k)) { const d = B[ob.type], reste = Math.max(0, (ob.fin - maintenant) / 1000), b = { id: S.nid++, type: ob.type, x: ob.x, y: ob.y, lvl: 1, hp: reste > 0 ? Math.round(d.hp * 0.25) : d.hp, left: reste > 0 ? Math.min(d.time, reste * 3) : 0, total: d.time || 0, q: [] }; S.b.push(b); mark(b, b); n++; }
      for (const k of e.tech || []) if (TECH[k] && !S.tech[k]) { S.tech[k] = 1; n++; }
      if ((e.quete || 0) > S.quest) { S.quest = e.quete; showQuest(); }
      for (const k in e.vaincus || {}) { const l = S.w.nodes[k] || {}; if ((l.k || 0) < e.vaincus[k]) { S.w.nodes[k] = { k: e.vaincus[k], until: Math.max(l.until || 0, (e.repos && e.repos[k]) || 0) }; n++; } }
      if (e.age > age()) { S.b[0].lvl = e.age; if (S.b[0].up) { S.b[0].up = false; S.b[0].left = 0; } n++; }
      const types = o && o.armee ? ['villageois', 'lancier', 'archer', 'catapulte'] : ['villageois'];
      for (const t of types) {
        const attendu = (e.unites[t] || 0) + (e.file || []).filter((q) => q.u === t).length;
        const vivants = units.filter((u) => u.type === t), files = []; for (const b of S.b) b.q.forEach((q) => { if (q.u === t) files.push([b, q]); });
        let ecart = vivants.length + files.length - attendu;
        for (; ecart > 0 && files.length; ecart--, n++) { const [b, q] = files.pop(); b.q.splice(b.q.indexOf(q), 1); } // d'abord les formations que le serveur n'a pas retenues
        if (ecart > 0) { const c = { x: PC[0], y: PC[1] }; vivants.sort((a, b) => (a.ord.k === 'idle' ? 0 : 1) - (b.ord.k === 'idle' ? 0 : 1) || dist(b, c) - dist(a, c)); for (; ecart > 0 && vivants.length; ecart--, n++) kill(vivants.shift(), true); }
        if (ecart < 0) { if (o && o.confiance) { const ring = ringOf(S.b[0]); for (; ecart < 0; ecart++, n++) { const p = pickOne(ring) || nearFree(PC[0], PC[1] + 2); spawn(t, p[0], p[1]); } } else manque = true; }
      }
      if (n) { syncCarts(); repath(); see(); hudHtml = ''; hud(); refresh(); save(); }
      return { manque, n };
    },
    signature() { return S.b.map((b) => b.type + ':' + b.x + ':' + b.y).sort().join('|'); },
    officiel(res) { for (const k of RES) if (Number.isFinite(res[k])) S.res[k] = res[k]; hudHtml = ''; hud(); },
    compte() { const c = { villageois: 0, lancier: 0, archer: 0, catapulte: 0 }; for (const u of units) if (u.type in c) c[u.type]++; for (const m of S.w.marches) for (const k in m.units) if (k in c) c[k] += m.units[k]; return c; },
    // Règles rejouées par le serveur pour le royaume officiel. Chaque appel pose son propre état et son propre tirage, puis les retire.
    offresMarchand(graine) { rng0 = rng(graine); const o = tradeOffers(); rng0 = null; return o; },
    carte(graine, vaincus) { // lieux de la carte du monde d'un royaume : identifiant, type, niveau, garnison, butin, trajet
      const keep = S, st = newState(); st.seed = graine; st.w.nodes = {}; for (const k in vaincus || {}) st.w.nodes[k] = { k: vaincus[k] };
      S = st; genWorld();
      const out = W.nodes.map((n) => ({ id: n.id, type: n.type, niveau: nodeLvl(n), garnison: garrison(n), butin: lootOf(n), trajet: travelTime(n) }));
      S = keep; if (keep) genWorld();
      return out;
    },
    expedition(o) { // o = { graine, vaincus, noeud, armee, heros, herosNiv, tech, tirage } : bataille calculée, résultat seulement
      const keep = S, st = newState(); st.seed = o.graine; st.hero.lvl = o.herosNiv || 1; st.w.nodes = {};
      for (const k in o.vaincus || {}) st.w.nodes[k] = { k: o.vaincus[k] };
      for (const k of o.tech || []) if (TECH[k]) st.tech[k] = 1;
      S = st; genWorld();
      const n = W.nodes.find((x) => x.id === o.noeud); let res = null;
      if (n) { rng0 = rng(o.tirage); const b = battle(o.armee, n, !!o.heros); rng0 = null; res = { type: n.type, niveau: nodeLvl(n), trajet: travelTime(n), victoire: b.win, restants: b.left, pertes: b.lost, tues: b.killed, butin: b.win ? lootOf(n) : null }; }
      S = keep; if (keep) genWorld();
      return res;
    },
    primesQuetes: () => QUESTS.map((q) => q.gold), // or de chaque objectif, dans l'ordre
    entrainement(lvl) { const snap = botSnap(lvl); return { snap, loot: lootable(snap) }; }, // royaume d'entraînement d'un niveau donné, et son butin
    ecoRates(list) { // cadences maximales de l'économie pour un jeu de recherches donné : sert au serveur à borner les récoltes
      const keep = S.tech; S.tech = {}; for (const k of list || []) if (TECH[k]) S.tech[k] = 1;
      const r = { carry: carryCap(), food: 1 / gatherTime('food'), wood: 1 / gatherTime('wood'), stone: 1 / gatherTime('stone'), gold: 1 / gatherTime('gold'), farm: farmRate() };
      S.tech = keep; return r;
    }, RES, UNITS, STEP, SIEGE_TICKS, LOG_MAX,
    setStore: (st) => { store = st; bakT = 0; saveWarned = false; if (!st) slot = 'local'; }, switchSlot, slot: () => slot, save, boot, bootNote: () => bootNote, parseSave, importSave, beginSiege, lastSiege: () => lastSiege, power, keys: { SAVE_KEY, BAK_KEY, BROKEN_KEY },
    pick: (p) => { pick = p; }, rivals: () => W.rivals, siege: () => siege, launchSiege, endSiege, botSnap, snapNet, applyInbox, scene: () => scene,
    clear(x0, y0, x1, y1) { for (const p of props.slice()) if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) { occ.delete(key(p.x, p.y)); props.splice(props.indexOf(p), 1); } explored.fill(1); repath(); }, setSel: (l) => { sel = null; selU = l; refresh(); },
    sim(sec, each) { const st = siege ? STEP : 0.1; for (let n = Math.round(sec / st); n > 0; n--) { simulate(st); if (each && each() === false) return; } },
    reset(seed, keep) {
      const s = keep || newState(); if (!keep) { s.seed = seed; s.raid.t = 1e9; s.trade.t = 1e9; }
      scene = 'home'; init(s);
    },
    place(type, built, near) { // pose un bâtiment sur la première tuile libre près du donjon (ou de near)
      const o = near || [PC[0] + 1, PC[1] + 1];
      for (let r = 2; r < 12; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (free(type, o[0] + i, o[1] + j)) {
        const b = placeBuilding(type, o[0] + i, o[1] + j, true);
        if (built) { b.left = 0; b.hp = bmax(b); syncCarts(); repath(); }
        return b;
      }
      return null;
    },
  };
  if (EV) { const sc = document.createElement('script'); sc.src = 'js/evenement.js'; document.body.appendChild(sc); } // extension de saison : chargée seulement pendant l'événement
  if (!TEST && !HEADLESS && (/[?&]connecte\b/.test(location.search) || /^#warlike_app_code=/.test(location.hash))) { /* le second cas : retour de la connexion par compte WarLike */ const sc = document.createElement('script'); sc.src = 'js/connecte.js'; document.body.appendChild(sc); } // mode connecté expérimental : jamais chargé sans ce paramètre
  if (!TEST && !HEADLESS && /[?&]triche\b/.test(location.search)) { const sc = document.createElement('script'); sc.src = 'js/triche.js'; document.body.appendChild(sc); } /* outils de test, royaume hors ligne seulement */
  if (TEST && !HEADLESS) { const sc = document.createElement('script'); sc.src = DUEL ? 'tests/duel.js' : 'tests/scenarios.js'; document.body.appendChild(sc); }
}
window.__roeReady = start();
})();

  await window.__roeReady;
  return window.__roe;
}
