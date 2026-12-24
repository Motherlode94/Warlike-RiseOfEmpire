/* Warlike – Rise of Empire · Noël au royaume (extension de saison, du 20 décembre au 6 janvier)
 * Chargé seulement pendant l'événement. Neige qui tombe, bouton « Noël » et panneau des trois cadeaux.
 * Le décor ne touche à rien dans le jeu ; les cadeaux passent par window.__roe.noel. */
(() => {
'use strict';
const R = window.__roe; if (!R || !R.noel || !R.noel.actif) return;
const $ = (q) => document.querySelector(q), NOM = { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' };
const style = document.createElement('style');
style.textContent = '#neige{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}#noelBtn{background:#7a1f1f;color:#fff6e6;border-color:#a33}#noelBtn b{color:#f2cf4a;margin-left:6px}' +
  '#noelDlg{max-width:440px;width:calc(100% - 32px)}#noelDlg ol{list-style:none;margin:0 0 14px;padding:0;display:grid;gap:10px}#noelDlg li{border:1px solid #31443f;border-radius:12px;padding:10px 12px;background:#16221f}#noelDlg li.pris{opacity:.6}' +
  '#noelDlg progress{width:100%;height:8px;margin:6px 0 8px;accent-color:#e8b93a}#noelDlg .gain{color:#f2cf4a;font-weight:600}#noelDlg li .btn{min-height:44px;width:100%}';
document.head.appendChild(style);

// ---------------------------------------------------------------- neige
const cv = document.createElement('canvas'); cv.id = 'neige'; cv.setAttribute('aria-hidden', 'true'); document.body.insertBefore(cv, document.body.firstChild.nextSibling);
const g = cv.getContext('2d'), calme = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
let flocons = [], w = 0, h = 0, dernier = 0;
function taille() {
  const d = Math.min(2, window.devicePixelRatio || 1); w = innerWidth; h = innerHeight; cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
  const n = Math.round(Math.min(110, w * h / 9000)); // moins de flocons sur un petit écran
  flocons = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.2, v: 18 + Math.random() * 34, p: Math.random() * 6.3 }));
}
function trace(t) {
  const dt = Math.min(0.05, (t - dernier) / 1000 || 0); dernier = t;
  g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath();
  for (const f of flocons) {
    if (!calme) { f.y += f.v * dt; f.p += dt; f.x += Math.sin(f.p) * 12 * dt; if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; } }
    g.moveTo(f.x + f.r, f.y); g.arc(f.x, f.y, f.r, 0, 6.3);
  }
  g.fill();
  if (!calme && !document.hidden) requestAnimationFrame(trace);
}
taille(); addEventListener('resize', taille); requestAnimationFrame(trace);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !calme) { dernier = performance.now(); requestAnimationFrame(trace); } });

// ---------------------------------------------------------------- cadeaux
const btn = document.createElement('button'); btn.id = 'noelBtn'; btn.className = 'chip act'; $('#acts').appendChild(btn);
const dlg = document.createElement('dialog'); dlg.id = 'noelDlg'; document.body.appendChild(dlg);
const avance = () => { const e = R.noel.etat(), st = R.S().stat; return R.noel.cadeaux.map((c, i) => ({ c, i, pris: e.pris.includes(i), n: Math.max(0, Math.min(c.n, Math.floor(st[c.stat] - (e.base[c.stat] || 0)))) })); };
const gain = (c) => Object.keys(c.gain).map((k) => '+' + c.gain[k] + ' ' + NOM[k]).join(', ');
let vu = '';
function peindre() {
  if (R.siege()) { btn.hidden = true; return; } btn.hidden = false;
  const a = avance(), prets = a.filter((x) => !x.pris && x.n >= x.c.n).length, restants = a.filter((x) => !x.pris).length, cle = prets + '/' + restants + '/' + a.map((x) => x.n).join();
  if (cle === vu) return; vu = cle;
  btn.innerHTML = 'Noël' + (prets ? '<b>' + prets + ' cadeau' + (prets > 1 ? 'x' : '') + ' à ouvrir</b>' : restants ? '' : '<b>tout est ouvert</b>'); btn.dataset.prets = prets;
  if (dlg.open) detail();
}
function detail() {
  dlg.innerHTML = '<h2>Noël au royaume</h2><p class="muted">Jusqu\'au 6 janvier, le royaume est sous la neige. Trois cadeaux attendent sous le sapin : ils se gagnent en jouant, à votre rythme, une fois cet hiver.</p><ol>' +
    avance().map((x) => '<li class="' + (x.pris ? 'pris' : '') + '"><div>' + x.c.t + '</div><progress max="' + x.c.n + '" value="' + x.n + '"></progress><div class="gain">' + gain(x.c) + '</div>' +
      (x.pris ? '<div class="muted">Cadeau ouvert</div>' : x.n >= x.c.n ? '<button class="btn primary" data-n="' + x.i + '">Ouvrir le cadeau</button>' : '<div class="muted">' + x.n + ' sur ' + x.c.n + '</div>') + '</li>').join('') +
    '</ol><div class="row"><button class="btn ghost" data-n="fermer">Fermer</button></div>';
}
btn.addEventListener('click', () => { detail(); if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); } });
dlg.addEventListener('click', (e) => { const el = e.target.closest('[data-n]'); if (!el) return; if (el.dataset.n === 'fermer') return dlg.close(); R.noel.prendre(Number(el.dataset.n)); vu = ''; peindre(); detail(); });
setInterval(peindre, 1500); peindre();
window.__noel = { peindre, avance };
})();
