/* Warlike – Rise of Empire · service en ligne (Cloudflare Pages Functions + KV)
 * Attaques en différé : chaque joueur publie une photo de son royaume ; les autres peuvent l'attaquer en son absence.
 * Clés KV : "p:<id>" = fiche d'un joueur ; "index" = liste légère de tous les joueurs (pour proposer des cibles).
 * Assauts : le navigateur n'annonce plus de résultat. Il ouvre une session ("s:<sid>"), joue, puis envoie son journal d'ordres ;
 *   le serveur rejoue l'assaut avec le moteur du jeu et son résultat fait foi.
 * Pas de compte : un identifiant et un jeton tirés au hasard, gardés dans le navigateur du joueur.
 * Le plan gratuit de KV limite les écritures (1 000 par jour) : une fiche n'est réécrite que si elle a changé, au plus toutes les 5 minutes.
 */
import { makeEngine } from '../../server/roe-sim.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const RES = ['food', 'wood', 'stone', 'gold'];
const TYPES = ['donjon', 'maison', 'ferme', 'scierie', 'carriere', 'caserne', 'tour', 'palissade', 'mur', 'porte'];
const LOOT_CAP = [0, 300, 600, 1000, 1500]; // butin maximal par ressource, selon l'âge de la cible
const SHIELD = 3600e3, MONTH = 30 * 86400e3, WRITE_GAP = 300e3, RETRY_GAP = 1800e3, SESSION = 900e3;

// Le moteur du jeu lui-même (js/game.js, emballé par tools/build_engine.mjs) : le serveur rejoue les assauts avec le même code que le navigateur.
let engine = null;
const getEngine = () => (engine = engine || makeEngine());
function cleanLog(log) { // journal d'ordres : forme stricte, borné ; le moteur ignore ensuite tout ordre sans objet
  if (!Array.isArray(log) || log.length > 600) return null;
  const out = []; let last = 0;
  for (const c of log) {
    if (!c || typeof c !== 'object' || !Number.isInteger(c.t) || c.t < last || c.t > 3600 || !['a', 'm', 's', 'end'].includes(c.k)) return null;
    last = c.t;
    const o = { t: c.t, k: c.k };
    if (c.k !== 'end') { if (!Array.isArray(c.u) || c.u.length > 80 || !c.u.every((x) => Number.isInteger(x) && x > 0 && x < 1000)) return null; o.u = c.u; }
    if (c.k === 'm') { if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) return null; o.x = c.x; o.y = c.y; }
    if (c.k === 'a') { if (Number.isInteger(c.f)) o.f = c.f; else if (Number.isInteger(c.b)) o.b = c.b; else return null; }
    out.push(o);
  }
  return out;
}

const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 20);
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));
function cleanSnap(s) { // ne garde que ce que le jeu sait relire, borné
  if (!s || typeof s !== 'object') return null;
  const b = Array.isArray(s.b) ? s.b.filter((x) => Array.isArray(x) && TYPES.includes(x[0])).slice(0, 300).map((x) => [x[0], int(x[1], 0, 35), int(x[2], 0, 35)]) : [];
  if (!b.some((x) => x[0] === 'donjon')) return null;
  const res = {}, army = {};
  for (const k of RES) res[k] = int(s.res && s.res[k], 0, 1e7);
  for (const k of ['lancier', 'archer', 'catapulte']) army[k] = int(s.army && s.army[k], 0, 60);
  return { seed: int(s.seed, 0, 2e9), gone: Array.isArray(s.gone) ? s.gone.slice(0, 300).map((k) => int(k, 0, 1295)) : [], b, army, res,
    tech: Array.isArray(s.tech) ? s.tech.filter((t) => typeof t === 'string' && /^[a-z]{3,14}$/.test(t)).slice(0, 20) : [], age: int(s.age, 1, 4), hero: int(s.hero || 1, 1, 10) };
}
export function lootable(snap) { const out = {}; for (const k of RES) out[k] = Math.min(Math.floor(snap.res[k] * 0.25), LOOT_CAP[snap.age]); return out; }
const publicCard = (p) => ({ id: p.id, name: p.name, age: p.age, power: p.power, faction: p.faction, trophies: p.trophies || 0, shield: p.shield || 0, t: p.t });

async function getIndex(KV) { return (await KV.get('index', 'json')) || []; }
async function putIndex(KV, index, p, now) {
  const next = index.filter((c) => c.id !== p.id && now - c.t < MONTH);
  if (p.name) next.push(publicCard(p));
  await KV.put('index', JSON.stringify(next.slice(-400)));
}
async function auth(KV, body) {
  if (typeof body.id !== 'string' || !/^[a-z0-9]{8,16}$/.test(body.id)) return null;
  const p = await KV.get('p:' + body.id, 'json');
  return p && p.token === body.token ? p : null;
}

export async function handle(route, body, KV, now = Date.now()) {
  if (route === 'ping') return json({ ok: true, t: now });
  if (route === 'register') {
    const name = cleanName(body.name);
    if (name.length < 3) return json({ error: 'Nom trop court (3 caractères au moins)' }, 400);
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12), token = crypto.randomUUID();
    const p = { id, token, name, age: 1, power: 0, faction: '#c8452f', snap: null, shield: 0, trophies: 0, inbox: [], last: {}, t: now, w: 0 };
    await KV.put('p:' + id, JSON.stringify(p));
    return json({ id, token, name });
  }
  const me = await auth(KV, body);
  if (!me) return json({ error: 'Royaume inconnu : rejoignez à nouveau le jeu en ligne' }, 401);

  if (route === 'sync') { // publie le royaume, renvoie les attaques subies depuis la dernière fois
    const snap = cleanSnap(body.snap), inbox = me.inbox || [];
    const due = snap && (!me.snap || body.force || (body.changed && now - (me.w || 0) > WRITE_GAP));
    if (due || inbox.length) {
      if (due) Object.assign(me, { snap, name: cleanName(body.name) || me.name, age: snap.age, power: int(body.power, 0, 1e6), faction: /^#[0-9a-f]{6}$/i.test(body.faction) ? body.faction : me.faction, w: now });
      me.inbox = []; me.t = now;
      await KV.put('p:' + me.id, JSON.stringify(me));
      if (due) await putIndex(KV, await getIndex(KV), me, now);
    }
    return json({ inbox, shield: me.shield || 0, trophies: me.trophies || 0, name: me.name });
  }
  if (route === 'targets') { // jusqu'à 6 royaumes sans bouclier, de puissance proche
    const cards = (await getIndex(KV)).filter((c) => c.id !== me.id && (c.shield || 0) < now && now - c.t < MONTH);
    cards.sort((a, b) => Math.abs(a.power - me.power) - Math.abs(b.power - me.power));
    return json({ targets: cards.slice(0, 6) });
  }
  if (route === 'leave') { // quitter : la fiche et l'entrée d'index sont effacées
    await KV.delete('p:' + me.id);
    me.name = ''; await putIndex(KV, await getIndex(KV), me, now);
    return json({ ok: true });
  }
  if (route === 'scout' || route === 'result') return json({ error: 'Version du jeu trop ancienne : rechargez la page' }, 410); // l'ancien résultat déclaré par le navigateur n'est plus accepté

  if (route === 'assault/start') { // ouvre une session d'assaut : le serveur fige la cible, valide l'armée et tire la graine
    const R = await getEngine();
    const mine = cleanSnap(body.snap);
    if (!mine) return json({ error: 'Royaume illisible' }, 400);
    if (typeof body.target !== 'string' || body.target === me.id) return json({ error: 'Cible invalide' }, 400);
    const army = {}; let pop = 0, n = 0;
    for (const u of R.UNITS) { army[u] = int(body.army && body.army[u], 0, 60); n += army[u]; pop += army[u] * R.U[u].pop; if (army[u] && R.U[u].age > mine.age) return json({ error: 'Armée refusée : ' + R.U[u].plural + ' indisponibles à cet âge' }, 400); }
    const hero = !!body.hero;
    if (hero && mine.age < 2) return json({ error: 'Armée refusée : pas de chevalier à cet âge' }, 400);
    if (!n && !hero) return json({ error: 'Armée vide' }, 400);
    const cap = mine.b.reduce((sum, x) => sum + (R.B[x[0]].pop || 0), 0);
    if (pop > cap) return json({ error: 'Armée refusée : ' + pop + ' places pour ' + cap + ' de population' }, 400);
    const tech = mine.tech.filter((k) => R.TECH[k] && R.TECH[k].age <= mine.age && mine.b.some((x) => x[0] === R.TECH[k].at));
    const target = await KV.get('p:' + body.target, 'json');
    if (!target || !target.snap) return json({ error: 'Ce royaume n\'existe plus' }, 404);
    if ((target.shield || 0) > now) return json({ error: 'Ce royaume est protégé par un bouclier' }, 409);
    if (target.lock && target.lock.until > now && target.lock.by !== me.id) return json({ error: 'Ce royaume est déjà attaqué' }, 409);
    if (now - ((me.last || {})[target.id] || 0) < RETRY_GAP) return json({ error: 'Vous avez attaqué ce royaume il y a moins de 30 minutes' }, 429);
    const sid = crypto.randomUUID().replace(/-/g, ''), seed = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 2e9);
    const ses = { sid, a: me.id, aname: me.name, t: target.id, tname: target.name, snap: target.snap, loot: lootable(target.snap), army, hero, tech, age: mine.age, heroLvl: mine.hero, seed, t0: now, done: null };
    await KV.put('s:' + sid, JSON.stringify(ses), { expirationTtl: 3600 });
    Object.assign(me, { snap: mine, age: mine.age, w: now, sid, last: Object.assign({}, me.last, { [target.id]: now }) }); // le délai de 30 minutes court dès l'ouverture : pas de nouvelle graine à la demande
    target.lock = { by: me.id, until: now + SESSION };
    await KV.put('p:' + me.id, JSON.stringify(me));
    await KV.put('p:' + target.id, JSON.stringify(target));
    return json({ sid, seed, name: target.name, faction: target.faction, snap: ses.snap, loot: ses.loot, army, hero, tech, age: ses.age, heroLvl: ses.heroLvl });
  }
  if (route === 'assault/finish') { // le serveur rejoue l'assaut avec le moteur du jeu : son résultat fait foi
    if (typeof body.sid !== 'string' || !/^[a-f0-9]{32}$/.test(body.sid)) return json({ error: 'Session invalide' }, 400);
    const ses = await KV.get('s:' + body.sid, 'json');
    if (!ses) return json({ error: 'Session d\'assaut inconnue ou expirée' }, 410);
    if (ses.a !== me.id) return json({ error: 'Cette session appartient à un autre joueur' }, 403);
    if (!ses.done) {
      if (now - ses.t0 > SESSION) return json({ error: 'Session d\'assaut expirée' }, 410);
      const log = cleanLog(body.log);
      if (!log) return json({ error: 'Journal d\'ordres illisible' }, 400);
      const R = await getEngine();
      if ((log.length ? log[log.length - 1].t : 0) * R.STEP * 1000 > now - ses.t0 + 5000) return json({ error: 'Journal d\'ordres en avance sur l\'horloge' }, 400); // on ne joue pas plus vite que le temps
      const r = R.replaySiege({ snap: ses.snap, loot: ses.loot, army: ses.army, hero: ses.hero, tech: ses.tech, age: ses.age, heroLvl: ses.heroLvl, seed: ses.seed, log });
      ses.done = { stars: r.stars, loot: r.loot, left: r.left, hero: r.hero, frac: r.frac, ticks: r.ticks, at: now };
      const cur = await KV.get('s:' + ses.sid, 'json'); // une requête parallèle a pu conclure entre-temps : son résultat est gardé
      if (cur && cur.done) ses.done = cur.done; else
      await KV.put('s:' + ses.sid, JSON.stringify(ses), { expirationTtl: 3600 }); // écrit en premier : une requête rejouée relit ce résultat au lieu d'en produire un autre
    }
    // Chaque effet est marqué par l'identifiant de session : le rejouer, même en parallèle, ne l'applique pas deux fois.
    const d = ses.done, target = await KV.get('p:' + ses.t, 'json');
    if (target && !(target.seen || []).includes(ses.sid)) {
      target.inbox = (target.inbox || []).concat([{ sid: ses.sid, from: ses.aname, at: d.at, stars: d.stars, loot: d.loot }]).slice(-20);
      if (target.snap) for (const k of RES) target.snap.res[k] = Math.max(0, target.snap.res[k] - d.loot[k]);
      if (d.stars > 0) target.shield = d.at + SHIELD;
      target.trophies = Math.max(0, (target.trophies || 0) - 5 * d.stars);
      target.seen = (target.seen || []).concat([ses.sid]).slice(-40); target.lock = null;
      await KV.put('p:' + target.id, JSON.stringify(target));
      if (d.stars > 0) await putIndex(KV, await getIndex(KV), target, now);
    }
    const self = await KV.get('p:' + me.id, 'json');
    if (self && !(self.won || []).includes(ses.sid)) {
      self.trophies = (self.trophies || 0) + 10 * d.stars; self.won = (self.won || []).concat([ses.sid]).slice(-40);
      await KV.put('p:' + self.id, JSON.stringify(self));
    }
    return json({ ok: true, stars: d.stars, loot: d.loot, left: d.left, hero: d.hero, frac: d.frac, ticks: d.ticks, trophies: self ? self.trophies || 0 : 0 });
  }
  return json({ error: 'Route inconnue' }, 404);
}

export async function onRequest({ request, env, params }) {
  if (!env.KV) return json({ error: 'Stockage en ligne non configuré' }, 503);
  const route = [].concat(params.route || []).join('/');
  let body = {};
  if (request.method === 'POST') {
    const text = await request.text();
    if (text.length > 60000) return json({ error: 'Requête trop lourde' }, 413);
    try { body = JSON.parse(text || '{}'); } catch (e) { return json({ error: 'Requête illisible' }, 400); }
  } else if (route !== 'ping') return json({ error: 'Méthode non acceptée' }, 405);
  try { return await handle(route, body, env.KV); } catch (e) { return json({ error: 'Erreur du service en ligne' }, 500); }
}
