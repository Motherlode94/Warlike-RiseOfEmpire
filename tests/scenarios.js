/* Scénarios de non-régression, joués dans la page : ouvrir index.html?test
 * Chaque scénario repart d'une partie neuve (carte fixe) et fait avancer le temps du jeu en accéléré.
 * Le résultat s'affiche à l'écran : « N scénarios réussis sur N ».
 */
(() => {
'use strict';
const R = window.__roe, SEED = 424242;
const S = () => R.S();
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const total = () => Object.values(S().res).reduce((a, b) => a + b, 0);
const inside = () => R.actors().filter((a) => R.occ().has(R.key(Math.round(a.x), Math.round(a.y)))).length;
const rich = () => { for (const k in S().res) S().res[k] = 5000; };

const tests = [
  ['Chantier : n\'avance pas tant qu\'aucun bâtisseur n\'est sur place', () => {
    const b = R.place('ferme');
    R.sim(0.2);
    ok(b.left === R.B.ferme.time, 'le chantier a avancé sans bâtisseur');
    R.sim(60);
    ok(b.left === 0, 'le chantier n\'est pas terminé après 60 s (reste ' + b.left + ')');
  }],
  ['Bâtisseurs : deux chantiers à la fois, le troisième attend', () => {
    const bs = ['ferme', 'scierie', 'maison'].map((t) => R.place(t));
    R.sim(1);
    const taken = bs.filter((b) => R.actors().some((a) => a.job === b.id)).length;
    ok(R.builderCount() === 2 && taken === 2, taken + ' chantiers pris en charge au lieu de 2');
    ok(bs.some((b) => b.left === b.total), 'le chantier en attente a quand même avancé');
    R.sim(120);
    ok(bs.every((b) => b.left === 0), 'tous les chantiers ne sont pas terminés après 120 s');
  }],
  ['Récolte : un villageois coupe l\'arbre désigné et rapporte le bois au donjon', () => {
    const p = R.props().filter((x) => x.type === 'sapin' || x.type === 'chene').sort((a, b) => Math.hypot(a.x - 10.5, a.y - 10.5) - Math.hypot(b.x - 10.5, b.y - 10.5))[0];
    const wood = S().res.wood, n = R.props().length;
    p.mark = true; S().marks.push(R.key(p.x, p.y));
    R.sim(2);
    ok(S().res.wood === wood, 'le bois est arrivé instantanément');
    R.sim(90);
    ok(R.props().length === n - 1, 'l\'arbre est toujours là');
    ok(S().res.wood >= wood + 25, 'le bois n\'a pas été livré (' + wood + ' → ' + S().res.wood + ')');
  }],
  ['Charrettes : la production reste au bâtiment jusqu\'à la livraison', () => {
    const b = R.place('ferme', true), food = S().res.food;
    R.sim(8);
    ok(R.stored(b) > 5, 'rien en réserve à la ferme');
    ok(S().res.food < food + 8 * 0.3 + 1, 'la nourriture de la ferme est arrivée sans charrette');
    R.sim(120);
    ok(S().res.food > food + 128 * 0.3 + 40, 'aucune livraison en 2 min (' + Math.round(food) + ' → ' + Math.round(S().res.food) + ')');
  }],
  ['Déplacements : personne ne traverse un bâtiment ni un arbre', () => {
    ['maison', 'ferme', 'scierie', 'carriere', 'caserne', 'tour', 'maison', 'ferme'].forEach((t) => R.place(t, true));
    let bad = 0;
    R.sim(150, () => { bad += inside(); });
    ok(bad === 0, bad + ' positions relevées sur une tuile occupée');
  }],
  ['Charrettes : orientées dans le sens de la marche', () => {
    ['ferme', 'scierie', 'carriere', 'ferme'].forEach((t) => R.place(t, true));
    const last = new Map(); let moved = 0, wrong = 0;
    R.sim(150, () => {
      for (const a of R.actors()) if (a.role === 'cart') {
        const p = last.get(a);
        if (p) { const dx = a.x - p[0], dy = a.y - p[1]; if (Math.abs(dx) + Math.abs(dy) > 0.02) { moved++; if ((Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3)) !== a.dir) wrong++; } }
        last.set(a, [a.x, a.y]);
      }
    });
    ok(moved > 200, 'les charrettes ne roulent pas (' + moved + ' pas)');
    ok(wrong <= moved * 0.03, wrong + ' pas sur ' + moved + ' avec une mauvaise orientation');
  }],
  ['Raid : soldats, tour et donjon repoussent les brigands', () => {
    R.place('caserne', true); R.place('tour', true);
    S().army.lancier = 6; S().army.archer = 4; R.sync();
    R.startRaid();
    ok(R.foes().length === 3, 'le premier raid devrait compter 3 brigands');
    let bad = 0;
    R.sim(240, () => { for (const f of R.foes()) { const o = R.occ().get(R.key(Math.round(f.x), Math.round(f.y))); if (o && o.kind !== 'prop') bad++; } return R.foes().length > 0; });
    R.sim(0.3);
    ok(R.foes().length === 0, 'le raid n\'est pas terminé');
    ok(S().raid.rep === 1, 'le raid n\'a pas été compté comme repoussé');
    ok(bad === 0, 'des brigands ont traversé un bâtiment');
  }],
  ['Raid : sans défense, les brigands pillent le donjon puis repartent', () => {
    rich(); S().raid.n = 6;
    const before = total();
    R.startRaid();
    R.sim(300, () => R.foes().length > 0);
    ok(R.foes().length === 0, 'les brigands ne sont jamais repartis');
    ok(total() < before - 50 && S().raid.rep === 0, 'aucun pillage constaté');
  }],
  ['Raid : un convoi chargé peut être pillé', () => {
    const b = R.place('ferme', true);
    b.store = { food: 100 };
    R.sim(20, () => !R.actors().some((a) => a.role === 'cart' && a.cargo));
    const c = R.actors().find((a) => a.role === 'cart' && a.cargo);
    ok(c, 'la charrette n\'a pas chargé');
    S().raid.n = 3; R.startRaid();
    for (const f of R.foes()) { f.x = c.x + 2; f.y = c.y; }
    R.sim(10, () => !!c.cargo);
    ok(!c.cargo, 'le convoi n\'a pas été attaqué');
  }],
  ['Marchand : il arrive, échange une ressource contre une autre, puis repart', () => {
    rich(); R.spawnTrader();
    R.sim(90, () => R.trader().state !== 'stay');
    ok(R.trader().state === 'stay', 'le marchand n\'est pas arrivé au donjon');
    const o = R.trader().offers[0], a = S().res[o.a], b = S().res[o.b];
    ok(R.doTrade(o), 'échange refusé');
    ok(S().res[o.a] === a - o.n && S().res[o.b] === b + o.m && o.left === 2, 'montants de l\'échange incorrects');
    R.select(R.trader()); R.draw(); R.select(null);
    R.sim(200, () => !!R.trader());
    ok(!R.trader(), 'le marchand n\'est jamais reparti');
  }],
  ['Expédition : le chevalier mène l\'armée, victoire, butin et retour', () => {
    S().b[0].lvl = 2; S().army.lancier = 10; S().army.archer = 6; R.sync();
    ok(R.actors().some((a) => a.type === 'chevalier'), 'le chevalier n\'apparaît pas au donjon niveau 2');
    const n = R.W().nodes.filter((x) => x.type === 'camp').sort((a, b) => a.base - b.base)[0], gold = S().res.gold;
    R.pick({ lancier: 10, archer: 6, catapulte: 0, hero: true });
    R.sendMarch(n);
    ok(S().hero.away && S().army.lancier === 0 && !R.actors().some((a) => a.type === 'chevalier'), 'l\'armée et le héros devraient être partis');
    R.sim(200, () => S().w.marches.length > 0);
    document.getElementById('report').close();
    ok(S().w.wins === 1, 'le camp n\'a pas été détruit');
    ok(!S().hero.away && S().hero.xp + S().hero.lvl > 1, 'le héros n\'est pas rentré ou n\'a pas gagné d\'expérience');
    ok(S().army.lancier + S().army.archer > 0 && S().res.gold > gold, 'ni survivants ni butin au retour');
  }],
  ['Sauvegarde : une partie de la version 0.1 se recharge', () => {
    const old = R.migrate({ v: 1, seed: 1, res: { food: 1, wood: 1, stone: 1, gold: 1 }, b: [{ id: 1, type: 'donjon', x: 10, y: 10, lvl: 1, left: 0, q: [] }], nid: 2, gone: [], army: { lancier: 2, archer: 1 }, quest: 3 });
    ok(old.army.catapulte === 0 && old.raid && old.w.marches && old.hero.lvl === 1 && Array.isArray(old.marks) && old.trade, 'champs manquants après migration');
  }],
];

const out = document.createElement('div');
out.id = 'testOut';
out.style.cssText = 'position:fixed;inset:0;z-index:99;overflow:auto;background:rgba(12,20,18,.94);color:#eef3ee;font:15px/1.5 system-ui,sans-serif;padding:20px;-webkit-user-select:text;user-select:text';
document.body.appendChild(out);
let pass = 0, html = '';
for (const [name, fn] of tests) {
  let err = null;
  try { R.reset(SEED); fn(); } catch (e) { err = e; }
  if (!err) pass++;
  html += '<p style="margin:0 0 8px;color:' + (err ? '#ff8a73' : '#7fd26a') + '">' + (err ? '✗ ' : '✓ ') + name + (err ? '<br><small style="color:#eef3ee">' + String(err.message).replace(/</g, '&lt;') + '</small>' : '') + '</p>';
}
R.reset(SEED);
out.innerHTML = '<h1 style="font-size:20px;margin:0 0 14px">' + pass + ' scénarios réussis sur ' + tests.length + '</h1>' + html +
  '<p style="margin-top:16px"><a href="index.html" style="color:#e8b93a">Retour au jeu</a></p>';
window.__testResult = { pass, total: tests.length };
})();
