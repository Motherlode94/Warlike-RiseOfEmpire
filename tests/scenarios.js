/* Scénarios de non-régression, joués dans la page : ouvrir index.html?test
 * Chaque scénario repart d'une partie neuve (carte fixe) et fait avancer le temps du jeu en accéléré.
 * Le résultat s'affiche à l'écran : « N scénarios réussis sur N ».
 */
(() => {
'use strict';
const R = window.__roe, SEED = 424242;
const S = () => R.S();
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const vil = () => R.units().filter((u) => u.type === 'villageois');
const near = (list, o) => list.slice().sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y))[0];
const trees = () => R.props().filter((p) => p.type === 'sapin' || p.type === 'chene');
const rich = () => { for (const k in S().res) S().res[k] = 5000; };
const inside = (list, soft) => list.filter((a) => { const o = R.occ().get(R.key(Math.round(a.x), Math.round(a.y))); return o && !(soft && o.kind === 'prop'); }).length;
const army = (n, type, x, y) => R.spread(x, y, n).map((c) => R.spawn(type, c[0], c[1])); // sur des tuiles libres autour de (x, y)
const closeReport = () => { const d = document.getElementById('report'); if (d.open) d.close(); };
const fakeStore = () => { const m = new Map(); return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); } }; };
const fort = () => S().foe.b.find((b) => b.type === 'forteresse');

const tests = [
  ['Villageois : il coupe du bois sur ordre et le rapporte au donjon', () => {
    const v = vil()[0], p = near(trees(), v), wood = S().res.wood, amt = p.amt;
    R.orderGather(v, p);
    R.sim(3);
    ok(S().res.wood === wood, 'le bois est arrivé instantanément');
    R.sim(70);
    ok(p.amt < amt, 'l\'arbre n\'a pas été entamé');
    ok(S().res.wood >= wood + 10, 'aucun bois déposé au donjon (' + wood + ' → ' + S().res.wood + ')');
  }],
  ['Scierie : le bois est déposé au camp, puis livré par charrette', () => {
    const p = trees().filter((t) => Math.hypot(t.x - 10, t.y - 10) > 6 && Math.hypot(t.x - 10, t.y - 10) < 9)[0];
    const sc = R.place('scierie', true, [p.x, p.y]), v = vil()[0], wood = S().res.wood;
    R.orderGather(v, p);
    let seenStore = false;
    R.sim(80, () => { if (R.stored(sc) >= 10) seenStore = true; });
    ok(seenStore, 'rien n\'a été déposé à la scierie');
    R.sim(120);
    ok(S().res.wood > wood + 10, 'la charrette n\'a rien livré au donjon');
  }],
  ['Chantier : n\'avance qu\'avec un villageois sur place, plus vite à deux', () => {
    const a = R.place('maison');
    R.sim(5);
    ok(a.left === R.B.maison.time, 'le chantier a avancé sans personne');
    R.orderBuild([vil()[0]], a);
    let t1 = 0; R.sim(90, () => { t1 += 0.1; return a.left > 0; });
    ok(a.left === 0, 'la maison n\'est pas terminée');
    const b = R.place('maison');
    R.orderBuild(vil().slice(0, 2), b);
    let t2 = 0; R.sim(90, () => { t2 += 0.1; return b.left > 0; });
    ok(b.left === 0 && t2 < t1, 'deux villageois ne construisent pas plus vite (' + t1.toFixed(0) + ' s puis ' + t2.toFixed(0) + ' s)');
  }],
  ['Ferme : deux villageois la cultivent, le troisième est refusé', () => {
    const f = R.place('ferme', true), v = vil();
    ok(R.orderFarm(v[0], f) && R.orderFarm(v[1], f) && !R.orderFarm(v[2], f), 'la limite de 2 cultivateurs n\'est pas respectée');
    R.sim(40);
    ok(R.stored(f) > 5 || S().stat.farm > 5, 'la ferme ne produit rien');
  }],
  ['Donjon : former un villageois coûte de la nourriture et de la population', () => {
    const food = S().res.food;
    R.select(S().b[0]);
    document.querySelector('#panel [data-act=train]').click();
    ok(S().res.food === food - 50 && R.popUsed() === 4, 'coût ou population incorrects');
    document.querySelector('#panel [data-act=train]').click(); document.querySelector('#panel [data-act=train]').click();
    ok(R.popUsed() === 5, 'la limite de population (5) a été dépassée');
    R.sim(25);
    ok(vil().length === 5, 'les villageois formés ne sont pas apparus');
  }],
  ['Âges : l\'Âge des Seigneurs débloque le chevalier, les archers et la tour', () => {
    rich(); const cas = R.place('caserne', true);
    R.select(cas);
    ok(document.querySelector('#panel [data-u=archer]').disabled, 'les archers sont disponibles dès le premier âge');
    R.select(S().b[0]);
    document.querySelector('#panel [data-act=age]').click();
    R.sim(45);
    ok(R.age() === 2, 'l\'âge n\'a pas changé');
    ok(R.units().some((u) => u.type === 'chevalier'), 'le chevalier n\'est pas apparu');
    R.select(cas);
    ok(!document.querySelector('#panel [data-u=archer]').disabled, 'les archers restent verrouillés');
    R.select(null);
  }],
  ['Déplacement : un groupe contourne les bâtiments et se répartit à l\'arrivée', () => {
    ['maison', 'ferme', 'scierie', 'carriere', 'caserne', 'maison'].forEach((t) => R.place(t, true));
    const g = army(6, 'lancier', 7, 12);
    R.orderMove(g, 15, 11);
    let bad = 0;
    R.sim(40, () => { bad += inside(R.units()); });
    ok(bad === 0, bad + ' positions relevées dans un bâtiment ou un arbre');
    ok(g.every((u) => Math.hypot(u.x - 15, u.y - 11) < 3), 'le groupe n\'est pas arrivé');
    ok(new Set(g.map((u) => R.key(u.x, u.y))).size === 6, 'les unités se sont empilées sur la même tuile');
  }],
  ['Brouillard de guerre : la forteresse ennemie se découvre en explorant', () => {
    const k = R.key(R.EC[0], R.EC[1]);
    ok(R.explored()[k] === 0, 'la base ennemie est visible dès le départ');
    ok(R.foes().length > 0 && R.foes().every((f) => R.visible()[R.key(Math.round(f.x), Math.round(f.y))] === 0), 'des ennemis sont visibles sans éclaireur');
    const s = R.spawn('lancier', 13, 13);
    R.orderMove([s], R.EC[0] - 3, R.EC[1] - 3);
    R.sim(60, () => R.explored()[k] === 0);
    ok(R.explored()[k] === 1, 'la forteresse n\'a pas été découverte');
  }],
  ['Combat : un soldat inactif engage l\'ennemi en vue', () => {
    const s = R.spawn('lancier', 14, 12), f = R.addFoe('brigand', 17, 12, 'raid'), gold = S().res.gold;
    R.sim(30, () => R.foes().includes(f));
    ok(!R.foes().includes(f), 'le brigand est toujours en vie');
    ok(S().res.gold === gold + 5 && R.units().includes(s), 'prime ou survie du lancier incorrecte');
  }],
  ['Raid : la troupe part de la forteresse ennemie et la défense la repousse', () => {
    R.place('caserne', true); R.place('tour', true);
    army(6, 'lancier', 12, 12); army(4, 'archer', 12, 14);
    R.startRaid();
    const raid = () => R.foes().filter((f) => f.mode === 'raid');
    ok(raid().length === 3 && raid().every((f) => Math.hypot(f.x - R.EC[0], f.y - R.EC[1]) < 5), 'le raid ne part pas de la base ennemie');
    let bad = 0;
    R.sim(400, () => { bad += inside(raid(), true); return raid().length > 0; });
    R.sim(0.5);
    ok(raid().length === 0 && S().raid.rep === 1, 'le raid n\'a pas été repoussé');
    ok(bad === 0, 'des assaillants ont traversé un bâtiment');
  }],
  ['Raid : sans défense, les bâtiments tombent ou le donjon est mis à sac', () => {
    rich(); R.place('maison', true); R.place('maison', true);
    const nb = S().b.length, before = S().res.gold;
    S().raid.n = 8; R.startRaid();
    R.sim(900, () => R.foes().some((f) => f.mode !== 'guard'));
    R.sim(0.5);
    ok(S().b.length < nb || S().res.gold < before, 'le raid n\'a causé aucun dégât');
    ok(S().b[0].type === 'donjon' && S().raid.rep === 0, 'le donjon doit survivre et le raid ne pas compter comme repoussé');
  }],
  ['Raid : un convoi chargé est pillé', () => {
    const b = R.place('ferme', true);
    b.store = { food: 100 };
    R.sim(30, () => !R.carts().some((c) => c.cargo));
    const c = R.carts().find((x) => x.cargo);
    ok(c, 'la charrette n\'a pas chargé');
    R.addFoe('brigand', Math.round(c.x) + 2, Math.round(c.y), 'raid');
    R.sim(10, () => !!c.cargo);
    ok(!c.cargo, 'le convoi n\'a pas été attaqué');
  }],
  ['Base ennemie : détruire un camp, puis la forteresse, donne la victoire', () => {
    const camps = S().foe.b.filter((b) => b.type === 'camp').length, gold = S().res.gold;
    ok(camps >= 3, 'la base ennemie devrait compter au moins 3 camps');
    S().foe.growT = 1e9; // la base ennemie ne s'agrandit pas pendant l'essai : un camp bâti au même moment faussait le compte (échec intermittent quand le combat durait plus d'une minute)
    const a = army(28, 'lancier', 18, 18).concat(army(6, 'catapulte', 18, 16));
    R.orderAttack(a, S().foe.b.find((b) => b.type === 'camp'));
    R.sim(120, () => S().foe.b.filter((b) => b.type === 'camp').length === camps);
    ok(S().foe.b.filter((b) => b.type === 'camp').length === camps - 1 && S().res.gold >= gold + 60, 'le camp n\'est pas tombé');
    R.orderAttack(R.units().filter((u) => u.type !== 'villageois'), fort());
    R.sim(300, () => S().foe.b.length > 0);
    closeReport();
    ok(S().foe.b.length === 0 && S().foe.kills === 1 && R.foes().length === 0, 'la forteresse ennemie tient toujours');
    ok(S().foe.deadUntil > Date.now(), 'le retour d\'un nouvel ennemi n\'est pas programmé');
  }],
  ['Marchand : il arrive, échange une ressource contre une autre, puis repart', () => {
    rich(); R.spawnTrader();
    R.sim(120, () => R.trader().state !== 'stay');
    ok(R.trader().state === 'stay', 'le marchand n\'est pas arrivé au donjon');
    const o = R.trader().offers[0], a = S().res[o.a], b = S().res[o.b];
    ok(R.doTrade(o), 'échange refusé');
    ok(S().res[o.a] === a - o.n && S().res[o.b] === b + o.m && o.left === 2, 'montants de l\'échange incorrects');
    R.sim(300, () => !!R.trader());
    ok(!R.trader(), 'le marchand n\'est jamais reparti');
  }],
  ['Expédition : le chevalier mène l\'armée sur la carte du monde et revient avec le butin', () => {
    S().b[0].lvl = 2; army(10, 'lancier', 12, 12); army(6, 'archer', 12, 15);
    R.sim(0.5);
    ok(R.units().some((u) => u.type === 'chevalier'), 'pas de chevalier au deuxième âge');
    const n = R.W().nodes.filter((x) => x.type === 'camp').sort((a, b) => a.base - b.base)[0], gold = S().res.gold;
    R.pick({ lancier: 10, archer: 6, catapulte: 0, hero: true });
    R.sendMarch(n);
    ok(S().hero.away && R.armyCount('lancier') === 0 && !R.units().some((u) => u.type === 'chevalier'), 'l\'armée et le héros devraient être partis');
    R.sim(200, () => S().w.marches.length > 0);
    closeReport();
    ok(S().w.wins === 1 && !S().hero.away, 'camp non détruit ou héros non rentré');
    ok(R.armyCount('lancier') + R.armyCount('archer') > 0 && S().res.gold > gold, 'ni survivants ni butin au retour');
  }],
  ['Charrettes : orientées dans le sens de la marche, sans traverser d\'obstacle', () => {
    const f = R.place('ferme', true, [17, 12]), v = vil();
    R.orderFarm(v[0], f); R.orderFarm(v[1], f);
    const last = new Map(); let moved = 0, wrong = 0, bad = 0;
    R.sim(200, () => {
      bad += inside(R.carts());
      for (const a of R.carts()) {
        const p = last.get(a);
        if (p) { const dx = a.x - p[0], dy = a.y - p[1]; if (Math.abs(dx) + Math.abs(dy) > 0.02) { moved++; if ((Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3)) !== a.dir) wrong++; } }
        last.set(a, [a.x, a.y]);
      }
    });
    ok(moved > 60, 'la charrette ne roule pas (' + moved + ' pas)');
    ok(wrong <= moved * 0.04 && bad === 0, wrong + ' pas mal orientés sur ' + moved + ', ' + bad + ' positions dans un obstacle');
  }],
  ['Commandes : toucher sélectionne, toucher un arbre ordonne, le cadre prend le groupe', () => {
    const v = vil()[0], z = R.cam.z;
    let [sx, sy] = R.toScreen(v.x + v.ox, v.y + v.oy);
    R.tap(sx, sy - 20 * z, false);
    ok(R.sel().selU.length === 1 && R.sel().selU[0] === v, 'toucher le villageois ne le sélectionne pas');
    const p = near(trees(), v);
    [sx, sy] = R.toScreen(p.x, p.y);
    R.tap(sx, sy, false);
    ok(v.ord.k === 'gather' && v.ord.p === p, 'toucher un arbre ne lance pas la récolte');
    R.selectBox({ x0: -5000, y0: -5000, x1: 5000, y1: 5000 });
    ok(R.sel().selU.length === 3, 'le cadre ne prend pas les trois villageois');
    const g = R.spread(12, 12, 20).find((c) => !R.occ().has(R.key(c[0] + 1, c[1] + 1))); // une tuile de sol nu, sans arbre juste devant
    [sx, sy] = R.toScreen(g[0], g[1]);
    ok(R.order(sx, sy, true) && vil().every((u) => u.ord.k === 'move'), 'l\'ordre de déplacement n\'est pas donné au groupe');
    R.setSel([]);
  }],
  ['Affichage : sélectionner marchand, bâtiment ennemi ou unités ne plante pas', () => {
    R.spawnTrader(); R.select(R.trader()); R.draw();
    R.select(fort()); R.draw();
    R.setSel(vil()); R.draw();
    R.setScene('world'); R.select(R.W().nodes[0]); R.draw(); R.setScene('home');
  }],
  ['Recherches : achetées dans un bâtiment, elles améliorent unités et récolte', () => {
    rich(); S().b[0].lvl = 2;
    const cas = R.place('caserne', true), l = R.spawn('lancier', 12, 13), gold = S().res.gold;
    ok(R.atkOf('lancier') === 9 && R.hpOf('lancier') === 60, 'valeurs de départ inattendues');
    R.select(cas); document.querySelector('#panel [data-t=lames]').click();
    ok(S().res.gold === gold - 100 && cas.r && cas.r.id === 'lames', 'la recherche n\'a pas démarré ou n\'a pas été payée');
    ok(!document.querySelector('#panel [data-act=tech]'), 'une seconde recherche est proposée pendant la première');
    R.sim(31);
    ok(R.T('lames') && R.atkOf('lancier') === 11, 'Lames trempées sans effet');
    R.select(cas); document.querySelector('#panel [data-t=cuir]').click(); R.sim(31);
    ok(R.hpOf('lancier') === 72 && l.hp === 72, 'Armures de cuir sans effet sur les soldats existants');
    R.select(cas);
    ok(document.querySelector('#panel [data-t=empennage]').disabled, 'une recherche du troisième âge est disponible au deuxième');
    R.select(null);
  }],
  ['Murs : une ligne se trace en deux touchers et un villageois enchaîne les segments', () => {
    R.clear(13, 15, 19, 15);
    const wood = S().res.wood, n0 = S().b.length, y = 15;
    R.setSel([vil()[0]]);
    R.startPlacing('palissade');
    R.setGhost(13, y); R.setGhost(19, y);
    R.confirmPlacing();
    ok(S().b.length === n0 + 7 && S().res.wood === wood - 56, 'attendu : 7 segments pour 56 bois (' + (S().b.length - n0) + ' posés)');
    R.sim(150);
    ok(S().b.filter((b) => b.type === 'palissade' && !b.left).length === 7, 'tous les segments ne sont pas construits');
    R.reset(SEED); // même tracé qu'au doigt près du donjon : la bannière coupe la ligne, la forêt borde le sud
    R.startPlacing('palissade'); R.setGhost(9, 12); R.setGhost(15, 12); R.confirmPlacing();
    const n = S().b.filter((b) => b.type === 'palissade').length;
    R.sim(150);
    ok(n >= 5 && S().b.filter((b) => b.type === 'palissade' && !b.left).length === n, 'le villageois abandonne les segments au-delà d\'un obstacle');
    R.setSel([]);
  }],
  ['Murs : ils arrêtent l\'ennemi, la porte ne laisse passer que le joueur', () => {
    const c = [17, 17];
    R.clear(c[0] - 5, c[1] - 5, c[0] + 5, c[1] + 5);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (Math.max(Math.abs(i), Math.abs(j)) === 2) {
      const t = i === 2 && j === 0 ? 'porte' : 'mur', b = R.placeBuilding(t, c[0] + i, c[1] + j, true); b.left = 0; b.hp = R.bmax(b);
    }
    ok(R.findPath(c[0] + 4, c[1], c[0], c[1], false) !== null, 'le joueur ne peut pas franchir sa porte');
    ok(R.findPath(c[0] + 4, c[1], c[0], c[1], true) === null, 'l\'ennemi peut entrer dans l\'enclos');
    const inner = R.spawn('villageois', c[0], c[1]), f = R.addFoe('brute', c[0] + 4, c[1] + 1, 'raid');
    let insideWall = 0, hurt = false;
    R.sim(40, () => { if (R.foes().includes(f) && Math.max(Math.abs(Math.round(f.x) - c[0]), Math.abs(Math.round(f.y) - c[1])) <= 2) insideWall++; if (inner.hp < R.hpOf('villageois')) hurt = true; });
    ok(insideWall === 0 && !hurt, 'l\'ennemi a traversé le mur ou touché l\'unité à l\'abri');
  }],
  ['Murs : sans autre accès, l\'ennemi ouvre une brèche', () => {
    R.clear(R.PC[0] - 3, R.PC[1] - 3, R.PC[0] + 4, R.PC[1] + 4);
    for (let i = -2; i <= 3; i++) for (let j = -2; j <= 3; j++) if (i === -2 || i === 3 || j === -2 || j === 3) {
      const x = R.PC[0] + i, y = R.PC[1] + j;
      const b = R.placeBuilding('palissade', x, y, true); b.left = 0; b.hp = R.bmax(b);
    }
    const walls = () => S().b.filter((b) => b.type === 'palissade').length, n = walls();
    for (const u of R.units().slice()) u.hp = 0; // personne dehors : seule cible, les murs
    R.sim(0.2);
    for (let i = 0; i < 6; i++) R.addFoe('brute', 18 + i % 2, 10 + ((i / 2) | 0), 'raid');
    R.sim(240, () => walls() === n);
    ok(walls() < n, 'aucun mur n\'a cédé');
  }],
  ['Son : les actions déclenchent leurs bruitages, le réglage se retient', () => {
    const v = vil()[0], p = near(trees(), v), c0 = R.sndCount.chop || 0, h0 = R.sndCount.hit || 0, r0 = R.sndCount.raid || 0;
    R.orderGather(v, p); R.spawn('lancier', 14, 12); R.addFoe('brigand', 16, 12, 'raid');
    R.sim(20); R.startRaid();
    ok((R.sndCount.chop || 0) > c0 && (R.sndCount.hit || 0) > h0 && (R.sndCount.raid || 0) === r0 + 1, 'bruitages non déclenchés (coupe, coup, alerte de raid)');
    ok(Object.keys(R.SND).length >= 12, 'banque de sons incomplète');
    const btn = document.getElementById('soundBtn'), was = R.isMuted();
    btn.click(); ok(R.isMuted() === !was && /coupé|activé/.test(btn.textContent), 'le bouton Son ne bascule pas');
    btn.click(); ok(R.isMuted() === was, 'le bouton Son ne revient pas à l\'état initial');
  }],
  ['Autres joueurs : assaut d\'un royaume d\'entraînement, puis retour au royaume intact', () => {
    rich(); R.place('maison', true); R.place('caserne', true);
    army(12, 'lancier', 12, 13); army(5, 'archer', 13, 15);
    const home = JSON.stringify(S().b.map((b) => [b.type, b.x, b.y])), gold = S().res.gold, foeB = S().foe.b.length, seed = S().seed;
    const r = R.rivals()[0];
    ok(r && r.bot && R.rivals().length === 3, 'trois royaumes d\'entraînement attendus sur la carte du monde');
    R.setScene('world'); R.select(r);
    ok(/Envoyer/.test(document.querySelector('#panel').textContent), 'le panneau du royaume rival ne propose pas d\'envoyer l\'armée');
    R.pick({ lancier: 12, archer: 5, catapulte: 0, hero: false });
    R.sendMarch(r);
    const m = S().w.marches[0];
    R.sim(120, () => m.phase !== 'ready');
    ok(m.phase === 'ready' && R.armyCount('lancier') === 0, 'l\'armée devrait attendre devant le royaume rival');
    R.launchSiege(m);
    ok(R.siege() && S().b[0].type === 'bivouac' && S().seed !== seed, 'l\'assaut n\'a pas chargé le royaume de la cible');
    const dj = S().foe.b.find((b) => b.type === 'donjon');
    ok(dj && S().foe.b.length >= 4 && R.foes().length === 2 && R.armyCount('lancier') === 12, 'bâtiments, garnison ou armée absents de l\'assaut');
    R.snapshot(); // une sauvegarde pendant l'assaut ne doit pas écraser le royaume (save() est neutralisé)
    R.orderAttack(R.units(), dj);
    R.sim(200, () => !!R.siege());
    closeReport();
    ok(!R.siege(), 'l\'assaut ne s\'est pas terminé');
    ok(S().seed === seed && JSON.stringify(S().b.map((b) => [b.type, b.x, b.y])) === home && S().foe.b.length === foeB, 'le royaume n\'est pas revenu à l\'identique');
    ok(m.phase === 'back' && m.loot && (m.loot.gold === 200 || m.loot.gold === 300), 'butin attendu : 200 ou 300 or pour un donjon abattu (reçu ' + JSON.stringify(m.loot) + ')');
    R.sim(120, () => S().w.marches.length > 0);
    ok(S().res.gold >= gold + 200 && R.armyCount('lancier') > 0, 'butin ou survivants non rentrés');
  }],
  ['Autres joueurs : la retraite et une attaque subie pendant l\'absence', () => {
    rich(); army(4, 'lancier', 12, 13);
    R.pick({ lancier: 4, archer: 0, catapulte: 0, hero: false }); R.sendMarch(R.rivals()[1]);
    const m = S().w.marches[0];
    R.sim(120, () => m.phase !== 'ready');
    R.launchSiege(m); R.sim(3);
    document.getElementById('retreatBtn').click(); closeReport();
    ok(!R.siege() && S().b[0].type === 'donjon' && m.phase === 'back' && !m.loot, 'la retraite ne ramène pas l\'armée sans butin');
    const food = S().res.food;
    R.applyInbox([{ from: '<b>Pillard</b>', at: Date.now(), stars: 2, loot: { food: 400, wood: 0, stone: 0, gold: 99999 } }]);
    ok(S().res.food === food - 400 && S().res.gold === 0, 'le pillage subi n\'est pas appliqué ou dépasse les réserves');
    ok(document.querySelector('#reportBody dt').innerHTML === '&lt;b&gt;Pillard&lt;/b&gt;', 'le nom d\'un autre joueur est injecté sans échappement');
    closeReport();
    const sn = R.snapNet();
    ok(sn.b.some((b) => b[0] === 'donjon') && sn.res.food === Math.floor(S().res.food) && !('token' in sn), 'photo du royaume incomplète');
  }],
  ['Autres joueurs : un assaut rejoué à partir de ses ordres donne exactement le même résultat', () => {
    const snap = R.botSnap(2), loot = { food: 300, wood: 300, stone: 300, gold: 300 }, army = { lancier: 16, archer: 6, catapulte: 2 };
    const o = { snap, loot, army, hero: true, tech: ['lames'], age: 3, heroLvl: 2, seed: 4242 };
    const play = () => { // l'assaut tel que le joueur le mène, ordres donnés par issue()
      R.reset(SEED); S().b[0].lvl = 3;
      const m = { id: 77, units: { ...army }, hero: true, phase: 'ready', t: 1, total: 1, rival: { kind: 'rival', id: 'bot1', bot: true, lvl: 2, name: 'x', x: 3, y: 3, size: 2 } };
      S().w.marches.push(m);
      R.beginSiege(m, snap, loot, o.seed, null, o);
      const ids = R.units().map((u) => u.id), dj = S().foe.b.find((b) => b.type === 'donjon'), tour = S().foe.b.find((b) => b.type === 'tour');
      R.issue({ k: 'a', u: ids, b: tour.id }); R.sim(6);
      R.issue({ k: 'm', u: ids.slice(0, 5), x: 14, y: 16 }); R.issue({ k: 'a', u: [999], b: dj.id }); R.sim(3); // un ordre sans objet est sans effet
      R.issue({ k: 's', u: ids.slice(5, 8) }); R.sim(2);
      R.issue({ k: 'a', u: ids, b: dj.id });
      const log = R.siege().log.slice();
      R.sim(200, () => !!R.siege()); closeReport();
      return { res: JSON.stringify(R.lastSiege()), log };
    };
    const a = play(), b = play();
    ok(a.res === b.res, 'deux parties identiques divergent : ' + a.res + ' / ' + b.res);
    ok(a.log.length === 5 && a.log[1].t === 120 && a.log[4].t === 220, 'les ordres ne sont pas datés par tour : ' + JSON.stringify(a.log.map((c) => c.t)));
    R.reset(SEED + 9); army.lancier = 16;
    const replay = JSON.stringify(R.replaySiege({ ...o, log: a.log }));
    ok(replay === a.res, 'le rejeu diverge de la partie : ' + replay + ' / ' + a.res);
    ok(JSON.parse(a.res).stars >= 2, 'cet assaut devait réussir : ' + a.res);
    const none = R.replaySiege({ ...o, log: [] }), fled = R.replaySiege({ ...o, log: [{ t: 0, k: 'end' }] });
    ok(none.stars === 0 && fled.stars === 0 && fled.left.lancier === 16 && fled.ticks === 0, 'sans ordre ou en retraite, pas de victoire');
    ok(JSON.stringify(R.replaySiege({ ...o, seed: 4243, log: a.log })) !== a.res, 'la graine ne change rien au combat');
  }],
  ['Sauvegarde : unités, ordres, carte explorée et base ennemie sont conservés', () => {
    const v = vil()[0], p = near(trees(), v);
    R.orderGather(v, p); R.spawn('lancier', 12, 12);
    R.sim(5);
    const lit = R.explored().reduce((a, b) => a + b, 0), foeB = S().foe.b.length;
    const snap = JSON.parse(JSON.stringify(R.snapshot()));
    R.reset(0, snap);
    ok(R.units().length === 4 && R.armyCount('lancier') === 1, 'les unités ne sont pas restaurées');
    ok(R.units().some((u) => u.ord.k === 'gather'), 'l\'ordre de récolte est perdu');
    ok(R.explored().reduce((a, b) => a + b, 0) >= lit && S().foe.b.length === foeB, 'carte explorée ou base ennemie perdue');
  }],
  ['Sauvegarde : un royaume avancé se retrouve à l\'identique après écriture et relecture', () => {
    const mem = fakeStore(); R.setStore(mem);
    rich(); R.place('maison', true); const site = R.place('caserne', false); R.place('ferme', true);
    S().tech.lames = 1; S().hero.lvl = 3; S().quest = 5; S().res.gold = 1234;
    army(3, 'lancier', 12, 13); R.pick({ lancier: 2, archer: 0, catapulte: 0, hero: false }); R.sendMarch(R.W().nodes[0]);
    R.sim(4);
    ok(R.save(), 'la sauvegarde a échoué');
    const want = JSON.stringify([S().b.map((b) => [b.type, b.x, b.y, Math.round(b.left)]), S().tech, S().hero.lvl, S().quest, Math.floor(S().res.gold), S().w.marches.length, R.units().length, S().seed]);
    R.reset(1);
    ok(R.boot() === 'save', 'la sauvegarde n\'a pas été reprise');
    const got = JSON.stringify([S().b.map((b) => [b.type, b.x, b.y, Math.round(b.left)]), S().tech, S().hero.lvl, S().quest, Math.floor(S().res.gold), S().w.marches.length, R.units().length, S().seed]);
    ok(got === want, 'royaume différent après relecture : ' + got + ' au lieu de ' + want);
    ok(S().b.some((b) => b.id === site.id && b.left > 0), 'le chantier en cours est perdu');
    R.sim(5); R.setStore(null);
  }],
  ['Sauvegarde : un fichier tronqué est écarté, la copie de secours est reprise', () => {
    const mem = fakeStore(); R.setStore(mem);
    rich(); R.place('maison', true); R.save();
    const good = mem.get(R.keys.SAVE_KEY);
    R.place('ferme', true); R.save(); // la sauvegarde précédente, relue saine, devient la copie de secours
    ok(mem.get(R.keys.BAK_KEY) === good, 'la copie de secours n\'a pas été faite');
    mem.set(R.keys.SAVE_KEY, mem.get(R.keys.SAVE_KEY).slice(0, 400)); // écriture interrompue
    R.reset(1);
    ok(R.boot() === 'backup' && S().b.some((b) => b.type === 'maison'), 'la copie de secours n\'a pas été reprise');
    ok(/secours/.test(R.bootNote()) && mem.get(R.keys.BROKEN_KEY).length === 400, 'le joueur n\'est pas prévenu ou le fichier abîmé n\'est pas gardé');
    mem.set(R.keys.SAVE_KEY, '{"v":2,"b":"non"}'); mem.set(R.keys.BAK_KEY, 'n\'importe quoi');
    ok(R.boot() === 'new' && S().b.length === 1 && vil().length === 3, 'sans sauvegarde lisible, une partie neuve doit démarrer');
    R.sim(3); R.setStore(null);
  }],
  ['Sauvegarde : une sauvegarde incomplète ou incohérente est réparée et reste jouable', () => {
    rich(); R.place('maison', true); R.place('caserne', true);
    const raw = JSON.parse(JSON.stringify(R.snapshot()));
    delete raw.hero; delete raw.tech; delete raw.stat; delete raw.trade; raw.raid = 'x'; raw.res.gold = null; raw.res.wood = -50; raw.fog = '101';
    raw.w.marches = [{ phase: 'go' }, null]; raw.foe = { b: 'x' }; raw.nid = 1; raw.faction = 'rouge'; raw.quest = 999;
    raw.b.push({ type: 'licorne', x: 3, y: 3 }, { type: 'maison', x: 400, y: 2 }, null);
    raw.b[1].q = 'x'; raw.b[1].hp = 'beaucoup';
    raw.units.push({ type: 'dragon', x: 5, y: 5, hp: 10 }, { type: 'lancier', x: NaN, y: 5, hp: 10 }, null);
    const st = R.parseSave(JSON.stringify(raw));
    ok(st && st.b.length === 3 && st.units.length === 3 && st.res.gold === 100 && st.res.wood === 0 && st.hero.lvl === 1 && st.foe === null, 'réparation incomplète : ' + JSON.stringify(st && [st.b.length, st.units.length, st.res, st.hero, st.foe]));
    ok(R.parseSave('{"v":1}') === null && R.parseSave('[]') === null && R.parseSave('') === null, 'une sauvegarde irrécupérable doit être refusée');
    R.reset(0, st);
    R.sim(20);
    const b = R.place('ferme', false); R.orderBuild(vil(), b); R.sim(60);
    ok(b.left === 0 && S().foe.b.length > 0, 'le royaume réparé n\'est pas jouable');
  }],
  ['Sauvegarde : export, import, et refus d\'un fichier qui n\'en est pas une', () => {
    rich(); R.place('maison', true); S().res.gold = 777;
    const file = JSON.stringify(R.snapshot());
    R.reset(SEED + 1);
    ok(!R.importSave('bonjour') && !R.importSave('{"v":2,"b":[]}') && S().b.length === 1 && S().seed === SEED + 1, 'un mauvais fichier a modifié le royaume');
    ok(R.importSave(file) && S().res.gold === 777 && S().b.some((b) => b.type === 'maison') && vil().length === 3, 'l\'import n\'a pas restauré le royaume');
    R.sim(3);
  }],
  ['Royaumes : le royaume en ligne naît neuf, à part du royaume hors ligne, et ne s\'importe pas', () => {
    const mem = fakeStore(); R.setStore(mem);
    rich(); R.place('maison', true); S().res.gold = 4321; R.save();
    const file = JSON.stringify(R.snapshot()), localSeed = S().seed;
    ok(R.slot() === 'local' && R.switchSlot('online') && R.slot() === 'online', 'passage au royaume en ligne impossible');
    ok(S().b.length === 1 && S().res.gold === 100 && S().seed !== localSeed && vil().length === 3, 'le royaume en ligne devrait partir de zéro');
    ok(!R.importSave(file) && S().res.gold === 100, 'un fichier a été importé dans le royaume en ligne');
    R.place('ferme', true); S().res.gold = 55; R.save();
    ok(R.switchSlot('local') && S().res.gold === 4321 && S().b.some((b) => b.type === 'maison') && !S().b.some((b) => b.type === 'ferme'), 'le royaume hors ligne n\'est pas revenu intact');
    ok(R.boot() === 'save' && R.slot() === 'local' && S().res.gold === 4321, 'au redémarrage, le royaume hors ligne devrait revenir');
    R.switchSlot('online');
    ok(R.boot() === 'save' && R.slot() === 'online' && S().res.gold === 55 && S().b.some((b) => b.type === 'ferme'), 'au redémarrage, le royaume en ligne devrait revenir');
    ok(mem.get(R.keys.SAVE_KEY) !== mem.get(R.keys.SAVE_KEY + '-online'), 'les deux royaumes partagent le même fichier');
    R.sim(3); R.setStore(null);
  }],
  ['Sauvegarde : absence d\'une heure, et un royaume sans villageois ni nourriture se relève', () => {
    rich(); const b = R.place('caserne', false);
    const snap = JSON.parse(JSON.stringify(R.snapshot())); snap.t = Date.now() - 3600e3;
    const mem = fakeStore(); mem.set(R.keys.SAVE_KEY, JSON.stringify(snap)); R.setStore(mem);
    ok(R.boot() === 'save' && S().b.find((x) => x.id === b.id).left > 0, 'reprise impossible');
    R.setStore(null);
    for (const u of R.units().slice()) u.hp = 0;
    S().res.food = 0; R.sim(2);
    ok(vil().length === 0, 'les villageois devraient avoir disparu');
    R.sim(25);
    ok(vil().length === 1, 'aucun réfugié n\'est venu relever le royaume');
    S().res.food = 500; for (const u of R.units().slice()) u.hp = 0; R.sim(30);
    ok(vil().length === 0, 'pas de réfugié quand le joueur peut former un villageois');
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
  R.setStore(null);
  closeReport();
  if (!err) pass++;
  html += '<p style="margin:0 0 8px;color:' + (err ? '#ff8a73' : '#7fd26a') + '">' + (err ? '✗ ' : '✓ ') + name + (err ? '<br><small style="color:#eef3ee">' + String(err.message).replace(/</g, '&lt;') + '</small>' : '') + '</p>';
}
R.reset(SEED);
out.innerHTML = '<h1 style="font-size:20px;margin:0 0 14px">' + pass + ' scénarios réussis sur ' + tests.length + '</h1>' + html +
  '<p style="margin-top:16px"><a href="index.html" style="color:#e8b93a">Retour au jeu</a></p>';
window.__testResult = { pass, total: tests.length };
})();
