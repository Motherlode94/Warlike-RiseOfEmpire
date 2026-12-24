// Certification du Worker : la même suite sert en local (worker/test/monde.test.mjs) et sur Cloudflare (page /diag).
// call(op, body, jeton?) -> { status, ms, ...réponse }.
// Chaque scénario est indépendant : il crée ses propres royaumes d'essai (préfixe unique par passage), ne purge rien,
// et ses exceptions sont capturées. Un contrôle note toujours ce qui était attendu et ce qui a été obtenu.
const ARMY = { lancier: 22, archer: 8, catapulte: 3 };
const ALL = Array.from({ length: 80 }, (_, i) => i + 1), LOG = [{ t: 0, k: 'a', u: ALL, b: 2 }];
const par = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
const som = (x) => x.food + x.wood + x.stone + x.gold;
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]) : 0; };
const stats = (a) => ({ n: a.length, mediane: pct(a, 0.5), p95: pct(a, 0.95), p99: pct(a, 0.99), max: pct(a, 1) });
const lotId = () => 'lot-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
const court = (v) => { const t = typeof v === 'string' ? v : JSON.stringify(v); return t === undefined ? 'rien' : t.length > 160 ? t.slice(0, 157) + '…' : t; };

// Schéma des réponses : une réponse incomplète est une erreur nommée, pas une exception plus loin.
class Reponse extends Error {}
function etatDe(r, quoi) { // extrait l'état officiel d'une réponse, ou explique précisément ce qui manque
  const e = r && r.etat;
  if (!e || !Number.isInteger(e.v) || !e.res || !e.unites || !Array.isArray(e.b)) throw new Reponse(quoi + ' : état officiel attendu dans la réponse, reçu statut ' + (r && r.status) + ' ' + court(r && (r.error || r)));
  return e;
}

// Un client de jeu : il tient sa version locale, envoie ses lots, et se recale sur l'état officiel en cas de conflit.
function client(call, id, appareil) {
  const c = { v: 0, etat: null, appareil,
    async lire(now) { const r = await call('eco/etat', { id, now }); c.etat = etatDe(r, appareil + ' lit le royaume'); c.v = c.etat.v; return c.etat; },
    async envoyer(cmds, now, lot = lotId()) { // un envoi ; ne modifie la version locale que si le serveur a validé
      const r = await call('eco/commandes', { id, v: c.v, cmds, now, appareil, lot });
      if (r.status === 200) { c.etat = etatDe(r, appareil + ' reçoit la validation'); c.v = c.etat.v; }
      return r;
    },
    async jouer(cmds, now) { // envoi avec réconciliation : en cas de conflit, se recale sur l'état officiel et renvoie le même lot une fois
      const lot = lotId(); let r = await c.envoyer(cmds, now, lot);
      if (r.status === 409) { c.etat = etatDe(r, appareil + ' se recale après conflit'); c.v = c.etat.v; r = await c.envoyer(cmds, now, lot); r.recale = true; }
      return r;
    } };
  return c;
}

export const SCENARIOS = [
  { id: 'acces', nom: 'Accès non autorisés', async run(x) {
    x.egal('Mauvais jeton refusé', 401, (await x.call('ping', {}, 'mauvais-jeton-mauvais-jeton-0000')).status);
    x.egal('Sans jeton, refusé', 401, (await x.call('ping', {}, '')).status);
    x.egal('Bon jeton accepté', 200, (await x.call('ping', {})).status);
    x.egal('Royaume hors « test- » refusé (lecture)', 400, (await x.call('etat', { id: 'joueur-reel' })).status);
    x.egal('Royaume hors « test- » refusé (assaut)', 400, (await x.call('ouvrir', { id: 'joueur-reel', cible: x.id('a', 0), army: ARMY })).status);
    x.egal('Purge sans confirmation refusée', 400, (await x.call('vider', {})).status);
  } },
  { id: 'persistance', nom: 'Persistance du stockage', async run(x) {
    const p = await x.call('ping', {}), m = await x.call('marque/lire', {});
    x.rep.stockage = { objet: p.objet, nom_objet: p.nom_objet, ne_le: p.stockage_ne_le, version: p.version, royaumes: p.royaumes, sessions: p.sessions, livre: p.livre, officiels: p.officiels, eco: p.eco };
    x.vrai('Identité de l\'objet et date de début de suivi du stockage lisibles', typeof p.objet === 'string' && p.objet.length > 8 && p.stockage_ne_le > 0, { objet: p.objet, ne_le: p.stockage_ne_le });
    x.rep.marqueur = m.marqueur ? { jeton: m.marqueur.jeton, pose_le: m.marqueur.pose_le, version_de_pose: m.marqueur.version, version_actuelle: m.version, redeploye: m.redeploye, meme_stockage: m.meme_stockage } : null;
    if (!m.marqueur) return x.info('Aucun marqueur posé : cliquer « Poser un marqueur », redéployer le Worker, puis relancer ce scénario');
    x.egal('Le marqueur est toujours dans le même stockage', true, m.meme_stockage);
    if (!m.redeploye) return x.info('Marqueur présent, mais la version du Worker est celle qui l\'a posé : pas de redéploiement depuis, preuve non concluante');
    x.vrai('Marqueur retrouvé après redéploiement (posé par la version ' + String(m.marqueur.version).slice(0, 8) + ', lu par la version ' + String(m.version).slice(0, 8) + ')', m.redeploye && m.meme_stockage, m);
  } },
  { id: 'verrou', nom: 'Verrou atomique et transactions', async run(x) {
    let now = x.t0; await x.call('peupler', { n: 26, prefixe: x.pre('v') });
    const id = (i) => x.id('v', i);
    let r = await par(20, (i) => x.call('ouvrir', { id: id(i + 1), cible: id(0), army: ARMY, now }));
    const won = r.filter((q) => q.status === 200);
    x.egal('1. Vingt ouvertures simultanées sur une cible : succès', 1, won.length);
    x.egal('1. … et refus pour « déjà attaqué »', 19, r.filter((q) => q.status === 409).length);
    if (won.length !== 1) throw new Reponse('aucune session unique ouverte, la suite du scénario n\'a pas de sens');
    const who = id(r.findIndex((q) => q.status === 200) + 1), sid = won[0].sid;
    r = await x.call('conclure', { id: who, sid, log: LOG, panne: true, now: now + 100e3 });
    let st = await x.call('etat', { id: id(0), now });
    x.egal('2. Panne en pleine transaction : statut', 500, r.status);
    x.egal('2. … aucune ligne au grand livre, or intact, verrou conservé', [0, 4000, sid], [st.livre && st.livre.length, st.res && st.res.gold, st.verrou]);
    r = await par(12, (i) => x.call('conclure', { id: who, sid, log: i % 3 ? LOG : [], now: now + 120e3 }));
    x.egal('3. Douze fins simultanées, journaux différents : résultats distincts', 1, new Set(r.map((q) => JSON.stringify([q.status, q.stars, q.loot, q.left]))).size);
    st = await x.call('etat', { id: id(0), now: now + 130e3 }); const me = await x.call('etat', { id: who });
    const stars = r[0].stars, loot = st.livre && st.livre[0] ? st.livre[0].butin : {};
    x.egal('4. Une seule ligne au grand livre', 1, st.livre && st.livre.length);
    x.egal('4. Réserves de la cible = 4000 moins le butin', [4000 - loot.gold, 4000 - loot.food], [st.res.gold, st.res.food]);
    x.egal('4. Trophées de l\'attaquant = 10 par étoile', 10 * stars, me.trophees);
    x.egal('5. Verrou levé à la conclusion', null, st.verrou);
    x.egal('5. Bouclier si et seulement si victoire', stars > 0, st.bouclier > now);
    now += 2 * 3600e3;
    const a = await x.call('ouvrir', { id: id(21), cible: id(0), army: ARMY, now });
    x.egal('6. Cible verrouillée pendant l\'assaut', [200, 409], [a.status, (await x.call('ouvrir', { id: id(22), cible: id(0), army: ARMY, now })).status]);
    await x.call('abandonner', { id: id(21), sid: a.sid });
    const b2 = await x.call('ouvrir', { id: id(22), cible: id(0), army: ARMY, now });
    x.egal('7. Abandon : verrou libéré tout de suite', 200, b2.status);
    r = await x.call('conclure', { id: id(21), sid: a.sid, log: LOG, now });
    x.egal('8. Session abandonnée : ne rapporte plus rien', [true, 1], [r.abandon, (await x.call('etat', { id: id(0) })).livre.length]);
    x.egal('9. Session jamais conclue : verrou tombé à l\'expiration', 200, (await x.call('ouvrir', { id: id(23), cible: id(0), army: ARMY, now: now + 901e3 })).status);
    x.egal('10. Session expirée : ne rapporte rien', 410, (await x.call('conclure', { id: id(22), sid: b2.sid, log: LOG, now: now + 902e3 })).status);
  } },
  { id: 'parallele', nom: 'Assauts en parallèle et requêtes rejouées', async run(x) {
    let now = x.t0; await x.call('peupler', { n: 40, prefixe: x.pre('p') });
    const id = (i) => x.id('p', i);
    const open = await par(15, (i) => x.call('ouvrir', { id: id(i), cible: id(15 + i), army: ARMY, now }));
    x.egal('11. Quinze sessions ouvertes en parallèle sur quinze cibles', 15, open.filter((q) => q.status === 200).length);
    const fin = await par(15, (i) => x.call('conclure', { id: id(i), sid: open[i].sid, log: LOG, now: now + 100e3 }));
    const ets = await par(15, (i) => x.call('etat', { id: id(15 + i) }));
    x.egal('12. Quinze assauts conclus', 15, fin.filter((q) => q.status === 200).length);
    x.egal('12. Une ligne par cible et réserves exactes', 15, ets.filter((e, i) => e.livre && e.livre.length === 1 && fin[i].loot && e.res.gold === 4000 - fin[i].loot.gold && e.livre[0].etoiles === fin[i].stars).length);
    let r = await x.call('conclure', { id: id(0), sid: open[0].sid, log: [], stars: 3, loot: { gold: 9999 }, now: now + 200e3 });
    x.egal('Requête rejouée : marquée rejouée, mêmes étoiles', [true, fin[0].stars], [r.rejouee, r.stars]);
    x.egal('Requête rejouée : ni ligne ni trophées en plus', [1, 10 * fin[0].stars], [(await x.call('etat', { id: id(15) })).livre.length, (await x.call('etat', { id: id(0) })).trophees]);
    x.egal('Session d\'un autre joueur refusée', 403, (await x.call('conclure', { id: id(1), sid: open[0].sid, log: LOG, now })).status);
    x.egal('Session inconnue, puis mal formée', [404, 400], [(await x.call('conclure', { id: id(0), sid: 'f'.repeat(32), log: LOG, now })).status, (await x.call('conclure', { id: id(0), sid: '../royaume', log: LOG, now })).status]);
    x.egal('Bouclier respecté', fin[0].stars > 0 ? 409 : 200, (await x.call('ouvrir', { id: id(31), cible: id(15), army: ARMY, now: now + 300e3 })).status);
    now += 4 * 3600e3;
    const s2 = await x.call('ouvrir', { id: id(32), cible: id(33), army: ARMY, now });
    const bad = [null, 'x', [{ t: -1, k: 'a', u: [1], b: 2 }], [{ t: 5, k: 's', u: [1] }, { t: 2, k: 's', u: [1] }], [{ t: 0, k: 'gagne', u: [1] }], [{ t: 0, k: 'm', u: [1], x: 1.5, y: 2 }]], rb = [];
    for (const l of bad) rb.push((await x.call('conclure', { id: id(32), sid: s2.sid, log: l, now: now + 100e3 })).status);
    x.egal('Journaux d\'ordres mal formés refusés', [400, 400, 400, 400, 400, 400], rb);
    x.egal('Journal en avance sur l\'horloge refusé', 400, (await x.call('conclure', { id: id(32), sid: s2.sid, log: [{ t: 3000, k: 'end' }], now: now + 10e3 })).status);
    r = await x.call('conclure', { id: id(32), sid: s2.sid, log: [{ t: 0, k: 'end' }], now: now + 100e3 });
    x.egal('Retraite immédiate : aucune étoile, armée entière, cible intacte', [0, ARMY.lancier, 4000], [r.stars, r.left && r.left.lancier, (await x.call('etat', { id: id(33) })).res.gold]);
    x.egal('Même cible avant 30 minutes refusée', 429, (await x.call('ouvrir', { id: id(32), cible: id(33), army: ARMY, now: now + 60e3 })).status);
    x.egal('Armée impossible, puis vide, refusées', [400, 400], [(await x.call('ouvrir', { id: id(34), cible: id(35), army: { lancier: 60, archer: 60, catapulte: 60 }, now })).status, (await x.call('ouvrir', { id: id(34), cible: id(35), army: {}, now })).status]);
    x.egal('… sans verrouiller la cible', null, (await x.call('etat', { id: id(35), now })).verrou);
  } },
  { id: 'determinisme', nom: 'Déterminisme du rejeu', async run(x) {
    const ms = []; let same = 0, total = 24, fait = 0;
    for (let i = 0; i < total; i++) { const c = await x.call('corpus', { i }); if (c.status === 200) { total = c.total; fait++; ms.push(c.ms); if (c.identique) same++; } }
    x.rep.rejeu = stats(ms);
    x.egal('13. Assauts de référence rejoués', total, fait);
    x.egal('13. … identiques au résultat enregistré dans le dépôt', total, same);
  } },
  { id: 'economie', nom: 'Économie autoritaire', async run(x) {
    const E = x.id('e', 1), c = client(x.call, E, 'pc'); let t = x.t0;
    let r = await x.call('eco/creer', { id: E, now: t, appareil: 'pc' }), e = etatDe(r, 'création du royaume');
    x.egal('Royaume officiel créé aux conditions de départ', [1, 600, 3], [e.v, som(e.res), e.unites.villageois]);
    x.egal('Il ne se recrée pas', 409, (await x.call('eco/creer', { id: E, now: t })).status);
    await c.lire(t);
    x.egal('Lot sans identifiant refusé', 400, (await x.call('eco/commandes', { id: E, v: c.v, cmds: [{ k: 'age' }], now: t })).status);
    t += 100e3; r = await c.envoyer([{ k: 'recolte', res: { food: 1e9, wood: 1e9, stone: 1e9, gold: 1e9 } }], t); e = etatDe(r, 'récolte falsifiée');
    x.vrai('Récolte falsifiée (un milliard déclaré) : crédit entre 1 et 376, le plafond de trois villageois en 100 s', som(e.res) - 600 > 0 && som(e.res) - 600 <= 376, som(e.res) - 600);
    const base = e;
    x.egal('Récolte négative, puis illisible, refusées', [400, 400], [(await c.envoyer([{ k: 'recolte', res: { food: -500, wood: 0, stone: 0, gold: 0 } }], t)).status, (await c.envoyer([{ k: 'recolte', res: { food: 'beaucoup' } }], t)).status]);
    x.egal('… stocks inchangés', base.res, (await c.lire(t)).res);
    r = await c.envoyer([{ k: 'construire', type: 'maison', x: 14, y: 10 }], t); e = etatDe(r, 'construction');
    x.egal('Construction validée : bois débité de 30, un bâtiment de plus', [base.res.wood - 30, 2], [e.res.wood, e.b.length]);
    const st = async (cmd) => (await c.envoyer([cmd], t)).status;
    x.egal('Refus : emplacement occupé, sur le donjon, hors carte, bâtiment interdit, âge ultérieur', [400, 400, 400, 400, 400], [await st({ k: 'construire', type: 'maison', x: 14, y: 10 }), await st({ k: 'construire', type: 'ferme', x: 10, y: 10 }), await st({ k: 'construire', type: 'ferme', x: 40, y: 3 }), await st({ k: 'construire', type: 'forteresse', x: 20, y: 20 }), await st({ k: 'construire', type: 'tour', x: 20, y: 20 })]);
    const w0 = await c.lire(t);
    r = await c.envoyer([{ k: 'construire', type: 'ferme', x: 16, y: 10 }, { k: 'former', u: 'archer', b: 1 }], t);
    const w1 = await c.lire(t);
    x.egal('Lot tout ou rien : refus sur la 2e commande', [400, 1], [r.status, r.commande]);
    x.egal('… version, bois et bâtiments inchangés', [w0.v, w0.res.wood, w0.b.length], [w1.v, w1.res.wood, w1.b.length]);
    r = await c.envoyer([{ k: 'former', u: 'villageois', b: 1 }, { k: 'former', u: 'villageois', b: 1 }], t); e = etatDe(r, 'recrutement');
    x.egal('Recrutement : payé tout de suite, livré plus tard', [w0.res.food - 100, 3, 2], [e.res.food, e.unites.villageois, e.file.length]);
    x.egal('Refus : population au maximum, mauvais bâtiment, unité inconnue', [400, 400, 400], [await st({ k: 'former', u: 'villageois', b: 1 }), await st({ k: 'former', u: 'lancier', b: 1 }), await st({ k: 'former', u: 'dragon', b: 1 })]);
    t += 25e3; e = await c.lire(t);
    x.egal('Horloge du serveur : les deux villageois sont arrivés pendant l\'absence', [5, 0], [e.unites.villageois, e.file.length]);
    x.egal('Refus : âge sans ressources, recherche dans le mauvais bâtiment', [400, 400], [await st({ k: 'age' }), await st({ k: 'rechercher', id: 'haches', b: 1 })]);
    for (let i = 0; i < 9; i++) { t += 150e3; await c.envoyer([{ k: 'recolte', res: { food: 400, wood: 300, stone: 0, gold: 200 } }], t); }
    r = await c.envoyer([{ k: 'construire', type: 'scierie', x: 18, y: 10 }, { k: 'age' }], t); e = etatDe(r, 'passage d\'âge');
    x.egal('Passage d\'âge : payé, encore à l\'âge I, délai en cours', [1, true], [e.age, e.ageFin > t]);
    x.egal('Second passage pendant le premier refusé', 400, await st({ k: 'age' }));
    t += 41e3; const sc = e.b.find((b) => b.type === 'scierie').id;
    r = await c.envoyer([{ k: 'rechercher', id: 'haches', b: sc }], t); e = etatDe(r, 'recherche');
    x.egal('Âge II atteint au terme du délai, recherche lancée', [2, 1], [e.age, e.recherche.length]);
    x.egal('Refus : recherche répétée, seconde recherche dans le même bâtiment', [400, 400], [await st({ k: 'rechercher', id: 'haches', b: sc }), await st({ k: 'rechercher', id: 'pics', b: sc })]);
    const h0 = await c.lire(t); t += 10 * 3600e3;
    r = await c.envoyer([{ k: 'recolte', res: { food: 1e6, wood: 1e6, stone: 1e6, gold: 1e6 } }], t); e = etatDe(r, 'récolte après absence');
    x.vrai('Dix heures d\'absence : une récolte ne couvre que 150 s (au plus 1262)', som(e.res) - som(h0.res) <= 1262, som(e.res) - som(h0.res));
    const lv = (await x.call('eco/livre', { id: E, n: 200 })).lignes || [], tot = { food: 0, wood: 0, stone: 0, gold: 0 };
    for (const l of lv) for (const k in l.delta) tot[k] += l.delta[k];
    x.egal('Grand livre économique (' + lv.length + ' lignes) : sa somme redonne les stocks officiels', (await c.lire(t)).res, tot);
  } },
  { id: 'sync', nom: 'Synchronisation entre appareils', async run(x) {
    const E = x.id('s', 1), t = x.t0, bois = (e) => e.res.wood, maisons = (e) => e.b.filter((b) => b.type === 'maison').length;
    etatDe(await x.call('eco/creer', { id: E, now: t }), 'création');
    // les six paires demandées : même protocole pour tous, seul le nom de l'appareil change
    let col = 12;
    for (const [n1, n2] of [['pc', 'android'], ['android', 'pc'], ['android-1', 'android-2'], ['onglet-1', 'onglet-2'], ['tablette', 'pc']]) {
      const a = client(x.call, E, n1), b = client(x.call, E, n2); const avant = await a.lire(t); await b.lire(t);
      const ca = [{ k: 'construire', type: 'palissade', x: col, y: 20 }], cb = [{ k: 'construire', type: 'palissade', x: col, y: 22 }]; col++;
      const [ra, rb] = await Promise.all([a.envoyer(ca, t), b.envoyer(cb, t)]);
      const perd = ra.status === 409 ? a : rb.status === 409 ? b : null, cmdPerd = perd === a ? ca : cb, rPerd = perd === a ? ra : rb;
      x.egal(n1 + ' et ' + n2 + ' en même temps : un lot validé, un conflit', [200, 409], [ra.status, rb.status].sort());
      if (!perd) continue;
      x.egal('… la réponse de conflit porte l\'état officiel, à la version suivante', [true, avant.v + 1], [rPerd.conflit, etatDe(rPerd, 'réponse de conflit').v]);
      const mid = await a.lire(t);
      x.egal('… le bois n\'est débité qu\'une fois', bois(avant) - 8, bois(mid));
      perd.v = rPerd.etat.v; perd.etat = rPerd.etat; // l'appareil en retard se recale sur l'état reçu…
      const r2 = await perd.envoyer(cmdPerd, t);     // …et renvoie SA commande
      x.egal('… ' + perd.appareil + ', recalé, renvoie sa commande : validée', 200, r2.status);
      const apres = await a.lire(t);
      x.egal('… deux palissades de plus, bois débité deux fois, pas davantage', [avant.b.length + 2, bois(avant) - 16], [apres.b.length, bois(apres)]);
    }
    // réponse perdue après validation : le client renvoie le même lot
    const c = client(x.call, E, 'android'); const p0 = await c.lire(t), lot = lotId(), cmds = [{ k: 'construire', type: 'maison', x: 20, y: 26 }];
    const r1 = await x.call('eco/commandes', { id: E, v: c.v, cmds, now: t, appareil: 'android', lot }); // validé, mais on fait comme si la réponse n'était jamais arrivée
    const r2 = await x.call('eco/commandes', { id: E, v: c.v, cmds, now: t, appareil: 'android', lot });
    const r3 = await x.call('eco/commandes', { id: E, v: c.v, cmds, now: t + 5000, appareil: 'pc', lot }); // même lot renvoyé d'un autre appareil
    const p1 = await c.lire(t);
    x.egal('Réponse perdue : le même lot renvoyé reçoit la même validation, marquée rejouée', [200, 200, true, etatDe(r1, 'premier envoi').v], [r1.status, r2.status, r2.rejoue, etatDe(r2, 'renvoi').v]);
    x.egal('… renvoyé d\'un autre appareil : toujours la même réponse', [200, true], [r3.status, r3.rejoue]);
    x.egal('… une seule maison, bois débité une fois, version avancée d\'un cran', [maisons(p0) + 1, bois(p0) - 30, p0.v + 1], [maisons(p1), bois(p1), p1.v]);
    // fermeture du navigateur en pleine transaction : au retour, le client relit l'état puis rejoue son lot en attente
    const d = client(x.call, E, 'tablette'); await d.lire(t); const lot2 = lotId(), cmds2 = [{ k: 'former', u: 'villageois', b: 1 }];
    await x.call('eco/commandes', { id: E, v: d.v, cmds: cmds2, now: t, appareil: 'tablette', lot: lot2 }); // parti, navigateur fermé avant la réponse
    const d2 = client(x.call, E, 'tablette'); const q0 = await d2.lire(t); // réouverture
    const rr = await d2.envoyer(cmds2, t, lot2), q1 = await d2.lire(t);
    x.egal('Navigateur fermé pendant l\'envoi : au retour, le lot en attente est reconnu', [200, true], [rr.status, rr.rejoue]);
    x.egal('… un seul villageois en formation, nourriture débitée une fois', [q0.file.length, q0.res.food], [q1.file.length, q1.res.food]);
    // réseau coupé : rien n'est parti ; à la reconnexion un autre appareil a joué entre-temps
    const f = client(x.call, E, 'android'), g = client(x.call, E, 'pc'); await f.lire(t); await g.lire(t);
    await g.envoyer([{ k: 'construire', type: 'palissade', x: 30, y: 5 }], t);
    const rj = await f.jouer([{ k: 'construire', type: 'palissade', x: 30, y: 7 }], t), z = await f.lire(t);
    x.egal('Reconnexion après coupure, un autre appareil ayant joué : recalage puis validation', [200, true], [rj.status, rj.recale === true]);
    x.egal('… les deux palissades existent, une fois chacune', [1, 1], [z.b.filter((b) => b.x === 30 && b.y === 5).length, z.b.filter((b) => b.x === 30 && b.y === 7).length]);
    // réponses inattendues : nommées, jamais une exception
    x.egal('Version absente, puis fantaisiste : refusées en conflit avec l\'état officiel', [409, 409, true], [(await x.call('eco/commandes', { id: E, cmds: [{ k: 'age' }], now: t, lot: lotId() })).status, (await x.call('eco/commandes', { id: E, v: 99999, cmds: [{ k: 'age' }], now: t, lot: lotId() })).status, !!(await x.call('eco/commandes', { id: E, v: -1, cmds: [{ k: 'age' }], now: t, lot: lotId() })).etat]);
    x.egal('Lot vide, puis royaume inconnu', [400, 404], [(await x.call('eco/commandes', { id: E, v: z.v, cmds: [], now: t, lot: lotId() })).status, (await x.call('eco/etat', { id: x.id('s', 99), now: t })).status]);
    let nom = null; try { etatDe({ status: 400, error: 'commande 1 refusée' }, 'réponse sans état'); } catch (err) { nom = err instanceof Reponse; }
    x.egal('Une réponse sans état officiel est signalée comme telle, sans exception « undefined »', true, nom);
    const lv = (await x.call('eco/livre', { id: E, n: 200 })).lignes || [], tot = { food: 0, wood: 0, stone: 0, gold: 0 };
    for (const l of lv) for (const k in l.delta) tot[k] += l.delta[k];
    x.egal('Grand livre : sa somme redonne les stocks officiels après tous ces conflits', z.res, tot);
  } },
  { id: 'joueurs', nom: 'Routes des joueurs de test', async run(x) {
    const A = await x.call('jeu/inscrire-essai', { nom: 'Testeur <b>A</b>' }), B = await x.call('jeu/inscrire-essai', { nom: 'Testeur B' });
    x.vrai('Deux joueurs de test créés, chacun avec son jeton', A.status === 200 && B.status === 200 && A.id !== B.id && /^test-j-[a-f0-9]{10}$/.test(A.id) && A.jeton.length === 72, [A.status, B.status]);
    x.egal('Nom nettoyé de ses balises', 'Testeur bA/b', A.nom);
    const ja = A.id + '.' + A.jeton, jb = B.id + '.' + B.jeton, jeu = (op, b, tok) => x.call('/jeu/' + op, b, tok);
    let r = await jeu('etat', {}, ja); const ea = etatDe(r, 'état du joueur A');
    x.egal('Le joueur lit son royaume avec son jeton', [200, 1, 'Testeur bA/b'], [r.status, ea.v, r.nom]);
    x.egal('Refus : sans jeton, jeton d\'un autre sur son identifiant, jeton de diagnostic', [401, 401, 401], [(await jeu('etat', {})).status, (await jeu('etat', {}, A.id + '.' + B.jeton)).status, (await jeu('etat', {}, '@diag')).status]);
    const ins = (await jeu('inscrire', { nom: 'Intrus' })).status, ins2 = (await jeu('inscrire', { nom: 'Intrus', code: 'mauvais-code-000' })).status;
    x.vrai('Inscription sans code de testeur, ou avec un mauvais code : refusée', [401, 503].includes(ins) && [401, 503].includes(ins2), [ins, ins2]);
    r = await jeu('commandes', { id: B.id, v: 1, lot: lotId(), cmds: [{ k: 'construire', type: 'maison', x: 14, y: 10 }] }, ja);
    const eb = etatDe(await jeu('etat', {}, jb), 'état du joueur B'), ea2 = etatDe(await jeu('etat', {}, ja), 'état du joueur A');
    x.egal('Un joueur qui vise le royaume d\'un autre n\'agit que sur le sien', [200, 1, 1, 2, 2], [r.status, eb.v, eb.b.length, ea2.v, ea2.b.length]);
    r = await jeu('commandes', { v: ea2.v, lot: lotId(), now: Date.now() + 86400e3, cmds: [{ k: 'recolte', res: { food: 1e6, wood: 1e6, stone: 1e6, gold: 1e6 } }] }, ja);
    x.vrai('L\'horloge d\'essai est ignorée sur ces routes : un saut d\'un jour ne crédite presque rien', r.status === 200 && som(etatDe(r, 'récolte').res) - som(ea2.res) < 60, r.status === 200 ? som(r.etat.res) - som(ea2.res) : r.status);
    const c = await jeu('cibles', {}, ja);
    x.vrai('Cibles : l\'autre joueur y figure, pas soi-même, sans jeton ni stocks', Array.isArray(c.cibles) && c.cibles.some((q) => q.id === B.id) && !c.cibles.some((q) => q.id === A.id) && c.cibles.every((q) => !('jeton' in q) && !('res' in q) && !('etat' in q)), c.cibles);
    x.egal('Assaut : cible hors des joueurs de test refusée, armée absente refusée', [400, 400], [(await jeu('ouvrir', { cible: x.id('v', 0), army: ARMY }, ja)).status, (await jeu('ouvrir', { cible: B.id, army: ARMY }, ja)).status]);
    x.egal('Route inconnue, puis opération de diagnostic demandée par un joueur', [404, 404], [(await jeu('nimporte', {}, ja)).status, (await jeu('vider', { confirmer: true }, ja)).status]);
  } },
  { id: 'commerce', nom: 'Échanges commerciaux', async run(x) {
    const E = x.id('m', 1), t = x.t0; etatDe(await x.call('eco/creer', { id: E, now: t }), 'création');
    const pc = client(x.call, E, 'pc'), tel = client(x.call, E, 'android'); const e0 = await pc.lire(t); await tel.lire(t);
    const m1 = await x.call('eco/marchand', { id: E, now: t }), m2 = await x.call('eco/marchand', { id: E, now: t + 1000 });
    x.egal('Le marchand propose trois offres, les mêmes pour tous les appareils', [3, JSON.stringify(m1.offres)], [(m1.offres || []).length, JSON.stringify(m2.offres)]);
    const o = m1.offres[0];
    let r = await pc.envoyer([{ k: 'echange', i: 0, passage: m1.passage, gain: 999999, quantite: 1 }], t), e = etatDe(r, 'échange');
    x.egal('Échange validé aux conditions du serveur, pas à celles glissées par le navigateur', [e0.res[o.donne] - o.quantite, e0.res[o.recoit] + o.gain], [e.res[o.donne], e.res[o.recoit]]);
    x.egal('Total des stocks : seul l\'échange l\'a fait varier', som(e0.res) - o.quantite + o.gain, som(e.res));
    x.egal('Offre inconnue, puis passage périmé, refusés', [400, 400], [(await pc.envoyer([{ k: 'echange', i: 7 }], t)).status, (await pc.envoyer([{ k: 'echange', i: 0, passage: m1.passage - 1 }], t)).status]);
    let n = 1, dernier = 200; while (dernier === 200 && n < 8) { dernier = (await pc.envoyer([{ k: 'echange', i: 0, passage: m1.passage }], t)).status; if (dernier === 200) n++; }
    const apres = await pc.lire(t), reste = (await x.call('eco/marchand', { id: E, now: t })).offres[0].reste;
    x.vrai('L\'offre s\'épuise ou les stocks manquent : au plus trois échanges, puis refus', n <= 3 && dernier === 400, { echanges: n, dernier });
    x.egal('Stocks après ' + n + ' échange(s) et offre restante', [e0.res[o.donne] - n * o.quantite, e0.res[o.recoit] + n * o.gain, 3 - n], [apres.res[o.donne], apres.res[o.recoit], reste]);
    await tel.lire(t); const [a1, a2] = await Promise.all([pc.envoyer([{ k: 'echange', i: 1, passage: m1.passage }], t), tel.envoyer([{ k: 'echange', i: 1, passage: m1.passage }], t)]);
    const o1 = m1.offres[1], fin = await pc.lire(t), fait = [a1, a2].filter((q) => q.status === 200).length;
    x.vrai('Deux appareils prennent la même offre en même temps : jamais deux validations sur la même version', fait <= 1 && [a1.status, a2.status].every((q) => [200, 400, 409].includes(q)), [a1.status, a2.status]);
    x.egal('… débit unique', apres.res[o1.donne] - fait * o1.quantite, fin.res[o1.donne]);
    const m3 = await x.call('eco/marchand', { id: E, now: t + 600e3 });
    x.egal('Dix minutes plus tard : nouveau passage, offres remises à trois', [m1.passage + 1, 3], [m3.passage, m3.offres[0].reste]);
    const lv = (await x.call('eco/livre', { id: E, n: 200 })).lignes || [], tot = { food: 0, wood: 0, stone: 0, gold: 0 };
    for (const l of lv) for (const k in l.delta) tot[k] += l.delta[k];
    x.egal('Grand livre : sa somme redonne les stocks officiels', fin.res, tot);
  } },
  { id: 'expeditions', nom: 'Expéditions', async run(x) {
    await x.call('peupler', { n: 2, prefixe: x.pre('x') }); const E = x.id('x', 0); let t = x.t0;
    const c = client(x.call, E, 'pc'), e0 = await c.lire(t), carte = await x.call('eco/carte', { id: E, now: t });
    x.vrai('Carte du monde officielle : des lieux avec niveau, garnison, butin et trajet', Array.isArray(carte.lieux) && carte.lieux.length > 3 && carte.lieux.every((l) => l.niveau > 0 && l.trajet > 0 && l.butin), (carte.lieux || []).length);
    const camp = carte.lieux.filter((l) => l.type === 'camp').sort((p, q) => p.niveau - q.niveau)[0], armee = { lancier: e0.unites.lancier, archer: e0.unites.archer, catapulte: e0.unites.catapulte };
    x.egal('Refus : armée vide, troupes en trop, lieu inconnu', [400, 400, 400], [(await c.envoyer([{ k: 'expedition', noeud: camp.id, armee: {} }], t)).status, (await c.envoyer([{ k: 'expedition', noeud: camp.id, armee: { lancier: 999 } }], t)).status, (await c.envoyer([{ k: 'expedition', noeud: 'zz9', armee }], t)).status]);
    const lot = lotId(); let r = await c.envoyer([{ k: 'expedition', noeud: camp.id, armee, heros: true, victoire: true, butin: { gold: 99999 }, tirage: 1 }], t, lot), e = etatDe(r, 'départ en expédition');
    x.egal('Départ : l\'armée et le chevalier quittent le royaume officiel', [0, 0, 0, true, 1], [e.unites.lancier, e.unites.archer, e.unites.catapulte, e.heros.parti, e.marches.length]);
    const m = e.marches[0];
    x.egal('Le même lot renvoyé ne fait pas partir une seconde armée', [200, true, 1], [(r = await c.envoyer([{ k: 'expedition', noeud: camp.id, armee, heros: true }], t, lot)).status, r.rejoue, (await c.lire(t)).marches.length]);
    x.egal('Refus : plus de troupes, chevalier déjà parti', [400, 400], [(await c.envoyer([{ k: 'expedition', noeud: camp.id, armee: { lancier: 1 } }], t)).status, (await c.envoyer([{ k: 'expedition', noeud: camp.id, armee: {}, heros: true }], t)).status]);
    e = await c.lire(m.arrivee + 1000);
    x.egal('Pendant le trajet du retour : ni troupes ni butin', [0, e0.res.gold], [e.unites.lancier, e.res.gold]);
    e = await c.lire(m.retour + 1000); t = m.retour + 1000;
    x.egal('Au retour : les survivants calculés par le serveur rentrent, le chevalier aussi', [m.restants.lancier, m.restants.archer, m.restants.catapulte, false, 0], [e.unites.lancier, e.unites.archer, e.unites.catapulte, e.heros.parti, e.marches.length]);
    let niv = 1, xp = m.victoire ? camp.niveau : 0; while (niv < 10 && xp >= 4 * niv) { xp -= 4 * niv; niv++; }
    x.egal('Chevalier : expérience du lieu (niveau ' + camp.niveau + ') gagnée si victoire, niveau recalculé par le serveur', [niv, xp], [e.heros.niv, e.heros.xp]);
    const relu = await c.lire(t + 5000), rejoue = await c.envoyer([{ k: 'expedition', noeud: camp.id, armee, heros: true }], t + 5000, lot), relu2 = await c.lire(t + 6000);
    x.egal('… relire le royaume ou renvoyer le lot ne redonne ni expérience ni butin', [niv, xp, e.res.gold, true], [relu2.heros.niv, relu2.heros.xp, relu2.res.gold, rejoue.rejoue === true && relu.heros.xp === xp]);
    x.egal('Troupes : départ = survivants + pertes', armee, { lancier: m.restants.lancier + m.pertes.lancier, archer: m.restants.archer + m.pertes.archer, catapulte: m.restants.catapulte + m.pertes.catapulte });
    const gain = m.victoire ? m.butin : { food: 0, wood: 0, stone: 0, gold: 0 };
    x.egal('Butin : celui du lieu si victoire, rien sinon ; les 99999 du navigateur sont ignorés', [e0.res.food + gain.food, e0.res.gold + gain.gold], [e.res.food, e.res.gold]);
    if (m.victoire && e.unites.lancier + e.unites.archer > 0) x.egal('Lieu vaincu : désert un moment, nouvelle expédition refusée', 400, (await c.envoyer([{ k: 'expedition', noeud: camp.id, armee: { lancier: Math.min(1, e.unites.lancier), archer: e.unites.lancier ? 0 : 1 } }], t)).status);
    else x.info('Expédition perdue ou sans survivant : contrôle du lieu désert non applicable');
    const lv = (await x.call('eco/livre', { id: E, n: 200 })).lignes || [], tot = { food: 0, wood: 0, stone: 0, gold: 0 };
    for (const l of lv) for (const k in l.delta) tot[k] += l.delta[k];
    x.egal('Grand livre : sa somme redonne les stocks officiels', e.res, tot);
  } },
  { id: 'armees', nom: 'Armées officielles dans les assauts', async run(x) {
    await x.call('peupler', { n: 8, prefixe: x.pre('r') }); const id = (i) => x.id('r', i); let now = x.t0;
    const a0 = await x.call('etat', { id: id(0), now }), c0 = await x.call('etat', { id: id(1), now });
    x.egal('Refus : plus de troupes que le royaume officiel n\'en a', 400, (await x.call('ouvrir', { id: id(0), cible: id(1), army: { lancier: a0.unites.lancier + 1 }, now })).status);
    const s1 = await x.call('ouvrir', { id: id(0), cible: id(1), army: ARMY, now }), a1 = await x.call('etat', { id: id(0), now });
    x.egal('Ouverture : l\'armée quitte les troupes officielles', [200, a0.unites.lancier - ARMY.lancier, a0.unites.archer - ARMY.archer, s1.sid], [s1.status, a1.unites.lancier, a1.unites.archer, a1.assaut]);
    x.egal('Une seule armée à l\'assaut à la fois', 409, (await x.call('ouvrir', { id: id(0), cible: id(2), army: { lancier: 1 }, now })).status);
    const f = await x.call('conclure', { id: id(0), sid: s1.sid, log: LOG, now: now + 100e3 }), a2 = await x.call('etat', { id: id(0), now: now + 101e3 }), c2 = await x.call('etat', { id: id(1), now: now + 101e3 });
    x.egal('Conclusion : les survivants du rejeu rentrent', [a1.unites.lancier + f.left.lancier, a1.unites.archer + f.left.archer, a1.unites.catapulte + f.left.catapulte, null], [a2.unites.lancier, a2.unites.archer, a2.unites.catapulte, a2.assaut]);
    x.egal('Butin : débité à la cible, crédité à l\'attaquant, au même montant', [c0.res.gold - f.loot.gold, a0.res.gold + f.loot.gold, c0.res.food - f.loot.food, a0.res.food + f.loot.food], [c2.res.gold, a2.res.gold, c2.res.food, a2.res.food]);
    await x.call('conclure', { id: id(0), sid: s1.sid, log: LOG, now: now + 110e3 });
    const a3 = await x.call('etat', { id: id(0), now: now + 111e3 });
    x.egal('Conclusion rejouée : ni troupes ni butin en plus', [a2.unites.lancier, a2.res.gold], [a3.unites.lancier, a3.res.gold]);
    const b0 = await x.call('etat', { id: id(3), now }), s2 = await x.call('ouvrir', { id: id(3), cible: id(4), army: ARMY, now });
    await x.call('abandonner', { id: id(3), sid: s2.sid, now });
    x.egal('Abandon : l\'armée entière revient', [b0.unites.lancier, null], [(await x.call('etat', { id: id(3), now })).unites.lancier, (await x.call('etat', { id: id(3), now })).assaut]);
    const d0 = await x.call('etat', { id: id(5), now }), s3 = await x.call('ouvrir', { id: id(5), cible: id(6), army: ARMY, now }), d1 = await x.call('etat', { id: id(5), now: now + 60e3 }), d2 = await x.call('etat', { id: id(5), now: now + 901e3 });
    x.egal('Session jamais conclue : armée absente pendant la session, rendue à l\'expiration', [200, d0.unites.lancier - ARMY.lancier, d0.unites.lancier, null], [s3.status, d1.unites.lancier, d2.unites.lancier, d2.assaut]);
    x.egal('… et la conclusion tardive ne rapporte rien', [410, d0.res.gold], [(await x.call('conclure', { id: id(5), sid: s3.sid, log: LOG, now: now + 902e3 })).status, (await x.call('etat', { id: id(5), now: now + 903e3 })).res.gold]);
  } },
  { id: 'calcul', nom: 'Temps passé dans l\'objet (horloge, pas le CPU natif)', async run(x) {
    const ms = [], horl = []; let ok = 0, fiable = false;
    for (let i = 0; i < 24; i += 2) { const r = await x.call('calcul', { i, n: 1 }); if (r.status === 200 && Number.isFinite(r.rejeu_ms)) { ok++; ms.push(r.rejeu_ms); horl.push(r.horloge_ms); if (r.rejeu_ms > 0) fiable = true; } }
    x.egal('Rejeux lancés dans l\'objet', 12, ok);
    const p = await x.call('profil', { i: 0, n: 12, m: 20 });
    x.egal('Profil d\'une conclusion d\'assaut (rejeu, lectures, transaction) : statut', 200, p.status);
    x.rep.calcul = { fiable: fiable && p.rejeu_ms > 0, rejeu: stats(ms), horloge: stats(horl), lot12_ms: p.rejeu_ms, lecture_ms: p.lecture_ms, transaction_ms: p.transaction_ms, lignes: p.lignes, octets: p.octets };
    if (!x.rep.calcul.fiable) return x.incertain('L\'horloge de l\'objet n\'a pas avancé pendant le calcul (0 ms partout) : mesure impossible depuis le code. Le temps CPU se lit dans les journaux Cloudflare, sur les exécutions de l\'objet Monde.');
    x.info('Durées d\'horloge, lecture du KV retranchée : une borne haute du calcul, pas le CPU natif de Cloudflare');
  } },
  { id: 'migration', nom: 'Migration (simulation seulement)', async run(x) {
    const sim = await x.call('migration/simuler', {}), exe = await x.call('migration/executer', {});
    x.rep.migration = sim.status === 200 ? { fiches: sim.fiches, valides: sim.valides, rejets: (sim.rejets || []).length, avec_royaume: sim.avec_royaume } : null;
    x.egal('Simulation : statut, écritures, fiches déjà migrées', [200, 0, 0], [sim.status, sim.ecritures, sim.deja_migres]);
    x.egal('Migration réelle refusée tant qu\'elle n\'est pas autorisée', 403, exe.status);
    x.egal('… et rien n\'a été écrit', 0, (await x.call('migration/simuler', {})).deja_migres);
  } },
  ...[1, 5, 10, 20, 50].map((n) => ({ id: 'charge-' + n, nom: 'Charge : ' + n + ' assaut(s) simultané(s)', async run(x) {
    const p = 'c' + n; await x.call('peupler', { n: 2 * n, prefixe: x.pre(p) });
    const t0 = Date.now(), o = await par(n, (i) => x.call('ouvrir', { id: x.id(p, i), cible: x.id(p, n + i), army: ARMY }));
    const t1 = Date.now(), f = await par(n, (i) => (o[i].status === 200 ? x.call('conclure', { id: x.id(p, i), sid: o[i].sid, log: LOG }) : { status: 0, ms: 0 }));
    const t2 = Date.now(), e = await par(n, (i) => x.call('etat', { id: x.id(p, n + i) }));
    const bons = f.filter((q) => q.status === 200);
    x.rep.charge.push({ n, reussis: bons.length, ouverture_ms: t1 - t0, conclusion_ms: t2 - t1, ...stats(bons.map((q) => q.ms)) });
    for (const q of bons) x.rep.latences.push(q.ms);
    x.egal('Assauts conclus', n, bons.length);
    x.egal('Cibles avec une seule ligne, réserves exactes et verrou levé', n, e.filter((q, i) => f[i].status === 200 && q.livre && q.livre.length === 1 && q.res.gold === 4000 - f[i].loot.gold && q.verrou === null).length);
  } })),
  { id: 'charge-repetee', nom: 'Charge répétée : trois fois 20 assauts simultanés', async run(x) {
    x.rep.repetee = [];
    for (let k = 0; k < 3; k++) {
      const p = 'q' + k, n = 20; await x.call('peupler', { n: 2 * n, prefixe: x.pre(p) });
      const o = await par(n, (i) => x.call('ouvrir', { id: x.id(p, i), cible: x.id(p, n + i), army: ARMY }));
      const t1 = Date.now(), f = await par(n, (i) => (o[i].status === 200 ? x.call('conclure', { id: x.id(p, i), sid: o[i].sid, log: LOG }) : { status: 0, ms: 0 }));
      x.rep.repetee.push(Date.now() - t1);
      x.egal('Passage ' + (k + 1) + ' : assauts conclus', n, f.filter((q) => q.status === 200).length);
    }
  } },
  { id: 'integrite', nom: 'Intégrité économique globale', async run(x) {
    const g = await x.call('integrite', { prefixe: 'test-' + x.passage });
    x.rep.integrite = g;
    x.vrai('Royaumes officiels de ce passage audités', g.royaumes > 20, g.royaumes);
    x.egal('Écarts entre stocks officiels et grand livre', [0, []], [g.nb_ecarts, g.ecarts]);
    x.egal('Stocks ou troupes négatifs', 0, g.valeurs_negatives);
    x.egal('Butin des assauts : total débité aux cibles = total crédité aux attaquants', g.butin && g.butin.pris, g.butin && g.butin.credite);
    x.vrai('… et ce total n\'est pas nul (des assauts ont bien eu lieu)', g.butin && g.butin.pris > 0, g.butin);
    x.egal('Sessions inscrites deux fois au livre du butin', 0, g.sessions_en_double);
  } },
];

// opt.seulement : liste d'identifiants de scénarios à rejouer (les autres sont notés « non exécuté »)
export async function certifier(call, note = () => {}, opt = {}) {
  const passage = Math.random().toString(36).slice(2, 6).replace(/[^a-z0-9]/g, 'x').padEnd(4, 'x');
  const rep = { date: new Date().toISOString(), passage, scenarios: [], charge: [], latences: [] };
  for (const sc of SCENARIOS) {
    const res = { id: sc.id, nom: sc.nom, etat: 'non exécuté', controles: [], infos: [] };
    rep.scenarios.push(res);
    if (opt.seulement && !opt.seulement.includes(sc.id)) continue;
    note('▸ ' + sc.nom);
    const x = { call, rep, passage, t0: Date.now() + 86400e3, // horloge d'essai, un jour devant : traverse expirations et boucliers sans attendre
      pre: (p) => passage + p, id: (p, i) => 'test-' + passage + p + '-' + i,
      egal(nom, attendu, obtenu) { const ok = JSON.stringify(attendu) === JSON.stringify(obtenu); res.controles.push({ ok, nom, attendu: court(attendu), obtenu: court(obtenu) }); note((ok ? '  ✓ ' : '  ✗ ') + nom + (ok ? '' : ' — attendu ' + court(attendu) + ', obtenu ' + court(obtenu))); },
      vrai(nom, cond, obtenu) { res.controles.push({ ok: !!cond, nom, attendu: 'condition vraie', obtenu: court(obtenu) }); note((cond ? '  ✓ ' : '  ✗ ') + nom + (cond ? '' : ' — obtenu ' + court(obtenu))); },
      info(t) { res.infos.push(t); note('  · ' + t); },
      incertain(t) { res.incertain = true; res.infos.push(t); note('  ? ' + t); } };
    try { await sc.run(x); res.etat = res.controles.some((c) => !c.ok) ? 'échoué' : res.incertain || !res.controles.length ? 'non concluant' : 'réussi'; }
    catch (err) { // l'exception d'un scénario n'arrête pas les autres ; ses contrôles restants sont « bloqués »
      res.etat = 'échoué'; res.exception = (err instanceof Reponse ? 'réponse inattendue du Worker — ' : 'exception — ') + String(err && err.message) + (err && err.stack && !(err instanceof Reponse) ? ' @ ' + String(err.stack).split('\n').slice(1, 3).join(' | ').trim() : '');
      res.bloque = true; note('  ✗ ' + res.exception);
    }
  }
  if (rep.latences.length) rep.conclusion = stats(rep.latences);
  delete rep.latences;
  const cs = rep.scenarios.flatMap((s) => s.controles);
  rep.reussis = cs.filter((c) => c.ok).length; rep.echoues = cs.filter((c) => !c.ok).length; rep.total = cs.length;
  rep.bilan = { 'réussi': 0, 'échoué': 0, 'non concluant': 0, 'non exécuté': 0 };
  for (const s of rep.scenarios) rep.bilan[s.etat]++;
  rep.bloques = rep.scenarios.filter((s) => s.bloque).map((s) => s.id);
  rep.a_relancer = rep.scenarios.filter((s) => s.etat === 'échoué').map((s) => s.id);
  return rep;
}
export function texte(rep) { // rapport à copier : aucun secret, aucune donnée de joueur
  const L = ['Rise of Empire · certification du Worker · ' + rep.date + ' · passage ' + rep.passage,
    'Contrôles : ' + rep.reussis + ' réussis, ' + rep.echoues + ' échoués, sur ' + rep.total + ' exécutés',
    'Scénarios : ' + rep.bilan['réussi'] + ' réussis, ' + rep.bilan['échoué'] + ' échoués' + (rep.bloques.length ? ' (dont interrompus par une exception : ' + rep.bloques.join(', ') + ')' : '') + ', ' + rep.bilan['non concluant'] + ' non concluants, ' + rep.bilan['non exécuté'] + ' non exécutés', ''];
  for (const s of rep.scenarios) {
    L.push('[' + s.etat + '] ' + s.nom);
    for (const c of s.controles) L.push('  ' + (c.ok ? '✓ ' : '✗ ') + c.nom + (c.ok ? '' : '\n      attendu : ' + c.attendu + '\n      obtenu  : ' + c.obtenu));
    for (const i of s.infos) L.push('  · ' + i);
    if (s.exception) L.push('  ✗ ' + s.exception + '\n      les contrôles suivants de ce scénario n\'ont pas été exécutés');
  }
  L.push('');
  if (rep.stockage) L.push('Stockage : objet ' + rep.stockage.objet + ' (« ' + rep.stockage.nom_objet + ' »), suivi depuis le ' + new Date(rep.stockage.ne_le).toISOString() + ', version du Worker ' + rep.stockage.version + ' · ' + rep.stockage.royaumes + ' royaumes d\'essai, ' + rep.stockage.sessions + ' sessions, ' + rep.stockage.livre + ' lignes de butin, ' + rep.stockage.officiels + ' royaumes officiels, ' + rep.stockage.eco + ' lignes économiques (relevé avant ce passage)');
  if (rep.marqueur) L.push('Marqueur de persistance : ' + rep.marqueur.jeton + ', posé le ' + new Date(rep.marqueur.pose_le).toISOString() + ' par la version ' + rep.marqueur.version_de_pose + ' ; version actuelle ' + rep.marqueur.version_actuelle + ' ; redéployé depuis : ' + (rep.marqueur.redeploye ? 'oui' : 'non') + ' ; même stockage : ' + (rep.marqueur.meme_stockage ? 'oui' : 'non'));
  else if (rep.stockage) L.push('Marqueur de persistance : aucun');
  if (rep.rejeu) L.push('Rejeu seul, temps de réponse en ms : médiane ' + rep.rejeu.mediane + ', p95 ' + rep.rejeu.p95 + ', p99 ' + rep.rejeu.p99 + ', max ' + rep.rejeu.max + ' (' + rep.rejeu.n + ' requêtes)');
  if (rep.calcul) {
    const c = rep.calcul;
    L.push('Temps, par origine :');
    L.push('  · CPU du Worker frontal : non mesurable depuis le code ; journaux Cloudflare, exécutions « stateless »');
    L.push('  · CPU du Durable Object : non mesurable depuis le code ; journaux Cloudflare, exécutions de l\'objet Monde (celles qui portent le message {"roe":"conclure"})');
    L.push(c.fiable ? '  · Rejeu dans l\'objet, durée d\'horloge en ms : médiane ' + c.rejeu.mediane + ', p95 ' + c.rejeu.p95 + ', max ' + c.rejeu.max + ' ; 12 rejeux d\'affilée : ' + c.lot12_ms + ' ; coût d\'un top d\'horloge : ' + c.horloge.mediane : '  · Rejeu dans l\'objet : NON CONCLUANT, l\'horloge de l\'objet n\'avance pas pendant le calcul');
    if (c.fiable) L.push('  · Stockage d\'une conclusion, en ms : lectures des deux royaumes ' + (c.lecture_ms || 0).toFixed(2) + ', transaction complète ' + (c.transaction_ms || 0).toFixed(2));
    if (c.lignes) L.push('  · Taille du stockage : ' + Math.round((c.octets || 0) / 1024) + ' Ko ; lignes : ' + c.lignes.officiel + ' royaumes officiels, ' + c.lignes.eco + ' économiques, ' + c.lignes.session + ' sessions, ' + c.lignes.livre + ' de butin, ' + c.lignes.eco_lot + ' lots');
  }
  if (rep.integrite) L.push('Intégrité : ' + rep.integrite.royaumes + ' royaumes audités, ' + rep.integrite.nb_ecarts + ' écart(s), butin débité ' + rep.integrite.butin.pris + ' = crédité ' + rep.integrite.butin.credite);
  if (rep.conclusion) L.push('Temps de réponse HTTP d\'une conclusion sous charge (attente dans la file de l\'objet comprise), en ms : médiane ' + rep.conclusion.mediane + ', p95 ' + rep.conclusion.p95 + ', p99 ' + rep.conclusion.p99 + ', max ' + rep.conclusion.max + ' (' + rep.conclusion.n + ' requêtes)');
  if (rep.repetee) L.push('  20 simultanés, trois passages comparables, conclusion en ms : ' + rep.repetee.join(', '));
  for (const c of rep.charge) L.push('  ' + c.n + ' simultané(s) : ' + c.reussis + '/' + c.n + ' réussis · ouverture ' + c.ouverture_ms + ' ms · conclusion ' + c.conclusion_ms + ' ms au total · par requête médiane ' + c.mediane + ', p95 ' + c.p95 + ', max ' + c.max);
  if (rep.migration) L.push('Migration simulée : ' + rep.migration.fiches + ' fiche(s) dans le KV, ' + rep.migration.valides + ' valide(s), ' + rep.migration.rejets + ' rejetée(s) ; aucune écriture');
  if (rep.a_relancer.length) L.push('À relancer : ' + rep.a_relancer.join(', '));
  return L.join('\n');
}
