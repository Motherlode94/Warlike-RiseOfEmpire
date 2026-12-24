// Le monde : un Durable Object à stockage SQLite qui tient les royaumes, les sessions d'assaut et le grand livre du butin.
// Un objet traite ses requêtes une à une et chaque écriture groupée est une transaction : c'est ce qui rend le verrou atomique.
// Les assauts sont rejoués par le moteur du jeu lui-même (server/roe-sim.js, fabriqué à partir de js/game.js).
import { DurableObject } from 'cloudflare:workers';
import { makeEngine } from '../../server/roe-sim.js';
import { corpusCases } from '../../server/corpus.mjs';
import GOLD_TEXT from '../../tests/golden-sieges.json';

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

export class Monde extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS royaume (id TEXT PRIMARY KEY, snap TEXT NOT NULL, age INTEGER NOT NULL, bouclier INTEGER NOT NULL DEFAULT 0, trophees INTEGER NOT NULL DEFAULT 0, verrou_sid TEXT, verrou_fin INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS session (sid TEXT PRIMARY KEY, attaquant TEXT NOT NULL, cible TEXT NOT NULL, donnees TEXT NOT NULL, debut INTEGER NOT NULL, resultat TEXT);
      CREATE INDEX IF NOT EXISTS session_paire ON session (attaquant, cible, debut);
      CREATE TABLE IF NOT EXISTS livre (sid TEXT PRIMARY KEY, cible TEXT NOT NULL, attaquant TEXT NOT NULL, etoiles INTEGER NOT NULL, butin TEXT NOT NULL, quand INTEGER NOT NULL);`);
  }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0] || null; }
  tx(fn) { return this.ctx.storage.transactionSync(fn); }

  // b.now : horloge d'essai, acceptée parce que toutes ces routes sont derrière le jeton de diagnostic
  async fetch(req) {
    let b; try { b = await req.json(); } catch (e) { return out({ error: 'requête illisible' }, 400); }
    const op = new URL(req.url).pathname.replace(/^\/diag\//, ''), now = Number.isFinite(b.now) ? b.now : Date.now();
    if (op === 'ping') return out({ ok: true, phase: 'experimental', royaumes: this.one('SELECT COUNT(*) n FROM royaume').n, sessions: this.one('SELECT COUNT(*) n FROM session').n, livre: this.one('SELECT COUNT(*) n FROM livre').n });
    if (op === 'vider') { this.sql.exec('DELETE FROM livre; DELETE FROM session; DELETE FROM royaume;'); return out({ ok: true }); }
    if (op === 'peupler') { // crée des royaumes d'essai tenus par le moteur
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
