// PROTOTYPE (ROE.04f) : un Durable Object à stockage SQLite tient royaumes, sessions d'assaut et grand livre du butin.
// Un seul objet par monde : ses requêtes s'exécutent une à une, et chaque écriture groupée est une transaction.
// Rien de ceci n'est branché sur le jeu en production.
import { DurableObject } from 'cloudflare:workers';
import { makeEngine } from '../../server/roe-sim.js';

const RES = ['food', 'wood', 'stone', 'gold'], LOCK = 900e3, SHIELD = 3600e3;
let engine = null;
const getEngine = () => (engine = engine || makeEngine());

export class Monde extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS royaume (id TEXT PRIMARY KEY, snap TEXT NOT NULL, bouclier INTEGER NOT NULL DEFAULT 0, trophees INTEGER NOT NULL DEFAULT 0, verrou_sid TEXT, verrou_fin INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS session (sid TEXT PRIMARY KEY, attaquant TEXT NOT NULL, cible TEXT NOT NULL, donnees TEXT NOT NULL, debut INTEGER NOT NULL, resultat TEXT);
      CREATE TABLE IF NOT EXISTS livre (sid TEXT PRIMARY KEY, cible TEXT NOT NULL, attaquant TEXT NOT NULL, butin TEXT NOT NULL, quand INTEGER NOT NULL);`);
  }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0] || null; }
  async fetch(req) {
    const b = await req.json(), now = b.now || Date.now(), op = new URL(req.url).pathname.slice(1);
    const out = (d, s = 200) => Response.json(d, { status: s });
    if (op === 'publier') { this.sql.exec('INSERT INTO royaume (id, snap) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET snap = excluded.snap', b.id, JSON.stringify(b.snap)); return out({ ok: true }); }
    if (op === 'etat') return out({ royaume: this.one('SELECT * FROM royaume WHERE id = ?', b.id), livre: this.sql.exec('SELECT * FROM livre WHERE cible = ?', b.id).toArray(), sessions: this.one('SELECT COUNT(*) n FROM session WHERE cible = ?', b.id).n });
    if (op === 'ouvrir') { // verrou atomique : lecture et écriture dans la même transaction, aucune autre requête ne s'intercale
      return this.ctx.storage.transactionSync(() => {
        const t = this.one('SELECT * FROM royaume WHERE id = ?', b.cible);
        if (!t || !this.one('SELECT id FROM royaume WHERE id = ?', b.id)) return out({ error: 'royaume inconnu' }, 404);
        if (t.bouclier > now) return out({ error: 'bouclier' }, 409);
        if (t.verrou_sid && t.verrou_fin > now) return out({ error: 'déjà attaqué' }, 409);
        const sid = crypto.randomUUID().replace(/-/g, ''), seed = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 2e9), snap = JSON.parse(t.snap);
        const loot = {}; for (const k of RES) loot[k] = Math.floor(snap.res[k] * 0.25);
        this.sql.exec('INSERT INTO session (sid, attaquant, cible, donnees, debut) VALUES (?, ?, ?, ?, ?)', sid, b.id, b.cible, JSON.stringify({ snap, loot, army: b.army, seed }), now);
        this.sql.exec('UPDATE royaume SET verrou_sid = ?, verrou_fin = ? WHERE id = ?', sid, now + LOCK, b.cible);
        return out({ sid, seed });
      });
    }
    if (op === 'abandonner') { // libère le verrou sans effet sur la cible
      return this.ctx.storage.transactionSync(() => {
        const s = this.one('SELECT * FROM session WHERE sid = ? AND attaquant = ?', b.sid, b.id);
        if (!s) return out({ error: 'session inconnue' }, 404);
        if (!s.resultat) { this.sql.exec("UPDATE session SET resultat = '{\"abandon\":true}' WHERE sid = ?", b.sid); this.sql.exec('UPDATE royaume SET verrou_sid = NULL, verrou_fin = 0 WHERE id = ? AND verrou_sid = ?', s.cible, b.sid); }
        return out({ ok: true });
      });
    }
    if (op === 'conclure') {
      const s = this.one('SELECT * FROM session WHERE sid = ? AND attaquant = ?', b.sid, b.id);
      if (!s) return out({ error: 'session inconnue' }, 404);
      if (s.resultat) return out(JSON.parse(s.resultat)); // requête rejouée : le premier résultat, sans nouvel effet
      if (now - s.debut > LOCK) return out({ error: 'session expirée' }, 410);
      const d = JSON.parse(s.donnees), R = await getEngine();
      const r = R.replaySiege({ snap: d.snap, loot: d.loot, army: d.army, hero: false, tech: [], age: 3, heroLvl: 1, seed: d.seed, log: b.log || [] });
      const res = { stars: r.stars, loot: r.loot, left: r.left, ticks: r.ticks };
      return this.ctx.storage.transactionSync(() => { // butin, bouclier, trophées, verrou et résultat : tout ou rien
        this.sql.exec('INSERT INTO livre (sid, cible, attaquant, butin, quand) VALUES (?, ?, ?, ?, ?)', s.sid, s.cible, s.attaquant, JSON.stringify(res.loot), now);
        const snap = JSON.parse(this.one('SELECT snap FROM royaume WHERE id = ?', s.cible).snap);
        for (const k of RES) snap.res[k] = Math.max(0, snap.res[k] - res.loot[k]);
        this.sql.exec('UPDATE royaume SET snap = ?, bouclier = ?, verrou_sid = NULL, verrou_fin = 0 WHERE id = ?', JSON.stringify(snap), res.stars > 0 ? now + SHIELD : 0, s.cible);
        if (b.panne) throw new Error('panne simulée au milieu de la transaction');
        this.sql.exec('UPDATE royaume SET trophees = trophees + ? WHERE id = ?', 10 * res.stars, s.attaquant);
        this.sql.exec('UPDATE session SET resultat = ? WHERE sid = ?', JSON.stringify(res), s.sid);
        return out(res);
      });
    }
    return out({ error: 'route inconnue' }, 404);
  }
}
export default { // le Worker ne fait que passer la requête à l'objet du monde
  async fetch(req, env) {
    try { return await env.MONDE.get(env.MONDE.idFromName('monde-1')).fetch(req); }
    catch (e) { return Response.json({ error: String(e && e.message) }, { status: 500 }); }
  },
};
