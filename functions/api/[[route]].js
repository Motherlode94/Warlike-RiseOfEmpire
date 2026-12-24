/* Warlike – Rise of Empire · service en ligne (Cloudflare Pages Functions + KV)
 * Attaques en différé : chaque joueur publie une photo de son royaume ; les autres peuvent l'attaquer en son absence.
 * Clés KV : "p:<id>" = fiche d'un joueur ; "index" = liste légère de tous les joueurs (pour proposer des cibles).
 * Pas de compte : un identifiant et un jeton tirés au hasard, gardés dans le navigateur du joueur.
 * Le plan gratuit de KV limite les écritures (1 000 par jour) : une fiche n'est réécrite que si elle a changé, au plus toutes les 5 minutes.
 */
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const RES = ['food', 'wood', 'stone', 'gold'];
const TYPES = ['donjon', 'maison', 'ferme', 'scierie', 'carriere', 'caserne', 'tour', 'palissade', 'mur', 'porte'];
const LOOT_CAP = [0, 300, 600, 1000, 1500]; // butin maximal par ressource, selon l'âge de la cible
const SHIELD = 3600e3, MONTH = 30 * 86400e3, WRITE_GAP = 300e3, RETRY_GAP = 1800e3;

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
    tech: Array.isArray(s.tech) ? s.tech.filter((t) => typeof t === 'string' && /^[a-z]{3,14}$/.test(t)).slice(0, 20) : [], age: int(s.age, 1, 4) };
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
  if (route === 'scout' || route === 'result') {
    if (typeof body.target !== 'string' || body.target === me.id) return json({ error: 'Cible invalide' }, 400);
    const target = await KV.get('p:' + body.target, 'json');
    if (!target || !target.snap) return json({ error: 'Ce royaume n\'existe plus' }, 404);
    if ((target.shield || 0) > now) return json({ error: 'Ce royaume est protégé par un bouclier' }, 409);
    if (now - ((me.last || {})[target.id] || 0) < RETRY_GAP) return json({ error: 'Vous avez attaqué ce royaume il y a moins de 30 minutes' }, 429);
    const max = lootable(target.snap);
    if (route === 'scout') return json({ name: target.name, snap: target.snap, loot: max, faction: target.faction });
    const stars = int(body.stars, 0, 3), loot = {};
    for (const k of RES) loot[k] = Math.min(int(body.loot && body.loot[k], 0, 1e7), Math.floor(max[k] * stars / 3)); // le serveur plafonne le butin annoncé
    target.inbox = (target.inbox || []).concat([{ from: me.name, at: now, stars, loot }]).slice(-20);
    for (const k of RES) target.snap.res[k] = Math.max(0, target.snap.res[k] - loot[k]);
    if (stars > 0) target.shield = now + SHIELD;
    target.trophies = Math.max(0, (target.trophies || 0) - (stars > 0 ? 5 * stars : 0));
    me.trophies = (me.trophies || 0) + 10 * stars; me.last = Object.assign({}, me.last, { [target.id]: now });
    await KV.put('p:' + target.id, JSON.stringify(target));
    await KV.put('p:' + me.id, JSON.stringify(me));
    if (stars > 0) { const index = await getIndex(KV); await putIndex(KV, index.filter((c) => c.id !== me.id).concat(me.snap ? [publicCard(me)] : []), target, now); }
    return json({ ok: true, loot, trophies: me.trophies });
  }
  return json({ error: 'Route inconnue' }, 404);
}

export async function onRequest({ request, env, params }) {
  if (!env.KV) return json({ error: 'Stockage en ligne non configuré' }, 503);
  const route = [].concat(params.route || []).join('/');
  let body = {};
  if (request.method === 'POST') {
    const text = await request.text();
    if (text.length > 40000) return json({ error: 'Requête trop lourde' }, 413);
    try { body = JSON.parse(text || '{}'); } catch (e) { return json({ error: 'Requête illisible' }, 400); }
  } else if (route !== 'ping') return json({ error: 'Méthode non acceptée' }, 405);
  try { return await handle(route, body, env.KV); } catch (e) { return json({ error: 'Erreur du service en ligne' }, 500); }
}
