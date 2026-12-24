/* Warlike – Rise of Empire · événements de saison (ROE.EVENT)
 * Chargé seulement pendant un événement. Météo de l'événement, bouton et panneau de ses objectifs.
 * Tout vient de la définition de l'événement (EVENTS dans js/game.js) : ce fichier ne connaît aucun événement en particulier.
 * Le décor ne touche à rien dans le jeu ; les récompenses passent par window.__roe.evenement. */
(() => {
'use strict';
const R = window.__roe, EV = R && R.evenement && R.evenement.actif; if (!EV) return;
const $ = (q) => document.querySelector(q), NOM = { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' }, M = EV.mots;
const style = document.createElement('style');
style.textContent = '#meteo{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}#evBtn{background:' + EV.couleur + ';color:#fff6e6;border-color:rgba(255,255,255,.25)}#evBtn b{color:#f2cf4a;margin-left:6px}' +
  '#evDlg{max-width:440px;width:calc(100% - 32px)}#evDlg ol{list-style:none;margin:0 0 14px;padding:0;display:grid;gap:10px}#evDlg li{border:1px solid #31443f;border-radius:12px;padding:10px 12px;background:#16221f}#evDlg li.pris{opacity:.6}' +
  '#evDlg progress{width:100%;height:8px;margin:6px 0 8px;accent-color:#e8b93a}#evDlg .gain{color:#f2cf4a;font-weight:600}#evDlg li .btn{min-height:44px;width:100%}';
document.head.appendChild(style);

// ---------------------------------------------------------------- météo (particules ; une entrée par type de météo)
const METEO = { neige: { couleur: 'rgba(255,255,255,.85)', rayon: [1, 3.2], chute: [18, 52], derive: 12 }, petales: { couleur: 'rgba(255,190,210,.85)', rayon: [1.5, 3.5], chute: [14, 34], derive: 26 }, feuilles: { couleur: 'rgba(214,132,52,.85)', rayon: [2, 4], chute: [20, 46], derive: 30 } };
const m = METEO[EV.decor.meteo];
if (m) {
  const cv = document.createElement('canvas'); cv.id = 'meteo'; cv.setAttribute('aria-hidden', 'true'); document.body.insertBefore(cv, document.body.firstChild.nextSibling);
  const g = cv.getContext('2d'), calme = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let grains = [], w = 0, h = 0, dernier = 0;
  const entre = (a) => a[0] + Math.random() * (a[1] - a[0]);
  const taille = () => {
    const d = Math.min(2, window.devicePixelRatio || 1); w = innerWidth; h = innerHeight; cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
    grains = Array.from({ length: Math.round(Math.min(110, w * h / 9000)) }, () => ({ x: Math.random() * w, y: Math.random() * h, r: entre(m.rayon), v: entre(m.chute), p: Math.random() * 6.3 })); // moins de particules sur un petit écran
  };
  const trace = (t) => {
    const dt = Math.min(0.05, (t - dernier) / 1000 || 0); dernier = t;
    g.clearRect(0, 0, w, h); g.fillStyle = m.couleur; g.beginPath();
    for (const f of grains) {
      if (!calme) { f.y += f.v * dt; f.p += dt; f.x += Math.sin(f.p) * m.derive * dt; if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; } }
      g.moveTo(f.x + f.r, f.y); g.arc(f.x, f.y, f.r, 0, 6.3);
    }
    g.fill();
    if (!calme && !document.hidden) requestAnimationFrame(trace);
  };
  taille(); addEventListener('resize', taille); requestAnimationFrame(trace);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !calme) { dernier = performance.now(); requestAnimationFrame(trace); } });
}

// ---------------------------------------------------------------- objectifs et récompenses
const btn = document.createElement('button'); btn.id = 'evBtn'; btn.className = 'chip act'; $('#acts').appendChild(btn);
const dlg = document.createElement('dialog'); dlg.id = 'evDlg'; document.body.appendChild(dlg);
const gain = (c) => Object.keys(c.gain).map((k) => '+' + c.gain[k] + ' ' + NOM[k]).join(', ');
let vu = '';
function peindre() {
  if (R.siege()) { btn.hidden = true; return; } btn.hidden = false;
  const a = R.evenement.avance(), prets = a.filter((x) => !x.pris && !x.attente && x.n >= x.c.n).length, restants = a.filter((x) => !x.pris).length, cle = prets + '/' + restants + '/' + a.map((x) => x.n + (x.attente ? 'a' : '')).join();
  if (cle === vu) return; vu = cle;
  btn.innerHTML = EV.court + (prets ? '<b>' + prets + ' ' + (prets > 1 ? M.des : M.un) + ' à ouvrir</b>' : restants ? '' : '<b>tout est ouvert</b>'); btn.dataset.prets = prets;
  if (dlg.open) detail();
}
function detail() {
  dlg.innerHTML = '<h2>' + EV.nom + '</h2><p class="muted">' + EV.texte + '</p><ol>' +
    R.evenement.avance().map((x) => '<li class="' + (x.pris ? 'pris' : '') + '"><div>' + x.c.t + '</div><progress max="' + x.c.n + '" value="' + x.n + '"></progress><div class="gain">' + gain(x.c) + '</div>' +
      (x.pris ? '<div class="muted">' + M.ouvert + '</div>' : x.attente ? '<div class="muted">En attente du serveur</div>' : x.n >= x.c.n ? '<button class="btn primary" data-n="' + x.i + '">' + M.ouvrir + '</button>' : '<div class="muted">' + x.n + ' sur ' + x.c.n + '</div>') + '</li>').join('') +
    '</ol><div class="row"><button class="btn ghost" data-n="fermer">Fermer</button></div>';
}
btn.addEventListener('click', () => { detail(); if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); } });
dlg.addEventListener('click', (e) => { const el = e.target.closest('[data-n]'); if (!el) return; if (el.dataset.n === 'fermer') return dlg.close(); R.evenement.prendre(Number(el.dataset.n)); vu = ''; peindre(); detail(); });
setInterval(peindre, 1500); peindre();
window.__evenement = { peindre };
})();
