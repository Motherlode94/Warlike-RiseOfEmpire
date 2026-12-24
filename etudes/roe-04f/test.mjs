import { Miniflare } from 'miniflare';
import { makeEngine } from '../../server/roe-sim.js';
import assert from 'node:assert/strict';
const mf = new Miniflare({ modules: true, modulesRoot: '../..', scriptPath: 'worker.mjs', modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }], compatibilityDate: '2025-11-01',
  durableObjects: { MONDE: { className: 'Monde', useSQLite: true } } });
const call = async (op, body) => { const r = await mf.dispatchFetch('http://x/' + op, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const R = await makeEngine();
const snap = () => { const s = R.botSnap(2); s.res = { food: 4000, wood: 4000, stone: 4000, gold: 4000 }; return s; };
const ARMY = { lancier: 22, archer: 8, catapulte: 3 }, log = [{ t: 0, k: 'a', u: Array.from({ length: 80 }, (_, i) => i + 1), b: 2 }];
let now = 1e12, n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
for (let i = 0; i < 40; i++) await call('publier', { id: 'j' + i, snap: snap() });

// 1. vingt joueurs ouvrent au même instant une session sur la même cible
let r = await Promise.all(Array.from({ length: 20 }, (_, i) => call('ouvrir', { id: 'j' + (i + 1), cible: 'j0', army: ARMY, now })));
const won = r.filter((x) => x.status === 200);
ok(won.length === 1 && r.filter((x) => x.status === 409).length === 19, 'vingt ouvertures simultanées sur une cible : une seule passe, dix-neuf refusées');
const who = 'j' + (r.findIndex((x) => x.status === 200) + 1), sid = won[0].sid;

// 2. panne au milieu de la transaction : rien n'est écrit
r = await call('conclure', { id: who, sid, log, panne: true, now: now + 100e3 });
let st = await call('etat', { id: 'j0' });
ok(r.status === 500 && st.livre.length === 0 && JSON.parse(st.royaume.snap).res.gold === 4000 && st.royaume.verrou_sid === sid, 'panne en pleine transaction : butin, bouclier et verrou restent comme avant');

// 3. douze fins d'assaut simultanées, journaux différents
r = await Promise.all(Array.from({ length: 12 }, (_, i) => call('conclure', { id: who, sid, log: i % 3 ? log : [], now: now + 120e3 })));
st = await call('etat', { id: 'j0' });
const loot = JSON.parse(st.livre[0].butin), me = (await call('etat', { id: who })).royaume;
ok(new Set(r.map((x) => JSON.stringify([x.stars, x.loot]))).size === 1, 'douze fins simultanées avec des journaux différents : un seul et même résultat pour toutes');
ok(st.livre.length === 1 && JSON.parse(st.royaume.snap).res.gold === 4000 - loot.gold && me.trophees === 10 * r[0].stars, 'une seule ligne au grand livre ; réserves, butin et trophées concordent');
ok(st.royaume.verrou_sid === null && (r[0].stars > 0) === (st.royaume.bouclier > now), 'verrou levé à la conclusion, bouclier selon le résultat');

// 4. abandon et expiration
now += 2 * 3600e3;
let a = await call('ouvrir', { id: 'j5', cible: 'j0', army: ARMY, now });
ok((await call('ouvrir', { id: 'j6', cible: 'j0', army: ARMY, now })).status === 409, 'cible verrouillée pendant l\'assaut');
await call('abandonner', { id: 'j5', sid: a.sid, now });
let b2 = await call('ouvrir', { id: 'j6', cible: 'j0', army: ARMY, now });
ok(b2.status === 200, 'abandon : le verrou est libéré tout de suite');
ok((await call('conclure', { id: 'j5', sid: a.sid, log, now })).abandon === true && (await call('etat', { id: 'j0' })).livre.length === 1, 'une session abandonnée ne peut plus rien rapporter');
ok((await call('ouvrir', { id: 'j7', cible: 'j0', army: ARMY, now: now + 901e3 })).status === 200, 'session jamais conclue : le verrou tombe à l\'expiration');
ok((await call('conclure', { id: 'j6', sid: b2.sid, log, now: now + 902e3 })).status === 410, 'la session expirée ne rapporte rien');

// 5. charge : trente assauts en parallèle sur trente cibles
now += 4 * 3600e3;
const open = await Promise.all(Array.from({ length: 15 }, (_, i) => call('ouvrir', { id: 'j' + (10 + i), cible: 'j' + (25 + i), army: ARMY, now })));
ok(open.every((x) => x.status === 200), 'quinze sessions ouvertes en parallèle sur quinze cibles');
const t0 = performance.now();
const fin = await Promise.all(open.map((s, i) => call('conclure', { id: 'j' + (10 + i), sid: s.sid, log, now: now + 100e3 })));
const total = performance.now() - t0;
let sum = 0; for (let i = 0; i < 15; i++) { const s = await call('etat', { id: 'j' + (25 + i) }); sum += s.livre.length; assert.equal(JSON.parse(s.royaume.snap).res.gold, 4000 - JSON.parse(s.livre[0].butin).gold); }
ok(fin.every((x) => x.status === 200) && sum === 15, 'quinze assauts conclus en parallèle : quinze lignes au grand livre, réserves exactes partout');
// 6. même résultat que le moteur hors objet
const one = await call('ouvrir', { id: 'j1', cible: 'j2', army: ARMY, now });
const t1 = performance.now(); const f = await call('conclure', { id: 'j1', sid: one.sid, log, now: now + 100e3 }); const single = performance.now() - t1;
const ref = R.replaySiege({ snap: snap(), loot: { food: 1000, wood: 1000, stone: 1000, gold: 1000 }, army: ARMY, hero: false, tech: [], age: 3, heroLvl: 1, seed: one.seed, log });
ok(f.stars === ref.stars && f.ticks === ref.ticks && JSON.stringify(f.left) === JSON.stringify(ref.left), 'le rejeu dans l\'objet donne le même résultat que le moteur seul');
console.log('prototype : ' + n + ' contrôles passent · un assaut conclu en ' + single.toFixed(0) + ' ms écoulés · quinze en parallèle en ' + total.toFixed(0) + ' ms (un objet traite ses requêtes une à une)');
await mf.dispose();
