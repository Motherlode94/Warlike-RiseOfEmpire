/* Warlike – Rise of Empire · mode connecté expérimental (0.10.0)
 * Chargé seulement avec index.html?connecte : sans ce paramètre, le jeu public reste tel quel (0.9.3).
 * Le jeu continue d'animer le royaume à l'écran ; ce fichier soumet chaque action du joueur au serveur autoritaire
 * (worker/), qui valide et garde l'état officiel. L'écran est réaligné sur l'état officiel dès que plus rien n'est en attente.
 *   1. couche API : un seul point de passage vers le serveur ;
 *   2. file de commandes : lots identifiés, conservés dans le navigateur, renvoyés jusqu'à réponse ;
 *   3. synchronisation : conflits de version, refus, coupures, reprise, réalignement des bâtiments et des unités ;
 *   4. marchand, expéditions, chevalier, assauts, trophées, boucliers, primes ;
 *   5. interface : pastille et panneau d'état.
 * Aucun secret ici : le joueur saisit son code de testeur une fois, seul son jeton personnel est gardé dans ce navigateur.
 */
(() => {
'use strict';
const R = window.__roe; if (!R || !R.lier) return;
const POSTE = ['localhost', '127.0.0.1'].includes(location.hostname);
if (POSTE && !location.search && /^#warlike_app_code=/.test(location.hash)) { // poste de développement seulement : le retour de connexion reprend les adresses d'essai du départ
  let p = null; try { p = JSON.parse(sessionStorage.getItem('warlike-pkce:riseofempire')); } catch (e) { /* ignore */ }
  if (p && typeof p.retour === 'string' && p.retour.startsWith('?')) { location.replace(location.pathname + p.retour + location.hash); return; }
}
const param = new URLSearchParams(location.search);
// Le serveur est fixe. Une autre adresse n'est acceptée que sur un poste de développement, jamais sur le site public :
// sinon un lien piégé pourrait envoyer le jeton du joueur ailleurs.
const BASE = POSTE && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(param.get('serveur') || '') ? param.get('serveur') : 'https://warlike-riseofempire-runtime.warlikeofficiel.workers.dev';
// Serveur de comptes WarLike : fixe lui aussi, sauf sur un poste de développement.
const COMPTES = POSTE && /^http:\/\/127\.0\.0\.1:\d+$/.test(param.get('comptes') || '') ? param.get('comptes') : 'https://warlike-server.pages.dev';
const K_PKCE = 'warlike-pkce:riseofempire';
const K_ID = 'warlike-roe-connecte', K_FILE = 'warlike-roe-connecte-file';
const RES = ['food', 'wood', 'stone', 'gold'], NOM_RES = { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' };
const AUTO = 20000; // au plus une déclaration automatique (récolte, primes, effectifs) toutes les 20 s : le quota gratuit du serveur est compté
const lire = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } };
const lotId = () => 'lot-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
const appareil = /Android/i.test(navigator.userAgent) ? (Math.min(screen.width, screen.height) >= 600 ? 'tablette' : 'android') : /iPad|iPhone/i.test(navigator.userAgent) ? 'ios' : 'pc';
const zero = () => ({ food: 0, wood: 0, stone: 0, gold: 0 });

// ------------------------------------------------------------------ 1. couche API
const api = {
  base: BASE,
  async appel(op, corps, jeton) { // renvoie toujours { status, … } ; status 0 = pas de réponse (réseau coupé, délai dépassé)
    const ctrl = new AbortController(), minuteur = setTimeout(() => ctrl.abort(), 15000), h = { 'content-type': 'application/json' };
    if (jeton) h.authorization = 'Bearer ' + jeton;
    try {
      const r = await fetch(BASE + '/jeu/' + op, { method: 'POST', headers: h, body: JSON.stringify(corps || {}), signal: ctrl.signal });
      const d = await r.json().catch(() => ({ error: 'réponse illisible' }));
      return { ...d, status: r.status };
    } catch (e) { return { status: 0, error: 'serveur injoignable' }; } finally { clearTimeout(minuteur); }
  },
};
const jeton = () => L.moi.id + '.' + L.moi.jeton;
const etatValide = (e) => !!e && Number.isInteger(e.v) && e.res && RES.every((k) => Number.isFinite(e.res[k])) && Array.isArray(e.b) && e.unites; // schéma minimal d'un état officiel

// ------------------------------------------------------------------ 2. file de commandes
const L = { moi: lire(K_ID), actif: false, etat: 'local', v: 0, officiel: null, file: [], recolte: zero(), pertes: zero(), or: 0, dernier: 0, dernierAuto: 0, erreurs: [], journal: [], conflits: 0, rejoues: 0, rebatis: 0, ajustes: 0, envoi: false, prochain: 0, recul: 0,
  extra: {}, decalage: 0, marchand: null, marchandT: 0, cibles: [], ciblesT: 0, autre: false, recenser: false, vu: Number(lire(K_ID + '-vu')) || 0, vuAbs: Number(lire(K_ID + '-abs')) || 0 };
{ const f = lire(K_FILE); if (f && Array.isArray(f.file)) { L.file = f.file.filter((x) => x && typeof x.lot === 'string' && Array.isArray(x.cmds)); for (const k of RES) { L.recolte[k] = Number(f.recolte && f.recolte[k]) || 0; L.pertes[k] = Number(f.pertes && f.pertes[k]) || 0; } L.or = Number(f.or) || 0; } }
const garder = () => ecrire(K_FILE, { file: L.file, recolte: L.recolte, pertes: L.pertes, or: L.or });
const erreur = (t) => { L.erreurs.unshift({ quand: Date.now(), texte: String(t).slice(0, 160) }); L.erreurs.length = Math.min(L.erreurs.length, 8); };
const maintenant = () => Date.now() + L.decalage; // heure du serveur, estimée
const heure = (r) => { if (Number.isFinite(r.serveur)) L.decalage = r.serveur - Date.now(); };
const lien = { // ce que le jeu appelle
  cmd(c, bat, local) { if (!L.actif) return; if (bat) c.ref = { type: bat.type, x: bat.x, y: bat.y }; L.file.push({ lot: lotId(), cmds: [c], essais: 0, local: local || null }); garder(); peindre(); pousser(); },
  recolte(res, n) { if (L.actif && RES.includes(res) && n > 0) L.recolte[res] += n; },
  prime(n) { if (L.actif && n > 0) L.or += n; },                                   // or des combats, déclaré au serveur qui le borne
  perte(res, n) { if (L.actif && RES.includes(res) && n > 0) L.pertes[res] += n; }, // mise à sac par un raid
  maintenant,
  sync() { L.prochain = 0; L.dernierAuto = 0; pousser(true); },
  offres() { // offres du marchand décidées par le serveur ; null tant qu'elles ne sont pas connues
    const m = L.marchand; if (!m || maintenant() >= m.fin) { marchand(); return null; }
    return m.offres.map((o) => ({ a: o.donne, n: o.quantite, b: o.recoit, m: o.gain, left: o.reste, i: o.i, passage: m.passage }));
  },
  cibles() { if (Date.now() - L.ciblesT > 30000) cibles(); return L.cibles; },
  async ouvrir(m) { // session d'assaut ouverte par le serveur ; les commandes en attente partent d'abord, pour que l'armée officielle soit à jour
    if (!L.actif) return { status: 400, error: 'mode local' };
    for (let i = 0; i < 20 && (L.file.length || L.envoi); i++) { L.prochain = 0; await pousser(true); await new Promise((r) => setTimeout(r, 150)); }
    if (L.file.length) return { status: 0 };
    const corps = { army: m.units, hero: !!m.hero }; if (m.rival.bot) corps.entrainement = m.rival.lvl; else corps.cible = m.rival.id;
    const r = await api.appel('ouvrir', corps, jeton());
    if (r.status === 200 && r.sid) L.officiel = null; // l'armée a quitté le royaume officiel : relu à la fin de l'assaut
    return r;
  },
  async conclure(m) { // résultat officiel : le serveur rejoue les ordres
    const r = await api.appel('conclure', { sid: m.sid, log: m.log }, jeton());
    if (r.status !== 200 || !Number.isInteger(r.stars)) { const e = new Error(r.error || 'serveur injoignable'); e.status = r.status === 200 ? 500 : r.status; throw e; }
    L.officiel = null; L.ciblesT = 0; setTimeout(() => lien.sync(), 50);
    return r;
  },
};
function resoudre(c) { // traduit une commande du jeu en commande du serveur ; null si le bâtiment visé n'est pas encore connu du serveur
  const o = { ...c }; delete o.ref;
  if (!c.ref) return o;
  if (c.k === 'construire') return o;
  const b = (L.officiel ? L.officiel.b : []).find((x) => x.type === c.ref.type && x.x === c.ref.x && x.y === c.ref.y);
  if (!b) return null;
  if (c.k === 'demolir' || c.k === 'ruine') o.id = b.id; else o.b = b.id;
  return o;
}
const NOMS = { construire: (c) => 'Construction : ' + c.type, demolir: () => 'Démolition', former: (c) => 'Formation : ' + c.u, rechercher: (c) => 'Recherche : ' + c.id, age: () => 'Passage d\'âge', echange: () => 'Échange avec le marchand', expedition: () => 'Départ en expédition', quete: () => 'Objectif atteint', refugie: () => 'Réfugié', evenement: () => 'Récompense d\'événement', ruine: () => 'Bâtiment perdu', recolte: () => 'Récolte et effectifs' };
const nomCmd = (c) => (NOMS[c.k] ? NOMS[c.k](c) : c.k);

// ------------------------------------------------------------------ 3. synchronisation
const vueMarche = (m) => ({ id: m.id, depart: m.depart, arrivee: m.arrivee, retour: m.retour, victoire: m.victoire, restants: m.restants, pertes: m.pertes, tues: m.tues, butin: m.butin, niveau: m.niveau });
function ecran(e) { // réaligne l'écran sur l'état officiel ; seulement quand plus aucune commande n'attend
  if (R.siege() || L.file.length) return;
  const st = R.S();
  if (st.seed !== e.graine) { // autre appareil, ou première ouverture : le royaume affiché est rebâti (même carte, mêmes bâtiments)
    for (const k of RES) { L.recolte[k] = 0; L.pertes[k] = 0; } L.or = 0;
    R.depuisOfficiel(e, maintenant()); L.rebatis++;
  } else {
    const locales = R.marches(), calme = !locales.length && !(e.marches || []).length && !e.assaut;
    const sig = e.b.map((b) => b.type + ':' + b.x + ':' + b.y).sort().join('|');
    const r = R.reconcilier(e, maintenant(), { armee: calme, confiance: L.autre || R.signature() !== sig });
    L.ajustes += r.n; if (r.manque) L.recenser = true; // des unités sont tombées ici : le serveur en est informé au prochain envoi
    const s = {}; for (const k of RES) s[k] = Math.max(0, e.res[k] + L.recolte[k] - L.pertes[k] + (k === 'gold' ? L.or : 0)); // ce qui n'est pas encore déclaré reste affiché
    R.officiel(s);
  }
  L.autre = false;
  R.heros(e.heros); R.evenement.officiel(e);
  // expéditions : chaque marche locale validée par le serveur reçoit son résultat officiel ; une marche inconnue du serveur rentre
  const prises = new Set(R.marches().filter((m) => m.off).map((m) => m.off.id));
  for (const m of R.marches().filter((x) => x.srv && !x.off)) {
    const o = (e.marches || []).find((x) => x.noeud === m.node && !prises.has(x.id));
    if (o) { prises.add(o.id); R.marche(m.id, vueMarche(o)); } else R.marche(m.id, null);
  }
}
function adopter(e, extra) { // l'état officiel fait foi
  L.officiel = e; L.v = e.v; L.dernier = Date.now(); L.etat = 'connecté'; L.recul = 0;
  if (e.absence && e.absence.quand > L.vuAbs) { // retour d'absence : ce que le serveur a crédité, annoncé une fois
    const t = 'Pendant vos ' + R.dureeTexte(e.absence.duree) + ' d\'absence · ' + R.gainTexte(e.absence.gain);
    L.journal.unshift({ quand: e.absence.quand, texte: t }); L.journal.length = Math.min(L.journal.length, 8); R.toast(t); L.vuAbs = e.absence.quand; ecrire(K_ID + '-abs', L.vuAbs);
  }
  if (extra) {
    L.extra = extra;
    for (const p of (extra.subis || []).slice().reverse()) if (p.quand > L.vu) { // pillages subis depuis la dernière visite
      const n = RES.reduce((q, k) => q + (p.butin[k] || 0), 0);
      L.journal.unshift({ quand: p.quand, texte: 'Pillé par ' + p.par + ' : ' + n + ' ressources perdues, ' + p.etoiles + ' étoile' + (p.etoiles > 1 ? 's' : '') }); L.journal.length = Math.min(L.journal.length, 8);
      R.toast('Votre royaume a été pillé par ' + p.par + ' : ' + n + ' ressources perdues'); L.vu = p.quand; ecrire(K_ID + '-vu', L.vu);
    }
  }
  ecran(e);
}
function reculer(motif) { L.etat = 'hors ligne'; L.recul = Math.min(60000, L.recul ? L.recul * 2 : 2000); L.prochain = Date.now() + L.recul; L.motif = motif; }
async function relire() {
  const r = await api.appel('etat', {}, jeton());
  if (r.status === 200 && etatValide(r.etat)) { heure(r); if (r.etat.v !== L.v) L.autre = true; /* quelqu'un d'autre a écrit (autre appareil, serveur) : l'état officiel est suivi tel quel */ adopter(r.etat, { bouclier: r.bouclier, trophees: r.trophees, nom: r.nom, subis: r.subis }); return true; }
  if (r.status === 401) { oublier('Session terminée sur cet appareil : reconnectez-vous pour retrouver votre royaume.'); ouvrir(); return false; }
  if (r.status === 200) { L.etat = 'erreur'; erreur('Réponse inattendue du serveur à la lecture du royaume'); L.prochain = Date.now() + 30000; return false; }
  reculer(r.error || 'statut ' + r.status); return false;
}
async function marchand() { // offres du passage courant (elles changent toutes les dix minutes)
  if (!L.actif || !L.moi || Date.now() - L.marchandT < 5000) return; L.marchandT = Date.now();
  const r = await api.appel('marchand', {}, jeton());
  if (r.status === 200 && Array.isArray(r.offres)) L.marchand = { passage: r.passage, fin: r.fin, offres: r.offres };
}
async function cibles() { // autres royaumes attaquables
  if (!L.actif || !L.moi) return; L.ciblesT = Date.now();
  const r = await api.appel('cibles', {}, jeton());
  if (r.status === 200 && Array.isArray(r.cibles)) { L.cibles = r.cibles.map((c) => ({ id: c.id, name: c.nom, age: c.age, power: c.trophees })); R.rivaux(L.cibles); }
}
function lotAuto() { // récolte, primes de combat, pertes aux raids et effectifs, en un seul envoi
  const cmds = [], res = {}; for (const k of RES) { res[k] = Math.floor(L.recolte[k]); L.recolte[k] -= res[k]; }
  cmds.push({ k: 'recolte', res });
  const or = Math.floor(L.or); if (or > 0) { cmds.push({ k: 'prime', or }); L.or -= or; }
  const p = {}; let perdu = 0; for (const k of RES) { p[k] = Math.floor(L.pertes[k]); L.pertes[k] -= p[k]; perdu += p[k]; }
  if (perdu > 0) cmds.push({ k: 'perte', res: p });
  cmds.push({ k: 'recensement', unites: R.compte() });
  L.file.push({ lot: lotId(), cmds, essais: 0, auto: true }); L.dernierAuto = Date.now(); L.recenser = false; garder();
}
async function pousser(force) {
  if (!L.actif || !L.moi || L.envoi || R.siege() || (!force && Date.now() < L.prochain)) return; // pendant un assaut, l'écran montre le royaume attaqué : rien n'est envoyé
  L.envoi = true; peindre();
  try {
    if (!L.officiel && !(await relire())) return;
    if (!L.marchand || maintenant() >= L.marchand.fin) marchand();
    if (Date.now() - L.ciblesT > 120000) cibles();
    for (let tour = 0; tour < 40; tour++) {
      if (!L.file.length) {
        const du = RES.some((k) => L.recolte[k] >= 1 || L.pertes[k] >= 1) || L.or >= 1 || L.recenser, age = Date.now() - L.dernierAuto;
        if (!(du && age > AUTO) && !(force && age > AUTO) && !(force && du && !L.dernierAuto)) { if (Date.now() - L.dernier > 90000) await relire(); break; }
        lotAuto();
      }
      const lot = L.file[0], cmds = lot.cmds.map(resoudre);
      if (cmds.includes(null)) { // vise un bâtiment que le serveur ne connaît pas (sa construction a été refusée, par exemple)
        lot.essais = (lot.essais || 0) + 1;
        if (lot.essais >= 3) { L.file.shift(); garder(); erreur('Commande abandonnée : le serveur ne connaît pas le bâtiment visé (' + nomCmd(lot.cmds[0]) + ')'); continue; }
        if (!(await relire())) break; continue;
      }
      const r = await api.appel('commandes', { v: L.v, lot: lot.lot, cmds, appareil }, jeton());
      if (r.status === 200 && etatValide(r.etat)) {
        heure(r); L.file.shift(); garder(); if (r.rejoue) L.rejoues++;
        if (lot.local && lot.local.marche) { const ef = (r.effets || []).find((x) => x.op === 'expedition'), o = ef && (r.etat.marches || []).find((x) => x.id === ef.marche); if (o) R.marche(lot.local.marche, vueMarche(o)); }
        if (lot.cmds.some((c) => c.k === 'echange')) L.marchand = null; // les quantités restantes ont changé
        adopter(r.etat); continue;
      }
      if (r.status === 409 && etatValide(r.etat)) { L.conflits++; L.autre = true; L.officiel = r.etat; L.v = r.etat.v; continue; } // un autre appareil a joué : on se recale et on renvoie le même lot
      if (r.status === 400) { // refus du serveur : la commande n'aura pas lieu, l'écran est réaligné sur l'état officiel
        L.file.shift(); garder();
        if (!lot.auto) { erreur('Refusé par le serveur : ' + nomCmd(lot.cmds[0]) + ' (' + (r.refus || r.error || 'commande invalide') + ')'); R.toast('Refusé par le serveur : ' + (r.refus || 'commande invalide')); }
        if (lot.local && lot.local.marche) R.marche(lot.local.marche, null);
        if (!(await relire())) break; continue;
      }
      if (r.status === 401) { oublier('Session terminée sur cet appareil : reconnectez-vous pour retrouver votre royaume.'); ouvrir(); break; }
      if (r.status === 200 || r.status === 409) { L.etat = 'erreur'; erreur('Réponse inattendue du serveur (statut ' + r.status + ') : commande gardée en attente'); L.prochain = Date.now() + 30000; break; }
      reculer(r.error || 'statut ' + r.status); break; // réseau coupé ou serveur indisponible : la file est gardée, nouvel essai plus tard
    }
  } finally { L.envoi = false; peindre(); }
}

// ------------------------------------------------------------------ comptes WarLike (PKCE, contrat commun de WarLike Server)
// Le mot de passe ne passe jamais par le jeu. Le bearer WarLike reste en mémoire le temps de rattacher le royaume, puis il est révoqué.
const b64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const hasard = () => b64(crypto.getRandomValues(new Uint8Array(32)));
let acces = null, compteMsg = '';
async function lireAcces() { const r = await api.appel('acces', {}); acces = r.status === 200 ? { code: !!r.code, comptes: !!r.comptes } : { code: true, comptes: false }; return acces; }
async function compteDepart(but) { // part vers la page de consentement de WarLike Server ; but : 'connexion', ou 'associer' pour relier le royaume déjà ouvert
  const verifier = hasard(), state = hasard(), challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem(K_PKCE, JSON.stringify({ verifier, state, cree: Date.now(), comptes: COMPTES, retour: location.search, but: but === 'associer' && L.moi ? 'associer' : 'connexion', pour: L.moi ? L.moi.id : null }));
  location.assign(COMPTES + '/connect/riseofempire?challenge=' + encodeURIComponent(challenge) + '&state=' + encodeURIComponent(state));
}
async function compteRetour() { // au retour : échange du code, rattachement du royaume, révocation de la session WarLike
  const f = new URLSearchParams(location.hash.slice(1)); if (!f.has('warlike_app_code')) return false;
  let p = null; try { p = JSON.parse(sessionStorage.getItem(K_PKCE)); } catch (e) { /* ignore */ }
  sessionStorage.removeItem(K_PKCE);
  history.replaceState(null, '', location.pathname + (p && /[?&]connecte\b/.test(p.retour || '') ? p.retour : '?connecte')); // le code quitte l'historique avant tout appel réseau
  if (!p || f.get('app') !== 'riseofempire' || f.get('state') !== p.state || p.comptes !== COMPTES || Date.now() - p.cree > 600000 || p.cree > Date.now()) { compteMsg = 'Connexion WarLike expirée ou invalide : recommencez.'; return true; }
  const wls = async (chemin, corps, bearer) => { try { const r = await fetch(COMPTES + '/api/riseofempire' + chemin, { method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store', headers: { 'content-type': 'application/json', ...(bearer ? { authorization: 'Bearer ' + bearer } : {}) }, body: JSON.stringify(corps) }); return { ...(await r.json().catch(() => ({}))), status: r.status }; } catch (e) { return { status: 0 }; } };
  const s = await wls('/exchange', { code: f.get('warlike_app_code'), verifier: p.verifier });
  if (s.status !== 200 || typeof s.token !== 'string') { compteMsg = s.status === 0 ? 'Serveur de comptes WarLike injoignable : réessayez.' : 'Connexion WarLike refusée : recommencez.'; return true; }
  if (p.but === 'associer') { // relier le royaume déjà ouvert dans ce navigateur : le serveur exige le jeton de ce royaume et le compte vérifié
    if (!L.moi || L.moi.id !== p.pour) { wls('/revoke', {}, s.token); compteMsg = 'Association annulée : le royaume ouvert a changé.'; return true; }
    const a = await api.appel('associer', { bearer: s.token }, jeton()); wls('/revoke', {}, s.token);
    if (a.status === 200) { L.moi.compte = true; ecrire(K_ID, L.moi); R.toast('Royaume relié à votre compte WarLike'); }
    else compteMsg = a.status === 409 ? a.error : a.status === 401 ? 'Compte WarLike refusé : l\'accès au jeu ne vous a pas été accordé.' : 'Association impossible pour l\'instant : réessayez.';
    return true;
  }
  const r = await api.appel('compte', { bearer: s.token });
  wls('/revoke', {}, s.token); // le jeu a son propre jeton : la session WarLike n'est plus utile
  if (r.status === 200 && r.id && r.jeton && etatValide(r.etat)) {
    const autre = !L.moi || L.moi.id !== r.id;
    L.moi = { id: r.id, jeton: r.jeton, nom: r.nom, compte: true }; ecrire(K_ID, L.moi);
    if (autre) { L.file = []; for (const k of RES) { L.recolte[k] = 0; L.pertes[k] = 0; } L.or = 0; garder(); try { localStorage.setItem(R.keys.SAVE_KEY + '-serveur', ''); localStorage.setItem(R.keys.BAK_KEY + '-serveur', ''); } catch (e) { /* ignore */ } }
    ecrire(K_ID + '-actif', true); R.toast(r.nouveau ? 'Compte WarLike relié : royaume créé' : 'Compte WarLike relié : royaume retrouvé');
  } else compteMsg = r.status === 401 ? 'Compte WarLike refusé : l\'accès au jeu ne vous a pas été accordé.' : r.status === 503 ? 'La connexion par compte WarLike est fermée pour l\'instant.' : r.status === 429 ? 'Nombre maximal de joueurs de test atteint.' : 'Rattachement du royaume impossible : réessayez.';
  return true;
}

// ------------------------------------------------------------------ sessions
function oublier(msg) { // ce navigateur n'a plus de session : retour au mode local, le royaume reste sur le serveur
  if (L.actif) activer(false);
  L.moi = null; L.officiel = null; L.v = 0; L.file = []; L.profil = null; L.extra = {}; for (const k of RES) { L.recolte[k] = 0; L.pertes[k] = 0; } L.or = 0; garder();
  try { localStorage.removeItem(K_ID); localStorage.removeItem(K_ID + '-actif'); } catch (e) { /* ignore */ }
  compteMsg = msg || ''; confirme = false; peindre();
}
async function deconnecter(autres) {
  const r = await api.appel('deconnecter', { autres: !!autres }, jeton());
  if (autres) { R.toast(r.status === 200 ? 'Les autres appareils sont déconnectés' : 'Déconnexion des autres appareils impossible : réessayez'); return profil(); }
  oublier(r.status === 200 || r.status === 401 ? 'Vous êtes déconnecté. Le mode local reste disponible.' : 'Déconnecté de ce navigateur ; le serveur n\'a pas pu être prévenu.');
}
async function profil() { const r = await api.appel('profil', {}, jeton()); if (r.status === 200) { L.profil = { compte: !!r.compte, appareils: r.appareils }; if (L.moi && L.moi.compte !== r.compte) { L.moi.compte = !!r.compte; ecrire(K_ID, L.moi); } if (dlg.open) detail(); } }
let confirme = false;

// ------------------------------------------------------------------ 5. interface
const $ = (q) => document.querySelector(q);
const style = document.createElement('style');
style.textContent = '#lienBtn{background:#1e2e2a;color:#eef3ee;border-color:#31443f}#lienBtn i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;background:#8a8a8a}#lienBtn.ok i{background:#5fd068}#lienBtn.sync i{background:#e8b93a}#lienBtn.ko i{background:#ff6e5a}#lienBtn b{font-weight:600;color:#e8b93a;margin-left:8px}' +
  '#lienDlg{max-width:460px;width:calc(100% - 32px);max-height:calc(100% - 32px);overflow:auto}#lienDlg h3{margin:14px 0 6px;font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:#b7c9bf}#lienDlg dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0;font-size:14px}#lienDlg dt{color:#b7c9bf}#lienDlg dd{margin:0}#lienDlg ul{margin:0;padding-left:18px;font-size:13px}#lienDlg ul.ko{color:#ffb3a6}#lienDlg .row{margin-top:16px;flex-wrap:wrap}#lienDlg a.btn{display:inline-flex;align-items:center;justify-content:center;text-decoration:none}' +
  '#lienDlg input{width:100%;box-sizing:border-box;min-height:48px;border-radius:12px;border:1px solid #31443f;background:#16221f;color:#eef3ee;padding:0 12px;font:inherit;font-size:16px;margin:0 0 10px;-webkit-user-select:text;user-select:text}';
document.head.appendChild(style);
const btn = document.createElement('button'); btn.id = 'lienBtn'; btn.className = 'chip act'; $('#acts').appendChild(btn);
const dlg = document.createElement('dialog'); dlg.id = 'lienDlg'; document.body.appendChild(dlg);
const il = (t) => { const s = Math.round((Date.now() - t) / 1000); return !t ? 'jamais' : s < 5 ? 'à l\'instant' : s < 90 ? 'il y a ' + s + ' s' : s < 5400 ? 'il y a ' + Math.round(s / 60) + ' min' : 'il y a ' + Math.round(s / 3600) + ' h'; };
const duree = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ' min ' + String(s % 60).padStart(2, '0') + ' s'; };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bouclier = () => (L.extra.bouclier || 0) - maintenant();
let peint = '';
function peindre() {
  const n = L.file.length, etat = !L.actif ? 'local' : L.envoi ? 'synchronisation' : L.etat;
  const texte = (etat === 'local' ? 'Mode local' : etat === 'connecté' ? 'Connecté' : etat === 'synchronisation' ? 'Synchronisation…' : etat === 'hors ligne' ? 'Hors ligne' : 'Erreur') + (L.actif && n ? ' · ' + n + ' en attente' : '');
  const plus = L.actif && L.officiel ? '<b>' + (L.extra.trophees || 0) + ' trophées' + (bouclier() > 0 ? ' · bouclier' : '') + '</b>' : '';
  if (peint !== etat + texte + plus) { // ne réécrit le bouton que s'il change
    peint = etat + texte + plus;
    btn.className = 'chip act ' + (etat === 'connecté' ? 'ok' : etat === 'synchronisation' ? 'sync' : etat === 'local' ? '' : 'ko');
    btn.innerHTML = '<i></i>' + texte + plus; btn.dataset.etat = etat; btn.dataset.attente = n;
    btn.setAttribute('aria-label', 'Mode connecté : ' + texte);
  }
  if (dlg.open && L.moi && !(document.activeElement && document.activeElement.tagName === 'INPUT' && dlg.contains(document.activeElement))) detail(); // pas de réécriture pendant une saisie
}
function detail() {
  const etat = btn.dataset.etat;
  if (!L.moi) {
    dlg.innerHTML = '<h2>Mode connecté expérimental</h2><p class="muted">Version 0.10.0 expérimentale, réservée aux testeurs. Le serveur valide chaque action et garde le royaume officiel. Un royaume neuf est créé ; vos royaumes hors ligne et en ligne ne sont pas touchés.</p>' +
      (acces && acces.comptes ? '<h3>Avec un compte WarLike</h3><p class="muted">Le mot de passe se saisit sur WarLike Server, jamais ici. Le royaume est rattaché au compte et se retrouve sur vos autres appareils.</p><div class="row"><button class="btn primary" data-l="compte">Se connecter avec WarLike</button><a class="btn ghost" id="lienInscription" href="' + COMPTES + '/inscription" target="_blank" rel="noopener">Créer un compte</a></div><h3>Avec un code de testeur</h3>' : '') +
      '<label for="lienCode">Code de testeur</label><input id="lienCode" type="password" autocomplete="off"><label for="lienNom">Nom du royaume</label><input id="lienNom" maxlength="20">' +
      '<p id="lienMsg" class="muted">' + esc(compteMsg) + '</p><div class="row"><button class="btn ghost" data-l="fermer">Fermer</button><button class="btn primary" data-l="inscrire">Créer le royaume</button></div>';
    if (!acces) lireAcces().then(() => { if (dlg.open && !L.moi) detail(); });
    return;
  }
  const e = L.officiel, b = bouclier();
  dlg.innerHTML = '<h2>' + esc(L.moi.nom) + '</h2><p class="muted">' + (L.actif ? 'Mode connecté : le serveur fait foi.' : 'Mode local : rien n\'est envoyé, le royaume connecté attend.') + '</p>' +
    '<h3>Liaison</h3><dl><dt>État</dt><dd id="lienEtat">' + etat + (etat === 'hors ligne' ? ' · nouvel essai ' + (L.prochain > Date.now() ? 'dans ' + Math.ceil((L.prochain - Date.now()) / 1000) + ' s' : 'imminent') : '') + '</dd>' +
    '<dt>Dernière synchronisation</dt><dd>' + il(L.dernier) + '</dd><dt>Commandes en attente</dt><dd id="lienAttente">' + L.file.length + '</dd><dt>Conflits résolus</dt><dd>' + L.conflits + '</dd></dl>' +
    (L.file.length ? '<ul id="lienFile">' + L.file.slice(0, 6).map((l) => '<li>' + esc(nomCmd(l.cmds[0])) + '</li>').join('') + (L.file.length > 6 ? '<li>et ' + (L.file.length - 6) + ' autres</li>' : '') + '</ul>' : '') +
    (e ? '<h3>Royaume officiel</h3><dl><dt>Trophées</dt><dd id="lienTrophees">' + (L.extra.trophees || 0) + '</dd><dt>Bouclier</dt><dd id="lienBouclier">' + (b > 0 ? 'actif encore ' + duree(b) + ' : personne ne peut vous attaquer' : 'aucun : votre royaume peut être attaqué') + '</dd>' +
      '<dt>Chevalier</dt><dd>' + (e.age < 2 ? 'disponible à l\'âge II' : 'niveau ' + e.heros.niv + ' · ' + e.heros.xp + ' / ' + 4 * e.heros.niv + ' xp' + (e.heros.parti ? ' · en campagne' : '')) + '</dd>' +
      '<dt>Expéditions</dt><dd>' + ((e.marches || []).length ? e.marches.length + ' en cours' : 'aucune') + (e.assaut ? ' · un assaut en cours' : '') + '</dd><dt>Objectifs validés</dt><dd>' + (e.quete || 0) + ' sur 12</dd></dl>' : '') +
    '<h3>Journal</h3>' + (L.journal.length ? '<ul id="lienJournal">' + L.journal.map((x) => '<li>' + esc(x.texte) + ' <small>(' + il(x.quand - L.decalage) + ')</small></li>').join('') + '</ul>' : '') +
    (L.erreurs.length ? '<ul id="lienErreurs" class="ko">' + L.erreurs.map((x) => '<li>' + esc(x.texte) + ' <small>(' + il(x.quand) + ')</small></li>').join('') + '</ul>' : L.journal.length ? '' : '<p class="muted">Rien à signaler.</p>') +
    '<h3>Compte et sessions</h3><dl><dt>Identité</dt><dd id="lienIdentite">' + (L.moi.compte ? 'compte WarLike' : 'code de testeur, sans compte') + '</dd><dt>Appareils connectés</dt><dd id="lienAppareils">' + (L.profil ? L.profil.appareils : '…') + '</dd></dl>' +
    '<label for="lienNouveauNom">Nom du royaume</label><input id="lienNouveauNom" maxlength="20" value="' + esc(L.moi.nom) + '"><div class="row"><button class="btn ghost" data-l="renommer">Renommer</button>' +
    (!L.moi.compte && acces && acces.comptes ? '<button class="btn ghost" data-l="associer">Relier à un compte WarLike</button>' : '') + (L.profil && L.profil.appareils > 1 ? '<button class="btn ghost" data-l="autres">Déconnecter les autres appareils</button>' : '') +
    '<button class="btn ghost" data-l="deconnecter">' + (confirme ? 'Confirmer la déconnexion' : 'Se déconnecter') + '</button></div>' +
    (confirme ? '<p class="muted" id="lienAvert">' + (L.moi.compte ? 'Le royaume reste sur le serveur : vous le retrouverez en vous reconnectant avec votre compte WarLike.' : 'Attention : sans compte relié, ce royaume ne pourra plus être retrouvé après la déconnexion.') + (L.file.length ? ' ' + L.file.length + ' commande(s) en attente seront perdues.' : '') + '</p>' : '') +
    (compteMsg ? '<p class="muted" id="lienMsg2">' + esc(compteMsg) + '</p>' : '') +
    '<div class="row"><button class="btn ghost" data-l="fermer">Fermer</button>' + (L.actif ? '<button class="btn ghost" data-l="local">Passer en mode local</button><button class="btn primary" data-l="sync">Synchroniser</button>' : '<button class="btn primary" data-l="connecter">Revenir au mode connecté</button>') + '</div>';
}
function ouvrir() { confirme = false; detail(); if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); } if (L.moi) { profil(); if (!acces) lireAcces().then(() => { if (dlg.open) detail(); }); } }
btn.addEventListener('click', ouvrir);
dlg.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-l]'); if (!el) return;
  const a = el.dataset.l;
  if (a === 'fermer') return dlg.close();
  if (a === 'compte') { el.disabled = true; return compteDepart('connexion'); }
  if (a === 'associer') { el.disabled = true; return compteDepart('associer'); }
  if (a === 'autres') { el.disabled = true; return deconnecter(true); }
  if (a === 'deconnecter') { if (!confirme) { confirme = true; return detail(); } el.disabled = true; await deconnecter(false); return detail(); }
  if (a === 'renommer') { const nom = $('#lienNouveauNom').value.trim(); const r = await api.appel('renommer', { nom }, jeton()); if (r.status === 200) { L.moi.nom = r.nom; ecrire(K_ID, L.moi); R.toast('Royaume renommé'); } else R.toast(r.error || 'Renommage impossible'); return detail(); }
  if (a === 'sync') { L.officiel = null; L.prochain = 0; await pousser(true); return detail(); }
  if (a === 'local') { activer(false); return detail(); }
  if (a === 'connecter') { activer(true); return detail(); }
  if (a === 'inscrire') {
    const code = $('#lienCode').value, nom = $('#lienNom').value.trim(), msg = $('#lienMsg');
    if (nom.length < 3) { msg.textContent = 'Nom trop court (3 caractères au moins).'; return; }
    el.disabled = true; msg.textContent = 'Création du royaume…';
    const r = await api.appel('inscrire', { code, nom });
    if (r.status === 200 && r.id && r.jeton && etatValide(r.etat)) {
      L.moi = { id: r.id, jeton: r.jeton, nom: r.nom }; ecrire(K_ID, L.moi); // le code de testeur n'est pas gardé
      L.file = []; for (const k of RES) { L.recolte[k] = 0; L.pertes[k] = 0; } L.or = 0; garder();
      try { localStorage.setItem(R.keys.SAVE_KEY + '-serveur', ''); localStorage.setItem(R.keys.BAK_KEY + '-serveur', ''); } catch (err) { /* ignore */ }
      activer(true); detail();
    } else { el.disabled = false; msg.textContent = r.status === 401 ? 'Code de testeur refusé.' : r.status === 503 ? 'Les inscriptions sont fermées.' : r.status === 0 ? 'Serveur injoignable : réessayez.' : 'Refus : ' + (r.error || 'statut ' + r.status); }
  }
});
function activer(oui) { // passe du royaume local au royaume du serveur, ou l'inverse ; les deux restent séparés
  if (oui && !L.moi) return;
  L.actif = !!oui; ecrire(K_ID + '-actif', L.actif);
  R.lier(L.actif ? lien : null);
  const veut = L.actif ? 'serveur' : 'local';
  if (R.slot() !== veut && R.switchSlot(veut)) R.afterSwitch();
  if (L.actif) { L.etat = 'synchronisation'; L.prochain = 0; L.officiel = null; L.dernierAuto = Date.now(); pousser(true); } else { L.etat = 'local'; R.rivaux([]); } // à chaque activation, l'état officiel est relu
  peindre();
}

// ------------------------------------------------------------------ démarrage
const badge = document.querySelector('#menu p.muted, #menu p'); if (badge) badge.textContent = 'Prototype 0.10.0 expérimental · mode connecté disponible · sauvegarde automatique dans ce navigateur';
window.addEventListener('online', () => { L.prochain = 0; pousser(); });
window.addEventListener('offline', () => { if (L.actif) { L.etat = 'hors ligne'; peindre(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { L.prochain = Math.min(L.prochain, Date.now()); pousser(); } });
window.addEventListener('pagehide', garder);
setInterval(() => { pousser(); peindre(); }, 4000);
window.__lien = { L, api, pousser, activer, peindre, lien };
compteRetour().then((retour) => {
  if (L.moi && lire(K_ID + '-actif') !== false) activer(true); else peindre();
  if (retour && compteMsg) ouvrir();
});
})();
