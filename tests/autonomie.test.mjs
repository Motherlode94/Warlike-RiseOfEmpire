// Villageois autonomes : un villageois sans tâche se met de lui-même sur la ressource la plus basse.
//   node tests/autonomie.test.mjs
import assert from 'node:assert/strict';
import { makeEngine } from '../server/roe-sim.js';
let n = 0; const ok = (nom, c, vu) => { assert.ok(c, nom + ' — obtenu : ' + JSON.stringify(vu)); n++; };
async function royaume(regler) {
  const R = await makeEngine(); let a = 4242;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  R.setStore(null); R.boot(); R.S().raid.t = 1e9; R.explored().fill(1); for (const u of R.units()) u.ord = { k: 'idle' };
  if (regler) regler(R); return R;
}
const vill = (R) => R.units().filter((u) => u.type === 'villageois');
const sur = (R, k) => vill(R).filter((u) => (k === 'food' && u.ord.k === 'farm') || (u.ord.k === 'gather' && u.ord.res === k)).length;

{ const R = await royaume(); R.autonomie(true, true); Object.assign(R.S().res, { food: 1500, wood: 0, stone: 1500, gold: 1500 });
  R.sim(2); ok('pas de départ avant le délai (le joueur garde la main)', vill(R).every((u) => u.ord.k === 'idle'), vill(R).map((u) => u.ord.k));
  R.sim(4); ok('sans tâche depuis plus de 3 s : tous au travail', vill(R).every((u) => u.ord.k !== 'idle'), vill(R).map((u) => u.ord.k));
  ok('le bois est au plus bas : ils vont au bois', sur(R, 'wood') === vill(R).length, vill(R).map((u) => u.ord.res)); }
{ const R = await royaume(); R.autonomie(true, true); Object.assign(R.S().res, { food: 1500, wood: 1500, stone: 1500, gold: 0 });
  R.sim(6); ok('l\'or est au plus bas : ils vont à l\'or', sur(R, 'gold') === vill(R).length, vill(R).map((u) => u.ord.res));
  ok('jamais au pied de la base ennemie', vill(R).every((u) => Math.hypot(u.ord.p.x - R.EC[0], u.ord.p.y - R.EC[1]) > R.AUTO.ecart)); }
{ const R = await royaume(); R.autonomie(true, true); const S = R.S(); for (const k of ['food', 'wood', 'stone', 'gold']) S.res[k] = 400;
  for (let i = 0; i < 9; i++) R.spawn('villageois', R.PC[0] + 2, R.PC[1] + 3);
  R.sim(8); const rep = ['food', 'wood', 'stone', 'gold'].map((k) => sur(R, k));
  ok('réserves égales : ils se répartissent au lieu d\'aller tous au même endroit', rep.filter((x) => x > 0).length >= 3 && Math.max(...rep) <= 6, rep); }
{ const R = await royaume(); R.autonomie(true, true); const [a, b] = vill(R), pierre = R.props().find((p) => R.NODE[p.type] && R.NODE[p.type][0] === 'stone');
  Object.assign(R.S().res, { food: 1500, wood: 0, stone: 1500, gold: 1500 }); R.orderGather(a, pierre); R.orderMove([b], R.PC[0] + 4, R.PC[1] + 4);
  R.sim(1); ok('un ordre du joueur n\'est jamais remplacé', a.ord.k === 'gather' && a.ord.res === 'stone' && b.ord.k === 'move', [a.ord.k, a.ord.res, b.ord.k]); }
{ const R = await royaume(); R.autonomie(true, true); for (const k of ['food', 'wood', 'stone', 'gold']) R.S().res[k] = R.stockMax(k);
  R.sim(8); ok('toutes les réserves pleines : ils restent au repos', vill(R).every((u) => u.ord.k === 'idle'), vill(R).map((u) => u.ord.k)); }
{ const R = await royaume(); R.autonomie(false, true); R.S().res.wood = 0;
  R.sim(8); ok('réglage coupé : ils attendent les ordres', vill(R).every((u) => u.ord.k === 'idle'), vill(R).map((u) => u.ord.k)); }
{ const R = await royaume(); R.S().res.wood = 0;
  R.sim(8); ok('moteur du serveur et rejeux : jamais d\'autonomie (les assauts rejoués restent identiques)', vill(R).every((u) => u.ord.k === 'idle')); }
{ const R = await royaume(); R.autonomie(true, true); R.S().res.wood = 0; const w0 = R.S().res.wood;
  R.sim(120); ok('la ville vit : deux minutes sans joueur et le bois rentre', R.S().res.wood + R.S().b.reduce((q, b) => q + ((b.store && b.store.wood) || 0), 0) > w0 + 20, R.S().res.wood); }
{ const R = await makeEngine(); let a = 4242; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  R.setStore(null); R.boot(); R.S().raid.t = 1e9; R.autonomie(true, true); for (const u of R.units()) u.ord = { k: 'idle' }; R.S().res.wood = 30;
  R.sim(6); ok('royaume neuf, carte à peine explorée, bois au plus bas : ils trouvent les arbres des alentours', sur(R, 'wood') >= 2, vill(R).map((u) => u.ord.k + ':' + u.ord.res)); }
console.log('villageois autonomes : ' + n + ' contrôles réussis');
