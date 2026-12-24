// Le monde : un Durable Object à stockage SQLite qui tient les royaumes, les sessions d'assaut et le grand livre du butin.
// Un objet traite ses requêtes une à une et chaque écriture groupée est une transaction : c'est ce qui rend le verrou atomique.
// Les assauts sont rejoués par le moteur du jeu lui-même (server/roe-sim.js, fabriqué à partir de js/game.js).
import { DurableObject } from 'cloudflare:workers';
import { makeEngine } from '../../server/roe-sim.js';
import { corpusCases } from '../../server/corpus.mjs';
import GOLD_TEXT from '../../tests/golden-sieges.json';
import { royaumeNeuf, avancer, appliquer } from './economie.mjs';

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
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0] || null; }
  tx(fn) { return this.ctx.storage.transactionSync(fn); }

  // b.now : horloge d'essai, acceptée parce que toutes ces routes sont derrière le jeton de diagnostic
  async fetch(req) {
    let b; try { b = await req.json(); } catch (e) { return out({ error: 'requête illisible' }, 400); }
    const op = new URL(req.url).pathname.replace(/^\/diag\//, ''), now = Number.isFinite(b.now) ? b.now : Date.now();
    if (op === 'ping') { const n = this.naissance(); return out({ ok: true, phase: 'experimental', objet: this.ctx.id.toString(), nom_objet: 'monde-essai', stockage_ne_le: n.ne_le, germe: n.germe, version: this.version(), lots: this.one('SELECT COUNT(*) n FROM eco_lot').n, royaumes: this.one('SELECT COUNT(*) n FROM royaume').n, officiels: this.one('SELECT COUNT(*) n FROM officiel').n, eco: this.one('SELECT COUNT(*) n FROM eco').n, sessions: this.one('SELECT COUNT(*) n FROM session').n, livre: this.one('SELECT COUNT(*) n FROM livre').n }); }
    if (op === 'vider') { // purge des royaumes d'essai, sur demande explicite ; la table meta (naissance, marqueur) n'est jamais effacée
      if (b.confirmer !== true) return out({ error: 'purge non confirmée' }, 400);
      this.sql.exec('DELETE FROM livre; DELETE FROM session; DELETE FROM royaume; DELETE FROM officiel; DELETE FROM eco; DELETE FROM eco_lot;'); return out({ ok: true });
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
    if (op === 'peupler') { // (ré)initialise seulement les royaumes d'essai du préfixe donné
      // crée des royaumes d'essai tenus par le moteur
      const R = await getEngine(), n = int(b.n, 1, 120), lvl = int(b.niveau || 2, 1, 4), pre = typeof b.prefixe === 'string' && /^[a-z0-9]{1,12}$/.test(b.prefixe) ? b.prefixe : 'r';
      this.tx(() => { for (let i = 0; i < n; i++) { const s = R.botSnap(lvl); delete s.soft; s.res = { food: 4000, wood: 4000, stone: 4000, gold: 4000 }; s.age = 3;
        this.sql.exec('INSERT INTO royaume (id, snap, age) VALUES (?, ?, 3) ON CONFLICT(id) DO UPDATE SET snap = excluded.snap, bouclier = 0, trophees = 0, verrou_sid = NULL, verrou_fin = 0', 'test-' + pre + '-' + i, JSON.stringify(s)); } });
      return out({ ok: true, n });
    }
    if (op === 'etat') {
      if (!isId(b.id)) return out({ error: 'identifiant invalide' }, 400);
      const r = this.one('SELECT * FROM royaume WHERE id = ?', b.id);
      return r ? out({ res: JSON.parse(r.snap).res, bouclier: r.bouclier, trophees: r.trophees, verrou: r.verrou_sid && r.verrou_fin > now ? r.verrou_sid : null, livre: this.sql.exec('SELECT sid, attaquant, etoiles, butin FROM livre WHERE cible = ?', b.id).toArray().map((l) => ({ ...l, butin: JSON.parse(l.butin) })) }) : out({ error: 'royaume inconnu' }, 404);
    }
    if (op === 'corpus') { // déterminisme : un assaut de référence rejoué ici doit donner le résultat enregistré dans le dépôt
      const R = await getEngine(), cases = corpusCases(R), gold = JSON.parse(GOLD_TEXT), i = int(b.i, 0, cases.length - 1);
      const r = R.replaySiege(cases[i]);
      return out({ i, total: cases.length, identique: JSON.stringify(r) === JSON.stringify(gold[i]), ticks: r.ticks });
    }
    if (op === 'ouvrir') return this.ouvrir(b, now);
    if (op === 'abandonner') return this.abandonner(b);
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
      let row = this.one('SELECT * FROM officiel WHERE id = ?', b.id);
      if (op === 'creer') {
        if (row) return out({ error: 'ce royaume existe déjà' }, 409);
        const s = royaumeNeuf(R, now);
        this.sql.exec('INSERT INTO officiel (id, etat, version, maj) VALUES (?, ?, 1, ?)', b.id, JSON.stringify(s), now);
        this.ecrire(b.id, now, 1, b.appareil, { op: 'creation', delta: { ...s.res } }, s);
        return out({ etat: s });
      }
      if (!row) return out({ error: 'royaume inconnu' }, 404);
      const s = JSON.parse(row.etat);
      if (op === 'livre') return out({ lignes: this.sql.exec('SELECT n, quand, version, appareil, op, delta, solde FROM eco WHERE royaume = ? ORDER BY n DESC LIMIT ?', b.id, int(b.n || 50, 1, 200)).toArray().map((l) => ({ ...l, delta: JSON.parse(l.delta), solde: JSON.parse(l.solde) })) });
      const muris = avancer(R, s, now); // l'horloge du serveur fait mûrir formations, recherches et âge, même navigateur fermé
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
          const e = appliquer(R, s, b.cmds[i], now);
          if (e.refus) throw new Refus(i, e.refus);
          effets.push(e);
        }
        this.enregistrer(b.id, s, now, b.appareil, effets);
        const rep = { etat: s, effets: effets.map((e) => ({ op: e.op, delta: e.delta || {} })), lot: b.lot };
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

  async ouvrir(b, now) { // le serveur fige la cible, valide l'armée, tire la graine et pose le verrou, en une seule transaction
    if (!isId(b.id) || !isId(b.cible) || b.id === b.cible) return out({ error: 'identifiants invalides' }, 400);
    const R = await getEngine();
    return this.tx(() => {
      const me = this.one('SELECT * FROM royaume WHERE id = ?', b.id), t = this.one('SELECT * FROM royaume WHERE id = ?', b.cible);
      if (!me || !t) return out({ error: 'royaume inconnu' }, 404);
      const mine = JSON.parse(me.snap), army = {}; let pop = 0, n = 0;
      for (const u of R.UNITS) { army[u] = int(b.army && b.army[u], 0, 60); n += army[u]; pop += army[u] * R.U[u].pop; if (army[u] && R.U[u].age > me.age) return out({ error: 'armée refusée : ' + R.U[u].plural + ' indisponibles à cet âge' }, 400); }
      if (!n) return out({ error: 'armée vide' }, 400);
      const cap = mine.b.reduce((s, x) => s + (R.B[x[0]].pop || 0), 0) + 60; // phase d'essai : marge fixe, la vraie borne viendra avec l'état officiel du royaume (ROE.04h)
      if (pop > cap) return out({ error: 'armée refusée : trop nombreuse pour ce royaume' }, 400);
      if (t.bouclier > now) return out({ error: 'ce royaume est protégé par un bouclier' }, 409);
      if (t.verrou_sid && t.verrou_fin > now) return out({ error: 'ce royaume est déjà attaqué' }, 409);
      if (this.one('SELECT sid FROM session WHERE attaquant = ? AND cible = ? AND debut > ?', b.id, b.cible, now - RETRY)) return out({ error: 'même cible attaquée il y a moins de 30 minutes' }, 429);
      const sid = crypto.randomUUID().replace(/-/g, ''), seed = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 2e9), snap = JSON.parse(t.snap);
      const loot = {}; for (const k of RES) loot[k] = Math.min(Math.floor(snap.res[k] * 0.25), [0, 300, 600, 1000, 1500][t.age]);
      this.sql.exec('INSERT INTO session (sid, attaquant, cible, donnees, debut) VALUES (?, ?, ?, ?, ?)', sid, b.id, b.cible, JSON.stringify({ snap, loot, army, age: me.age, seed }), now);
      this.sql.exec('UPDATE royaume SET verrou_sid = ?, verrou_fin = ? WHERE id = ?', sid, now + LOCK, b.cible);
      return out({ sid, seed, snap, loot, army, age: me.age });
    });
  }

  abandonner(b) { // libère le verrou ; la session ne rapportera plus rien
    if (!isId(b.id) || !isSid(b.sid)) return out({ error: 'session invalide' }, 400);
    return this.tx(() => {
      const s = this.one('SELECT * FROM session WHERE sid = ?', b.sid);
      if (!s) return out({ error: 'session inconnue' }, 404);
      if (s.attaquant !== b.id) return out({ error: 'cette session appartient à un autre joueur' }, 403);
      if (!s.resultat) { this.sql.exec('UPDATE session SET resultat = ? WHERE sid = ?', JSON.stringify({ abandon: true, stars: 0 }), b.sid); this.sql.exec('UPDATE royaume SET verrou_sid = NULL, verrou_fin = 0 WHERE id = ? AND verrou_sid = ?', s.cible, b.sid); }
      return out({ ok: true });
    });
  }

  async conclure(b, now) { // rejeu par le moteur, puis butin, bouclier, trophées, verrou et résultat : tout ou rien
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
    const r = R.replaySiege({ snap: d.snap, loot: d.loot, army: d.army, hero: false, tech: [], age: d.age, heroLvl: 1, seed: d.seed, log });
    const res = { stars: r.stars, loot: r.loot, left: r.left, frac: r.frac, ticks: r.ticks };
    return this.tx(() => {
      this.sql.exec('INSERT INTO livre (sid, cible, attaquant, etoiles, butin, quand) VALUES (?, ?, ?, ?, ?, ?)', s.sid, s.cible, s.attaquant, res.stars, JSON.stringify(res.loot), now);
      const snap = JSON.parse(this.one('SELECT snap FROM royaume WHERE id = ?', s.cible).snap);
      for (const k of RES) snap.res[k] = Math.max(0, snap.res[k] - res.loot[k]);
      this.sql.exec('UPDATE royaume SET snap = ?, bouclier = CASE WHEN ? > 0 THEN ? ELSE bouclier END, verrou_sid = NULL, verrou_fin = 0 WHERE id = ?', JSON.stringify(snap), res.stars, now + SHIELD, s.cible);
      if (b.panne === true) throw new Error('panne simulée au milieu de la transaction'); // essai de retour en arrière
      this.sql.exec('UPDATE royaume SET trophees = trophees + ? WHERE id = ?', 10 * res.stars, s.attaquant);
      this.sql.exec('UPDATE session SET resultat = ? WHERE sid = ?', JSON.stringify(res), s.sid);
      return out(res);
    });
  }
}
