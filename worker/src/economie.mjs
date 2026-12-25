// Économie autoritaire (ROE.04h) : le navigateur envoie des commandes, le serveur les valide avec les règles du jeu
// (coûts, durées, âges, population : lus dans le moteur) et garde l'état officiel du royaume.
// Fonctions pures : (état, commande, horloge, moteur) -> effet ou refus. Le stockage et les transactions sont dans monde.mjs.
export const RES = ['food', 'wood', 'stone', 'gold'];
const FENETRE = 150;   // une récolte couvre au plus 150 s : rien ne se récolte navigateur fermé, comme dans le jeu
const BATISSEURS = 3;
const PASSAGE = 600e3; // le marchand change d'offres toutes les dix minutes
const OR_MAX = 300;      // primes de combat : un or par seconde de jeu, trois cents d'avance au plus
const REPOS = { camp: 300e3, forteresse: 900e3 }; // délai avant qu'un lieu vaincu se repeuple, plus fort
export const UNITES_ARMEE = ['lancier', 'archer', 'catapulte'];  // un chantier va au mieux trois fois plus vite que sa durée de base

export function royaumeNeuf(R, now) { // mêmes conditions de départ que le jeu
  return { v: 1, res: { food: 200, wood: 200, stone: 100, gold: 100 }, age: 1, ageFin: 0, nid: 2,
    b: [{ id: 1, type: 'donjon', x: R.PC[0], y: R.PC[1], fin: 0 }], unites: { villageois: 3, lancier: 0, archer: 0, catapulte: 0 },
    file: [], tech: [], recherche: [], t: now, cree: now,
    graine: 1 + Math.floor(Math.random() * 2e9), vaincus: {}, repos: {}, marches: [], mid: 1, marche: { passage: -1, pris: [0, 0, 0] }, heros: { niv: 1, xp: 0, parti: false }, assaut: null };
}
const fait = (b, now) => b.fin <= now;
const refus = (m) => ({ refus: m });
export const popCap = (R, s, now) => Math.min(80, s.b.reduce((n, b) => n + (fait(b, now) ? R.B[b.type].pop || 0 : 0), 0));
export const popPrise = (R, s) => Object.keys(s.unites).reduce((n, u) => n + s.unites[u] * R.U[u].pop, 0) + s.file.reduce((n, q) => n + R.U[q.u].pop, 0);
const peut = (s, c) => RES.every((k) => s.res[k] >= (c[k] || 0));
const payer = (s, c) => { const d = {}; for (const k of RES) if (c[k]) { s.res[k] -= c[k]; d[k] = -c[k]; } return d; };

const hache = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 2e9 + 1; };
export function offres(R, s, id, now) { // offres du passage courant : les mêmes pour tous les appareils du royaume, décidées par le serveur
  const passage = Math.floor(now / PASSAGE), pris = s.marche.passage === passage ? s.marche.pris : [0, 0, 0];
  return { passage, fin: (passage + 1) * PASSAGE, offres: R.offresMarchand(hache(id + ':' + passage + ':' + s.graine)).map((o, i) => ({ i, donne: o.a, quantite: o.n, recoit: o.b, gain: o.m, reste: Math.max(0, o.left - pris[i]) })) };
}
// Compteurs officiels : ce que le serveur a lui-même crédité (récolte bornée) ou mené à terme (formations). Les objectifs d'événement s'y mesurent.
function compteurs(R, s) { if (!s.stat) s.stat = {}; for (const k of R.EV_STATS) if (!Number.isFinite(s.stat[k])) s.stat[k] = 0; }
export function evenement(R, s, now) { // événement en cours ; ouvre l'édition du royaume à son premier passage (base des compteurs)
  compteurs(R, s);
  const def = R.evenementLe(now); if (!def) return null;
  const an = R.evenementAn(def, now);
  if (!s.ev || s.ev.id !== def.id || s.ev.an !== an) s.ev = { id: def.id, an, base: { ...s.stat }, pris: [] };
  return { id: def.id, def };
}
// Progression hors ligne (ROE.05) : même règle que le jeu (R.gainAbsence), avec les chiffres du serveur. Les villageois officiels
// sont répartis comme lors de leur dernière récolte créditée ; chaque ferme bâtie compte. Rien ne vient du navigateur.
const place = (R, s, k, now) => Math.max(0, R.stockMaxDe(s.age, s.b.filter((b) => fait(b, now)).map((b) => b.type), k) - Math.floor(s.res[k])); // place restante dans les réserves
// Entretien des armées (ROE.06) : nourriture mangée par les soldats présents au royaume, pour un temps de jeu donné. Jamais négatif.
export function entretien(R, s, sec) {
  const n = Math.min(Math.floor(R.entretienParMinute(s.unites) * sec / 60), Math.floor(s.res.food) - R.ENTRETIEN_GARDE); // la réserve gardée pour les villageois n'est jamais entamée
  if (!(n > 0)) return null;
  s.res.food -= n; return { op: 'entretien', delta: { food: -n }, duree: Math.round(sec) };
}
export function absence(R, s, sec, now) {
  const fermes = s.b.filter((b) => b.type === 'ferme' && fait(b, now)).length, travail = { farm: fermes };
  for (const k of RES) travail[k] = s.unites.villageois * ((s.mix && s.mix[k]) || 0);
  const g = R.gainAbsence(sec, R.ecoRates(s.tech), travail);
  for (const k of Object.keys(g)) { g[k] = Math.min(g[k], place(R, s, k, now)); if (!(g[k] > 0)) delete g[k]; } // l'absence remplit les réserves, elle ne les dépasse pas
  if (!Object.keys(g).length) return null;
  compteurs(R, s); for (const k in g) { s.res[k] += g[k]; s.stat[k] += g[k]; }
  const duree = Math.round(Math.min(R.HORS_LIGNE.max, sec)); s.absence = { quand: now, duree, gain: g }; // gardé dans l'état : le jeu l'annonce une fois au retour
  return { op: 'hors-ligne', delta: g, duree };
}
export function avancer(R, s, now) { // ce que l'horloge du serveur a fait mûrir : formations, recherches, âge
  const faits = [];
  evenement(R, s, now); // compteurs officiels, et édition de l'événement en cours
  for (const q of s.file.filter((x) => x.fin <= now)) { s.unites[q.u]++; s.stat.trained++; faits.push({ op: 'formation-finie', u: q.u }); }
  s.file = s.file.filter((x) => x.fin > now);
  for (const q of s.recherche.filter((x) => x.fin <= now)) { s.tech.push(q.id); faits.push({ op: 'recherche-finie', id: q.id }); }
  s.recherche = s.recherche.filter((x) => x.fin > now);
  if (s.ageFin && s.ageFin <= now) { s.age++; s.ageFin = 0; faits.push({ op: 'age-atteint', age: s.age }); }
  for (const m of s.marches.filter((x) => x.retour <= now)) { // expéditions rentrées : survivants rendus, butin crédité
    for (const u of UNITES_ARMEE) s.unites[u] += m.restants[u] || 0;
    if (m.heros) { // le chevalier rentre ; vainqueur, il gagne l'expérience du lieu (mêmes règles que le jeu : niveau suivant à 4 x niveau, dix niveaux)
      s.heros.parti = false;
      if (m.victoire) { s.heros.xp = (s.heros.xp || 0) + (m.niveau || 1); while (s.heros.niv < 10 && s.heros.xp >= 4 * s.heros.niv) { s.heros.xp -= 4 * s.heros.niv; s.heros.niv++; } }
    }
    const d = {}; if (m.butin) for (const k of RES) if (m.butin[k]) { s.res[k] += m.butin[k]; d[k] = m.butin[k]; }
    if (m.victoire) { s.vaincus[m.noeud] = (s.vaincus[m.noeud] || 0) + 1; s.repos[m.noeud] = m.arrivee + (REPOS[m.type] || REPOS.camp); s.victoires = (s.victoires || 0) + 1; if (m.type === 'forteresse') s.forts = (s.forts || 0) + 1; }
    faits.push({ op: m.victoire ? 'expedition-victoire' : 'expedition-defaite', delta: d, noeud: m.noeud, pertes: m.pertes, heros: m.heros ? { niv: s.heros.niv, xp: s.heros.xp } : null });
  }
  s.marches = s.marches.filter((x) => x.retour > now);
  return faits;
}

export function appliquer(R, s, c, now) { // une commande : modifie s et renvoie { op, delta } ou { refus }
  if (!c || typeof c !== 'object') return refus('commande illisible');
  if (c.k === 'recolte') { // déclaration bornée par ce que villageois et fermes ont pu produire
    // Le droit à récolter s'accumule avec le temps (secondes de villageois, secondes de ferme), jusqu'à FENETRE secondes d'avance :
    // un chargement de charrette livré d'un coup n'est pas perdu, et rien ne s'accumule navigateur fermé au-delà de ce plafond.
    const dt = Math.max(0, (now - s.t) / 1000), r = R.ecoRates(s.tech), d = {};
    const fermes = s.b.filter((b) => b.type === 'ferme' && fait(b, now)).length;
    s.droit = Math.min(FENETRE * s.unites.villageois, (s.droit || 0) + s.unites.villageois * dt);
    s.droitF = Math.min(FENETRE * fermes, (s.droitF || 0) + fermes * dt);
    for (const k of RES) {
      const dit = Number(c.res && c.res[k]); if (!Number.isFinite(dit) || dit < 0) return refus('récolte illisible');
      let n = Math.floor(dit);
      if (k === 'food') { const champs = Math.min(n, Math.floor(s.droitF * r.farm)); s.droitF -= champs / r.farm; const main = Math.min(n - champs, Math.floor(s.droit * r.food)); s.droit -= main / r.food; n = champs + main; }
      else { n = Math.min(n, Math.floor(s.droit * r[k])); s.droit -= n / r[k]; }
      if (n > 0) { // le travail est compté en entier ; ce qui dépasse la capacité de stockage n'entre pas (même règle que le jeu, ROE.06)
        s.stat[k] += n; const entre = Math.min(n, place(R, s, k, now));
        if (entre > 0) { s.res[k] += entre; d[k] = entre; }
      }
    }
    // Répartition observée des villageois entre les ressources (temps de travail crédité) : sert à la progression hors ligne
    { const temps = {}; let tout = 0; for (const k of RES) { temps[k] = (d[k] || 0) / r[k]; tout += temps[k]; } if (tout > 0) { s.mix = {}; for (const k of RES) s.mix[k] = temps[k] / tout; } }
    s.t = now;
    return { op: 'recolte', delta: d, declare: c.res, secondes: Math.round(dt) };
  }
  if (c.k === 'recensement') { // le navigateur déclare ses troupes vivantes : l'état officiel ne peut que baisser (pertes aux raids)
    const d = {}; let change = false;
    for (const u in s.unites) { const q = Number(c.unites && c.unites[u]); if (!Number.isInteger(q) || q < 0) continue; if (q < s.unites[u]) { d[u] = q - s.unites[u]; s.unites[u] = q; change = true; } }
    return { op: 'recensement', delta: {}, pertes: d, change };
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
    const delta = {}, part = fait(b, now) ? 0.5 : 1; // même remboursement que le jeu : moitié du coût, tout pour un chantier
    for (const k in R.B[b.type].cost) { const q = Math.floor(R.B[b.type].cost[k] * part); if (q) { s.res[k] += q; delta[k] = q; } }
    s.b = s.b.filter((x) => x !== b);
    return { op: 'demolir', delta, id: b.id };
  }
  if (c.k === 'ruine') { // bâtiment abattu par un raid : perdu sans remboursement, avec ce qu'il formait ou cherchait
    const b = s.b.find((x) => x.id === c.id);
    if (!b || b.type === 'donjon') return refus('bâtiment introuvable');
    s.b = s.b.filter((x) => x !== b); s.file = s.file.filter((q) => q.b !== b.id); s.recherche = s.recherche.filter((q) => q.b !== b.id);
    return { op: 'ruine', delta: {}, id: b.id };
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
  if (c.k === 'echange') { // le serveur recalcule l'offre : le navigateur ne fournit que son numéro
    const o = offres(R, s, c.royaume || '', now), f = o.offres[c.i];
    if (!f) return refus('offre inconnue');
    if (c.passage !== undefined && c.passage !== o.passage) return refus('le marchand a changé d\'offres');
    if (f.reste < 1) return refus('offre épuisée');
    if (s.res[f.donne] < f.quantite) return refus('ressources insuffisantes');
    if (s.marche.passage !== o.passage) s.marche = { passage: o.passage, pris: [0, 0, 0] };
    s.marche.pris[c.i]++; s.res[f.donne] -= f.quantite; s.res[f.recoit] += f.gain;
    return { op: 'echange', delta: { [f.donne]: -f.quantite, [f.recoit]: f.gain }, offre: c.i };
  }
  if (c.k === 'expedition') { // l'armée quitte le royaume ; la bataille est calculée par le serveur, avec son propre tirage
    if (s.marches.length >= 3) return refus('trois expéditions au plus à la fois');
    const armee = {}; let n = 0;
    for (const u of UNITES_ARMEE) { const q = Number(c.armee && c.armee[u]) || 0; if (!Number.isInteger(q) || q < 0) return refus('armée illisible'); if (q > s.unites[u]) return refus('troupes insuffisantes : ' + u); armee[u] = q; n += q; }
    if (!n) return refus('armée vide');
    const heros = c.heros === true;
    if (heros && (s.age < 2 || s.heros.parti)) return refus('chevalier indisponible');
    if (typeof c.noeud !== 'string' || !/^[a-z0-9]{1,6}$/.test(c.noeud)) return refus('lieu inconnu');
    if ((s.repos[c.noeud] || 0) > now) return refus('ce lieu est désert pour l\'instant');
    const r = R.expedition({ graine: s.graine, vaincus: s.vaincus, noeud: c.noeud, armee, heros, herosNiv: s.heros.niv, tech: s.tech, tirage: c.tirage });
    if (!r) return refus('lieu inconnu');
    for (const u of UNITES_ARMEE) s.unites[u] -= armee[u];
    if (heros) s.heros.parti = true;
    const m = { id: s.mid++, noeud: c.noeud, type: r.type, niveau: r.niveau, armee, heros, depart: now, arrivee: now + r.trajet * 1000, retour: now + 2 * r.trajet * 1000, victoire: r.victoire, restants: r.restants, pertes: r.pertes, tues: r.tues, butin: r.butin };
    s.marches.push(m);
    return { op: 'expedition', delta: {}, marche: m.id, retour: m.retour };
  }
  if (c.k === 'refugie') { // royaume sans aucun villageois ni de quoi en former : un réfugié se présente, comme dans le jeu
    if (s.unites.villageois > 0 || s.file.some((q) => q.u === 'villageois') || s.res.food >= R.U.villageois.cost.food) return refus('le royaume n\'est pas bloqué');
    s.unites.villageois = 1;
    return { op: 'refugie', delta: {} };
  }
  if (c.k === 'evenement' || c.k === 'noel') { // événement de saison : l'objectif est vérifié sur les compteurs du serveur, jamais sur ceux du navigateur
    const id = c.k === 'noel' ? 'noel' : c.id, ev = evenement(R, s, now);
    if (!ev || ev.id !== id) return refus('cet événement n\'est pas en cours');
    const o = ev.def.objectifs[c.n];
    if (!Number.isInteger(c.n) || !o) return refus('objectif inconnu');
    if (s.ev.pris.includes(c.n)) return refus('récompense déjà ouverte');
    const acquis = (s.stat[o.stat] || 0) - (s.ev.base[o.stat] || 0);
    if (acquis < o.n) return refus('objectif non atteint dans le royaume officiel (' + Math.floor(acquis) + ' sur ' + o.n + ')');
    s.ev.pris.push(c.n); for (const k in o.gain) s.res[k] += o.gain[k];
    return { op: 'evenement', delta: { ...o.gain }, evenement: id, objectif: c.n };
  }
  if (c.k === 'prime') { // or des combats (ennemis abattus, raid repoussé, camp détruit) : le serveur ne voit pas ces combats, il borne ce qu'ils peuvent rapporter
    const dit = Number(c.or); if (!Number.isFinite(dit) || dit < 0) return refus('prime illisible');
    s.droitOr = Math.min(OR_MAX, (s.droitOr === undefined ? 60 : s.droitOr) + Math.max(0, (now - (s.tOr || s.cree || now)) / 1000)); s.tOr = now;
    const n = Math.min(Math.floor(dit), Math.floor(s.droitOr)); s.droitOr -= n;
    if (n > 0) s.res.gold += n;
    return { op: 'prime', delta: n > 0 ? { gold: n } : {}, declare: Math.floor(dit) };
  }
  if (c.k === 'perte') { // mise à sac du donjon ou convoi pillé par un raid : le royaume officiel perd aussi ces ressources
    const d = {};
    for (const k of RES) { const dit = Number(c.res && c.res[k]) || 0; if (!Number.isFinite(dit) || dit < 0) return refus('perte illisible'); const n = Math.min(Math.floor(dit), Math.floor(s.res[k])); if (n > 0) { s.res[k] -= n; d[k] = -n; } }
    return { op: 'perte', delta: d };
  }
  if (c.k === 'quete') { // objectifs : dans l'ordre, une seule fois chacun, prime lue dans le moteur ; ce que l'état officiel permet de vérifier l'est
    const primes = R.primesQuetes(), n = s.quete || 0;
    if (c.n !== n || n >= primes.length) return refus('objectif déjà validé ou hors d\'ordre');
    const a = (t) => s.b.some((b) => b.type === t), armee = (u) => s.unites[u] + s.file.filter((q) => q.u === u).length + s.marches.reduce((q, m) => q + (m.armee[u] || 0), 0) + (s.assaut ? s.assaut.armee[u] || 0 : 0);
    const preuve = { 1: () => a('maison'), 3: () => a('ferme'), 4: () => a('scierie'), 5: () => a('caserne') && armee('lancier') >= 3, 6: () => s.age >= 2, 9: () => (s.victoires || 0) >= 1 || s.marches.some((m) => m.victoire && m.arrivee <= now), 11: () => (s.forts || 0) >= 1 || s.marches.some((m) => m.victoire && m.type === 'forteresse' && m.arrivee <= now) }[n];
    if (preuve && !preuve()) return refus('objectif non atteint dans le royaume officiel');
    s.quete = n + 1; s.res.gold += primes[n];
    return { op: 'quete', delta: { gold: primes[n] }, objectif: n };
  }
  return refus('commande inconnue');
}
