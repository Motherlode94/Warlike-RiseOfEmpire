/* Essai de bout en bout des attaques entre joueurs, joué contre le vrai service en ligne : ouvrir index.html?duel
 * Deux royaumes d'essai sont inscrits, l'un attaque l'autre avec le vrai moteur du jeu, puis les deux sont retirés.
 * Le service rejoue l'assaut avec le moteur du jeu : l'essai vérifie que son résultat est celui de la partie jouée ici. Chaque passage écrit une quinzaine de fiches dans le stockage en ligne.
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

  // 4. l'ancienne porte est fermée : un résultat déclaré par le navigateur est refusé
  r = await post('result', { ...idA, target: B.id, stars: 3, loot: { food: 9999, wood: 9999, stone: 9999, gold: 9999 } });
  line(r.status === 410, 'Triche : annoncer soi-même une victoire est refusé par le service');
  r = await post('assault/start', { ...idA, target: B.id, army: { lancier: 60, archer: 60, catapulte: 60 }, hero: false, snap: R.snapNet() });
  line(r.status === 400, 'Triche : une armée impossible pour ce royaume est refusée (' + (r.d.error || '') + ')');

  // 5. session d'assaut : le serveur fige la cible, valide l'armée et donne la graine
  for (let i = 0; i < 6; i++) R.place('maison', true);
  S().b[0].lvl = 3; R.place('caserne', true);
  const army = { lancier: 18, archer: 6, catapulte: 2 };
  const snapA = R.snapNet();
  r = await post('assault/start', { ...idA, target: B.id, army, hero: false, snap: snapA });
  const ses = r.d, snap = ses.snap, loot = ses.loot;
  line(r.status === 200 && /^[a-f0-9]{32}$/.test(ses.sid) && ses.seed > 0 && JSON.stringify(snap.b) === JSON.stringify(snapB.b) && snap.army.lancier === 3 && snap.seed === 777, 'Session ouverte : royaume du défenseur reçu à l\'identique, graine fournie par le serveur');
  line(loot && loot.gold === 500 && loot.food === 500, 'Butin possible : un quart des réserves (500 de chaque), sous le plafond de l\'âge II');

  // 6. l'assaut, joué dans ce navigateur avec le vrai moteur ; chaque ordre est journalisé
  const m = { id: 9001, node: 'x', units: army, hero: false, t: 1, total: 1, phase: 'ready', loot: null, rival: { kind: 'rival', id: B.id, name: B.name, x: 5, y: 5, size: 2 } };
  S().w.marches.push(m);
  const homeSeed = S().seed;
  R.beginSiege(m, snap, loot, ses.seed, null, ses);
  const dj = S().foe.b.find((b) => b.type === 'donjon');
  line(!!R.siege() && S().seed === 777 && !!dj && S().foe.b.length === snapB.b.length && R.foes().length === 3, 'Assaut : le royaume du défenseur est chargé chez l\'attaquant, avec sa garnison');
  const ids = R.units().map((u) => u.id);
  R.issue({ k: 'a', u: ids, b: dj.id });
  R.sim(8); R.issue({ k: 'm', u: ids.slice(0, 4), x: 12, y: 16 }); R.sim(4); R.issue({ k: 'a', u: ids, b: dj.id });
  const log = R.siege().log.slice();
  R.sim(200, () => !!R.siege());
  closeReport();
  const res = R.lastSiege();
  line(!R.siege() && S().seed === homeSeed && res && res.stars >= 2, 'Assaut terminé chez l\'attaquant : ' + (res ? res.stars + ' étoile(s), ' + Math.round(res.frac * 100) + ' % détruit, ' + log.length + ' ordres' : 'pas de résultat'));

  // 7. le serveur rejoue les ordres avec le même moteur : son résultat fait foi, et doit être le même
  await new Promise((ok) => setTimeout(ok, Math.max(0, log[log.length - 1].t * R.STEP * 1000 - 4000))); // le journal ne peut pas devancer l'horloge du serveur
  const t1 = performance.now();
  r = await post('assault/finish', { ...idA, sid: ses.sid, log, stars: 3, loot: { food: 9999, wood: 9999, stone: 9999, gold: 9999 } });
  const off = r.d, ms = Math.round(performance.now() - t1);
  line(r.status === 200, 'Le serveur a rejoué l\'assaut en ' + ms + ' ms' + (r.status === 200 ? '' : ' — refus ' + r.status + ' : ' + (off.error || 'pas de réponse lisible')));
  line(r.status === 200 && off.stars === res.stars && off.ticks === res.ticks && JSON.stringify(off.left) === JSON.stringify(res.left) && JSON.stringify(off.loot) === JSON.stringify(res.loot),
    'Résultat officiel identique à la partie jouée : ' + off.stars + ' étoile(s), survivants ' + JSON.stringify(off.left) + ' (navigateur : ' + res.stars + ', ' + JSON.stringify(res.left) + ')');
  const cap = Math.floor(500 * (off.stars || 0) / 3);
  line(r.status === 200 && off.loot.food === cap && off.trophies === 10 * off.stars, 'Butin officiel : ' + cap + ' par ressource ; la victoire à 3 étoiles et les 9999 glissés dans la requête sont ignorés');
  const sent = off.loot || {};
  r = await post('assault/finish', { ...idA, sid: ses.sid, log: [] });
  const r2 = await post('assault/finish', { id: B.id, token: B.token, sid: ses.sid, log });
  line(r.status === 200 && r.d.stars === off.stars && r.d.trophies === off.trophies && r2.status === 403, 'Requête rejouée : même résultat, trophées inchangés ; la session est refusée à un autre joueur');

  // 8. le défenseur revient : il découvre l'attaque, une seule fois
  r = await post('sync', { ...idB, name: B.name, power: powB, faction: '#2f6fc8', snap: snapB, changed: false });
  const att = (r.d.inbox || [])[0];
  line(r.d.inbox.length === 1 && att.from === A.name && att.stars === off.stars && att.loot.gold === sent.gold && r.d.shield > Date.now(), 'Défenseur de retour : une seule attaque de « ' + (att && att.from) + ' » dans sa boîte, bouclier actif');
  R.reset(777); for (const k in S().res) S().res[k] = 2000;
  R.applyInbox(r.d.inbox);
  const shown = document.querySelector('#reportBody').textContent;
  line(S().res.gold === 2000 - sent.gold && S().res.food === 2000 - sent.food && shown.indexOf(A.name) >= 0, 'Défenseur : ses réserves baissent du butin officiel et le rapport nomme l\'attaquant');
  closeReport();
  r = await post('sync', { ...idB, name: B.name, power: powB, snap: snapB, changed: false });
  line(r.d.inbox.length === 0, 'La même attaque n\'est pas comptée deux fois');

  // 9. bouclier
  r = await post('targets', idA);
  const again = await post('assault/start', { ...idA, target: B.id, army, hero: false, snap: snapA });
  line(!(r.d.targets || []).some((c) => c.id === B.id) && again.status === 409, 'Bouclier : le défenseur n\'est plus proposé et ne peut plus être attaqué');
} catch (e) {
  line(false, 'Erreur inattendue : ' + (e && e.message));
} finally {
  // 10. ménage : les deux royaumes d'essai sont retirés
  let clean = true;
  for (const p of [A, B]) if (p && p.id) { const r = await post('leave', { id: p.id, token: p.token }).catch(() => ({ status: 0 })); if (r.status !== 200) clean = false; }
  if (A && A.id) { const r = await post('targets', { id: A.id, token: A.token }).catch(() => ({ status: 0 })); if (r.status !== 401) clean = false; }
  line(clean, 'Ménage : les deux royaumes d\'essai sont retirés du service');
  closeReport(); R.reset(424242);
  done = true; show();
  window.__testResult = { pass, total: pass + fail };
}
})();
