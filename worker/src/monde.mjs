// Le monde : un Durable Object à stockage SQLite qui tient les royaumes, les sessions d'assaut et le grand livre du butin.
// Un objet traite ses requêtes une à une et chaque écriture groupée est une transaction : c'est ce qui rend le verrou atomique.
// Les assauts sont rejoués par le moteur du jeu lui-même (server/roe-sim.js, fabriqué à partir de js/game.js).
import { DurableObject } from 'cloudflare:workers';
import { makeEngine } from '../../server/roe-sim.js';
import { corpusCases } from '../../server/corpus.mjs';
import GOLD_TEXT from '../../tests/golden-sieges.json';
import { royaumeNeuf, avancer, appliquer, offres, absence, entretien, UNITES_ARMEE } from './economie.mjs';

const RES = ['food', 'wood', 'stone', 'gold'];
const LOCK = 900e3, SHIELD = 3600e3, RETRY = 1800e3; // session et verrou 15 min, bouclier 1 h, même cible 30 min
let engine = null;
const getEngine = () => (engine = engine || makeEngine());
const out = (d, s = 200) => Response.json(d, { status: s, headers: { 'cache-control': 'no-store' } });
const isId = (v) => typeof v === 'string' && /^test-[a-z0-9-]{1,40}$/.test(v); // phase expérimentale : royaumes d'essai seulement
const isSid = (v) => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v);
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));

function cleanLog(log) { // journal d'ordres : forme stricte, borné
  if (!Array.isArray(log) || log.length > 600) return null;
  const res = []; let last = 0;
  for (const c of log) {
    if (!c || typeof c !== 'object' || !Number.isInteger(c.t) || c.t < last || c.t > 3600 || !['a', 'm', 's', 'end'].includes(c.k)) return null;
    last = c.t;
    const o = { t: c.t, k: c.k };
    if (c.k !== 'end') { if (!Array.isArray(c.u) || c.u.length > 80 || !c.u.every((x) => Number.isInteger(x) && x > 0 && x < 1000)) return null; o.u = c.u; }
    if (c.k === 'm') { if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) return null; o.x = c.x; o.y = c.y; }
    if (c.k === 'a') { if (Number.isInteger(c.f)) o.f = c.f; else if (Number.isInteger(c.b)) o.b = c.b; else return null; }
    res.push(o);
  }
  return res;
}

class Annule extends Error {}
class Refus extends Error { constructor(i, m) { super(m); this.i = i; this.refus = m; } }

export class Monde extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS royaume (id TEXT PRIMARY KEY, snap TEXT NOT NULL, age INTEGER NOT NULL, bouclier INTEGER NOT NULL DEFAULT 0, trophees INTEGER NOT NULL DEFAULT 0, verrou_sid TEXT, verrou_fin INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS session (sid TEXT PRIMARY KEY, attaquant TEXT NOT NULL, cible TEXT NOT NULL, donnees TEXT NOT NULL, debut INTEGER NOT NULL, resultat TEXT);
      CREATE INDEX IF NOT EXISTS session_paire ON session (attaquant, cible, debut);
      CREATE TABLE IF NOT EXISTS officiel (id TEXT PRIMARY KEY, etat TEXT NOT NULL, version INTEGER NOT NULL, maj INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS eco (n INTEGER PRIMARY KEY AUTOINCREMENT, royaume TEXT NOT NULL, quand INTEGER NOT NULL, version INTEGER NOT NULL, appareil TEXT, op TEXT NOT NULL, delta TEXT NOT NULL, solde TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS eco_royaume ON eco (royaume, n);
      CREATE TABLE IF NOT EXISTS joueur (id TEXT PRIMARY KEY, nom TEXT NOT NULL, jeton_sha TEXT NOT NULL, fiche TEXT NOT NULL, empreinte TEXT NOT NULL, origine TEXT NOT NULL, migre_le INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS eco_lot (royaume TEXT NOT NULL, lot TEXT NOT NULL, version INTEGER NOT NULL, quand INTEGER NOT NULL, reponse TEXT NOT NULL, PRIMARY KEY (royaume, lot));
      CREATE TABLE IF NOT EXISTS joueur_test (id TEXT PRIMARY KEY, nom TEXT NOT NULL, jeton_sha TEXT NOT NULL, cree INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS presence (id TEXT PRIMARY KEY, vu INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS temps_de_jeu (id TEXT PRIMARY KEY, sec REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS joueur_compte (compte_sha TEXT PRIMARY KEY, id TEXT NOT NULL, lie INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS joueur_jeton (jeton_sha TEXT PRIMARY KEY, id TEXT NOT NULL, cree INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS livre (sid TEXT PRIMARY KEY, cible TEXT NOT NULL, attaquant TEXT NOT NULL, etoiles INTEGER NOT NULL, butin TEXT NOT NULL, quand INTEGER NOT NULL);`);
  }
  // Identité et âge du stockage : écrits une seule fois, jamais effacés. Si le stockage était recréé, « ne_le » changerait.
  naissance() {
    let m = this.one('SELECT valeur FROM meta WHERE cle = ?', 'naissance');
    if (!m) { this.sql.exec('INSERT INTO meta (cle, valeur) VALUES (?, ?)', 'naissance', JSON.stringify({ ne_le: Date.now(), germe: crypto.randomUUID() })); m = this.one('SELECT valeur FROM meta WHERE cle = ?', 'naissance'); }
    return JSON.parse(m.valeur);
  }
  version() { const v = this.env.VERSION; return (v && (v.id || v.tag)) || 'locale'; }
  // Charge un royaume officiel, complète les champs apparus depuis sa création, fait mûrir ce que l'horloge a fait avancer
  // et rend ses troupes si un assaut n'a jamais été conclu. Renvoie { s, faits } ou null.
  charger(R, id, now) {
    const row = this.one('SELECT etat FROM officiel WHERE id = ?', id); if (!row) return null;
    const s = JSON.parse(row.etat), neuf = royaumeNeuf(R, now);
    for (const k of ['graine', 'vaincus', 'repos', 'marches', 'mid', 'marche', 'heros', 'assaut']) if (s[k] === undefined) s[k] = neuf[k];
    const faits = avancer(R, s, now);
    if (s.assaut) { // armée partie à l'assaut : si la session a expiré sans conclusion, elle rentre telle quelle
      const ses = this.one('SELECT debut, resultat FROM session WHERE sid = ?', s.assaut.sid);
      if (!ses || (!ses.resultat && now - ses.debut > LOCK)) { for (const u of UNITES_ARMEE) s.unites[u] += s.assaut.armee[u] || 0; if (s.assaut.heros) s.heros.parti = false; s.assaut = null; faits.push({ op: 'assaut-expire', delta: {} }); }
    }
    return { s, faits };
  }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0] || null; }
  tx(fn) { return this.ctx.storage.transactionSync(fn); }

  // b.now : horloge d'essai, acceptée parce que toutes ces routes sont derrière le jeton de diagnostic
  async fetch(req) {
    let b; try { b = await req.json(); } catch (e) { return out({ error: 'requête illisible' }, 400); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return out({ error: 'requête illisible' }, 400);
    const chemin = new URL(req.url).pathname;
    if (chemin.startsWith('/jeu/')) return this.jeu(chemin.slice(5), b, req);
    const op = chemin.replace(/^\/diag\//, ''), now = Number.isFinite(b.now) ? b.now : Date.now();
    if (op === 'jeu/inscrire-essai') return this.inscrire(b, now); // diagnostic : crée un joueur de test sans passer par le code de testeur
    if (op === 'ping') { const n = this.naissance(); return out({ ok: true, phase: 'experimental', objet: this.ctx.id.toString(), nom_objet: 'monde-essai', stockage_ne_le: n.ne_le, germe: n.germe, version: this.version(), lots: this.one('SELECT COUNT(*) n FROM eco_lot').n, royaumes: this.one('SELECT COUNT(*) n FROM royaume').n, officiels: this.one('SELECT COUNT(*) n FROM officiel').n, eco: this.one('SELECT COUNT(*) n FROM eco').n, sessions: this.one('SELECT COUNT(*) n FROM session').n, livre: this.one('SELECT COUNT(*) n FROM livre').n }); }
    if (op === 'vider') { // purge des royaumes d'essai, sur demande explicite ; la table meta (naissance, marqueur) n'est jamais effacée
      if (b.confirmer !== true) return out({ error: 'purge non confirmée' }, 400);
      this.sql.exec('DELETE FROM livre; DELETE FROM session; DELETE FROM royaume; DELETE FROM officiel; DELETE FROM eco; DELETE FROM eco_lot; DELETE FROM joueur_test; DELETE FROM joueur_compte; DELETE FROM joueur_jeton; DELETE FROM presence; DELETE FROM temps_de_jeu;'); return out({ ok: true });
    }
    if (op === 'marque/poser') { // marqueur de persistance : un jeton unique, daté, avec la version du Worker qui l'a posé
      const m = { jeton: crypto.randomUUID(), pose_le: Date.now(), version: this.version(), germe: this.naissance().germe };
      this.sql.exec('INSERT INTO meta (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur', 'marqueur', JSON.stringify(m));
      return out({ marqueur: m });
    }
    if (op === 'marque/lire') { // présent après un redéploiement = le stockage a survécu ; la version dit s'il y a bien eu redéploiement
      const r = this.one('SELECT valeur FROM meta WHERE cle = ?', 'marqueur'), m = r ? JSON.parse(r.valeur) : null, n = this.naissance();
      return out({ marqueur: m, version: this.version(), germe: n.germe, stockage_ne_le: n.ne_le, redeploye: !!m && m.version !== this.version(), meme_stockage: !!m && m.germe === n.germe });
    }
    if (op.startsWith('migration/')) return this.migration(op.slice(10), b, now);
    if (op.startsWith('eco/')) { try { return await this.economie(op.slice(4), b, now); } catch (e) { if (e instanceof Refus) return out({ error: 'commande ' + (e.i + 1) + ' refusée : ' + e.refus, commande: e.i }, 400); throw e; } }
    if (op === 'absence') { // essais : recule le dernier passage d'un joueur, pour jouer un retour après une absence
      if (!isId(b.id)) return out({ error: 'identifiant invalide' }, 400);
      this.sql.exec('INSERT INTO presence (id, vu) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET vu = excluded.vu', b.id, now - int(b.secondes, 0, 1e7) * 1000);
      return out({ ok: true });
    }
    if (op === 'doter') { // essais : donne des ressources, des troupes ou un âge à un royaume d'essai ; inscrit au grand livre comme une dotation
      if (!isId(b.id)) return out({ error: 'identifiant invalide' }, 400);
      const R = await getEngine();
      return this.tx(() => {
        const A = this.charger(R, b.id, now); if (!A) return out({ error: 'royaume inconnu' }, 404);
        const d = {}; for (const k of RES) { const q = int(b.res && b.res[k], 0, 100000); if (q) { A.s.res[k] += q; d[k] = q; } }
        for (const u in A.s.unites) { const q = int(b.unites && b.unites[u], 0, 60); if (q) A.s.unites[u] += q; }
        if (Number.isInteger(b.age) && b.age >= 1 && b.age <= 4) A.s.age = b.age;
        if (Array.isArray(b.batiments)) for (const t of b.batiments) if (Array.isArray(t) && R.B[t[0]]) A.s.b.push({ id: A.s.nid++, type: t[0], x: t[1] | 0, y: t[2] | 0, fin: 0 });
        this.enregistrer(b.id, A.s, now, 'essai', A.faits.concat([{ op: 'dotation', delta: d }]));
        return out({ etat: A.s });
      });
    }
    if (op === 'peupler') { // (ré)initialise les royaumes d'essai du préfixe donné : un royaume officiel complet, prêt à attaquer ou à être attaqué
      const R = await getEngine(), n = int(b.n, 1, 120), lvl = int(b.niveau || 2, 1, 4), pre = typeof b.prefixe === 'string' && /^[a-z0-9]{1,12}$/.test(b.prefixe) ? b.prefixe : 'r';
      this.tx(() => { for (let i = 0; i < n; i++) {
        const id = 'test-' + pre + '-' + i, snap = R.botSnap(lvl), st = royaumeNeuf(R, now);
        Object.assign(st, { graine: snap.seed, res: { food: 4000, wood: 4000, stone: 4000, gold: 4000 }, age: 3, essai: true, // carte fixe : tous les royaumes d'essai livrent le même combat, ce qui rend les mesures de charge comparables d'un passage à l'autre
          b: snap.b.map((x, k) => ({ id: k + 1, type: x[0], x: x[1], y: x[2], fin: 0 })), nid: snap.b.length + 1,
          unites: { villageois: 5, lancier: 22 + (snap.army.lancier || 0), archer: 8 + (snap.army.archer || 0), catapulte: 3 }, garnison: { lancier: snap.army.lancier || 0, archer: snap.army.archer || 0 } });
        this.sql.exec('INSERT INTO officiel (id, etat, version, maj) VALUES (?, ?, 1, ?) ON CONFLICT(id) DO UPDATE SET etat = excluded.etat, version = 1, maj = excluded.maj', id, JSON.stringify(st), now);
        this.sql.exec('DELETE FROM eco WHERE royaume = ?', id); this.sql.exec('DELETE FROM eco_lot WHERE royaume = ?', id);
        this.ecrire(id, now, 1, 'essai', { op: 'creation', delta: { ...st.res } }, st);
        this.sql.exec("INSERT INTO royaume (id, snap, age) VALUES (?, '{}', 3) ON CONFLICT(id) DO UPDATE SET bouclier = 0, trophees = 0, verrou_sid = NULL, verrou_fin = 0", id);
      } });
      return out({ ok: true, n });
    }
    if (op === 'etat') { // vue d'ensemble d'un royaume : stocks et troupes officiels, bouclier, trophées, verrou, pillages subis
      if (!isId(b.id)) return out({ error: 'identifiant invalide' }, 400);
      const R = await getEngine(), ch = this.charger(R, b.id, now), r = this.statut(b.id);
      if (!ch) return out({ error: 'royaume inconnu' }, 404);
      return out({ res: ch.s.res, unites: ch.s.unites, assaut: ch.s.assaut ? ch.s.assaut.sid : null, bouclier: r.bouclier, trophees: r.trophees, verrou: r.verrou_sid && r.verrou_fin > now ? r.verrou_sid : null,
        livre: this.sql.exec('SELECT sid, attaquant, etoiles, butin FROM livre WHERE cible = ?', b.id).toArray().map((l) => ({ ...l, butin: JSON.parse(l.butin) })) });
    }
    if (op === 'integrite') return this.integrite(b);
    if (op === 'calcul' || op === 'profil') return this.profil(op, b);
    if (op === 'corpus') { // déterminisme : un assaut de référence rejoué ici doit donner le résultat enregistré dans le dépôt
      const R = await getEngine(), cases = corpusCases(R), gold = JSON.parse(GOLD_TEXT), i = int(b.i, 0, cases.length - 1);
      const r = R.replaySiege(cases[i]);
      return out({ i, total: cases.length, identique: JSON.stringify(r) === JSON.stringify(gold[i]), ticks: r.ticks });
    }
    if (op === 'ouvrir') return this.ouvrir(b, now);
    if (op === 'abandonner') return this.abandonner(b, now);
    if (op === 'conclure') return this.conclure(b, now);
    return out({ error: 'route inconnue' }, 404);
  }

  // ---- migration KV -> SQLite (préparation). La lecture du KV ne modifie rien ; l'écriture exige la variable MIGRATION = "autorisee",
  // absente de la configuration : tant qu'elle n'est pas posée dans Cloudflare, « executer » est refusé.
  async lireKV() {
    const KV = this.env.KV; if (!KV) return null;
    const fiches = []; let cursor;
    do { const l = await KV.list({ prefix: 'p:', cursor }); for (const k of l.keys) fiches.push({ cle: k.name, texte: await KV.get(k.name) }); cursor = l.list_complete ? undefined : l.cursor; } while (cursor);
    return { fiches, index: await KV.get('index') };
  }
  async migration(op, b, now) {
    if (op === 'annuler') { const n = this.one("SELECT COUNT(*) n FROM joueur WHERE origine = 'kv'").n; this.sql.exec("DELETE FROM joueur WHERE origine = 'kv'"); return out({ ok: true, retires: n }); } // retour arrière : le KV n'a jamais été touché
    const kv = await this.lireKV();
    if (!kv) return out({ error: 'aucun espace KV lié à ce Worker' }, 503);
    if (op === 'sauvegarde') return out({ quand: now, fiches: kv.fiches, index: kv.index }); // copie intégrale, jetons compris : à garder hors du dépôt
    const sha = async (t) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).map((x) => x.toString(16).padStart(2, '0')).join('');
    const bons = [], rejets = [];
    for (const f of kv.fiches) { // contrôle d'intégrité de chaque fiche, sans rien écrire
      let p = null; try { p = JSON.parse(f.texte); } catch (e) { /* illisible */ }
      const pb = !p ? 'fiche illisible' : f.cle !== 'p:' + p.id || !/^[a-z0-9]{8,16}$/.test(p.id || '') ? 'identifiant incohérent' : typeof p.token !== 'string' || p.token.length < 16 ? 'jeton absent' : typeof p.name !== 'string' || !p.name ? 'nom absent'
        : p.snap && (!Array.isArray(p.snap.b) || !p.snap.b.some((x) => x[0] === 'donjon') || !p.snap.res) ? 'royaume incohérent' : null;
      if (pb) rejets.push({ cle: f.cle, motif: pb }); else bons.push({ p, empreinte: await sha(f.texte), jeton: await sha(p.token) });
    }
    const bilan = { fiches: kv.fiches.length, valides: bons.length, rejets, avec_royaume: bons.filter((x) => x.p.snap).length, index: kv.index ? JSON.parse(kv.index).length : 0, deja_migres: this.one("SELECT COUNT(*) n FROM joueur WHERE origine = 'kv'").n };
    if (op === 'simuler') return out({ simulation: true, ecritures: 0, ...bilan });
    if (op === 'verifier') { // après migration : chaque fiche du KV doit se retrouver à l'identique
      let ok = 0; for (const x of bons) { const r = this.one('SELECT empreinte FROM joueur WHERE id = ?', x.p.id); if (r && r.empreinte === x.empreinte) ok++; }
      return out({ ...bilan, identiques: ok, complet: ok === bons.length && bilan.deja_migres === bons.length });
    }
    if (op === 'executer') {
      if (this.env.MIGRATION !== 'autorisee') return out({ error: 'migration interdite : elle attend une autorisation explicite (variable MIGRATION absente)', ...bilan }, 403);
      this.tx(() => { for (const x of bons) this.sql.exec("INSERT INTO joueur (id, nom, jeton_sha, fiche, empreinte, origine, migre_le) VALUES (?, ?, ?, ?, ?, 'kv', ?) ON CONFLICT(id) DO UPDATE SET nom = excluded.nom, jeton_sha = excluded.jeton_sha, fiche = excluded.fiche, empreinte = excluded.empreinte, migre_le = excluded.migre_le",
        x.p.id, x.p.name, x.jeton, JSON.stringify({ ...x.p, token: undefined }), x.empreinte, now); });
      return out({ ok: true, ecrits: bons.length, ...bilan });
    }
    return out({ error: 'route inconnue' }, 404);
  }

  // ---- économie autoritaire : état officiel du royaume, commandes validées, grand livre
  async economie(op, b, now) {
    if (!isId(b.id)) return out({ error: 'identifiant invalide' }, 400);
    const R = await getEngine();
    return this.tx(() => {
      if (op === 'creer') {
        if (this.one('SELECT id FROM officiel WHERE id = ?', b.id)) return out({ error: 'ce royaume existe déjà' }, 409);
        const s = royaumeNeuf(R, now);
        this.sql.exec('INSERT INTO officiel (id, etat, version, maj) VALUES (?, ?, 1, ?)', b.id, JSON.stringify(s), now);
        this.ecrire(b.id, now, 1, b.appareil, { op: 'creation', delta: { ...s.res } }, s);
        return out({ etat: s });
      }
      const ch = this.charger(R, b.id, now);
      if (!ch) return out({ error: 'royaume inconnu' }, 404);
      const s = ch.s, muris = ch.faits;
      if (op === 'marchand') return out(offres(R, s, b.id, now));
      if (op === 'carte') return out({ lieux: R.carte(s.graine, s.vaincus).map((n) => ({ ...n, desert_jusqua: (s.repos[n.id] || 0) > now ? s.repos[n.id] : 0 })), marches: s.marches.map((m) => ({ id: m.id, noeud: m.noeud, arrivee: m.arrivee, retour: m.retour })) });
      if (op === 'livre') return out({ lignes: this.sql.exec('SELECT n, quand, version, appareil, op, delta, solde FROM eco WHERE royaume = ? ORDER BY n DESC LIMIT ?', b.id, int(b.n || 50, 1, 200)).toArray().map((l) => ({ ...l, delta: JSON.parse(l.delta), solde: JSON.parse(l.solde) })) });
      if (op === 'etat') { if (muris.length) this.enregistrer(b.id, s, now, b.appareil, muris); return out({ etat: s }); }
      if (op === 'commandes') {
        // b.v : version que l'appareil croit courante. Si un autre appareil a écrit entre-temps, tout le lot est refusé
        // et l'état officiel est renvoyé : le serveur tranche, l'appareil en retard se recale. Un lot rejoué tombe dans le même cas.
        if (typeof b.lot !== 'string' || !/^[a-z0-9-]{8,40}$/.test(b.lot)) return out({ error: 'identifiant de lot absent ou mal formé' }, 400);
        const deja = this.one('SELECT reponse FROM eco_lot WHERE royaume = ? AND lot = ?', b.id, b.lot);
        if (deja) return out({ ...JSON.parse(deja.reponse), rejoue: true }); // lot déjà pris en compte (réponse perdue, renvoi) : même réponse, aucun nouvel effet
        if (!Number.isInteger(b.v) || b.v !== s.v) { if (muris.length) this.enregistrer(b.id, s, now, b.appareil, muris); return out({ error: 'état dépassé : un autre appareil a joué entre-temps', conflit: true, etat: s }, 409); }
        if (!Array.isArray(b.cmds) || !b.cmds.length || b.cmds.length > 60) return out({ error: 'lot de commandes illisible' }, 400);
        const effets = muris.slice();
        for (let i = 0; i < b.cmds.length; i++) { // tout ou rien : au premier refus, la transaction entière est abandonnée
          const c = b.cmds[i], e = appliquer(R, s, c && typeof c === 'object' ? { ...c, royaume: b.id, tirage: 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 2e9) } : c, now); // le tirage des batailles vient du serveur, jamais du navigateur
          if (e.refus) throw new Refus(i, e.refus);
          effets.push(e);
        }
        this.enregistrer(b.id, s, now, b.appareil, effets);
        const rep = { etat: s, effets: effets.map((e) => (e.marche ? { op: e.op, delta: e.delta || {}, marche: e.marche } : { op: e.op, delta: e.delta || {} })), lot: b.lot, serveur: now };
        this.sql.exec('INSERT INTO eco_lot (royaume, lot, version, quand, reponse) VALUES (?, ?, ?, ?, ?)', b.id, b.lot, s.v, now, JSON.stringify(rep));
        this.sql.exec('DELETE FROM eco_lot WHERE royaume = ? AND version <= ?', b.id, s.v - 50); // on garde les cinquante derniers lots
        return out(rep);
      }
      return out({ error: 'route inconnue' }, 404);
    });
  }
  ecrire(id, now, v, appareil, e, s) { this.sql.exec('INSERT INTO eco (royaume, quand, version, appareil, op, delta, solde) VALUES (?, ?, ?, ?, ?, ?, ?)', id, now, v, typeof appareil === 'string' ? appareil.slice(0, 24) : null, e.op, JSON.stringify(e.delta || {}), JSON.stringify(s.res)); }
  enregistrer(id, s, now, appareil, effets) { // nouvelle version de l'état officiel et lignes du grand livre, dans la transaction en cours
    s.v++;
    this.sql.exec('UPDATE officiel SET etat = ?, version = ?, maj = ? WHERE id = ?', JSON.stringify(s), s.v, now, id);
    for (const e of effets) this.ecrire(id, now, s.v, appareil, e, s);
  }

  // ---- routes des joueurs de test. Aucune ne passe par le jeton de diagnostic : chaque joueur a son propre jeton, dont
  // seule l'empreinte est gardée. Un joueur n'agit que sur son royaume : l'identifiant vient du jeton, jamais de la requête.
  // L'horloge d'essai et la panne simulée, réservées au diagnostic, sont retirées de la requête.
  async sha(t) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).map((x) => x.toString(16).padStart(2, '0')).join(''); }
  async inscrire(b, now) { // appelé seulement après contrôle du code de testeur (ou par le diagnostic)
    const nom = String(b.nom || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 20);
    if (nom.length < 3) return out({ error: 'nom trop court (3 caractères au moins)' }, 400);
    if (this.one('SELECT COUNT(*) n FROM joueur_test').n >= 200) return out({ error: 'nombre maximal de joueurs de test atteint' }, 429);
    const R = await getEngine(), id = 'test-j-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10), jeton = crypto.randomUUID() + crypto.randomUUID(), empreinte = await this.sha(jeton);
    const st = royaumeNeuf(R, now); st.nom = nom;
    this.tx(() => {
      this.sql.exec('INSERT INTO joueur_test (id, nom, jeton_sha, cree) VALUES (?, ?, ?, ?)', id, nom, empreinte, now);
      this.sql.exec('INSERT INTO officiel (id, etat, version, maj) VALUES (?, ?, 1, ?)', id, JSON.stringify(st), now);
      this.ecrire(id, now, 1, 'serveur', { op: 'creation', delta: { ...st.res } }, st);
      this.statut(id);
    });
    return out({ id, jeton, nom, etat: st });
  }
  async jeu(op, b, req) {
    const now = Date.now(); delete b.now; delete b.panne;
    if (op === 'inscrire') return req.headers.get('x-roe-code-valide') === '1' ? this.inscrire(b, now) : out({ error: 'accès refusé' }, 401);
    if (op === 'compte') { // compte WarLike déjà vérifié par le Worker frontal ; seule l'empreinte de son identifiant est gardée
      const compte = req.headers.get('x-roe-compte'); if (!compte) return out({ error: 'accès refusé' }, 401);
      const cle = await this.sha('compte:' + compte), lien = this.one('SELECT id FROM joueur_compte WHERE compte_sha = ?', cle);
      if (!lien) { // première connexion : un royaume d'essai neuf, rattaché au compte
        const r = await this.inscrire({ nom: String(b.nom || '').trim().length >= 3 ? b.nom : 'Royaume' }, now), d = await r.json();
        if (r.status !== 200) return out(d, r.status);
        this.sql.exec('INSERT INTO joueur_compte (compte_sha, id, lie) VALUES (?, ?, ?)', cle, d.id, now);
        return out({ ...d, nouveau: true });
      }
      // connexions suivantes (autre appareil, navigateur vidé) : même royaume, un jeton de plus ; cinq appareils au plus, le plus ancien est retiré
      const R = await getEngine(), jeton = crypto.randomUUID() + crypto.randomUUID(), A = this.charger(R, lien.id, now), nom = this.one('SELECT nom FROM joueur_test WHERE id = ?', lien.id);
      if (!A || !nom) return out({ error: 'royaume introuvable' }, 404);
      const sha = await this.sha(jeton);
      this.tx(() => {
        this.sql.exec('INSERT INTO joueur_jeton (jeton_sha, id, cree) VALUES (?, ?, ?)', sha, lien.id, now);
        this.sql.exec('DELETE FROM joueur_jeton WHERE id = ? AND jeton_sha NOT IN (SELECT jeton_sha FROM joueur_jeton WHERE id = ? ORDER BY cree DESC, rowid DESC LIMIT 5)', lien.id, lien.id);
      });
      return out({ id: lien.id, jeton, nom: nom.nom, etat: A.s, nouveau: false });
    }
    const auth = req.headers.get('authorization') || '', m = /^Bearer (test-j-[a-f0-9]{10})\.([a-f0-9-]{72})$/.exec(auth);
    if (!m) return out({ error: 'accès refusé' }, 401);
    const j = this.one('SELECT jeton_sha, nom FROM joueur_test WHERE id = ?', m[1]);
    const empreinte = await this.sha(m[2]);
    if (!j || (j.jeton_sha !== empreinte && !this.one('SELECT 1 x FROM joueur_jeton WHERE jeton_sha = ? AND id = ?', empreinte, m[1]))) return out({ error: 'accès refusé' }, 401);
    b.id = m[1]; // le royaume est celui du jeton, quoi que dise la requête
    // Présence : dernier passage du joueur lui-même (une attaque subie n'en est pas un). Au retour d'une absence, l'économie au ralenti
    // est créditée d'après l'état officiel et l'horloge du serveur (ROE.05). Lecture et écriture se suivent sans attente : deux onglets ne comptent pas deux fois.
    const vu = this.one('SELECT vu FROM presence WHERE id = ?', b.id);
    this.sql.exec('INSERT INTO presence (id, vu) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET vu = excluded.vu', b.id, now);
    if (vu && now - vu.vu < 300e3) { // le joueur est là : son temps de jeu s'accumule, et l'armée officielle mange (ROE.06) ; réglé par tranches d'une minute
      this.sql.exec('INSERT INTO temps_de_jeu (id, sec) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET sec = sec + excluded.sec', b.id, Math.min(120, (now - vu.vu) / 1000));
      const t = this.one('SELECT sec FROM temps_de_jeu WHERE id = ?', b.id);
      if (t.sec >= 60) {
        this.sql.exec('UPDATE temps_de_jeu SET sec = 0 WHERE id = ?', b.id);
        const R = await getEngine();
        this.tx(() => { const A = this.charger(R, b.id, now); if (!A || A.s.assaut) return; const f = entretien(R, A.s, t.sec); if (f) this.enregistrer(b.id, A.s, now, 'serveur', A.faits.concat([f])); });
      }
    }
    if (vu && now - vu.vu >= 300e3) {
      const R = await getEngine();
      this.tx(() => { const A = this.charger(R, b.id, now); if (!A) return; const f = absence(R, A.s, (now - vu.vu) / 1000, now); if (f) this.enregistrer(b.id, A.s, now, 'serveur', A.faits.concat([f])); });
    }
    if (op === 'profil') { // ce que le joueur peut savoir de sa session : rien de secret
      const lie = !!this.one('SELECT 1 x FROM joueur_compte WHERE id = ?', b.id), autres = this.one('SELECT COUNT(*) n FROM joueur_jeton WHERE id = ?', b.id).n;
      return out({ id: b.id, nom: j.nom, compte: lie, appareils: autres + (j.jeton_sha ? 1 : 0), cree: this.one('SELECT cree FROM joueur_test WHERE id = ?', b.id).cree });
    }
    if (op === 'renommer') {
      const nom = String(b.nom || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 20);
      if (nom.length < 3) return out({ error: 'nom trop court (3 caractères au moins)' }, 400);
      this.sql.exec('UPDATE joueur_test SET nom = ? WHERE id = ?', nom, b.id); return out({ nom });
    }
    if (op === 'deconnecter') { // ferme cette session, ou toutes les autres ; le royaume reste sur le serveur
      if (b.autres === true) { this.sql.exec('DELETE FROM joueur_jeton WHERE id = ? AND jeton_sha != ?', b.id, empreinte); if (j.jeton_sha !== empreinte) this.sql.exec("UPDATE joueur_test SET jeton_sha = '' WHERE id = ?", b.id); return out({ ok: true, autres: true }); }
      if (j.jeton_sha === empreinte) this.sql.exec("UPDATE joueur_test SET jeton_sha = '' WHERE id = ?", b.id); else this.sql.exec('DELETE FROM joueur_jeton WHERE id = ? AND jeton_sha = ?', b.id, empreinte);
      return out({ ok: true });
    }
    if (op === 'associer') { // relie ce royaume à un compte WarLike : seulement depuis une session ouverte sur ce royaume, compte vérifié par le Worker frontal
      const compte = req.headers.get('x-roe-compte'); if (!compte) return out({ error: 'accès refusé' }, 401);
      const cle = await this.sha('compte:' + compte), deja = this.one('SELECT id FROM joueur_compte WHERE compte_sha = ?', cle);
      if (deja) return deja.id === b.id ? out({ ok: true, deja: true }) : out({ error: 'ce compte WarLike a déjà un royaume : déconnectez-vous, puis connectez-vous avec ce compte pour le retrouver' }, 409);
      if (this.one('SELECT 1 x FROM joueur_compte WHERE id = ?', b.id)) return out({ error: 'ce royaume est déjà relié à un autre compte WarLike' }, 409);
      this.sql.exec('INSERT INTO joueur_compte (compte_sha, id, lie) VALUES (?, ?, ?)', cle, b.id, now);
      return out({ ok: true });
    }
    if (op === 'etat') { const R = await getEngine(), st = this.statut(b.id); const r = await this.economie('etat', b, now); const d = await r.json(); const subis = this.sql.exec('SELECT l.etoiles, l.butin, l.quand, j.nom FROM livre l LEFT JOIN joueur_test j ON j.id = l.attaquant WHERE l.cible = ? ORDER BY l.quand DESC LIMIT 5', b.id).toArray().map((l) => ({ par: l.nom || 'un royaume', etoiles: l.etoiles, butin: JSON.parse(l.butin), quand: l.quand }));
      return out({ ...d, nom: j.nom, bouclier: st.bouclier, trophees: st.trophees, subis, serveur: now }, r.status); }
    if (['commandes', 'marchand', 'carte', 'livre'].includes(op)) { try { return await this.economie(op, b, now); } catch (e) { if (e instanceof Refus) return out({ error: 'commande ' + (e.i + 1) + ' refusée : ' + e.refus, commande: e.i, refus: e.refus }, 400); throw e; } }
    if (op === 'cibles') { // autres royaumes de joueurs, sans bouclier ; rien de privé
      // Choix fait en SQL : sans bouclier, d'abord les royaumes aux trophées proches, puis les plus récemment actifs. Six au plus (la carte a six emplacements).
      const moi = this.statut(b.id).trophees || 0, liste = [];
      for (const r of this.sql.exec('SELECT o.id, o.etat, j.nom, COALESCE(r.trophees, 0) trophees FROM officiel o JOIN joueur_test j ON j.id = o.id LEFT JOIN royaume r ON r.id = o.id WHERE o.id != ? AND COALESCE(r.bouclier, 0) <= ? ORDER BY ABS(COALESCE(r.trophees, 0) - ?) ASC, o.maj DESC LIMIT 6', b.id, now, moi)) { const e = JSON.parse(r.etat); liste.push({ id: r.id, nom: r.nom, age: e.age, trophees: r.trophees, batiments: e.b.length }); }
      return out({ cibles: liste });
    }
    if (op === 'ouvrir') { // contre un joueur de test, ou contre un royaume d'entraînement (niveau 1 à 4)
      if (b.entrainement !== undefined) { if (!Number.isInteger(b.entrainement) || b.entrainement < 1 || b.entrainement > 4) return out({ error: 'niveau d\'entraînement invalide' }, 400); delete b.cible; return this.ouvrir(b, now); }
      if (typeof b.cible !== 'string' || !/^test-j-[a-f0-9]{10}$/.test(b.cible)) return out({ error: 'cible invalide' }, 400); return this.ouvrir(b, now); }
    if (op === 'conclure') return this.conclure(b, now);
    if (op === 'abandonner') return this.abandonner(b, now);
    return out({ error: 'route inconnue' }, 404);
  }

  // ---- mesures de temps. Sur Cloudflare, l'horloge d'un Worker est figée pendant un calcul et ne se remet à l'heure qu'après
  // une vraie entrée-sortie : un minuteur ne suffit pas. On lit donc une clé du KV (lecture seule) avant et après chaque phase.
  // Ce n'est pas le temps CPU natif : c'est une durée d'horloge, qui inclut la lecture du KV ; son coût est mesuré à part et retranché.
  async top() { if (this.env.KV) await this.env.KV.get('roe:horloge'); else await scheduler.wait(1); return Date.now(); }
  async profil(op, b) {
    const R = await getEngine(), cases = corpusCases(R), n = int(b.n || 1, 1, 200), from = int(b.i || 0, 0, cases.length - 1);
    const a0 = await this.top(), a1 = await this.top(), a2 = await this.top(), horloge = Math.min(a1 - a0, a2 - a1); // coût d'un top d'horloge à vide
    let t = await this.top(), ticks = 0;
    for (let k = 0; k < n; k++) ticks += R.replaySiege(cases[(from + k) % cases.length]).ticks;
    const rejeu = (await this.top()) - t;
    const res = { n, ticks, horloge_ms: horloge, rejeu_ms: Math.max(0, rejeu - horloge), calcul_ms: Math.max(0, rejeu - horloge), horloge_fiable: rejeu > 0 || horloge > 0 };
    if (op === 'profil') { // la partie stockage d'une conclusion d'assaut, rejouée à blanc sur deux royaumes d'essai réservés, puis annulée
      const now = Date.now(), ids = ['test-profil-a', 'test-profil-b'], m = int(b.m || 20, 1, 100);
      this.tx(() => { for (const id of ids) if (!this.one('SELECT id FROM officiel WHERE id = ?', id)) { const st = royaumeNeuf(R, now); st.res = { food: 4000, wood: 4000, stone: 4000, gold: 4000 }; this.sql.exec('INSERT INTO officiel (id, etat, version, maj) VALUES (?, ?, 1, ?)', id, JSON.stringify(st), now); this.ecrire(id, now, 1, 'profil', { op: 'creation', delta: { ...st.res } }, st); } });
      t = await this.top();
      for (let k = 0; k < m; k++) { const A = this.charger(R, ids[0], now), T = this.charger(R, ids[1], now); if (!A || !T) throw new Error('royaumes de profil absents'); }
      const lecture = (await this.top()) - t;
      t = await this.top();
      for (let k = 0; k < m; k++) { try { this.tx(() => { // mêmes écritures qu'une conclusion, puis retour arrière : rien ne reste
        const A = this.charger(R, ids[0], now), T = this.charger(R, ids[1], now);
        this.sql.exec('INSERT INTO livre (sid, cible, attaquant, etoiles, butin, quand) VALUES (?, ?, ?, 0, ?, ?)', 'profil' + k, ids[1], ids[0], '{}', now);
        this.enregistrer(ids[1], T.s, now, 'profil', [{ op: 'pillage', delta: { gold: -1 } }]); this.enregistrer(ids[0], A.s, now, 'profil', [{ op: 'butin-assaut', delta: { gold: 1 } }]);
        this.statut(ids[0]); this.sql.exec('UPDATE royaume SET trophees = trophees + 0 WHERE id = ?', ids[0]);
        throw new Annule();
      }); } catch (e) { if (!(e instanceof Annule)) throw e; } }
      const ecriture = (await this.top()) - t;
      Object.assign(res, { m, lecture_ms: Math.max(0, lecture - horloge) / m, transaction_ms: Math.max(0, ecriture - horloge) / m,
        lignes: { officiel: this.one('SELECT COUNT(*) n FROM officiel').n, eco: this.one('SELECT COUNT(*) n FROM eco').n, session: this.one('SELECT COUNT(*) n FROM session').n, livre: this.one('SELECT COUNT(*) n FROM livre').n, eco_lot: this.one('SELECT COUNT(*) n FROM eco_lot').n },
        octets: this.ctx.storage.sql.databaseSize });
    }
    return out(res);
  }

  statut(id) { // bouclier, trophées et verrou d'un royaume (créés à la demande)
    this.sql.exec("INSERT INTO royaume (id, snap, age) VALUES (?, '{}', 1) ON CONFLICT(id) DO NOTHING", id);
    return this.one('SELECT * FROM royaume WHERE id = ?', id);
  }
  sauver(id, s, now, faits) { if (faits.length) this.enregistrer(id, s, now, 'serveur', faits); }

  async ouvrir(b, now) { // fige la cible, retire l'armée des troupes officielles de l'attaquant, tire la graine et pose le verrou : une transaction
    const bot = Number.isInteger(b.entrainement) && b.entrainement >= 1 && b.entrainement <= 4 ? b.entrainement : 0; // royaume d'entraînement : pas de cible réelle, pas de verrou
    if (!isId(b.id) || (!bot && (!isId(b.cible) || b.id === b.cible))) return out({ error: 'identifiants invalides' }, 400);
    const R = await getEngine();
    return this.tx(() => {
      const A = this.charger(R, b.id, now), T = bot ? { s: null, faits: [] } : this.charger(R, b.cible, now);
      if (!A || !T) return out({ error: 'royaume inconnu' }, 404);
      const me = A.s, cible = T.s, army = {}; let n = 0;
      for (const u of UNITES_ARMEE) { const q = Number(b.army && b.army[u]) || 0; if (!Number.isInteger(q) || q < 0 || q > 60) return out({ error: 'armée illisible' }, 400); army[u] = q; n += q; }
      if (!n) return out({ error: 'armée vide' }, 400);
      for (const u of UNITES_ARMEE) if (army[u] > me.unites[u]) return out({ error: 'armée refusée : ' + army[u] + ' ' + R.U[u].plural + ' demandés, ' + me.unites[u] + ' dans le royaume officiel' }, 400);
      if (me.assaut) return out({ error: 'une armée est déjà partie à l\'assaut' }, 409);
      const heros = b.hero === true && me.age >= 2 && !me.heros.parti; // le chevalier ne part que s'il est au royaume
      const depart = (cible_id, snap, loot) => {
        const sid = crypto.randomUUID().replace(/-/g, ''), seed = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 2e9);
        for (const u of UNITES_ARMEE) me.unites[u] -= army[u];
        if (heros) me.heros.parti = true;
        me.assaut = { sid, armee: army, heros };
        this.enregistrer(b.id, me, now, 'serveur', A.faits.concat([{ op: 'assaut-depart', delta: {} }]));
        this.sql.exec('INSERT INTO session (sid, attaquant, cible, donnees, debut) VALUES (?, ?, ?, ?, ?)', sid, b.id, cible_id, JSON.stringify({ snap, loot, army, age: me.age, tech: me.tech, seed, hero: heros, heroLvl: me.heros.niv }), now);
        return { sid, seed, snap, loot, army, age: me.age, tech: me.tech, hero: heros, heroLvl: me.heros.niv };
      };
      if (bot) {
        if (this.one('SELECT sid FROM session WHERE attaquant = ? AND cible = ? AND debut > ?', b.id, 'entrainement-' + bot, now - 600e3)) return out({ error: 'ce royaume d\'entraînement se relève : revenez dans dix minutes' }, 429);
        const e = R.entrainement(bot); return out(depart('entrainement-' + bot, e.snap, e.loot));
      }
      const st = this.statut(b.cible);
      if (st.bouclier > now) return out({ error: 'ce royaume est protégé par un bouclier' }, 409);
      if (st.verrou_sid && st.verrou_fin > now) return out({ error: 'ce royaume est déjà attaqué' }, 409);
      if (this.one('SELECT sid FROM session WHERE attaquant = ? AND cible = ? AND debut > ?', b.id, b.cible, now - RETRY)) return out({ error: 'même cible attaquée il y a moins de 30 minutes' }, 429);
      const g = cible.garnison || { lancier: cible.unites.lancier, archer: cible.unites.archer };
      const snap = { seed: cible.graine, gone: [], b: cible.b.filter((x) => x.fin <= now).map((x) => [x.type, x.x, x.y]), army: { lancier: g.lancier, archer: g.archer, catapulte: 0 }, res: { ...cible.res }, tech: cible.tech.slice(), age: cible.age };
      const loot = {}; for (const k of RES) loot[k] = Math.min(Math.floor(snap.res[k] * 0.25), [0, 300, 600, 1000, 1500][cible.age]);
      const d = depart(b.cible, snap, loot);
      this.sauver(b.cible, cible, now, T.faits);
      this.sql.exec('UPDATE royaume SET verrou_sid = ?, verrou_fin = ? WHERE id = ?', d.sid, now + LOCK, b.cible);
      return out(d);
    });
  }

  async abandonner(b, now) { // libère le verrou et rend l'armée ; la session ne rapportera plus rien
    if (!isId(b.id) || !isSid(b.sid)) return out({ error: 'session invalide' }, 400);
    const R = await getEngine();
    return this.tx(() => {
      const s = this.one('SELECT * FROM session WHERE sid = ?', b.sid);
      if (!s) return out({ error: 'session inconnue' }, 404);
      if (s.attaquant !== b.id) return out({ error: 'cette session appartient à un autre joueur' }, 403);
      if (!s.resultat) {
        this.sql.exec('UPDATE session SET resultat = ? WHERE sid = ?', JSON.stringify({ abandon: true, stars: 0 }), b.sid);
        this.sql.exec('UPDATE royaume SET verrou_sid = NULL, verrou_fin = 0 WHERE id = ? AND verrou_sid = ?', s.cible, b.sid);
        const A = this.charger(R, s.attaquant, now);
        if (A && A.s.assaut && A.s.assaut.sid === b.sid) { for (const u of UNITES_ARMEE) A.s.unites[u] += A.s.assaut.armee[u] || 0; if (A.s.assaut.heros) A.s.heros.parti = false; A.s.assaut = null; this.enregistrer(s.attaquant, A.s, now, 'serveur', A.faits.concat([{ op: 'assaut-abandon', delta: {} }])); }
      }
      return out({ ok: true });
    });
  }

  async conclure(b, now) { // rejeu par le moteur, puis tout ou rien : butin débité et crédité, survivants rendus, bouclier, trophées, verrou
    if (!isId(b.id) || !isSid(b.sid)) return out({ error: 'session invalide' }, 400);
    const s = this.one('SELECT * FROM session WHERE sid = ?', b.sid);
    if (!s) return out({ error: 'session inconnue' }, 404);
    if (s.attaquant !== b.id) return out({ error: 'cette session appartient à un autre joueur' }, 403);
    if (s.resultat) return out({ ...JSON.parse(s.resultat), rejouee: true }); // requête rejouée : le premier résultat, sans nouvel effet
    if (now - s.debut > LOCK) return out({ error: 'session expirée' }, 410);
    const log = cleanLog(b.log);
    if (!log) return out({ error: 'journal d\'ordres illisible' }, 400);
    const d = JSON.parse(s.donnees), R = await getEngine();
    if ((log.length ? log[log.length - 1].t : 0) * R.STEP * 1000 > now - s.debut + 5000) return out({ error: 'journal d\'ordres en avance sur l\'horloge' }, 400);
    const r = R.replaySiege({ snap: d.snap, loot: d.loot, army: d.army, hero: !!d.hero, tech: d.tech || [], age: d.age, heroLvl: d.heroLvl || 1, seed: d.seed, log });
    const res = { stars: r.stars, loot: r.loot, left: r.left, frac: r.frac, ticks: r.ticks, hero: !!r.hero };
    const bot = s.cible.startsWith('entrainement-');
    console.log(JSON.stringify({ roe: 'conclure', tours: r.ticks, etoiles: r.stars })); // repère dans les journaux : cette exécution de l'objet affiche son temps CPU natif
    return this.tx(() => {
      if (bot) { // royaume d'entraînement : le butin est fixé par le niveau, personne n'est pillé, ni trophée ni bouclier
        const A = this.charger(R, s.attaquant, now); if (!A) throw new Error('royaume officiel disparu en cours d\'assaut');
        const gain = {}; for (const k of RES) { const q = res.stars > 0 ? Math.floor(res.loot[k] || 0) : 0; if (q > 0) { A.s.res[k] += q; gain[k] = q; } }
        res.loot = { food: gain.food || 0, wood: gain.wood || 0, stone: gain.stone || 0, gold: gain.gold || 0 };
        if (A.s.assaut && A.s.assaut.sid === s.sid) { for (const u of UNITES_ARMEE) A.s.unites[u] += res.left[u] || 0; if (A.s.assaut.heros) A.s.heros.parti = false; A.s.assaut = null; }
        this.enregistrer(s.attaquant, A.s, now, 'serveur', A.faits.concat([{ op: 'butin-entrainement', delta: gain, sid: s.sid }]));
        this.sql.exec('UPDATE session SET resultat = ? WHERE sid = ?', JSON.stringify(res), s.sid);
        return out(res);
      }
      const A = this.charger(R, s.attaquant, now), T = this.charger(R, s.cible, now);
      if (!A || !T) throw new Error('royaume officiel disparu en cours d\'assaut');
      const pris = {}, perdu = {};
      for (const k of RES) { const q = Math.min(res.loot[k] || 0, Math.floor(T.s.res[k])); if (q > 0) { T.s.res[k] -= q; A.s.res[k] += q; pris[k] = q; perdu[k] = -q; } } // jamais plus que ce que la cible possède encore
      res.loot = { food: pris.food || 0, wood: pris.wood || 0, stone: pris.stone || 0, gold: pris.gold || 0 };
      this.sql.exec('INSERT INTO livre (sid, cible, attaquant, etoiles, butin, quand) VALUES (?, ?, ?, ?, ?, ?)', s.sid, s.cible, s.attaquant, res.stars, JSON.stringify(res.loot), now);
      this.enregistrer(s.cible, T.s, now, 'serveur', T.faits.concat([{ op: 'pillage', delta: perdu, sid: s.sid }]));
      if (b.panne === true) throw new Error('panne simulée au milieu de la transaction'); // essai de retour en arrière
      if (A.s.assaut && A.s.assaut.sid === s.sid) { for (const u of UNITES_ARMEE) A.s.unites[u] += res.left[u] || 0; if (A.s.assaut.heros) A.s.heros.parti = false; A.s.assaut = null; }
      this.enregistrer(s.attaquant, A.s, now, 'serveur', A.faits.concat([{ op: 'butin-assaut', delta: pris, sid: s.sid }]));
      this.statut(s.attaquant);
      this.sql.exec('UPDATE royaume SET bouclier = CASE WHEN ? > 0 THEN ? ELSE bouclier END, verrou_sid = NULL, verrou_fin = 0 WHERE id = ?', res.stars, now + SHIELD, s.cible);
      this.sql.exec('UPDATE royaume SET trophees = trophees + ? WHERE id = ?', 10 * res.stars, s.attaquant);
      this.sql.exec('UPDATE session SET resultat = ? WHERE sid = ?', JSON.stringify(res), s.sid);
      return out(res);
    });
  }

  // ---- intégrité économique globale : ce que le grand livre raconte doit redonner exactement l'état officiel
  integrite(b) {
    const pre = typeof b.prefixe === 'string' && /^test-[a-z0-9-]{1,30}$/.test(b.prefixe) ? b.prefixe : 'test-';
    const rows = this.sql.exec("SELECT id, etat FROM officiel WHERE id LIKE ? || '%'", pre).toArray(), ecarts = [];
    const sommes = new Map(); for (const r of this.sql.exec("SELECT royaume, delta, op FROM eco WHERE royaume LIKE ? || '%'", pre)) { const t = sommes.get(r.royaume) || { food: 0, wood: 0, stone: 0, gold: 0 }; const d = JSON.parse(r.delta); for (const k of RES) t[k] += d[k] || 0; sommes.set(r.royaume, t); }
    let negatifs = 0;
    for (const r of rows) { const s = JSON.parse(r.etat), t = sommes.get(r.id) || {}; for (const k of RES) { if (s.res[k] < 0) negatifs++; if (s.res[k] !== (t[k] || 0)) ecarts.push({ royaume: r.id, ressource: k, officiel: s.res[k], livre: t[k] || 0 }); }
      for (const u in s.unites) if (s.unites[u] < 0) negatifs++; }
    // le butin n'apparaît ni ne disparaît : ce qui est débité aux cibles est crédité aux attaquants, session par session
    const butin = { pris: 0, credite: 0 }; for (const r of this.sql.exec("SELECT op, delta FROM eco WHERE royaume LIKE ? || '%' AND op IN ('pillage', 'butin-assaut')", pre)) { const d = JSON.parse(r.delta); let q = 0; for (const k of RES) q += d[k] || 0; if (r.op === 'pillage') butin.pris -= q; else butin.credite += q; }
    const doubles = this.one("SELECT COUNT(*) n FROM (SELECT sid FROM livre GROUP BY sid HAVING COUNT(*) > 1)").n;
    return out({ royaumes: rows.length, ecarts: ecarts.slice(0, 10), nb_ecarts: ecarts.length, valeurs_negatives: negatifs, butin, sessions_en_double: doubles });
  }
}
