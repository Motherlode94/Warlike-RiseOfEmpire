// Événements de saison : dates, éditions et définitions. node tests/evenement.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../server/roe-sim.js';
const R = await makeEngine(), le = (t) => { const e = R.evenementLe(Date.parse(t)); return e ? e.id : null; };
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
ok(le('2026-12-19T23:59:59Z') === null && le('2026-12-20T00:00:00Z') === 'noel', 'Noël commence le 20 décembre');
ok(le('2026-12-31T23:59:59Z') === 'noel' && le('2027-01-06T23:59:59Z') === 'noel' && le('2027-01-07T00:00:00Z') === null, 'Noël passe le Nouvel An et finit le 6 janvier');
ok(le('2026-07-14T12:00:00Z') === null, 'aucun événement en été pour l\'instant');
const noel = R.EVENTS.find((e) => e.id === 'noel');
ok(R.evenementAn(noel, Date.parse('2026-12-25T00:00:00Z')) === 2026 && R.evenementAn(noel, Date.parse('2027-01-03T00:00:00Z')) === 2026 && R.evenementAn(noel, Date.parse('2027-12-21T00:00:00Z')) === 2027, 'une édition porte l\'année de son début');
const sprites = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8')).sprites, ids = new Set();
for (const e of R.EVENTS) { // toute définition, présente ou future, doit être complète
  ok(/^[a-z]+$/.test(e.id) && !ids.has(e.id), 'identifiant unique : ' + e.id); ids.add(e.id);
  ok(e.nom && e.court && e.texte && e.couleur && e.mots && e.mots.un && e.mots.des && e.mots.ouvrir && e.mots.ouvert, e.id + ' : textes');
  ok([e.du, e.au].every((d) => Array.isArray(d) && d[0] >= 1 && d[0] <= 12 && d[1] >= 1 && d[1] <= 31), e.id + ' : dates');
  ok(!e.decor.sol || (e.decor.sol.length === 4 && e.decor.chemin && e.decor.adverse && e.decor.lisiere), e.id + ' : sol');
  for (const s of Object.values(e.decor.arbres || {}).concat((e.decor.monument || []).map((m) => m[0]))) ok(!!sprites[s], e.id + ' : décoration présente dans les ressources du jeu : ' + s);
  ok(e.objectifs.length >= 1 && e.objectifs.every((o) => o.t && R.EV_STATS.includes(o.stat) && o.n > 0 && Object.keys(o.gain).every((k) => R.RES.includes(k) && o.gain[k] > 0)), e.id + ' : objectifs et récompenses');
}
for (let m = 1; m <= 12; m++) for (let j = 1; j <= 28; j++) { const t = Date.UTC(2027, m - 1, j), v = m * 100 + j; ok(R.EVENTS.filter((e) => { const a = e.du[0] * 100 + e.du[1], b = e.au[0] * 100 + e.au[1]; return a <= b ? v >= a && v <= b : v >= a || v <= b; }).length <= 1, 'un seul événement à la fois le ' + j + '/' + m); void t; }
// calendrier préparé : fiches complètes, tout événement livré y figure, aucune fiche « prévue » ne s'active seule
for (const f of R.CALENDRIER) ok(/^[a-z]+$/.test(f.id) && f.nom && f.theme && ['livré', 'prévu'].includes(f.etat) && (f.du === null) === (f.au === null), 'fiche du calendrier : ' + f.id);
for (const e of R.EVENTS) { const f = R.CALENDRIER.find((x) => x.id === e.id); ok(f && f.etat === 'livré' && String(f.du) === String(e.du) && String(f.au) === String(e.au), e.id + ' : fiche du calendrier accordée à l\'événement'); }
for (const f of R.CALENDRIER.filter((x) => x.etat === 'prévu')) ok(!R.EVENTS.some((e) => e.id === f.id), f.id + ' : prévu, donc inactif');
ok(['noel', 'nouvelan', 'printemps', 'ete', 'halloween', 'anniversaire'].every((id) => R.CALENDRIER.some((f) => f.id === id)), 'les six rendez-vous du calendrier commun sont préparés');
console.log('événements : ' + n + ' contrôles réussis');
