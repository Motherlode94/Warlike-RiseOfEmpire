/* Essai de bout en bout des attaques entre joueurs, joué contre le vrai service en ligne : ouvrir index.html?duel
 * Deux royaumes d'essai sont inscrits, l'un attaque l'autre avec le vrai moteur du jeu, puis les deux sont retirés.
 * Rien n'est simulé côté serveur. Chaque passage écrit une quinzaine de fiches dans le stockage en ligne.
 */
(async () => {
'use strict';
const R = window.__roe, S = () => R.S();
const out = document.createElement('div');
out.id = 'testOut';
out.style.cssText = 'position:fixed;inset:0;z-index:99;overflow:auto;background:rgba(12,20,18,.94);color:#eef3ee;font:15px/1.5 system-ui,sans-serif;padding:20px;-webkit-user-select:text;user-select:text';
document.body.appendChild(out);
const lines = []; let pass = 0, fail = 0, done = false;
const show = () => { out.innerHTML = '<h1 style="font-size:20px;margin:0 0 14px">' + (done ? 'Duel en ligne : ' + pass + ' contrôles réussis sur ' + (pass + fail) : 'Duel en ligne en cours…') + '</h1>' + lines.join('') + '<p style="margin-top:16px"><a href="index.html" style="color:#e8b93a">Retour au jeu</a></p>'; };
const line = (good, text) => { if (good) pass++; else fail++; lines.push('<p style="margin:0 0 8px;color:' + (good ? '#7fd26a' : '#ff8a73') + '">' + (good ? '✓ ' : '✗ ') + String(text).replace(/</g, '&lt;') + '</p>'); show(); };
const post = async (route, body) => {
  const r = await fetch('api/' + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, d: await r.json().catch(() => ({})) };
};
const closeReport = () => { const d = document.getElementById('report'); if (d.open) d.close(); };
const tag = Math.random().toString(36).slice(2, 6);
let A = null, B = null;
show();
try {
  // 1. inscription des deux joueurs
  A = (await post('register', { name: 'Essai attaquant ' + tag })).d; B = (await post('register', { name: 'Essai défenseur ' + tag })).d;
  line(A.id && A.token && B.id && B.token && A.id !== B.id, 'Inscription : deux royaumes distincts créés sur le service');
  const idA = { id: A.id, token: A.token }, idB = { id: B.id, token: B.token };
  line((await post('targets', { id: A.id, token: 'faux' })).status === 401, 'Sécurité : un mauvais jeton est refusé');

  // 2. le défenseur bâtit son royaume et le publie
  R.reset(777);
  for (const k in S().res) S().res[k] = 5000;
  R.place('maison', true); R.place('caserne', true); R.place('ferme', true);
  S().b.find((b) => b.type === 'donjon').lvl = 2; // âge II
  R.place('tour', true);
  R.spread(12, 13, 3).forEach((c) => R.spawn('lancier', c[0], c[1]));
  for (const k in S().res) S().res[k] = 2000;
  const snapB = R.snapNet(), powB = R.power();
  let r = await post('sync', { ...idB, name: B.name, power: powB, faction: '#2f6fc8', snap: snapB, changed: true, force: true });
  line(r.status === 200 && r.d.inbox.length === 0, 'Défenseur : royaume publié (' + snapB.b.length + ' bâtiments, 3 lanciers, 2000 de chaque ressource)');

  // 3. l'attaquant publie le sien et cherche des cibles
  R.reset(778);
  for (const k in S().res) S().res[k] = 5000;
  r = await post('sync', { ...idA, name: A.name, power: powB, faction: '#c8452f', snap: R.snapNet(), changed: true, force: true });
  r = await post('targets', idA);
  const card = (r.d.targets || []).find((c) => c.id === B.id);
  line(!!card && card.name === B.name && !('token' in card) && !('snap' in card), 'Attaquant : le défenseur apparaît parmi les cibles, sans jeton ni détail du royaume');

  // 4. reconnaissance : le royaume reçu est bien celui publié
  r = await post('scout', { ...idA, target: B.id });
  const snap = r.d.snap, loot = r.d.loot;
  line(r.status === 200 && JSON.stringify(snap.b) === JSON.stringify(snapB.b) && snap.army.lancier === 3 && snap.seed === 777, 'Reconnaissance : bâtiments, garnison et carte du défenseur reçus à l\'identique');
  line(loot && loot.gold === 500 && loot.food === 500, 'Butin possible : un quart des réserves (500 de chaque), sous le plafond de l\'âge II');

  // 5. l'assaut, avec le vrai moteur
  R.spread(12, 13, 26).forEach((c, i) => R.spawn(i < 18 ? 'lancier' : i < 24 ? 'archer' : 'catapulte', c[0], c[1]));
  const m = { id: 9001, node: 'x', units: { lancier: 18, archer: 6, catapulte: 2 }, hero: false, t: 1, total: 1, phase: 'ready', loot: null, rival: { kind: 'rival', id: B.id, name: B.name, x: 5, y: 5, size: 2 } };
  for (const u of R.units().slice()) if (u.type !== 'villageois') u.hp = 0;
  R.sim(0.2); S().w.marches.push(m);
  const homeSeed = S().seed;
  R.beginSiege(m, snap, loot);
  const dj = S().foe.b.find((b) => b.type === 'donjon');
  line(!!R.siege() && S().seed === 777 && !!dj && S().foe.b.length === snapB.b.length && R.foes().length === 3, 'Assaut : le royaume du défenseur est chargé chez l\'attaquant, avec sa garnison');
  R.orderAttack(R.units(), dj);
  R.sim(200, () => !!R.siege());
  closeReport();
  const res = R.lastSiege();
  line(!R.siege() && S().seed === homeSeed && res && res.stars >= 2, 'Assaut terminé : ' + (res ? res.stars + ' étoile(s), ' + Math.round(res.frac * 100) + ' % détruit' : 'pas de résultat') + ', retour au royaume de l\'attaquant');

  // 6. le résultat est transmis ; le serveur plafonne un butin gonflé
  const greedy = { food: 999999, wood: res.loot.wood, stone: res.loot.stone, gold: res.loot.gold };
  r = await post('result', { ...idA, target: B.id, stars: res.stars, loot: greedy });
  const cap = Math.floor(500 * res.stars / 3);
  line(r.status === 200 && r.d.loot.food === cap && r.d.loot.gold === res.loot.gold && r.d.trophies === 10 * res.stars, 'Résultat enregistré : butin plafonné par le serveur à ' + cap + ' par ressource, ' + r.d.trophies + ' trophées');
  const sent = r.d.loot;

  // 7. le défenseur revient : il découvre l'attaque
  r = await post('sync', { ...idB, name: B.name, power: powB, faction: '#2f6fc8', snap: snapB, changed: false });
  const att = (r.d.inbox || [])[0];
  line(r.d.inbox.length === 1 && att.from === A.name && att.stars === res.stars && att.loot.gold === sent.gold && r.d.shield > Date.now(), 'Défenseur de retour : une attaque de « ' + (att && att.from) + ' » dans sa boîte, bouclier actif');
  R.reset(777); for (const k in S().res) S().res[k] = 2000;
  R.applyInbox(r.d.inbox);
  const shown = document.querySelector('#reportBody').textContent;
  line(S().res.gold === 2000 - sent.gold && S().res.food === 2000 - sent.food && shown.indexOf(A.name) >= 0, 'Défenseur : ses réserves baissent du butin pris et le rapport nomme l\'attaquant');
  closeReport();
  r = await post('sync', { ...idB, name: B.name, power: powB, snap: snapB, changed: false });
  line(r.d.inbox.length === 0, 'La même attaque n\'est pas comptée deux fois');

  // 8. bouclier
  r = await post('targets', idA);
  const again = await post('scout', { ...idA, target: B.id });
  line(!(r.d.targets || []).some((c) => c.id === B.id) && again.status === 409, 'Bouclier : le défenseur n\'est plus proposé et ne peut plus être attaqué');
} catch (e) {
  line(false, 'Erreur inattendue : ' + (e && e.message));
} finally {
  // 9. ménage : les deux royaumes d'essai sont retirés
  let clean = true;
  for (const p of [A, B]) if (p && p.id) { const r = await post('leave', { id: p.id, token: p.token }).catch(() => ({ status: 0 })); if (r.status !== 200) clean = false; }
  if (A && A.id) { const r = await post('targets', { id: A.id, token: A.token }).catch(() => ({ status: 0 })); if (r.status !== 401) clean = false; }
  line(clean, 'Ménage : les deux royaumes d\'essai sont retirés du service');
  closeReport(); R.reset(424242);
  done = true; show();
  window.__testResult = { pass, total: pass + fail };
}
})();
