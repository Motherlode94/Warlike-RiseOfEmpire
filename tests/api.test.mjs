// Test du service en ligne hors navigateur : node tests/api.test.mjs
import { handle } from '../functions/api/[[route]].js';
import assert from 'node:assert/strict';

const store = new Map(); let writes = 0;
const KV = { get: async (k, t) => (store.has(k) ? (t === 'json' ? JSON.parse(store.get(k)) : store.get(k)) : null), put: async (k, v) => { writes++; store.set(k, v); }, delete: async (k) => { store.delete(k); } };
const call = async (route, body, now) => { const r = await handle(route, body, KV, now); return { status: r.status, ...(await r.json()) }; };
const snap = (res, age = 2) => ({ seed: 7, gone: [], b: [['donjon', 10, 10], ['tour', 13, 10], ['mur', 12, 12], ['inconnu', 1, 1]], army: { lancier: 4, archer: 2 }, res: { food: res, wood: res, stone: res, gold: res }, tech: ['lames', 'DROP TABLE'], age });
let t = 1e12;

assert.equal((await call('register', { name: 'ab' }, t)).status, 400);
const a = await call('register', { name: '<b>Alice</b> du Nord' }, t), b = await call('register', { name: 'Bob' }, t);
assert.equal(a.name, 'bAlice/b du Nord'); // balises retirées
assert.equal((await call('sync', { id: a.id, token: 'faux', snap: snap(1000) }, t)).status, 401);
await call('sync', { id: a.id, token: a.token, name: a.name, power: 300, faction: '#2f6fc8', snap: snap(1000), changed: true }, t);
await call('sync', { id: b.id, token: b.token, name: 'Bob', power: 280, snap: snap(4000, 3), changed: true }, t);
const w0 = writes;
await call('sync', { id: a.id, token: a.token, snap: snap(1000), changed: false }, t + 1000);
await call('sync', { id: a.id, token: a.token, snap: snap(1200), changed: true }, t + 2000);
assert.equal(writes, w0, 'aucune écriture si rien n\'a changé ou avant 5 minutes');

const tg = await call('targets', { id: a.id, token: a.token }, t);
assert.deepEqual(tg.targets.map((c) => c.name), ['Bob']);
assert.ok(!('token' in tg.targets[0]) && !('snap' in tg.targets[0]), 'la liste ne divulgue ni jeton ni royaume');
const sc = await call('scout', { id: a.id, token: a.token, target: b.id }, t);
assert.deepEqual(sc.loot, { food: 1000, wood: 1000, stone: 1000, gold: 1000 }); // 25 % de 4000, plafond de l'âge 3
assert.equal(sc.snap.b.length, 3); assert.deepEqual(sc.snap.tech, ['lames']);
const rs = await call('result', { id: a.id, token: a.token, target: b.id, stars: 2, loot: { food: 99999, wood: 10, stone: 0, gold: 99999 } }, t);
assert.deepEqual(rs.loot, { food: 666, wood: 10, stone: 0, gold: 666 }); // plafonné aux deux tiers
assert.equal((await call('scout', { id: a.id, token: a.token, target: b.id }, t + 60e3)).status, 409); // bouclier
assert.deepEqual((await call('targets', { id: a.id, token: a.token }, t + 60e3)).targets, []);
const inb = await call('sync', { id: b.id, token: b.token, snap: snap(4000, 3), changed: false }, t + 120e3);
assert.equal(inb.inbox.length, 1); assert.equal(inb.inbox[0].from, a.name); assert.equal(inb.inbox[0].loot.food, 666);
assert.equal((await call('sync', { id: b.id, token: b.token, snap: snap(4000, 3) }, t + 130e3)).inbox.length, 0);
assert.equal((await call('scout', { id: a.id, token: a.token, target: b.id }, t + 3700e3)).status, 200); // bouclier expiré, délai de 30 min passé
await call('leave', { id: b.id, token: b.token }, t + 3700e3);
assert.equal((await call('scout', { id: a.id, token: a.token, target: b.id }, t + 3800e3)).status, 404);
assert.deepEqual((await call('targets', { id: a.id, token: a.token }, t + 3800e3)).targets, []);
console.log('service en ligne : tous les contrôles passent');
