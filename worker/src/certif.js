// Certification du Worker : la même suite sert en local (worker/test/monde.test.mjs) et sur Cloudflare (page /diag).
// call(op, body, jeton?) -> { status, ms, ...réponse } ; note(texte) affiche l'avancement.
export async function certifier(call, note = () => {}, opt = {}) {
  const checks = [], ok = (c, m) => { checks.push({ ok: !!c, name: m }); note((c ? '✓ ' : '✗ ') + m); return !!c; };
  const all = Array.from({ length: 80 }, (_, i) => i + 1), LOG = [{ t: 0, k: 'a', u: all, b: 2 }], ARMY = { lancier: 22, archer: 8, catapulte: 3 };
  const id = (p, i) => 'test-' + p + '-' + i, par = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
  const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]) : 0; };
  const stats = (a) => ({ n: a.length, mediane: pct(a, 0.5), p95: pct(a, 0.95), p99: pct(a, 0.99), max: pct(a, 1) });
  let now = Date.now() + 86400e3; // horloge d'essai, un jour devant, pour traverser expirations et boucliers sans attendre
  const rep = { checks, charge: [], date: new Date().toISOString() };

  // --- accès non autorisés
  note('Accès');
  ok((await call('ping', {}, 'mauvais-jeton-mauvais-jeton-0000')).status === 401, 'Accès : un mauvais jeton est refusé');
  ok((await call('ping', {}, '')).status === 401, 'Accès : sans jeton, refusé');
  ok((await call('ping', {})).status === 200, 'Accès : le bon jeton ouvre le diagnostic');
  ok((await call('etat', { id: 'joueur-reel' })).status === 400 && (await call('ouvrir', { id: 'joueur-reel', cible: id('c', 0), army: ARMY })).status === 400, 'Phase d\'essai : seuls les royaumes « test- » sont acceptés');

  // --- persistance : ce que la certification précédente a laissé doit être encore là, redéploiement ou pas
  note('Persistance');
  const avant = await call('ping', {}), mq = (await call('marque', {})).marque;
  const attendu = mq || opt.attendu || null;
  rep.persistance = { avant: { royaumes: avant.royaumes, sessions: avant.sessions, livre: avant.livre }, attendu };
  if (attendu) ok(avant.royaumes === attendu.royaumes && avant.sessions === attendu.sessions && avant.livre === attendu.livre, 'Persistance : le stockage a gardé l\'état laissé par la certification précédente (' + attendu.royaumes + ' royaumes, ' + attendu.sessions + ' sessions, ' + attendu.livre + ' lignes)');
  else note('· Persistance : aucun repère antérieur, premier passage');

  // --- verrou, transactions, rejeu (les 13 contrôles du prototype)
  note('Verrou et transactions');
  await call('vider', {}); await call('peupler', { n: 60, prefixe: 'c' });
  let r = await par(20, (i) => call('ouvrir', { id: id('c', i + 1), cible: id('c', 0), army: ARMY, now }));
  const won = r.filter((x) => x.status === 200), who = id('c', r.findIndex((x) => x.status === 200) + 1), sid = won.length ? won[0].sid : '';
  ok(won.length === 1 && r.filter((x) => x.status === 409).length === 19, '1. Vingt ouvertures simultanées sur une cible : une seule passe, dix-neuf refusées');
  r = await call('conclure', { id: who, sid, log: LOG, panne: true, now: now + 100e3 });
  let st = await call('etat', { id: id('c', 0), now });
  ok(r.status === 500 && st.livre.length === 0 && st.res.gold === 4000 && st.verrou === sid, '2. Panne en pleine transaction : butin, bouclier et verrou restent comme avant');
  r = await par(12, (i) => call('conclure', { id: who, sid, log: i % 3 ? LOG : [], now: now + 120e3 }));
  ok(r.every((x) => x.status === 200) && new Set(r.map((x) => JSON.stringify([x.stars, x.loot, x.left]))).size === 1, '3. Douze fins simultanées, journaux différents : un seul et même résultat');
  st = await call('etat', { id: id('c', 0), now: now + 130e3 }); const me = await call('etat', { id: who });
  const res1 = r[0], loot1 = st.livre[0] ? st.livre[0].butin : {};
  ok(st.livre.length === 1 && st.res.gold === 4000 - loot1.gold && st.res.food === 4000 - loot1.food && me.trophees === 10 * res1.stars, '4. Une seule ligne au grand livre ; réserves, butin et trophées concordent');
  ok(st.verrou === null && (res1.stars > 0) === (st.bouclier > now), '5. Verrou levé à la conclusion, bouclier selon le résultat');
  now += 2 * 3600e3;
  const a = await call('ouvrir', { id: id('c', 21), cible: id('c', 0), army: ARMY, now });
  ok(a.status === 200 && (await call('ouvrir', { id: id('c', 22), cible: id('c', 0), army: ARMY, now })).status === 409, '6. Cible verrouillée pendant l\'assaut');
  await call('abandonner', { id: id('c', 21), sid: a.sid });
  const b2 = await call('ouvrir', { id: id('c', 22), cible: id('c', 0), army: ARMY, now });
  ok(b2.status === 200, '7. Abandon : le verrou est libéré tout de suite');
  r = await call('conclure', { id: id('c', 21), sid: a.sid, log: LOG, now });
  ok(r.abandon === true && (await call('etat', { id: id('c', 0) })).livre.length === 1, '8. Une session abandonnée ne rapporte plus rien');
  ok((await call('ouvrir', { id: id('c', 23), cible: id('c', 0), army: ARMY, now: now + 901e3 })).status === 200, '9. Session jamais conclue : le verrou tombe à l\'expiration');
  ok((await call('conclure', { id: id('c', 22), sid: b2.sid, log: LOG, now: now + 902e3 })).status === 410, '10. Une session expirée ne rapporte rien');
  now += 4 * 3600e3;
  const open = await par(15, (i) => call('ouvrir', { id: id('c', 25 + i), cible: id('c', 40 + i), army: ARMY, now }));
  ok(open.every((x) => x.status === 200), '11. Quinze sessions ouvertes en parallèle sur quinze cibles');
  const fin = await par(15, (i) => call('conclure', { id: id('c', 25 + i), sid: open[i].sid, log: LOG, now: now + 100e3 }));
  const ets = await par(15, (i) => call('etat', { id: id('c', 40 + i) }));
  ok(fin.every((x) => x.status === 200) && ets.every((e, i) => e.livre.length === 1 && e.res.gold === 4000 - fin[i].loot.gold && e.livre[0].etoiles === fin[i].stars), '12. Quinze assauts conclus en parallèle : une ligne par cible, réserves exactes partout');

  // --- déterminisme : le corpus du dépôt, rejoué ici, un assaut par requête
  note('Déterminisme');
  const corp = []; let same = 0, total = 24;
  for (let i = 0; i < total; i++) { const c = await call('corpus', { i }); if (c.status === 200) { total = c.total; corp.push(c.ms); if (c.identique) same++; } }
  ok(same === total && corp.length === total, '13. Déterminisme : ' + same + ' assauts de référence sur ' + total + ' donnent ici le résultat enregistré dans le dépôt');
  rep.rejeu = stats(corp);

  // --- requêtes rejouées et falsifications
  note('Requêtes rejouées et falsifications');
  r = await call('conclure', { id: id('c', 25), sid: open[0].sid, log: [], stars: 3, loot: { gold: 9999 }, now: now + 200e3 });
  ok(r.rejouee === true && r.stars === fin[0].stars && (await call('etat', { id: id('c', 40) })).livre.length === 1 && (await call('etat', { id: id('c', 25) })).trophees === 10 * fin[0].stars, 'Requête rejouée : même résultat, ni butin ni trophées en plus');
  ok((await call('conclure', { id: id('c', 26), sid: open[0].sid, log: LOG, now })).status === 403, 'La session d\'un autre joueur est refusée');
  ok((await call('conclure', { id: id('c', 25), sid: 'f'.repeat(32), log: LOG, now })).status === 404 && (await call('conclure', { id: id('c', 25), sid: '../royaume', log: LOG, now })).status === 400, 'Session inconnue ou mal formée refusée');
  now += 4 * 3600e3;
  const s2 = await call('ouvrir', { id: id('c', 3), cible: id('c', 5), army: ARMY, now });
  const bad = [null, 'x', [{ t: -1, k: 'a', u: [1], b: 2 }], [{ t: 5, k: 's', u: [1] }, { t: 2, k: 's', u: [1] }], [{ t: 0, k: 'gagne', u: [1] }], [{ t: 0, k: 'm', u: [1], x: 1.5, y: 2 }]];
  const rb = []; for (const l of bad) rb.push((await call('conclure', { id: id('c', 3), sid: s2.sid, log: l, now: now + 100e3 })).status);
  ok(rb.every((x) => x === 400) && (await call('conclure', { id: id('c', 3), sid: s2.sid, log: [{ t: 3000, k: 'end' }], now: now + 10e3 })).status === 400, 'Journal d\'ordres mal formé ou en avance sur l\'horloge refusé');
  r = await call('conclure', { id: id('c', 3), sid: s2.sid, log: [{ t: 0, k: 'end' }], now: now + 100e3 });
  ok(r.stars === 0 && r.left && r.left.lancier === ARMY.lancier && (await call('etat', { id: id('c', 5) })).res.gold === 4000, 'Retraite immédiate : rien gagné, rien perdu, cible intacte');
  ok((await call('ouvrir', { id: id('c', 3), cible: id('c', 5), army: ARMY, now: now + 60e3 })).status === 429, 'Même cible avant 30 minutes : refusée (pas de nouvelle graine à la demande)');
  ok((await call('ouvrir', { id: id('c', 6), cible: id('c', 7), army: { lancier: 60, archer: 60, catapulte: 60 }, now })).status === 400 && (await call('ouvrir', { id: id('c', 6), cible: id('c', 7), army: {}, now })).status === 400 && (await call('etat', { id: id('c', 7), now })).verrou === null, 'Armée impossible ou vide refusée, sans verrouiller la cible');
  ok((await call('ouvrir', { id: id('c', 8), cible: id('c', 40), army: ARMY, now: fin[0].stars > 0 ? now - 7 * 3600e3 : now })).status === (fin[0].stars > 0 ? 409 : 200), 'Bouclier respecté');

  // --- économie autoritaire : le serveur garde l'état officiel et valide chaque commande
  note('Économie autoritaire');
  const E = id('eco', 1), eco = (op, b) => call('eco/' + op, { id: E, ...b });
  const som = (x) => x.food + x.wood + x.stone + x.gold;
  let t = now + 86400e3, e = await eco('creer', { now: t, appareil: 'pc' });
  ok(e.status === 200 && e.etat.v === 1 && som(e.etat.res) === 600 && e.etat.unites.villageois === 3 && (await eco('creer', { now: t })).status === 409, 'Royaume officiel créé par le serveur aux conditions de départ ; il ne se recrée pas');
  let v = e.etat.v;
  const cmd = async (cmds, extra = {}) => { const r2 = await eco('commandes', { v, cmds, now: t, appareil: 'pc', ...extra }); if (r2.status === 200) v = r2.etat.v; return r2; };
  t += 100e3; r = await cmd([{ k: 'recolte', res: { food: 1e9, wood: 1e9, stone: 1e9, gold: 1e9 } }]);
  ok(r.status === 200 && som(r.etat.res) - 600 > 0 && som(r.etat.res) - 600 <= 3 * 100 * 1.25 + 1, 'Récolte falsifiée (un milliard déclaré) : seuls ' + (r.status === 200 ? som(r.etat.res) - 600 : '?') + ' crédités, ce que trois villageois ont pu produire en 100 s');
  const base = r.etat;
  ok((await cmd([{ k: 'recolte', res: { food: -500, wood: 0, stone: 0, gold: 0 } }])).status === 400 && (await cmd([{ k: 'recolte', res: { food: 'beaucoup' } }])).status === 400 && (await eco('etat', { now: t })).etat.res.food === base.res.food, 'Récolte négative ou illisible refusée, stocks inchangés');
  r = await cmd([{ k: 'construire', type: 'maison', x: 14, y: 10 }]);
  ok(r.status === 200 && r.etat.res.wood === base.res.wood - 30 && r.etat.b.length === 2, 'Construction validée : coût débité par le serveur');
  const refus = async (c) => (await cmd([c])).status === 400;
  ok(await refus({ k: 'construire', type: 'maison', x: 14, y: 10 }) && await refus({ k: 'construire', type: 'ferme', x: 10, y: 10 }) && await refus({ k: 'construire', type: 'ferme', x: 40, y: 3 }) && await refus({ k: 'construire', type: 'forteresse', x: 20, y: 20 }) && await refus({ k: 'construire', type: 'tour', x: 20, y: 20 }), 'Constructions refusées : emplacement occupé, hors carte, bâtiment interdit, bâtiment d\'un âge ultérieur');
  const w0 = (await eco('etat', { now: t })).etat;
  r = await cmd([{ k: 'construire', type: 'ferme', x: 16, y: 10 }, { k: 'former', u: 'archer', b: 1 }]);
  const w1 = (await eco('etat', { now: t })).etat;
  ok(r.status === 400 && r.commande === 1 && w1.res.wood === w0.res.wood && w1.b.length === w0.b.length && w1.v === w0.v, 'Lot tout ou rien : une commande refusée annule tout le lot, version et stocks inchangés');
  r = await cmd([{ k: 'former', u: 'villageois', b: 1 }, { k: 'former', u: 'villageois', b: 1 }]);
  ok(r.status === 200 && r.etat.res.food === w0.res.food - 100 && r.etat.unites.villageois === 3 && r.etat.file.length === 2, 'Recrutement validé : payé tout de suite, livré seulement à la fin du délai');
  ok(await refus({ k: 'former', u: 'villageois', b: 1 }) && await refus({ k: 'former', u: 'lancier', b: 1 }) && await refus({ k: 'former', u: 'dragon', b: 1 }), 'Recrutements refusés : population au maximum, mauvais bâtiment, unité inconnue');
  t += 25e3; e = await eco('etat', { now: t });
  ok(e.etat.unites.villageois === 5 && e.etat.file.length === 0, 'Progression validée par l\'horloge du serveur : les deux villageois sont arrivés pendant l\'absence');
  v = e.etat.v;
  ok(await refus({ k: 'age' }) && await refus({ k: 'rechercher', id: 'haches', b: 1 }), 'Passage d\'âge sans ressources et recherche dans le mauvais bâtiment refusés');
  for (let i = 0; i < 9; i++) { t += 150e3; await cmd([{ k: 'recolte', res: { food: 400, wood: 300, stone: 0, gold: 200 } }]); }
  r = await cmd([{ k: 'construire', type: 'scierie', x: 18, y: 10 }, { k: 'age' }]);
  ok(r.status === 200 && r.etat.ageFin > t && r.etat.age === 1, 'Passage d\'âge validé : payé, puis en attente du délai');
  ok(await refus({ k: 'age' }), 'Second passage d\'âge pendant le premier refusé');
  t += 41e3; const sc = r.etat.b.find((x) => x.type === 'scierie').id;
  r = await cmd([{ k: 'rechercher', id: 'haches', b: sc }]);
  ok(r.status === 200 && r.etat.age === 2 && r.etat.recherche.length === 1 && await refus({ k: 'rechercher', id: 'haches', b: sc }) && await refus({ k: 'rechercher', id: 'pics', b: sc }), 'Âge II atteint au terme du délai ; recherche validée, non répétable, une seule par bâtiment');
  // deux appareils jouent en même temps sur la même version
  const g0 = (await eco('etat', { now: t })).etat; v = g0.v;
  const duo = await Promise.all([eco('commandes', { v, cmds: [{ k: 'construire', type: 'maison', x: 20, y: 14 }], now: t, appareil: 'pc' }), eco('commandes', { v, cmds: [{ k: 'construire', type: 'maison', x: 22, y: 14 }], now: t, appareil: 'android' })]);
  const g1 = (await eco('etat', { now: t })).etat, perdant = duo.find((x) => x.status === 409);
  ok(duo.filter((x) => x.status === 200).length === 1 && perdant && perdant.etat.v === g1.v && g1.res.wood === g0.res.wood - 30, 'Deux appareils en même temps : un seul lot passe, le bois n\'est débité qu\'une fois, l\'autre appareil reçoit l\'état officiel');
  r = await eco('commandes', { v: g0.v, cmds: [{ k: 'construire', type: 'maison', x: 24, y: 14 }], now: t, appareil: 'pc' });
  ok(r.status === 409 && (await eco('etat', { now: t })).etat.res.wood === g1.res.wood, 'Lot rejoué ou appareil en retard : refusé sans effet');
  r = await eco('commandes', { v: perdant.etat.v, cmds: [{ k: 'construire', type: 'maison', x: 22, y: 14 }], now: t, appareil: 'android' });
  ok(r.status === 200, 'L\'appareil recalé sur l\'état officiel peut rejouer sa commande');
  v = r.etat.v; const h0 = r.etat; t += 10 * 3600e3;
  r = await cmd([{ k: 'recolte', res: { food: 1e6, wood: 1e6, stone: 1e6, gold: 1e6 } }]);
  ok(r.status === 200 && som(r.etat.res) - som(h0.res) <= 5 * 150 * 1.5625 + 1 * 0.585 * 150 + 2, 'Dix heures d\'absence : une récolte ne couvre que 150 s, rien ne se récolte navigateur fermé');
  const lv = (await eco('livre', { n: 200 })).lignes, tot = { food: 0, wood: 0, stone: 0, gold: 0 };
  for (const l of lv) for (const k in l.delta) tot[k] += l.delta[k];
  const fin2 = (await eco('etat', { now: t })).etat;
  ok(lv.length > 15 && ['food', 'wood', 'stone', 'gold'].every((k) => tot[k] === fin2.res[k]), 'Grand livre économique : la somme de ses ' + lv.length + ' lignes redonne exactement les stocks officiels');

  // --- migration KV -> SQLite : simulation seulement
  note('Migration (simulation)');
  const sim = await call('migration/simuler', {}), exe = await call('migration/executer', {});
  rep.migration = sim.status === 200 ? { fiches: sim.fiches, valides: sim.valides, rejets: sim.rejets.length, avec_royaume: sim.avec_royaume, deja_migres: sim.deja_migres } : null;
  ok(sim.status === 200 && sim.ecritures === 0 && sim.deja_migres === 0, 'Migration simulée : ' + (sim.status === 200 ? sim.fiches + ' fiche(s) lue(s) dans le KV, ' + sim.valides + ' valide(s), ' : '') + 'aucune écriture');
  ok(exe.status === 403 && (await call('migration/simuler', {})).deja_migres === 0, 'Migration réelle : refusée tant qu\'elle n\'est pas autorisée');

  // --- charge : N assauts simultanés, sur N cibles
  const lat = [];
  for (const n of opt.paliers || [1, 5, 10, 20, 50]) {
    note('Charge : ' + n + ' assaut(s) simultané(s)');
    const p = 'l' + n; await call('peupler', { n: 2 * n, prefixe: p });
    const t0 = Date.now();
    const o = await par(n, (i) => call('ouvrir', { id: id(p, i), cible: id(p, n + i), army: ARMY }));
    const t1 = Date.now();
    const f = await par(n, (i) => (o[i].status === 200 ? call('conclure', { id: id(p, i), sid: o[i].sid, log: LOG }) : { status: 0, ms: 0 }));
    const t2 = Date.now();
    const e = await par(n, (i) => call('etat', { id: id(p, n + i) }));
    const good = f.filter((x) => x.status === 200).length, sound = e.every((x, i) => f[i].status !== 200 || (x.livre.length === 1 && x.res.gold === 4000 - f[i].loot.gold && x.verrou === null));
    for (const x of f) if (x.status === 200) lat.push(x.ms);
    rep.charge.push({ n, reussis: good, ouverture_ms: t1 - t0, conclusion_ms: t2 - t1, ...stats(f.filter((x) => x.status === 200).map((x) => x.ms)) });
    ok(good === n && sound, 'Charge ' + n + ' : ' + good + ' sur ' + n + ' conclus, verrous levés et réserves exactes');
  }
  rep.conclusion = stats(lat);
  const pg = await call('ping', {});
  rep.etat = { royaumes: pg.royaumes, sessions: pg.sessions, livre: pg.livre };
  await call('marque', { poser: { ...rep.etat, date: rep.date } }); // repère pour la prochaine certification
  rep.reussis = checks.filter((c) => c.ok).length; rep.total = checks.length;
  return rep;
}
export function texte(rep) { // rapport à copier : aucun secret, aucune donnée de joueur
  const L = ['Rise of Empire · certification du Worker · ' + rep.date, rep.reussis + ' contrôles réussis sur ' + rep.total, ''];
  for (const c of rep.checks) L.push((c.ok ? '✓ ' : '✗ ') + c.name);
  L.push('', 'Rejeu seul (un assaut de référence par requête), temps de réponse en ms : médiane ' + rep.rejeu.mediane + ', p95 ' + rep.rejeu.p95 + ', p99 ' + rep.rejeu.p99 + ', max ' + rep.rejeu.max + ' (' + rep.rejeu.n + ' requêtes)');
  L.push('Conclusion d\'assaut sous charge, temps de réponse en ms : médiane ' + rep.conclusion.mediane + ', p95 ' + rep.conclusion.p95 + ', p99 ' + rep.conclusion.p99 + ', max ' + rep.conclusion.max + ' (' + rep.conclusion.n + ' requêtes)');
  for (const c of rep.charge) L.push('  ' + c.n + ' simultané(s) : ' + c.reussis + '/' + c.n + ' réussis · ouverture ' + c.ouverture_ms + ' ms · conclusion ' + c.conclusion_ms + ' ms au total · par requête médiane ' + c.mediane + ', p95 ' + c.p95 + ', max ' + c.max);
  if (rep.migration) L.push('Migration simulée : ' + rep.migration.fiches + ' fiche(s) dans le KV, ' + rep.migration.valides + ' valide(s), ' + rep.migration.rejets + ' rejetée(s), ' + rep.migration.avec_royaume + ' avec un royaume publié ; aucune écriture');
  L.push('Avant ce passage : ' + rep.persistance.avant.royaumes + ' royaumes, ' + rep.persistance.avant.sessions + ' sessions, ' + rep.persistance.avant.livre + ' lignes au grand livre');
  L.push('État du stockage : ' + rep.etat.royaumes + ' royaumes d\'essai, ' + rep.etat.sessions + ' sessions, ' + rep.etat.livre + ' lignes au grand livre');
  return L.join('\n');
}
