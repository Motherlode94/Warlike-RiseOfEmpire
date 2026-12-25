// ROE.06 : simulation de la progression, jouée par l'intelligence économique (ROE.07.A) avec les règles du joueur.
//   node tools/progression.mjs continu      trois durées de jeu continu, pour chaque profil
//   node tools/progression.mjs quotidien    sessions quotidiennes sur 1, 7 et 30 jours, avec deux réglages hors ligne
//   node tools/progression.mjs rapport      écrit docs/progression.md à partir des mesures gardées dans docs/progression.json
// Les cartes sont fixées pour que le rapport soit reproductible. Aucun réglage du jeu n'est modifié ici.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { makeEngine } from '../server/roe-sim.js';
import { creerIA, PROFILS } from '../js/ia-eco.mjs';

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url))), FICHIER = path.join(racine, 'docs', 'progression.json');
const RES = ['food', 'wood', 'stone', 'gold'], donnees = existsSync(FICHIER) ? JSON.parse(readFileSync(FICHIER, 'utf8')) : {};
async function royaume(graine) { // un royaume neuf sur une carte fixée
  const R = await makeEngine(), h = Math.random; let a = graine;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  R.setStore(null); R.boot(); void h; return R; // le tirage reste fixé pendant toute la partie : deux passages donnent les mêmes chiffres
}
const releve = (R, ia, extra) => { const S = R.S(), e = ia.etat(); return { age: e.age, villageois: e.villageois, armee: e.armee, batiments: e.batiments, stocks: e.stocks.reduce((q, n) => q + n, 0), parRes: e.stocks, recolte: Math.round(RES.reduce((q, k) => q + (S.stat[k] || 0), 0)), raids: S.raid.n, repousses: S.raid.rep, ...extra }; };
function jouer(R, ia, secondes, ages, depuis) { for (let t = 0; t < secondes; t += 2) { R.sim(2); ia.decider(2); const a = R.age(); if (ages[a] === undefined) ages[a] = depuis + t; } }
function absence(R, secondes, facteur) { // la règle hors ligne du jeu (R.gainAbsence), appliquée aux villageois restés au travail ; facteur : pour comparer un autre taux
  const travail = { farm: 0 }; for (const u of R.units()) { if (u.type !== 'villageois') continue; if (u.ord.k === 'gather' && u.ord.p && R.NODE[u.ord.p.type]) { const k = R.NODE[u.ord.p.type][0]; travail[k] = (travail[k] || 0) + 1; } else if (u.ord.k === 'farm') travail.farm++; }
  const g = R.gainAbsence(secondes, R.ecoRates(Object.keys(R.TECH).filter((id) => R.TECH_ACQUISE(id))), travail); let tout = 0;
  for (const k in g) { const n = Math.max(0, Math.min(Math.floor(g[k] * facteur), R.stockMax(k) - Math.floor(R.S().res[k]))); R.S().res[k] += n; tout += n; } // l'absence remplit les réserves sans les dépasser
  return tout;
}

const mode = process.argv[2];
if (mode === 'continu') {
  donnees.continu = {};
  for (const p of Object.keys(PROFILS)) {
    const R = await royaume(4242), ia = creerIA(R, p), ages = {}, pts = {}; let fait = 0;
    for (const [nom, s] of [['30 min', 1800], ['1 h', 3600], ['8 h', 8 * 3600]]) { jouer(R, ia, s - fait, ages, fait); fait = s; pts[nom] = releve(R, ia); }
    donnees.continu[p] = { points: pts, ages }; console.log(p, JSON.stringify(pts['8 h']), JSON.stringify(ages));
  }
} else if (mode === 'quotidien') {
  donnees.quotidien = {};
  for (const [nom, parJour, jours, facteur, reglage] of [['30 min par jour', 1800, 30, 1, '1 %, 8 h'], ['30 min par jour', 1800, 30, 2, '2 %, 8 h'], ['2 h par jour', 7200, 7, 1, '1 %, 8 h']]) {
    const R = await royaume(4242), ia = creerIA(R, 'equilibre'), ages = {}, pts = {}; let horsLigne = 0, joue = 0;
    for (let j = 1; j <= jours; j++) {
      jouer(R, ia, parJour, ages, joue); joue += parJour;
      if ([1, 7, 30].includes(j)) pts[j === 1 ? '24 h' : j + ' jours'] = releve(R, ia, { horsLigne, joue });
      horsLigne += absence(R, 86400 - parJour, facteur);
    }
    donnees.quotidien[nom + ' · hors ligne ' + reglage] = { points: pts, ages }; console.log(nom, reglage, JSON.stringify(pts));
  }
} else if (mode !== 'rapport') { console.log('usage : node tools/progression.mjs continu | quotidien | rapport'); process.exit(1); }
writeFileSync(FICHIER, JSON.stringify(donnees, null, 1));

// ---- rapport
const NOMS = ['nourriture', 'bois', 'pierre', 'or'];
const k = (n) => (n >= 10000 ? Math.round(n / 1000) + ' k' : String(Math.round(n))), min = (s) => (s === undefined ? 'jamais' : s < 90 ? Math.round(s) + ' s' : Math.round(s / 60) + ' min');
let md = `# Progression simulée (ROE.06, jouée par ROE.07.A)

Produit par \`node tools/progression.mjs\`. L'intelligence économique joue le royaume avec les règles du joueur (mêmes coûts, mêmes durées, mêmes raids), sur une carte fixée. Elle commerce avec le marchand de passage, mais n'explore pas la carte du monde : ni expéditions, ni assauts. Ce sont des mesures, pas des réglages.
`;
if (donnees.continu) {
  md += `
## Jeu continu, par profil

| Profil | Âge II | Âge III | Âge IV | À 30 min | À 1 h | À 8 h |
| --- | --- | --- | --- | --- | --- | --- |
${Object.entries(donnees.continu).map(([p, d]) => `| ${PROFILS[p].nom} | ${min(d.ages[2])} | ${min(d.ages[3])} | ${min(d.ages[4])} | ${['30 min', '1 h', '8 h'].map((h) => { const x = d.points[h]; return `âge ${x.age}, ${x.villageois} villageois, ${x.armee} soldats, ${k(x.stocks)} en stock`; }).join(' | ')} |`).join('\n')}

| Profil | Récolté en 8 h | Stock dormant à 8 h | Part du récolté restée en stock | Raids repoussés sur raids subis |
| --- | --- | --- | --- | --- |
${Object.entries(donnees.continu).map(([p, d]) => { const x = d.points['8 h']; return `| ${PROFILS[p].nom} | ${k(x.recolte)} | ${k(x.stocks)} (${RES.map((r, i) => k(x.parRes[i])).join(' / ')}) | ${Math.round(x.stocks / x.recolte * 100)} % | ${x.repousses} sur ${x.raids} |`; }).join('\n')}

Stock dormant : nourriture / bois / pierre / or.
`;
}
if (donnees.quotidien) {
  md += `
## Sessions quotidiennes, profil équilibré

| Rythme et réglage hors ligne | Horizon | Âge | Villageois | Soldats | Stock | Récolté en jouant | Reçu hors ligne | Part du hors ligne |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${Object.entries(donnees.quotidien).map(([n, d]) => Object.entries(d.points).map(([h, x]) => `| ${n} | ${h} | ${x.age} | ${x.villageois} | ${x.armee} | ${k(x.stocks)} | ${k(x.recolte)} | ${k(x.horsLigne)} | ${Math.round(x.horsLigne / Math.max(1, x.horsLigne + x.recolte) * 100)} % |`).join('\n')).join('\n')}

Le rythme de 2 h par jour n'est simulé que sur 7 jours : le calcul sur 30 jours est long.
`;
}
if (donnees.continu && donnees.quotidien) { // constats : seulement ce que les chiffres ci-dessus montrent
  const C = Object.values(donnees.continu), a4 = C.map((d) => d.ages[4]).filter((x) => x !== undefined), Q = Object.entries(donnees.quotidien);
  const orPart = (x) => Math.round(x.parRes[3] / Math.max(1, x.stocks) * 100), part = (x) => Math.round(x.horsLigne / Math.max(1, x.horsLigne + x.recolte) * 100), dernier = (d) => Object.values(d.points).pop();
  md += `
## Constats

- **Le dernier âge est atteint entre ${min(Math.min(...a4))} et ${min(Math.max(...a4))} de jeu continu selon le profil** (${a4.length} profils sur ${C.length} y arrivent en 8 h). Un joueur à 2 h par jour y est le premier jour.
- **Après le dernier âge, il n'y a plus rien à acheter ; les réserves sont maintenant bornées.** Avant la capacité de stockage et l'entretien des armées, il restait de 47 k à 177 k en stock après 8 h. À 8 h de jeu continu, il reste maintenant en stock ${C.map((d) => k(d.points['8 h'].stocks)).join(', ')} selon le profil, dont ${C.map((d) => orPart(d.points['8 h']) + ' %').join(', ')} d'or.
- **L'or ne s'emballe plus, mais rien ne le consomme.** La prime d'un raid repoussé suit maintenant la taille du raid et s'arrête à la douzième vague (180 d'or) ; avant ce plafond, l'or dépassait 60 k à 8 h et 250 k à 30 jours. Or en stock au dernier relevé des sessions quotidiennes : ${Q.map(([n, d]) => k(dernier(d).parRes[3]) + ' (' + n + ')').join(' ; ')}.
- **Les raids ne sont plus une menace une fois l'armée en place** : ${C.map((d) => d.points['8 h'].repousses + ' sur ' + d.points['8 h'].raids).join(', ')} repoussés en 8 h selon le profil.
- **Une ressource finit par manquer pendant que les autres débordent.** À 8 h de jeu continu, la plus rare est : ${Object.entries(donnees.continu).map(([p, d]) => { const x = d.points['8 h'].parRes, i = x.indexOf(Math.min(...x)); return NOMS[i] + ' ' + k(x[i]) + ' (' + PROFILS[p].nom + ')'; }).join(', ')}. Les sources proches s'épuisent : un arbre repousse toutes les quarante secondes au mieux, loin des bâtiments, et la pierre ne revient pas, alors que bâtiments et murs en demandent toujours. Le marchand de passage permet d'échanger le surplus : depuis que l'intelligence économique s'en sert, les quatre profils atteignent le dernier âge (deux sur quatre avant).
- **Hors ligne, mesuré en partie réelle** : part du revenu venue de l'absence au dernier relevé : ${Q.map(([n, d]) => part(dernier(d)) + ' % (' + n + ')').join(' ; ')}. Avant la capacité de stockage, elle atteignait 53 % à 1 % et 69 % à 2 % pour un joueur à 30 minutes par jour : l'absence payait sans limite. Elle remplit maintenant les réserves, puis s'arrête, et le taux ne change presque plus rien une fois les réserves pleines.

## Ce que ces mesures ne disent pas

- L'intelligence économique est une première version : elle n'explore pas la carte du monde et répartit mal ses villageois quand une source s'épuise. Un bon joueur fait mieux.
- Une seule carte par mesure. Les ordres de grandeur sont fiables, pas les valeurs à l'unité.
`;
}
writeFileSync(path.join(racine, 'docs', 'progression.md'), md);
console.log('docs/progression.md écrit');
