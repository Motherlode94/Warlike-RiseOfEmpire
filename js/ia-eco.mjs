/* Warlike – Rise of Empire · intelligence économique (ROE.07.A)
 * Dirige un royaume avec les mêmes règles que le joueur : elle ne paie, ne bâtit, ne forme et ne cherche que par R.actions,
 * et donne aux villageois les mêmes ordres qu'un joueur (récolter, cultiver). Elle ne lit que ce qu'un joueur voit de son royaume.
 * Elle commerce avec le marchand de passage : surplus contre pénurie.
 * Sert aujourd'hui à simuler la progression (tools/progression.mjs) ; elle animera plus tard les civilisations adverses (ROE.07).
 *   const ia = creerIA(R, 'equilibre'); puis ia.decider() toutes les deux secondes de jeu.
 */
export const PROFILS = {
  // villageois visés par âge, armée visée par âge, réserve gardée avant toute dépense de confort, hâte à changer d'âge, goût des défenses
  batisseur: { nom: 'Bâtisseur', villageois: [14, 24, 34, 40], armee: [0, 4, 8, 12], reserve: 60, hate: 1.0, defenses: 0, melange: { lancier: 2, archer: 1 } },
  equilibre: { nom: 'Équilibré', villageois: [12, 20, 28, 34], armee: [4, 10, 16, 24], reserve: 100, hate: 1.2, defenses: 1, melange: { lancier: 1, archer: 1 } },
  militaire: { nom: 'Militaire', villageois: [10, 16, 22, 26], armee: [8, 18, 28, 40], reserve: 80, hate: 1.5, defenses: 1, melange: { lancier: 3, archer: 2, catapulte: 1 } },
  prudent: { nom: 'Prudent', villageois: [12, 20, 26, 32], armee: [6, 12, 18, 24], reserve: 250, hate: 1.6, defenses: 3, melange: { lancier: 1, archer: 2 } },
};
const RES = ['food', 'wood', 'stone', 'gold'], SOURCES = { wood: ['sapin', 'chene'], stone: ['rocher'], gold: ['filon'], food: ['baies'] };
const TECH_ECO = ['haches', 'charrue', 'brouette', 'pics'], TECH_MIL = ['lames', 'cuir', 'empennage', 'maconnerie', 'meurtrieres', 'ingenierie'];

export function creerIA(R, profil) {
  const P = typeof profil === 'string' ? PROFILS[profil] : profil, journal = [], compte = { decisions: 0, refus: 0 };
  let dernierEquilibre = -1e9, horloge = 0;
  const S = () => R.S(), d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2, centre = () => ({ x: R.PC[0] + 0.5, y: R.PC[1] + 0.5 });
  const villageois = () => R.units().filter((u) => u.type === 'villageois'), armee = () => R.units().filter((u) => R.U[u.type].army).length;
  const bats = (t) => S().b.filter((b) => b.type === t), faits = (t) => bats(t).filter((b) => R.done(b));
  const enFile = (u) => S().b.reduce((q, b) => q + b.q.filter((x) => x.u === u).length, 0);
  const note = (t) => { journal.push([Math.round(horloge), t]); if (journal.length > 400) journal.shift(); };
  const faire = (motif, refus) => { compte.decisions++; if (refus) { compte.refus++; return false; } note(motif); return true; };
  const peut = (c, marge) => RES.every((k) => S().res[k] >= (c[k] || 0) + (c[k] ? marge : 0)); // marge : réserve gardée sur les ressources que la dépense touche

  // ---- où travaille chaque villageois, et où il devrait travailler
  const tache = (u) => (u.ord.k === 'farm' ? 'food' : u.ord.k === 'gather' && u.ord.p && R.NODE[u.ord.p.type] ? R.NODE[u.ord.p.type][0] : u.ord.k === 'build' ? 'chantier' : u.ord.k === 'idle' ? 'libre' : 'autre');
  function besoins() { // pénuries : ce que les prochaines dépenses demandent, comparé aux stocks
    const a = R.age(), vise = { food: 0, wood: 0, stone: 0, gold: 0 }, ajoute = (c, n = 1) => { for (const k in c) vise[k] += c[k] * n; };
    ajoute(R.U.villageois.cost, Math.max(0, Math.min(4, P.villageois[a - 1] - villageois().length)));
    ajoute(R.B.maison.cost); ajoute(R.B.ferme.cost);
    if (R.AGE_COST[a]) ajoute(R.AGE_COST[a]);
    const manque = Math.max(0, cibleArmee() - armee()); for (const u in P.melange) if (R.U[u].age <= a) ajoute(R.U[u].cost, Math.min(10, manque) * P.melange[u] / 3);
    if (a >= 2 && P.defenses) ajoute(R.B.tour.cost, 0.5);
    if (!bats('caserne').length) ajoute(R.B.caserne.cost);
    // Plancher par ressource : tout se bâtit en bois et tout se forme en nourriture, on ne les abandonne jamais.
    // Une réserve presque pleine ne demande plus personne (y récolter serait du travail perdu) ; une ressource à sec passe devant tout le reste.
    const PLANCHER = { food: 2.5, wood: 2.5, stone: 1.2, gold: 1.2 }, poids = {}; let tout = 0;
    for (const k of RES) {
      const stock = S().res[k], max = R.stockMax(k), rempli = stock / max;
      let p = Math.max(PLANCHER[k], (vise[k] - stock * 0.5) / 100) + (stock < 150 ? 4 : stock < Math.max(300, vise[k]) ? 1.5 : 0);
      if (rempli >= 0.95) p = 0.02; else if (rempli >= 0.8) p *= 0.3;
      poids[k] = p; tout += p;
    }
    for (const k of RES) poids[k] /= tout;
    return poids;
  }
  const menace = () => R.foes().some((f) => d2(f, centre()) < 15 * 15) || (S().raid && S().raid.t < 45);
  const forceRaids = () => (S().raid ? Math.min(28, 3 + 2 * (S().raid.n || 0)) : 0); // les raids grossissent à chaque vague, jusqu'à un plafond : l'armée suit, quel que soit le profil
  // L'armée ne prend jamais plus de 45 % des logements : sans villageois, plus rien ne rentre et le royaume s'éteint.
  const cibleArmee = () => Math.min(Math.floor(R.popCap() * 0.45), Math.max(Math.round(P.armee[R.age() - 1] * (menace() ? 1.5 : 1)), forceRaids()));
  const aisance = () => Math.min(...RES.map((k) => S().res[k])) > P.reserve * 3 + 300; // réserves pleines : on peut voir plus grand
  // Une source au pied de la base ennemie n'en est pas une : sa garnison tue quiconque s'y installe. L'IA y envoyait ses villageois à la file.
  const BASE_ENNEMIE = { x: R.EC[0], y: R.EC[1] }, sure = (p) => d2(p, BASE_ENNEMIE) > 9 * 9;
  function source(u, k) { // ferme libre d'abord pour la nourriture, sinon la source la plus proche du donjon parmi les plus proches du villageois
    if (k === 'food') { const f = faits('ferme').filter((b) => R.farmers(b) < R.B.ferme.farm).sort((a, b) => d2(a, u) - d2(b, u))[0]; if (f) return { ferme: f }; }
    const c = centre(), p = R.props().filter((x) => SOURCES[k].includes(x.type) && R.explored()[R.key(x.x, x.y)] && sure(x)).sort((a, b) => d2(a, c) + d2(a, u) * 0.3 - d2(b, c) - d2(b, u) * 0.3)[0];
    return p ? { noeud: p } : null;
  }
  // Menace sur le terrain : les ennemis visibles près du royaume. Un villageois ne va pas travailler à côté d'eux.
  const ennemis = () => R.foes().filter((f) => !f.gone && f.mode !== 'guard' && d2(f, centre()) < 22 * 22);
  const danger = (p, e, r = 6) => e.some((f) => d2(f, p) < r * r);
  const refuge = () => { const c = centre(), dx = c.x - R.EC[0], dy = c.y - R.EC[1], l = Math.hypot(dx, dy) || 1; return { x: Math.round(c.x + dx / l * 3), y: Math.round(c.y + dy / l * 3) }; }; // derrière le donjon, à l'opposé de la base ennemie
  function proteger() { // comme le ferait un joueur : les villageois menacés se replient derrière le donjon, l'armée va au-devant des assaillants
    const e = ennemis(), tous = R.foes().filter((f) => !f.gone); if (!tous.length) return 0;
    const r = refuge(), fuyards = villageois().filter((u) => danger(u, tous, 5) && !(u.ord.k === 'move' && d2(u.ord, r) < 16));
    if (fuyards.length) R.orderMove(fuyards, r.x, r.y);
    if (!e.length) return fuyards.length;
    const c = centre(), cible = e.slice().sort((a, b) => d2(a, c) - d2(b, c))[0];
    const soldats = R.units().filter((u) => R.U[u.type].army && (u.ord.k === 'idle' || (u.ord.k === 'attack' && (!u.ord.t || u.ord.t.gone || u.ord.t.hp <= 0)) || u.ord.k === 'move'));
    if (soldats.length && cible) R.orderAttack(soldats, cible);
    return fuyards.length;
  }
  function rallier() { // hors raid : l'armée attend entre le donjon et la base ennemie, là où passent les raids
    const c = centre(), dx = R.EC[0] - c.x, dy = R.EC[1] - c.y, l = Math.hypot(dx, dy) || 1, p = { x: Math.round(c.x + dx / l * 4), y: Math.round(c.y + dy / l * 4) };
    const loin = R.units().filter((u) => R.U[u.type].army && u.ord.k === 'idle' && d2(u, p) > 36);
    if (loin.length) R.orderMove(loin, p.x, p.y);
  }
  function envoyer(u, k) { const s = source(u, k); if (!s) return false; const e = R.foes().filter((f) => !f.gone); if (e.length && danger(s.ferme || s.noeud, e)) return false; if (s.ferme) return R.orderFarm(u, s.ferme); R.orderGather(u, s.noeud); return true; }
  function repartir() { // répartition des villageois : les libres vont où il en manque le plus ; de temps en temps, un villageois change de poste
    const v = villageois(), poids = besoins(), n = { food: 0, wood: 0, stone: 0, gold: 0 };
    for (const u of v) { const t = tache(u); if (n[t] !== undefined) n[t]++; }
    const actifs = Math.max(1, v.filter((u) => tache(u) !== 'chantier').length), ecart = (k) => poids[k] * actifs - n[k];
    for (const u of v.filter((x) => tache(x) === 'libre')) { const ordre = RES.slice().sort((a, b) => ecart(b) - ecart(a)); for (const k of ordre) if (envoyer(u, k)) { n[k]++; break; } }
    if (horloge - dernierEquilibre >= 10) { // jusqu'à trois changements de poste à la fois quand l'écart est grand (pénurie soudaine)
      dernierEquilibre = horloge;
      for (let tour = 0; tour < 4; tour++) { // si la ressource la plus demandée n'a plus de source accessible, on essaie la suivante au lieu de renoncer
        const trop = RES.slice().sort((a, b) => ecart(a) - ecart(b)).find((k) => ecart(k) <= -1.5 && v.some((x) => tache(x) === k)); if (!trop) break;
        const u = v.find((x) => tache(x) === trop), peu = RES.slice().sort((a, b) => ecart(b) - ecart(a)).find((k) => k !== trop && ecart(k) >= 1.5 && envoyer(u, k)); if (!peu) break;
        n[trop]--; n[peu]++; note('un villageois passe de ' + trop + ' à ' + peu);
      }
    }
    return { n, poids };
  }
  // ---- emplacements : première case libre en spirale autour d'un point
  // Des rues : une rangée sur trois reste libre dans les deux sens, comme le ferait un joueur qui garde des passages.
  // Sans cela, l'IA finissait par s'emmurer derrière ses propres maisons : villageois et soldats enfermés, royaume figé.
  const rue = (x, y) => x % 3 === 0 || y % 3 === 0;
  const surRue = (type, x, y) => { const t = R.B[type].size; for (let i = 0; i < t; i++) for (let j = 0; j < t; j++) if (rue(x + i, y + j)) return true; return false; };
  function caseLibre(type, pres, depuis = 2, jusqu = 12) { for (let r = depuis; r <= jusqu; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const x = Math.round(pres.x) + i, y = Math.round(pres.y) + j; if (!surRue(type, x, y) && R.free(type, x, y)) return [x, y]; } return null; }
  function batir(type, pres, motif, depuis) { const c = caseLibre(type, pres || centre(), depuis); if (!c) return false; return faire(motif, R.actions.construire(type, c[0], c[1])); }
  const amas = (k) => { const c = centre(), p = R.props().filter((x) => SOURCES[k].includes(x.type) && R.explored()[R.key(x.x, x.y)] && sure(x)).sort((a, b) => d2(a, c) - d2(b, c)); return p[Math.min(3, p.length - 1)] || null; };

  function decider(dt = 2) {
    horloge += dt; if (R.siege()) return;
    proteger(); if (!ennemis().length) rallier();
    const a = R.age(), st = S(), { n, poids } = repartir(), nv = villageois().length + enFile('villageois'), chantier = (t) => bats(t).some((b) => !R.done(b));
    // 1. logements : avant d'être bloqué
    const enFormationTout = st.b.reduce((q, b) => q + b.q.length, 0);
    const chantiersMaison = bats('maison').filter((b) => !R.done(b)).length, margeLogis = R.popCap() + chantiersMaison * 5 - R.popUsed() - enFormationTout; // les maisons en chantier comptent déjà
    if (margeLogis <= 6 && R.popCap() + chantiersMaison * 5 < 80 && chantiersMaison < 2 && peut(R.B.maison.cost, 0)) batir('maison', null, 'maison : la population approche de la limite');
    // 2. villageois : jusqu'à la cible du profil pour cet âge
    const donjon = st.b[0], soldats = armee() + ['lancier', 'archer', 'catapulte'].reduce((q, u) => q + enFile(u), 0);
    const urgence = soldats < cibleArmee() * 0.5 && nv >= 8; // armée très en retard sur la menace : la nourriture va d'abord aux soldats
    if (nv < P.villageois[a - 1] && donjon.q.length < 3 && (!urgence || st.res.food >= 200) && R.popUsed() + enFile('villageois') < R.popCap() && peut(R.U.villageois.cost, 0)) faire('villageois', R.actions.former(donjon, 'villageois'));
    // 3. bâtiments économiques, dans l'ordre où ils rapportent ; tant que la première caserne manque, son bois est mis de côté
    const gardeBois = !bats('caserne').length && cibleArmee() > 0 && horloge > 90 ? R.B.caserne.cost.wood : 0, aBois = (c, marge) => peut(c, marge) && st.res.wood >= (c.wood || 0) + gardeBois;
    const fermes = bats('ferme').length, veutFermes = Math.min(12, Math.ceil(Math.max(2, nv * Math.max(0.3, poids.food)) / R.B.ferme.farm)); // autant de places aux champs que la nourriture en demande
    if (fermes < veutFermes && !chantier('ferme') && (fermes < 2 ? peut(R.B.ferme.cost, 0) : aBois(R.B.ferme.cost, P.reserve * 0.3))) batir('ferme', null, 'ferme : la nourriture manque');
    if (!bats('scierie').length && n.wood >= 3 && aBois(R.B.scierie.cost, P.reserve * 0.3)) { const p = amas('wood'); if (p) batir('scierie', p, 'scierie près des arbres', 1); }
    if (!bats('carriere').length && n.stone + n.gold >= 2 && aBois(R.B.carriere.cost, P.reserve * 0.3)) { const p = amas('stone') || amas('gold'); if (p) batir('carriere', p, 'carrière près de la pierre', 1); }
    // 4. recherches économiques, puis militaires
    for (const id of TECH_ECO.concat(armee() >= 4 ? TECH_MIL : [])) { const t = R.TECH[id]; if (R.TECH_ACQUISE(id) || t.age > a) continue; const b = faits(t.at).find((x) => !x.r && !x.up); if (b && peut(t.cost, P.reserve)) { faire('recherche : ' + t.name, R.actions.rechercher(b, id)); break; } }
    // 5. armée : selon la cible du profil, relevée en cas de menace, et selon ce que les stocks permettent
    const veut = cibleArmee();
    const casernes = bats('caserne').length, veutCasernes = veut <= 0 ? 0 : Math.min(3, 1 + (veut - armee() > 6 ? 1 : 0) + (veut - armee() > 14 ? 1 : 0));
    if (casernes < veutCasernes && !chantier('caserne') && peut(R.B.caserne.cost, casernes ? P.reserve : 0)) batir('caserne', null, casernes ? 'caserne de plus : l\'armée est en retard sur la menace' : menace() ? 'caserne : une menace approche' : 'caserne');
    const enFormation = ['lancier', 'archer', 'catapulte'].reduce((q, u) => q + enFile(u), 0);
    const villageoisDabord = nv < P.villageois[a - 1] * 0.6 && R.popCap() - R.popUsed() <= 3 && !menace(); // logements presque pleins et trop peu de villageois : on leur garde la place
    if (armee() + enFormation < veut && !villageoisDabord) for (const cas of faits('caserne')) {
      if (cas.q.length >= 3) continue;
      const choix = Object.keys(P.melange).filter((u) => R.U[u].age <= a && peut(R.U[u].cost, menace() ? 0 : P.reserve * 0.5)).sort((x, y) => P.melange[y] - P.melange[x] || 0)[0];
      if (choix && R.popUsed() < R.popCap()) faire(R.U[choix].name, R.actions.former(cas, choix));
    }
    // 6. défenses : tours, selon le profil
    if (a >= 2 && bats('tour').length < Math.min(6, P.defenses + Math.floor((st.raid ? st.raid.n : 0) / 3)) && !chantier('tour') && peut(R.B.tour.cost, P.reserve)) batir('tour', null, 'tour de guet', 3);
    // 7. marchand : échanger ce qui déborde contre ce qui manque, jamais l'inverse (mêmes offres et même fonction que le joueur)
    const m = R.trader();
    if (m && m.state === 'stay') for (const o of m.offers) {
      const besoin = Math.max((R.AGE_COST[a] || {})[o.b] || 0, 300), surplus = st.res[o.a] - o.n >= Math.max(P.reserve * 2, 500);
      for (let i = 0; i < 3 && o.left > 0 && surplus && st.res[o.b] < besoin && st.res[o.a] - o.n >= Math.max(P.reserve * 2, 500); i++) { if (!R.doTrade(o)) break; compte.decisions++; note('marchand : ' + o.n + ' ' + o.a + ' contre ' + o.m + ' ' + o.b); }
    }
    // 8. changement d'âge : quand le royaume est assez peuplé et que la réserve reste intacte
    const c = R.AGE_COST[a];
    if (c && !donjon.up && nv >= Math.min(P.villageois[a - 1], 6 + 3 * a) / P.hate + 2 && (armee() >= veut * 0.5 || !menace()) && peut(c, P.reserve * 0.4)) faire('passage à l\'âge ' + (a + 1), R.actions.age());
  }
  return { profil: P, decider, journal, compte, etat: () => ({ age: R.age(), villageois: villageois().length, armee: armee(), batiments: S().b.length, stocks: RES.map((k) => Math.floor(S().res[k])), repartition: (() => { const n = {}; for (const u of villageois()) { const t = tache(u); n[t] = (n[t] || 0) + 1; } return n; })() }) };
}
