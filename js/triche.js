/* Warlike – Rise of Empire · menu de test (?triche)
 * Chargé seulement avec ?triche dans l'adresse. Sert à essayer le jeu à fond : ressources, unités, chantiers, âges, raids, vitesse, absence.
 * Royaume hors ligne uniquement : dans le royaume en ligne et en mode connecté, les outils sont refusés (window.__roe.triche.ok).
 * Aucune logique de jeu ici : tout passe par window.__roe.triche. */
(() => {
'use strict';
const R = window.__roe, T = R && R.triche; if (!T) return;
const $ = (q) => document.querySelector(q);
const style = document.createElement('style');
style.textContent = '#triBtn{background:#5b2a6e;color:#fff6e6;border-color:rgba(255,255,255,.25)}#triDlg{max-width:460px;width:calc(100% - 32px);max-height:calc(100% - 32px);overflow:auto}' +
  '#triDlg h3{margin:14px 0 6px;font-size:.85rem;text-transform:uppercase;letter-spacing:.06em;color:#9fb3ad}#triDlg .grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:8px}' +
  '#triDlg .grille .btn{min-height:44px;width:100%;margin:0}#triDlg .btn[aria-pressed="true"]{background:#e8b93a;color:#1b1407;border-color:#e8b93a}#triDlg .etat{margin:0 0 4px}#triDlg .refus{color:#ffb4a2}';
document.head.appendChild(style);
const btn = document.createElement('button'); btn.id = 'triBtn'; btn.className = 'chip act'; btn.textContent = 'Test'; $('#acts').appendChild(btn);
const dlg = document.createElement('dialog'); dlg.id = 'triDlg'; document.body.appendChild(dlg);
const GROUPES = [
  ['Ressources', [['ressources', '+1 000 de chaque'], ['remplir', 'Remplir les réserves'], ['vider', 'Tout vider']]],
  ['Unités', [['villageois', '+5 villageois'], ['lancier', '+5 lanciers'], ['archer', '+5 archers'], ['catapulte', '+2 catapultes'], ['soigner', 'Tout soigner'], ['heros', 'Chevalier : niveau +1']]],
  ['Royaume', [['finir', 'Finir chantiers et formations'], ['recherches', 'Toutes les recherches'], ['age', 'Âge suivant'], ['carte', 'Révéler la carte']]],
  ['Ennemis', [['raid', 'Déclencher un raid'], ['paix', 'Chasser les assaillants']]],
  ['Absence', [['absence:1', 'Absence de 1 h'], ['absence:8', 'Absence de 8 h'], ['absence:24', 'Absence de 24 h']]],
];
let dernier = '';
function peindre() {
  const ok = T.ok(), v = T.vitesse();
  dlg.innerHTML = '<h2>Menu de test</h2><p class="muted etat">' + (ok ? 'Royaume hors ligne. Ces outils ne touchent ni le royaume en ligne ni le mode connecté.' : '<span class="refus">Indisponible ici : passez au royaume hors ligne, hors assaut.</span>') +
    (T.marque() ? ' Ce royaume est marqué « testé avec triche ».' : '') + '</p>' + (dernier ? '<p class="muted etat" role="status">' + dernier + '</p>' : '') +
    GROUPES.map((g) => '<h3>' + g[0] + '</h3><div class="grille">' + g[1].map((o) => '<button class="btn ghost" data-t="' + o[0] + '"' + (ok ? '' : ' disabled') + '>' + o[1] + '</button>').join('') + '</div>').join('') +
    '<h3>Vitesse du jeu</h3><div class="grille">' + [1, 2, 5, 10].map((n) => '<button class="btn ghost" data-v="' + n + '" aria-pressed="' + (v === n) + '"' + (ok ? '' : ' disabled') + '>×' + n + '</button>').join('') + '</div>' +
    '<div class="row" style="margin-top:16px"><button class="btn primary" data-t="fermer">Fermer</button></div>';
}
btn.addEventListener('click', () => { dernier = ''; peindre(); if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); } });
dlg.addEventListener('click', (e) => {
  const el = e.target.closest('[data-t],[data-v]'); if (!el) return;
  if (el.dataset.v) { T.vitesse(Number(el.dataset.v)); dernier = 'Vitesse ×' + T.vitesse(); return peindre(); }
  if (el.dataset.t === 'fermer') return dlg.close();
  const [quoi, n] = el.dataset.t.split(':'), refus = T.faire(quoi, n ? Number(n) : undefined);
  dernier = refus || 'Fait : ' + el.textContent; peindre();
});
setInterval(() => { btn.hidden = R.siege(); }, 1000); // pas d'outils pendant un assaut ; hors du royaume hors ligne, la vitesse revient d'elle-même à la normale (js/game.js)
window.__triche = { peindre, dlg, btn };
})();
