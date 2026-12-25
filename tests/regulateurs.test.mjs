// Régulateurs économiques (ROE.06) : capacité de stockage et entretien des armées, dans le jeu et sur le serveur. node tests/regulateurs.test.mjs
import assert from 'node:assert/strict';
import { makeEngine } from '../server/roe-sim.js';
import { royaumeNeuf, avancer, appliquer, absence, entretien } from '../worker/src/economie.mjs';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const R = await makeEngine();
const neuf = () => { let a = 99; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; R.setStore(null); R.boot(); const S = R.S(); S.raid.t = 1e9; S.trade.t = 1e9; return S; };
const bois = () => R.props().filter((p) => p.type === 'sapin' || p.type === 'chene').sort((a, b) => Math.hypot(a.x - R.PC[0], a.y - R.PC[1]) - Math.hypot(b.x - R.PC[0], b.y - R.PC[1]))[0];

// ---- capacité : règle
ok(R.stockMaxDe(1, ['donjon'], 'wood') === 2000 && R.stockMaxDe(4, ['donjon'], 'wood') === 6500, 'capacité de base : 2 000 à l\'âge I, 6 500 à l\'âge IV');
ok(R.stockMaxDe(1, ['scierie'], 'wood') === 4000 && R.stockMaxDe(1, ['scierie'], 'stone') === 2000 && R.stockMaxDe(1, ['carriere'], 'stone') === 3500 && R.stockMaxDe(1, ['carriere'], 'gold') === 3500 && R.stockMaxDe(1, ['ferme', 'ferme'], 'food') === 3000, 'chaque entrepôt agrandit sa ressource');
for (let a = 1; a <= 3; a++) for (const k of R.RES) ok(R.stockMaxDe(a, [], k) >= (R.AGE_COST[a][k] || 0) * 2, 'la capacité de l\'âge ' + a + ' couvre largement le passage à l\'âge suivant (' + k + ')');
for (const [id, d] of Object.entries(R.B)) if (d.cost) for (const k of R.RES) ok(R.stockMaxDe(d.age || 1, [], k) >= (d.cost[k] || 0), 'la capacité permet toujours de payer : ' + id);

// ---- capacité : dans le jeu
{ const S = neuf(); for (const u of R.units().filter((x) => x.type === 'villageois')) R.orderGather(u, bois());
  S.res.wood = 1990; R.sim(120); ok(S.res.wood === 2000, 'la récolte s\'arrête à la capacité (2 000), obtenu ' + S.res.wood);
  ok(S.stat.wood > 20, 'le travail reste compté pour les objectifs');
  S.res.wood = 9000; R.sim(60); ok(S.res.wood === 9000, 'un stock déjà supérieur à la capacité n\'est jamais repris');
  S.res.wood = 100; R.sim(60); ok(S.res.wood > 100, 'dès qu\'il y a de la place, la récolte rentre de nouveau'); }

// ---- entretien : dans le jeu
ok(R.entretienParMinute({ lancier: 10, archer: 5, catapulte: 2, villageois: 30 }) === 38, 'dix lanciers, cinq archers, deux catapultes : 38 de nourriture par minute ; les villageois ne coûtent rien');
{ const S = neuf(); for (let i = 0; i < 10; i++) R.spawn('lancier', R.PC[0] + 3, R.PC[1] + 4);
  S.res.food = 500; R.sim(180); ok(Math.abs(S.res.food - 440) <= 1, 'dix lanciers pendant trois minutes : 60 de nourriture, obtenu ' + (500 - S.res.food));
  S.res.food = 130; R.sim(240); ok(S.res.food === 100 && R.units().filter((u) => u.type === 'lancier').length === 10, 'l\'armée ne touche pas aux 100 dernières unités de nourriture (de quoi former deux villageois) et aucun soldat ne part, obtenu ' + S.res.food);
  S.res.food = 40; R.sim(60); ok(S.res.food === 40, 'sous la réserve gardée, rien n\'est prélevé');
  S.res.food = 300; const avant = S.res.food; R.absent(300); ok(S.res.food === avant, 'aucun entretien pendant une absence (cinq minutes hors ligne)'); }

// ---- serveur : mêmes règles, avec ses propres chiffres
const now = 1.8e12;
{ const s = royaumeNeuf(R, now); avancer(R, s, now); s.res.wood = 1990;
  const e = appliquer(R, s, { k: 'recolte', res: { food: 0, wood: 60, stone: 0, gold: 0 } }, now + 120e3);
  ok(!e.refus && s.res.wood === 2000 && e.delta.wood === 10 && s.stat.wood === 60, 'serveur : la récolte créditée s\'arrête à la capacité, le travail reste compté (' + JSON.stringify(e.delta) + ', ' + s.stat.wood + ')');
  s.res.wood = 9000; const e2 = appliquer(R, s, { k: 'recolte', res: { food: 0, wood: 60, stone: 0, gold: 0 } }, now + 240e3);
  ok(s.res.wood === 9000 && !e2.delta.wood, 'serveur : un stock supérieur à la capacité n\'est ni augmenté ni repris'); }
{ const s = royaumeNeuf(R, now); avancer(R, s, now); s.mix = { food: 0, wood: 1, stone: 0, gold: 0 }; s.res.wood = 1900;
  const f = absence(R, s, 8 * 3600, now + 8 * 3600e3);
  ok(f && f.delta.wood === 100 && s.res.wood === 2000, 'serveur : huit heures d\'absence remplissent les réserves sans les dépasser (' + JSON.stringify(f && f.delta) + ')');
  ok(absence(R, s, 8 * 3600, now + 16 * 3600e3) === null && s.res.wood === 2000, 'serveur : réserves pleines, l\'absence n\'ajoute rien et ne retire rien'); }
{ const s = royaumeNeuf(R, now); s.unites.lancier = 10; s.res.food = 500;
  const f = entretien(R, s, 180); ok(f && f.delta.food === -60 && s.res.food === 440, 'serveur : dix lanciers, trois minutes de jeu : 60 de nourriture');
  s.res.food = 130; const g = entretien(R, s, 600); ok(g.delta.food === -30 && s.res.food === 100 && s.unites.lancier === 10, 'serveur : la réserve gardée (100) n\'est jamais entamée, aucun soldat retiré');
  ok(entretien(R, s, 600) === null, 'serveur : à la réserve gardée, plus rien n\'est prélevé');
  const paix = royaumeNeuf(R, now); ok(entretien(R, paix, 3600) === null, 'serveur : un royaume sans soldat ne paie rien'); }
console.log('régulateurs économiques : ' + n + ' contrôles réussis');
