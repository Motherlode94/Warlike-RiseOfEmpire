// Intelligence économique (ROE.07.A) : mêmes règles que le joueur, pénuries, menaces, reconstruction, profils. node tests/ia.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../server/roe-sim.js';
import { creerIA, PROFILS } from '../js/ia-eco.mjs';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
async function partie(profil, graine = 4242) { // royaume neuf, carte et tirage fixés
  const R = await makeEngine(); let a = graine;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  R.setStore(null); R.boot(); return { R, ia: creerIA(R, profil) };
}
const jouer = (R, ia, s, chaque) => { for (let t = 0; t < s; t += 2) { R.sim(2); ia.decider(2); if (chaque) chaque(t); } };

// 1. l'IA ne peut agir que par les actions du joueur : son code ne touche ni aux stocks ni aux raccourcis d'essai
const code = readFileSync(new URL('../js/ia-eco.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
for (const interdit of ['.res[k] =', '.res[k] +=', '.res[k] -=', 'R.place(', 'placeBuilding', 'R.spawn', '.hp =', '.left =', 'R.pay', 'popCap =']) ok(!code.includes(interdit), 'le code de l\'IA n\'utilise pas : ' + interdit);
ok(code.includes('R.actions.construire') && code.includes('R.actions.former') && code.includes('R.actions.rechercher') && code.includes('R.actions.age'), 'elle passe par les quatre actions du joueur');

// 2. chaque profil développe son royaume sans jamais dépenser ce qu'il n'a pas
const a15 = {};
for (const p of Object.keys(PROFILS)) {
  const { R, ia } = await partie(p); let pire = 0, surpop = 0;
  jouer(R, ia, 1200, () => { for (const k of R.RES) pire = Math.min(pire, R.S().res[k]); if (R.S().b.some((b) => b.q.length > 5)) surpop++; });
  const e = ia.etat(); a15[p] = e;
  ok(pire >= 0, p + ' : aucun stock négatif en 20 minutes (au plus bas : ' + pire + ')');
  ok(surpop === 0, p + ' : aucune file de formation au-delà de la limite du jeu');
  ok(e.age >= 2 && e.villageois >= 12, p + ' : âge II et douze villageois au moins en 20 minutes (' + JSON.stringify(e).slice(0, 90) + ')');
  ok(ia.compte.decisions > 20 && ia.compte.refus <= ia.compte.decisions * 0.2, p + ' : ses décisions respectent les règles (' + ia.compte.refus + ' refus sur ' + ia.compte.decisions + ')');
  ok(R.S().raid.n >= 2 && R.S().raid.rep >= R.S().raid.n - 1, p + ' : raids repoussés (' + R.S().raid.rep + ' sur ' + R.S().raid.n + ')');
}
// 3. profils distincts
ok(PROFILS.militaire.armee[1] > PROFILS.batisseur.armee[1] && PROFILS.prudent.reserve > PROFILS.batisseur.reserve && PROFILS.batisseur.villageois[3] > PROFILS.militaire.villageois[3], 'quatre profils aux priorités différentes');
ok(new Set(Object.values(a15).map((e) => JSON.stringify(e))).size === 4, 'quatre profils, quatre royaumes différents après 20 minutes');

// 4. pénurie : la nourriture tombe à zéro, les villageois y sont renvoyés
{ const { R, ia } = await partie('equilibre'); jouer(R, ia, 420);
  R.S().res.food = 0; R.S().res.wood = 5000; R.S().res.stone = 5000; R.S().res.gold = 5000; jouer(R, ia, 120);
  const r = ia.etat().repartition, autres = Math.max(r.wood || 0, r.stone || 0, r.gold || 0);
  ok((r.food || 0) > autres, 'pénurie de nourriture : la nourriture devient le premier poste (' + JSON.stringify(r) + ')'); }

// 5. reconstruction : fermes et maisons abattues sont rebâties
{ const { R, ia } = await partie('equilibre'); jouer(R, ia, 600);
  const avant = { ferme: R.S().b.filter((b) => b.type === 'ferme').length, maison: R.S().b.filter((b) => b.type === 'maison').length };
  for (const b of R.S().b.filter((x) => x.type === 'ferme' || x.type === 'maison')) R.detruire(b);
  ok(!R.S().b.some((b) => b.type === 'ferme' || b.type === 'maison') && avant.ferme >= 1 && avant.maison >= 1, 'fermes et maisons abattues');
  jouer(R, ia, 300);
  ok(R.S().b.some((b) => b.type === 'ferme') && R.S().b.filter((b) => b.type === 'maison').length >= 2, 'reconstruction en cinq minutes : ' + R.S().b.map((b) => b.type).join(',')); }

// 6. menace : l'armée suit la force des raids
{ const { R, ia } = await partie('batisseur'); jouer(R, ia, 300); const calme = ia.etat().armee;
  R.S().raid.n = 5; R.S().raid.t = 400; jouer(R, ia, 390); // des éclaireurs annoncent des raids plus forts ; le prochain arrive dans un peu plus de six minutes
  ok(ia.etat().armee > calme + 4, 'raids plus forts : l\'armée grossit, même chez le bâtisseur (' + calme + ' puis ' + ia.etat().armee + ')'); }

// 6 bis. marchand : le surplus part contre ce qui manque, jamais l'inverse
{ const { R, ia } = await partie('equilibre'); jouer(R, ia, 300); const S = R.S();
  S.res.wood = 1900; S.res.stone = 20; S.res.food = 1900; S.res.gold = 1900; R.spawnTrader();
  const t = R.trader(); t.state = 'stay'; t.offers = [{ a: 'wood', n: 100, b: 'stone', m: 60, left: 3 }, { a: 'stone', n: 10, b: 'wood', m: 50, left: 3 }, { a: 'food', n: 100, b: 'gold', m: 40, left: 3 }];
  const p0 = S.res.stone; ia.decider(2);
  ok(t.offers[0].left < 3 && S.res.stone > p0, 'marchand : le bois en surplus est échangé contre la pierre qui manque (' + JSON.stringify(t.offers.map((o) => o.left)) + ')');
  ok(t.offers[1].left === 3, 'marchand : la ressource rare n\'est jamais vendue');
  ok(t.offers[2].left === 3, 'marchand : pas d\'échange quand ce qui est offert ne manque pas'); }

// 7. même carte, même tirage : même partie
{ const a = await partie('prudent'); jouer(a.R, a.ia, 600); const b = await partie('prudent'); jouer(b.R, b.ia, 600);
  ok(JSON.stringify(a.ia.etat()) === JSON.stringify(b.ia.etat()), 'partie reproductible'); }
console.log('intelligence économique : ' + n + ' contrôles réussis');
