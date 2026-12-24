// Contrôles du service en ligne hors navigateur, moteur du jeu compris : node tests/api.test.mjs
// Couvre les sessions d'assaut, la validation des armées, le rejeu par le serveur, les requêtes rejouées et la concurrence.
import { handle } from '../functions/api/[[route]].js';
import { makeEngine } from '../server/roe-sim.js';
import assert from 'node:assert/strict';

const store = new Map(); let writes = 0, lag = 0;
const wait = () => (lag ? new Promise((r) => setTimeout(r, Math.random() * lag)) : null);
const KV = { // stockage factice ; avec lag, chaque accès prend un temps aléatoire pour entrelacer les requêtes parallèles
  get: async (k, t) => { await wait(); return store.has(k) ? (t === 'json' ? JSON.parse(store.get(k)) : store.get(k)) : null; },
  put: async (k, v) => { await wait(); writes++; store.set(k, v); }, delete: async (k) => { await wait(); store.delete(k); } };
const call = async (route, body, now) => { const r = await handle(route, body, KV, now); return { status: r.status, ...(await r.json()) }; };
const peek = (id) => JSON.parse(store.get('p:' + id));
const R = await makeEngine();
let t = 1e12, checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; }, eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

// royaume du défenseur : celui d'un vrai moteur, pour que le rejeu ait un sens
const kingdom = (res, age) => { const s = R.botSnap(2); s.res = { food: res, wood: res, stone: res, gold: res }; s.age = age; delete s.soft; return s; };
const attacker = (age = 3) => ({ seed: 5, gone: [], b: [['donjon', 10, 10], ['caserne', 13, 13]].concat(Array.from({ length: 8 }, (_, i) => ['maison', 16 + i, 4])), army: { lancier: 0, archer: 0, catapulte: 0 }, res: { food: 100, wood: 100, stone: 100, gold: 100 }, tech: ['lames', 'cuir', 'DROP TABLE', 'ingenierie'], age, hero: 2 });
const ARMY = { lancier: 22, archer: 8, catapulte: 3 };
const all = Array.from({ length: 80 }, (_, i) => i + 1);

// --- inscription, publication, cibles
eq((await call('register', { name: 'ab' }, t)).status, 400);
const a = await call('register', { name: '<b>Alice</b> du Nord' }, t), b = await call('register', { name: 'Bob' }, t), c = await call('register', { name: 'Carole' }, t);
eq(a.name, 'bAlice/b du Nord', 'balises retirées du nom');
const A = { id: a.id, token: a.token }, B = { id: b.id, token: b.token }, C = { id: c.id, token: c.token };
eq((await call('sync', { id: a.id, token: 'faux', snap: attacker() }, t)).status, 401);
await call('sync', { ...A, name: a.name, power: 300, snap: attacker(), changed: true }, t);
await call('sync', { ...B, name: 'Bob', power: 280, snap: kingdom(4000, 3), changed: true }, t);
await call('sync', { ...C, name: 'Carole', power: 290, snap: attacker(), changed: true }, t);
const w0 = writes;
await call('sync', { ...A, snap: attacker(), changed: false }, t + 1000);
await call('sync', { ...A, snap: attacker(), changed: true }, t + 2000);
eq(writes, w0, 'aucune écriture si rien n\'a changé ou avant 5 minutes');
const tg = await call('targets', A, t);
ok(tg.targets.some((x) => x.name === 'Bob') && !('token' in tg.targets[0]) && !('snap' in tg.targets[0]), 'la liste des cibles ne divulgue ni jeton ni royaume');

// --- l'ancien résultat déclaré par le navigateur n'existe plus
eq((await call('result', { ...A, target: b.id, stars: 3, loot: { food: 9999, wood: 9999, stone: 9999, gold: 9999 } }, t)).status, 410, 'un résultat déclaré est refusé');
eq((await call('scout', { ...A, target: b.id }, t)).status, 410);
ok(!peek(b.id).inbox.length && !peek(b.id).shield, 'un résultat déclaré n\'a aucun effet sur la cible');

// --- ROE.04b : validation de l'armée à l'ouverture de session
const start = (who, army, extra = {}, now = t) => call('assault/start', { ...who, target: b.id, army, hero: false, snap: attacker(), ...extra }, now);
eq((await start(A, { lancier: 0 })).status, 400, 'armée vide refusée');
eq((await start(A, { lancier: 50, archer: 50 })).status, 400, 'armée au-delà de la population refusée');
eq((await start(A, { lancier: 5, catapulte: 2 }, { snap: attacker(2) })).status, 400, 'catapultes refusées avant l\'âge III');
eq((await start(A, { lancier: 5 }, { hero: true, snap: attacker(1) })).status, 400, 'chevalier refusé à l\'âge I');
eq((await start(A, ARMY, { target: a.id })).status, 400, 'on ne s\'attaque pas soi-même');
eq((await start(A, ARMY, { target: 'inconnu00000' })).status, 404);
eq((await start({ id: a.id, token: b.token }, ARMY)).status, 401, 'jeton d\'un autre refusé');
ok(!peek(b.id).lock, 'aucun refus ne verrouille la cible');

// --- ROE.04a : session authentifiée
const s1 = await start(A, { lancier: 22.9, archer: 8, catapulte: 3, dragon: 99 });
eq(s1.status, 200); eq(s1.army, ARMY, 'armée normalisée par le serveur'); eq(s1.tech, ['lames', 'cuir'], 'recherches filtrées : nom inconnu retiré, et ingénierie retirée faute du bâtiment qui la porte');
ok(/^[a-f0-9]{32}$/.test(s1.sid) && s1.seed > 0 && s1.snap.b.length === kingdom(1, 3).b.length, 'session, graine et royaume figé fournis');
eq(s1.loot, { food: 1000, wood: 1000, stone: 1000, gold: 1000 }, 'butin possible : 25 % de 4000, plafond de l\'âge III');
eq((await start(C, ARMY)).status, 409, 'cible déjà attaquée : un second assaillant est refusé');
eq((await start(A, ARMY, {}, t + 60e3)).status, 429, 'pas de seconde session sur la même cible : pas de nouvelle graine à la demande');
const log = [{ t: 0, k: 'a', u: all, b: 2 }];
eq((await call('assault/finish', { ...C, sid: s1.sid, log }, t + 200e3)).status, 403, 'la session d\'un autre joueur est refusée');
eq((await call('assault/finish', { ...A, sid: 'f'.repeat(32), log }, t + 200e3)).status, 410, 'session inconnue refusée');
eq((await call('assault/finish', { ...A, sid: '../p:' + b.id, log }, t + 200e3)).status, 400, 'identifiant de session mal formé refusé');

// --- ROE.04b : journal d'ordres
for (const bad of [null, 'x', [{ t: -1, k: 'a', u: [1], b: 2 }], [{ t: 5, k: 'a', u: [1], b: 2 }, { t: 2, k: 's', u: [1] }], [{ t: 0, k: 'gagne', u: [1] }], [{ t: 0, k: 'a', u: ['1'], b: 2 }], [{ t: 0, k: 'm', u: [1], x: 1.5, y: 2 }], Array.from({ length: 601 }, () => ({ t: 0, k: 's', u: [1] }))])
  eq((await call('assault/finish', { ...A, sid: s1.sid, log: bad }, t + 200e3)).status, 400, 'journal refusé : ' + JSON.stringify(bad).slice(0, 50));
eq((await call('assault/finish', { ...A, sid: s1.sid, log: [{ t: 3000, k: 'end' }] }, t + 10e3)).status, 400, 'journal en avance sur l\'horloge refusé');
ok(!peek(b.id).inbox.length, 'aucun journal refusé n\'a d\'effet');

// --- ROE.04c : le serveur rejoue et son résultat fait foi
const expect = R.replaySiege({ snap: s1.snap, loot: s1.loot, army: s1.army, hero: false, tech: s1.tech, age: s1.age, heroLvl: s1.heroLvl, seed: s1.seed, log });
const again = R.replaySiege({ snap: s1.snap, loot: s1.loot, army: s1.army, hero: false, tech: s1.tech, age: s1.age, heroLvl: s1.heroLvl, seed: s1.seed, log });
eq(expect, again, 'le rejeu est déterministe');
ok(expect.stars >= 2, 'cette armée doit abattre le donjon (étoiles : ' + expect.stars + ')');
const other = R.replaySiege({ snap: s1.snap, loot: s1.loot, army: s1.army, hero: false, tech: s1.tech, age: s1.age, heroLvl: s1.heroLvl, seed: s1.seed + 1, log });
ok(JSON.stringify(other) !== JSON.stringify(expect), 'une autre graine donne un autre combat');
// un tricheur ajoute des champs de victoire : ils sont ignorés
const f1 = await call('assault/finish', { ...A, sid: s1.sid, log, stars: 3, loot: { food: 9999, wood: 9999, stone: 9999, gold: 9999 }, left: { lancier: 60 } }, t + 200e3);
eq(f1.status, 200); eq([f1.stars, f1.loot, f1.left, f1.ticks], [expect.stars, expect.loot, expect.left, expect.ticks], 'résultat officiel = rejeu du serveur, pas la déclaration du navigateur');
const cap = Math.floor(1000 * expect.stars / 3);
eq(f1.loot.food, cap); eq(f1.trophies, 10 * expect.stars);
let pb = peek(b.id);
eq(pb.inbox.length, 1); eq(pb.inbox[0].loot, f1.loot); eq(pb.snap.res.food, 4000 - cap); ok(pb.shield > t && !pb.lock, 'bouclier posé, verrou levé');

// --- ROE.04d : requêtes rejouées
const f2 = await call('assault/finish', { ...A, sid: s1.sid, log: [] }, t + 210e3); // même session, autre journal
eq([f2.stars, f2.loot, f2.trophies], [f1.stars, f1.loot, f1.trophies], 'une requête rejouée relit le premier résultat');
for (let i = 0; i < 5; i++) await call('assault/finish', { ...A, sid: s1.sid, log }, t + 220e3 + i);
pb = peek(b.id);
eq([pb.inbox.length, pb.snap.res.food, peek(a.id).trophies], [1, 4000 - cap, 10 * expect.stars], 'butin, attaque et trophées comptés une seule fois');
const sy = await call('sync', { ...B, snap: kingdom(4000 - cap, 3), changed: false }, t + 230e3);
eq(sy.inbox.length, 1); eq((await call('sync', { ...B, snap: kingdom(1, 3), changed: false }, t + 231e3)).inbox.length, 0, 'la boîte est remise une fois');
await call('assault/finish', { ...A, sid: s1.sid, log }, t + 240e3);
eq(peek(b.id).inbox.length, 0, 'rejouer après la remise ne recrée pas l\'attaque');
eq((await start(C, ARMY, {}, t + 250e3)).status, 409, 'bouclier respecté');

// --- un assaut sans ordre, ou abandonné : pas de victoire gratuite
t += 2 * 3600e3;
const s2 = await start(C, ARMY);
const f3 = await call('assault/finish', { ...C, sid: s2.sid, log: [{ t: 0, k: 'end' }] }, t + 60e3);
eq([f3.stars, f3.loot.gold, f3.left], [0, 0, ARMY], 'retraite immédiate : rien gagné, rien perdu');
ok(!peek(b.id).shield || peek(b.id).shield < t, 'un assaut repoussé ne donne pas de bouclier');
t += 3600e3;
const s3 = await start(C, ARMY);
eq((await call('assault/finish', { ...C, sid: s3.sid, log }, t + 901e3)).status, 410, 'session expirée refusée');
eq(peek(b.id).inbox.length, 1, 'une session expirée n\'a aucun effet');
eq((await start(A, ARMY, {}, t + 902e3)).status, 200, 'le verrou d\'une session expirée ne bloque plus la cible');

// --- ROE.04e : concurrence
t += 4 * 3600e3; lag = 4;
store.set('p:' + b.id, JSON.stringify({ ...peek(b.id), inbox: [], shield: 0, lock: null, snap: kingdom(4000, 3) }));
store.set('p:' + c.id, JSON.stringify({ ...peek(c.id), last: {} }));
const s4 = await start(C, ARMY), trophies0 = peek(c.id).trophies || 0;
const many = await Promise.all(Array.from({ length: 12 }, () => call('assault/finish', { ...C, sid: s4.sid, log }, t + 200e3)));
ok(many.every((x) => x.status === 200) && new Set(many.map((x) => JSON.stringify([x.stars, x.loot, x.left]))).size === 1, 'douze requêtes parallèles : toutes aboutissent au même résultat');
pb = peek(b.id);
const lootC = pb.inbox[0].loot;
eq(pb.inbox.length, 1, 'douze fins d\'assaut simultanées : une seule attaque enregistrée');
eq(pb.snap.res.gold, 4000 - lootC.gold, 'butin retiré une seule fois malgré la concurrence');
eq((peek(c.id).trophies || 0) - trophies0, 10 * pb.inbox[0].stars, 'trophées comptés une seule fois malgré la concurrence');
// même attaque, mais l'attaquant envoie en parallèle des journaux différents pour tenter de cumuler
t += 4 * 3600e3;
store.set('p:' + b.id, JSON.stringify({ ...peek(b.id), inbox: [], shield: 0, lock: null, snap: kingdom(4000, 3) }));
store.set('p:' + c.id, JSON.stringify({ ...peek(c.id), last: {} }));
const s5 = await start(C, ARMY), trophies1 = peek(c.id).trophies || 0;
await Promise.all(Array.from({ length: 12 }, (_, i) => call('assault/finish', { ...C, sid: s5.sid, log: i % 3 ? log : [] }, t + 200e3)));
pb = peek(b.id);
ok(pb.inbox.length === 1 && pb.snap.res.gold === 4000 - pb.inbox[0].loot.gold && pb.inbox[0].loot.gold <= 1000, 'journaux différents en parallèle : une seule attaque, un seul butin, sous le plafond');
ok([0, 10, 20, 30].includes((peek(c.id).trophies || 0) - trophies1), 'journaux différents en parallèle : les trophées d\'un seul assaut');
// deux joueurs ouvrent en même temps une session sur la même cible
t += 4 * 3600e3;
store.set('p:' + b.id, JSON.stringify({ ...peek(b.id), shield: 0, lock: null }));
for (const id of [a.id, c.id]) store.set('p:' + id, JSON.stringify({ ...peek(id), last: {} }));
const race = await Promise.all([start(A, ARMY), start(C, ARMY)]);
const opened = race.filter((x) => x.status === 200);
ok(opened.length >= 1, 'au moins une session ouverte');
for (const [who, s] of [[A, race[0]], [C, race[1]]]) if (s.status === 200) await call('assault/finish', { ...who, sid: s.sid, log }, t + 200e3);
const tot = peek(b.id).inbox.reduce((n, x) => n + x.loot.gold, 0);
ok(tot <= 2 * 1000, 'butin total borné même si deux sessions se chevauchent');
console.log(opened.length === 2 ? '  (limite connue : deux ouvertures strictement simultanées peuvent passer toutes les deux, le stockage KV n\'a pas de verrou)' : '  (ouvertures simultanées : une seule a passé)');
lag = 0;

// --- quitter
await call('leave', B, t);
eq((await call('targets', A, t)).targets.filter((x) => x.id === b.id).length, 0);
eq((await call('sync', { ...B, snap: kingdom(1, 3) }, t)).status, 401);
console.log('service en ligne : ' + checks + ' contrôles passent');
