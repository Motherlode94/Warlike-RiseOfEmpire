// Économie autoritaire (ROE.04h) : le navigateur envoie des commandes, le serveur les valide avec les règles du jeu
// (coûts, durées, âges, population : lus dans le moteur) et garde l'état officiel du royaume.
// Fonctions pures : (état, commande, horloge, moteur) -> effet ou refus. Le stockage et les transactions sont dans monde.mjs.
export const RES = ['food', 'wood', 'stone', 'gold'];
const FENETRE = 150;   // une récolte couvre au plus 150 s : rien ne se récolte navigateur fermé, comme dans le jeu
const BATISSEURS = 3;  // un chantier va au mieux trois fois plus vite que sa durée de base

export function royaumeNeuf(R, now) { // mêmes conditions de départ que le jeu
  return { v: 1, res: { food: 200, wood: 200, stone: 100, gold: 100 }, age: 1, ageFin: 0, nid: 2,
    b: [{ id: 1, type: 'donjon', x: R.PC[0], y: R.PC[1], fin: 0 }], unites: { villageois: 3, lancier: 0, archer: 0, catapulte: 0 },
    file: [], tech: [], recherche: [], t: now, cree: now };
}
const fait = (b, now) => b.fin <= now;
const refus = (m) => ({ refus: m });
export const popCap = (R, s, now) => Math.min(80, s.b.reduce((n, b) => n + (fait(b, now) ? R.B[b.type].pop || 0 : 0), 0));
export const popPrise = (R, s) => Object.keys(s.unites).reduce((n, u) => n + s.unites[u] * R.U[u].pop, 0) + s.file.reduce((n, q) => n + R.U[q.u].pop, 0);
const peut = (s, c) => RES.every((k) => s.res[k] >= (c[k] || 0));
const payer = (s, c) => { const d = {}; for (const k of RES) if (c[k]) { s.res[k] -= c[k]; d[k] = -c[k]; } return d; };

export function avancer(R, s, now) { // ce que l'horloge du serveur a fait mûrir : formations, recherches, âge
  const faits = [];
  for (const q of s.file.filter((x) => x.fin <= now)) { s.unites[q.u]++; faits.push({ op: 'formation-finie', u: q.u }); }
  s.file = s.file.filter((x) => x.fin > now);
  for (const q of s.recherche.filter((x) => x.fin <= now)) { s.tech.push(q.id); faits.push({ op: 'recherche-finie', id: q.id }); }
  s.recherche = s.recherche.filter((x) => x.fin > now);
  if (s.ageFin && s.ageFin <= now) { s.age++; s.ageFin = 0; faits.push({ op: 'age-atteint', age: s.age }); }
  return faits;
}

export function appliquer(R, s, c, now) { // une commande : modifie s et renvoie { op, delta } ou { refus }
  if (!c || typeof c !== 'object') return refus('commande illisible');
  if (c.k === 'recolte') { // déclaration bornée par ce que les villageois et les fermes ont pu produire depuis la dernière
    const dt = Math.max(0, Math.min(FENETRE, (now - s.t) / 1000)), r = R.ecoRates(s.tech), d = {};
    let temps = s.unites.villageois * dt; // secondes de villageois disponibles, toutes ressources confondues
    const fermes = s.b.filter((b) => b.type === 'ferme' && fait(b, now)).length;
    for (const k of RES) {
      const dit = Number(c.res && c.res[k]); if (!Number.isFinite(dit) || dit < 0) return refus('récolte illisible');
      let n = dit;
      if (k === 'food') { const champs = Math.min(n, fermes * r.farm * dt); n -= champs; const main = Math.min(n, temps * r.food); temps -= main / r.food; n = champs + main; }
      else { n = Math.min(n, temps * r[k]); temps -= n / r[k]; }
      n = Math.floor(n); if (n > 0) { s.res[k] += n; d[k] = n; }
    }
    s.t = now;
    return { op: 'recolte', delta: d, declare: c.res, secondes: Math.round(dt) };
  }
  if (c.k === 'construire') {
    const d = R.B[c.type];
    if (!d || !d.cost || !R.BUILD_ORDER.includes(c.type)) return refus('bâtiment inconnu');
    if (d.age > s.age) return refus('bâtiment indisponible à cet âge');
    if (!Number.isInteger(c.x) || !Number.isInteger(c.y) || c.x < 0 || c.y < 0 || c.x + d.size > R.N || c.y + d.size > R.N) return refus('emplacement hors de la carte');
    if (s.b.some((b) => { const n = R.B[b.type].size; return c.x < b.x + n && b.x < c.x + d.size && c.y < b.y + n && b.y < c.y + d.size; })) return refus('emplacement occupé');
    if (s.unites.villageois < 1) return refus('aucun villageois pour bâtir');
    if (s.b.length >= 400) return refus('trop de bâtiments');
    if (!peut(s, d.cost)) return refus('ressources insuffisantes');
    const delta = payer(s, d.cost), b = { id: s.nid++, type: c.type, x: c.x, y: c.y, fin: now + Math.ceil(d.time * 1000 / BATISSEURS) };
    s.b.push(b);
    return { op: 'construire', delta, id: b.id, type: c.type, fin: b.fin };
  }
  if (c.k === 'demolir') {
    const b = s.b.find((x) => x.id === c.id);
    if (!b || b.type === 'donjon') return refus('bâtiment introuvable');
    if (s.file.some((q) => q.b === b.id) || s.recherche.some((q) => q.b === b.id)) return refus('bâtiment occupé');
    s.b = s.b.filter((x) => x !== b);
    return { op: 'demolir', delta: {}, id: b.id };
  }
  if (c.k === 'former') {
    const u = R.U[c.u], b = s.b.find((x) => x.id === c.b);
    if (!u || !u.cost || !(c.u in s.unites)) return refus('unité inconnue');
    if (!b || !fait(b, now) || !(R.B[b.type].train || []).includes(c.u)) return refus('ce bâtiment ne forme pas cette unité');
    if (u.age > s.age) return refus('unité indisponible à cet âge');
    if (popPrise(R, s) + u.pop > popCap(R, s, now)) return refus('population au maximum');
    if (s.file.filter((q) => q.b === b.id).length >= 5) return refus('file de formation pleine');
    if (!peut(s, u.cost)) return refus('ressources insuffisantes');
    const delta = payer(s, u.cost), avant = s.file.filter((q) => q.b === b.id).reduce((m, q) => Math.max(m, q.fin), now), fin = avant + u.time * 1000;
    s.file.push({ u: c.u, b: b.id, fin });
    return { op: 'former', delta, u: c.u, fin };
  }
  if (c.k === 'rechercher') {
    const t = R.TECH[c.id], b = s.b.find((x) => x.id === c.b);
    if (!t) return refus('recherche inconnue');
    if (s.tech.includes(c.id) || s.recherche.some((q) => q.id === c.id)) return refus('recherche déjà faite ou en cours');
    if (!b || !fait(b, now) || b.type !== t.at) return refus('cette recherche ne se fait pas dans ce bâtiment');
    if (t.age > s.age) return refus('recherche indisponible à cet âge');
    if (s.recherche.some((q) => q.b === b.id)) return refus('ce bâtiment mène déjà une recherche');
    if (!peut(s, t.cost)) return refus('ressources insuffisantes');
    const delta = payer(s, t.cost), fin = now + t.time * 1000;
    s.recherche.push({ id: c.id, b: b.id, fin });
    return { op: 'rechercher', delta, id: c.id, fin };
  }
  if (c.k === 'age') {
    if (s.age >= 4) return refus('dernier âge atteint');
    if (s.ageFin) return refus('passage d\'âge déjà en cours');
    const cout = R.AGE_COST[s.age];
    if (!peut(s, cout)) return refus('ressources insuffisantes');
    const delta = payer(s, cout); s.ageFin = now + R.AGE_TIME[s.age] * 1000;
    return { op: 'age', delta, vers: s.age + 1, fin: s.ageFin };
  }
  return refus('commande inconnue');
}
