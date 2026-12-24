/* Warlike – Rise of Empire · mode connecté expérimental (0.10.0)
 * Chargé seulement avec index.html?connecte : sans ce paramètre, le jeu public reste tel quel (0.9.1).
 * Le jeu continue de simuler le royaume à l'écran ; ce fichier soumet chaque action du joueur au serveur autoritaire
 * (worker/), qui valide et garde l'état officiel. Les stocks affichés sont ceux du serveur dès que plus rien n'est en attente.
 *   1. couche API : un seul point de passage vers le serveur ;
 *   2. file de commandes : lots identifiés, conservés dans le navigateur, renvoyés jusqu'à réponse ;
 *   3. synchronisation : conflits de version, refus, coupures, reprise ;
 *   4. interface : état du lien, dernière synchronisation, commandes en attente, erreurs.
 * Aucun secret ici : le joueur saisit son code de testeur une fois, seul son jeton personnel est gardé dans ce navigateur.
 */
(() => {
'use strict';
const R = window.__roe; if (!R || !R.lier) return;
const param = new URLSearchParams(location.search), POSTE = ['localhost', '127.0.0.1'].includes(location.hostname);
// Le serveur est fixe. Une autre adresse n'est acceptée que sur un poste de développement, jamais sur le site public :
// sinon un lien piégé pourrait envoyer le jeton du joueur ailleurs.
const BASE = POSTE && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(param.get('serveur') || '') ? param.get('serveur') : 'https://warlike-riseofempire-runtime.warlikeofficiel.workers.dev';
const K_ID = 'warlike-roe-connecte', K_FILE = 'warlike-roe-connecte-file';
const RES = ['food', 'wood', 'stone', 'gold'];
const lire = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } };
const lotId = () => 'lot-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
const appareil = /Android/i.test(navigator.userAgent) ? (Math.min(screen.width, screen.height) >= 600 ? 'tablette' : 'android') : /iPad|iPhone/i.test(navigator.userAgent) ? 'ios' : 'pc';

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
const etatValide = (e) => !!e && Number.isInteger(e.v) && e.res && RES.every((k) => Number.isFinite(e.res[k])) && Array.isArray(e.b) && e.unites; // schéma minimal d'un état officiel

// ------------------------------------------------------------------ 2. file de commandes
const L = { moi: lire(K_ID), actif: false, etat: 'local', v: 0, officiel: null, file: [], recolte: { food: 0, wood: 0, stone: 0, gold: 0 }, dernier: 0, derniereRecolte: 0, erreurs: [], conflits: 0, rejoues: 0, envoi: false, prochain: 0, recul: 0, extra: {} };
{ const f = lire(K_FILE); if (f && Array.isArray(f.file)) { L.file = f.file.filter((x) => x && typeof x.lot === 'string' && Array.isArray(x.cmds)); if (f.recolte) for (const k of RES) L.recolte[k] = Number(f.recolte[k]) || 0; } }
const garder = () => ecrire(K_FILE, { file: L.file, recolte: L.recolte });
const erreur = (t) => { L.erreurs.unshift({ quand: Date.now(), texte: String(t).slice(0, 160) }); L.erreurs.length = Math.min(L.erreurs.length, 8); };
const lien = { // ce que le jeu appelle
  cmd(c, bat) { if (!L.actif) return; if (bat) c.ref = { type: bat.type, x: bat.x, y: bat.y }; L.file.push({ lot: lotId(), cmds: [c], essais: 0 }); garder(); peindre(); pousser(); },
  recolte(res, n) { if (L.actif && RES.includes(res) && n > 0) L.recolte[res] += n; },
};
function resoudre(c) { // traduit une commande du jeu en commande du serveur ; null si le bâtiment visé n'est pas encore connu du serveur
  const o = { ...c }; delete o.ref;
  if (!c.ref) return o;
  if (c.k === 'construire') return o;
  const b = (L.officiel ? L.officiel.b : []).find((x) => x.type === c.ref.type && x.x === c.ref.x && x.y === c.ref.y);
  if (!b) return null;
  if (c.k === 'demolir') o.id = b.id; else o.b = b.id;
  return o;
}

// ------------------------------------------------------------------ 3. synchronisation
function adopter(e, extra) { // l'état officiel fait foi ; les stocks s'affichent dès que plus rien n'est en attente
  L.officiel = e; L.v = e.v; L.dernier = Date.now(); L.etat = 'connecté'; L.recul = 0; if (extra) L.extra = extra;
  if (!L.file.length) {
    // Un autre appareil a bâti ou démoli : le royaume affiché est rebâti à partir de l'état officiel (même carte, mêmes bâtiments).
    const officielle = e.b.map((b) => b.type + ':' + b.x + ':' + b.y).sort().join('|');
    if (R.signature() !== officielle || R.S().seed !== e.graine) { for (const k of RES) L.recolte[k] = 0; R.depuisOfficiel(e, Date.now()); L.rebatis = (L.rebatis || 0) + 1; }
    else { const r = {}; for (const k of RES) r[k] = e.res[k] + L.recolte[k]; R.officiel(r); } // la récolte pas encore déclarée reste affichée
  }
}
function reculer(motif) { L.etat = 'hors ligne'; L.recul = Math.min(60000, L.recul ? L.recul * 2 : 2000); L.prochain = Date.now() + L.recul; L.motif = motif; }
async function relire() {
  const r = await api.appel('etat', {}, L.moi.id + '.' + L.moi.jeton);
  if (r.status === 200 && etatValide(r.etat)) { adopter(r.etat, { bouclier: r.bouclier, trophees: r.trophees, nom: r.nom }); return true; }
  if (r.status === 401) { L.etat = 'erreur'; erreur('Identité refusée par le serveur : ce navigateur doit s\'inscrire à nouveau'); L.prochain = Date.now() + 3600e3; return false; }
  if (r.status === 200) { L.etat = 'erreur'; erreur('Réponse inattendue du serveur à la lecture du royaume'); L.prochain = Date.now() + 30000; return false; }
  reculer(r.error || 'statut ' + r.status); return false;
}
async function pousser(force) {
  if (!L.actif || !L.moi || L.envoi || (!force && Date.now() < L.prochain)) return;
  L.envoi = true; peindre();
  try {
    if (!L.officiel && !(await relire())) return;
    for (let tour = 0; tour < 40; tour++) {
      if (!L.file.length) { // rien en attente : déclaration périodique de la récolte et recensement des troupes
        const du = RES.some((k) => L.recolte[k] >= 1), tard = Date.now() - L.derniereRecolte > 30000;
        if (!du && !(tard && force)) { if (tard && Date.now() - L.dernier > 60000) await relire(); break; }
        const res = {}; for (const k of RES) { res[k] = Math.floor(L.recolte[k]); L.recolte[k] -= res[k]; }
        L.file.push({ lot: lotId(), cmds: [{ k: 'recolte', res }, { k: 'recensement', unites: R.compte() }], essais: 0, auto: true }); L.derniereRecolte = Date.now(); garder();
      }
      const lot = L.file[0], cmds = lot.cmds.map(resoudre);
      if (cmds.includes(null)) { // vise un bâtiment que le serveur ne connaît pas (sa construction a été refusée, par exemple)
        lot.essais = (lot.essais || 0) + 1;
        if (lot.essais >= 3) { L.file.shift(); garder(); erreur('Commande abandonnée : le serveur ne connaît pas le bâtiment visé (' + lot.cmds[0].k + ')'); continue; }
        if (!(await relire())) break; continue;
      }
      const r = await api.appel('commandes', { v: L.v, lot: lot.lot, cmds, appareil }, L.moi.id + '.' + L.moi.jeton);
      if (r.status === 200 && etatValide(r.etat)) { L.file.shift(); garder(); if (r.rejoue) L.rejoues++; adopter(r.etat); continue; }
      if (r.status === 409 && etatValide(r.etat)) { L.conflits++; L.officiel = r.etat; L.v = r.etat.v; continue; } // un autre appareil a joué : on se recale et on renvoie le même lot
      if (r.status === 400) { // refus du serveur : la commande n'aura pas lieu, les stocks officiels sont rétablis à l'écran
        L.file.shift(); garder(); erreur('Refusé par le serveur : ' + (r.refus || r.error || lot.cmds[0].k)); R.toast('Refusé par le serveur : ' + (r.refus || 'commande invalide'));
        if (lot.auto && lot.cmds[0].k === 'recolte') { /* récolte illisible : abandonnée */ }
        if (!(await relire())) break; continue;
      }
      if (r.status === 401) { L.etat = 'erreur'; erreur('Identité refusée par le serveur'); L.prochain = Date.now() + 3600e3; break; }
      if (r.status === 200 || r.status === 409) { L.etat = 'erreur'; erreur('Réponse inattendue du serveur (statut ' + r.status + ') : commande gardée en attente'); L.prochain = Date.now() + 30000; break; }
      reculer(r.error || 'statut ' + r.status); break; // réseau coupé ou serveur indisponible : la file est gardée, nouvel essai plus tard
    }
  } finally { L.envoi = false; peindre(); }
}

// ------------------------------------------------------------------ 4. interface
const $ = (q) => document.querySelector(q);
const style = document.createElement('style');
style.textContent = '#lienBtn{background:#1e2e2a;color:#eef3ee;border-color:#31443f}#lienBtn i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;background:#8a8a8a}#lienBtn.ok i{background:#5fd068}#lienBtn.sync i{background:#e8b93a}#lienBtn.ko i{background:#ff6e5a}#lienDlg{max-width:440px;width:calc(100% - 32px)}#lienDlg dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0 0 12px;font-size:14px}#lienDlg dt{color:#b7c9bf}#lienDlg dd{margin:0}#lienDlg ul{margin:0 0 12px;padding-left:18px;font-size:13px;color:#ffb3a6}#lienDlg input{width:100%;box-sizing:border-box;min-height:48px;border-radius:12px;border:1px solid #31443f;background:#16221f;color:#eef3ee;padding:0 12px;font:inherit;font-size:16px;margin:0 0 10px;-webkit-user-select:text;user-select:text}';
document.head.appendChild(style);
const btn = document.createElement('button'); btn.id = 'lienBtn'; btn.className = 'chip act'; $('#acts').appendChild(btn);
const dlg = document.createElement('dialog'); dlg.id = 'lienDlg'; document.body.appendChild(dlg);
const il = (t) => { const s = Math.round((Date.now() - t) / 1000); return !t ? 'jamais' : s < 5 ? 'à l\'instant' : s < 90 ? 'il y a ' + s + ' s' : 'il y a ' + Math.round(s / 60) + ' min'; };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function peindre() {
  const n = L.file.length, etat = !L.actif ? 'local' : L.envoi ? 'synchronisation' : L.etat;
  btn.className = 'chip act ' + (etat === 'connecté' ? 'ok' : etat === 'synchronisation' ? 'sync' : etat === 'local' ? '' : 'ko');
  btn.innerHTML = '<i></i>' + (etat === 'local' ? 'Mode local' : etat === 'connecté' ? 'Connecté' : etat === 'synchronisation' ? 'Synchronisation…' : etat === 'hors ligne' ? 'Hors ligne' : 'Erreur') + (L.actif && n ? ' · ' + n + ' en attente' : '');
  btn.dataset.etat = etat; btn.dataset.attente = n;
  if (dlg.open) detail();
}
function detail() {
  const etat = btn.dataset.etat;
  if (!L.moi) {
    dlg.innerHTML = '<h2>Mode connecté expérimental</h2><p class="muted">Version 0.10.0 expérimentale, réservée aux testeurs. Le serveur valide chaque action et garde le royaume officiel. Un royaume neuf est créé ; vos royaumes hors ligne et en ligne ne sont pas touchés.</p>' +
      '<label for="lienCode">Code de testeur</label><input id="lienCode" type="password" autocomplete="off"><label for="lienNom">Nom du royaume</label><input id="lienNom" maxlength="20">' +
      '<p id="lienMsg" class="muted"></p><div class="row"><button class="btn ghost" data-l="fermer">Fermer</button><button class="btn primary" data-l="inscrire">Créer le royaume</button></div>';
    return;
  }
  dlg.innerHTML = '<h2>Mode connecté expérimental</h2><dl>' +
    '<dt>Mode</dt><dd>' + (L.actif ? 'connecté : le serveur fait foi' : 'local : rien n\'est envoyé') + '</dd>' +
    '<dt>Royaume</dt><dd>' + esc(L.moi.nom) + '</dd>' +
    '<dt>État</dt><dd id="lienEtat">' + etat + (etat === 'hors ligne' ? ' · nouvel essai ' + (L.prochain > Date.now() ? 'dans ' + Math.ceil((L.prochain - Date.now()) / 1000) + ' s' : 'imminent') : '') + '</dd>' +
    '<dt>Dernière synchronisation</dt><dd>' + il(L.dernier) + '</dd>' +
    '<dt>Commandes en attente</dt><dd id="lienAttente">' + L.file.length + '</dd>' +
    '<dt>Version officielle</dt><dd>' + (L.v || '—') + '</dd>' +
    '<dt>Conflits résolus</dt><dd>' + L.conflits + '</dd>' +
    '<dt>Trophées, bouclier</dt><dd>' + (L.extra.trophees || 0) + ', ' + (L.extra.bouclier > Date.now() ? 'actif' : 'aucun') + '</dd></dl>' +
    (L.erreurs.length ? '<ul id="lienErreurs">' + L.erreurs.map((e) => '<li>' + esc(e.texte) + ' <small>(' + il(e.quand) + ')</small></li>').join('') + '</ul>' : '<p class="muted">Aucune erreur.</p>') +
    '<div class="row"><button class="btn ghost" data-l="fermer">Fermer</button>' + (L.actif ? '<button class="btn ghost" data-l="local">Passer en mode local</button><button class="btn primary" data-l="sync">Synchroniser</button>' : '<button class="btn primary" data-l="connecter">Revenir au mode connecté</button>') + '</div>';
}
btn.addEventListener('click', () => { detail(); if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); } });
dlg.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-l]'); if (!el) return;
  const a = el.dataset.l;
  if (a === 'fermer') return dlg.close();
  if (a === 'sync') { L.prochain = 0; await pousser(true); return detail(); }
  if (a === 'local') { activer(false); return detail(); }
  if (a === 'connecter') { activer(true); return detail(); }
  if (a === 'inscrire') {
    const code = $('#lienCode').value, nom = $('#lienNom').value.trim(), msg = $('#lienMsg');
    if (nom.length < 3) { msg.textContent = 'Nom trop court (3 caractères au moins).'; return; }
    el.disabled = true; msg.textContent = 'Création du royaume…';
    const r = await api.appel('inscrire', { code, nom });
    if (r.status === 200 && r.id && r.jeton && etatValide(r.etat)) {
      L.moi = { id: r.id, jeton: r.jeton, nom: r.nom }; ecrire(K_ID, L.moi); // le code de testeur n'est pas gardé
      L.file = []; for (const k of RES) L.recolte[k] = 0; garder();
      try { localStorage.setItem(R.keys.SAVE_KEY + '-serveur', ''); localStorage.setItem(R.keys.BAK_KEY + '-serveur', ''); } catch (err) { /* ignore */ }
      L.officiel = r.etat; L.v = r.etat.v; activer(true); detail();
    } else { el.disabled = false; msg.textContent = r.status === 401 ? 'Code de testeur refusé.' : r.status === 503 ? 'Les inscriptions sont fermées.' : r.status === 0 ? 'Serveur injoignable : réessayez.' : 'Refus : ' + (r.error || 'statut ' + r.status); }
  }
});
function activer(oui) { // passe du royaume local au royaume du serveur, ou l'inverse ; les deux restent séparés
  if (oui && !L.moi) return;
  L.actif = !!oui; ecrire(K_ID + '-actif', L.actif);
  R.lier(L.actif ? lien : null);
  const veut = L.actif ? 'serveur' : 'local';
  if (R.slot() !== veut && R.switchSlot(veut)) R.afterSwitch();
  if (L.actif) { L.etat = 'synchronisation'; L.prochain = 0; L.officiel = null; pousser(true); } else L.etat = 'local'; // à chaque activation, l'état officiel est relu
  peindre();
}

// ------------------------------------------------------------------ démarrage
const badge = document.querySelector('#menu p.muted, #menu p'); if (badge) badge.textContent = 'Prototype 0.10.0 expérimental · mode connecté disponible · sauvegarde automatique dans ce navigateur';
window.addEventListener('online', () => { L.prochain = 0; pousser(); });
window.addEventListener('offline', () => { if (L.actif) { L.etat = 'hors ligne'; peindre(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { L.prochain = Math.min(L.prochain, Date.now()); pousser(); } });
window.addEventListener('pagehide', garder);
setInterval(() => { pousser(); if (dlg.open) detail(); }, 4000);
window.__lien = { L, api, pousser, activer, peindre, lien };
if (L.moi && lire(K_ID + '-actif') !== false) activer(true); else peindre();
})();
