// ROE.06, étape 1 : mesurer l'économie telle qu'elle est, avant de la régler. node tools/equilibrage.mjs
// Fait tourner le moteur du jeu sans écran, mesure les rendements réels, puis écrit docs/equilibrage.md.
// Aucun réglage n'est modifié ici : ce fichier ne fait que mesurer et comparer.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { makeEngine } from '../server/roe-sim.js';

const racine = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NOM = { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' }, RES = ['food', 'wood', 'stone', 'gold'];
const R = await makeEngine();
const neuf = () => { R.setStore(null); R.boot(); const S = R.S(); S.raid.t = 1e9; S.trade.t = 1e9; return S; };
const pres = (types) => R.props().filter((p) => types.includes(p.type)).sort((a, b) => Math.hypot(a.x - R.PC[0], a.y - R.PC[1]) - Math.hypot(b.x - R.PC[0], b.y - R.PC[1]))[0];

// ---- 1. rendement réel d'un villageois (trajets compris), trois villageois pendant dix minutes de jeu
const SOURCES = { wood: ['sapin', 'chene'], stone: ['rocher'], gold: ['filon'], food: ['baies'] }, mesure = {}, pointe = R.ecoRates([]);
// Les cartes sont tirées au hasard : pour un rapport reproductible, le tirage est fixé et la mesure moyennée sur huit cartes.
const CARTES = 8, hasard = Math.random;
for (const k of RES) {
  let somme = 0;
  for (let c = 1; c <= CARTES; c++) {
    let a = c * 7919; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const S = neuf(), v = R.units().filter((u) => u.type === 'villageois'), cible = pres(SOURCES[k]);
    for (const u of v) R.orderGather(u, cible);
    const avant = S.res[k]; R.sim(600);
    somme += (R.S().res[k] - avant) / 600 / v.length; // par villageois et par seconde
  }
  mesure[k] = somme / CARTES;
}
Math.random = hasard;
// ---- 2. tables du jeu
const cout = (c) => (c ? RES.filter((k) => c[k]).map((k) => c[k] + ' ' + NOM[k]).join(', ') : '');
const secondes = (c, n) => Math.max(...RES.filter((k) => c && c[k]).map((k) => c[k] / (mesure[k] * n)), 0); // temps pour réunir un coût avec n villageois tous affectés à la ressource la plus longue
const tps = (s) => (s < 90 ? Math.round(s) + ' s' : s < 5400 ? (s / 60).toFixed(1) + ' min' : (s / 3600).toFixed(1) + ' h');
// ---- 3. progression hors ligne : taux et plafonds comparés
const PROFILS = [['Débutant', 5, 1], ['Intermédiaire', 12, 4], ['Vétéran', 30, 8]]; // villageois, fermes
const TAUX = [0.005, 0.01, 0.02, 0.05], PLAFONDS = [4, 8, 12, 24];
const moyenne = RES.reduce((q, k) => q + mesure[k], 0) / 4, pointeMoy = RES.reduce((q, k) => q + pointe[k], 0) / 4;
const actif = (v, f) => (v * moyenne + f * pointe.farm) * 3600;                       // ressources par heure jouée
const absent = (v, f, taux, h) => (v * pointeMoy + f * pointe.farm) * taux * 3600 * h; // ressources pour h heures d'absence
// ---- 4. revenu cumulé selon le temps de jeu quotidien (modèle de revenu : les dépenses et la croissance du royaume n'y sont pas simulées)
const HORIZONS = [['30 min', 0.5], ['1 h', 1], ['8 h', 8], ['24 h', 24], ['7 jours', 168], ['30 jours', 720]];
const JOUEURS = [['30 min par jour', 0.5], ['2 h par jour', 2]];
function cumul(v, f, parJour, heures, taux, plafond) { // une session par jour, en début de journée, puis absence jusqu'au lendemain
  let joue = 0, hors = 0;
  for (let t = 0; t < heures; t += 24) { const j = Math.min(parJour, heures - t); joue += j; const reste = Math.min(24, heures - t) - j; hors += Math.min(plafond, Math.max(0, reste)); }
  return { actif: actif(v, f) * joue, absent: absent(v, f, taux, 1) * hors };
}
const part = (pj) => { const c = cumul(12, 4, pj, 720, 0.01, 8); return Math.round(c.absent / (c.actif + c.absent) * 100); };
const k = (n) => (n >= 10000 ? Math.round(n / 1000) + ' k' : String(Math.round(n)));

let md = `# Équilibrage économique (ROE.06) : état des lieux mesuré

Produit par \`node tools/equilibrage.mjs\` à partir du moteur du jeu. Ce document mesure et compare ; il ne change aucun réglage.

## Rendement réel des villageois

Trois villageois, dix minutes de jeu, source la plus proche du donjon, trajets compris ; moyenne sur huit cartes fixées.

| Ressource | Par villageois et par minute | Cadence de pointe | Part du temps réellement passée à récolter |
| --- | --- | --- | --- |
${RES.map((r) => `| ${NOM[r]} | ${(mesure[r] * 60).toFixed(1)} | ${(pointe[r] * 60).toFixed(1)} | ${Math.round(mesure[r] / pointe[r] * 100)} % |`).join('\n')}
| ferme (par ferme) | ${(pointe.farm * 60).toFixed(1)} | ${(pointe.farm * 60).toFixed(1)} | sans trajet |

## Coûts rapportés au rendement

Temps pour réunir chaque coût avec les trois villageois de départ, puis avec douze.

| Élément | Coût | Durée propre | 3 villageois | 12 villageois |
| --- | --- | --- | --- | --- |
${Object.entries(R.B).filter(([, b]) => b.cost).map(([, b]) => `| ${b.name} | ${cout(b.cost)} | ${b.time} s | ${tps(secondes(b.cost, 3))} | ${tps(secondes(b.cost, 12))} |`).join('\n')}
${Object.entries(R.U).filter(([, u]) => u.cost).map(([, u]) => `| ${u.name} | ${cout(u.cost)} | ${u.time} s | ${tps(secondes(u.cost, 3))} | ${tps(secondes(u.cost, 12))} |`).join('\n')}
${Object.entries(R.TECH).map(([, t]) => `| Recherche : ${t.name} | ${cout(t.cost)} | ${t.time} s | ${tps(secondes(t.cost, 3))} | ${tps(secondes(t.cost, 12))} |`).join('\n')}
${[1, 2, 3].map((a) => `| Passage à l'âge ${a + 1} | ${cout(R.AGE_COST[a])} | ${R.AGE_TIME[a]} s | ${tps(secondes(R.AGE_COST[a], 3))} | ${tps(secondes(R.AGE_COST[a], 12))} |`).join('\n')}

## Progression hors ligne : taux et plafonds comparés

Réglage actuel, provisoire : 1 % de la cadence de pointe, 8 heures au plus. Le tableau donne le gain d'une absence complète, toutes ressources confondues, et entre parenthèses son équivalent en minutes de jeu actif.

${PROFILS.map(([nom, v, f]) => `**${nom}** (${v} villageois, ${f} ferme${f > 1 ? 's' : ''} ; une heure jouée rapporte environ ${k(actif(v, f))})

| Taux | ${PLAFONDS.map((h) => 'Plafond ' + h + ' h').join(' | ')} |
| --- | ${PLAFONDS.map(() => '---').join(' | ')} |
${TAUX.map((t) => `| ${t * 100} % | ${PLAFONDS.map((h) => k(absent(v, f, t, h)) + ' (' + Math.round(absent(v, f, t, h) / actif(v, f) * 60) + ' min)').join(' | ')} |`).join('\n')}`).join('\n\n')}

## Revenu cumulé selon le temps de jeu

Modèle de revenu seulement : une session par jour, puis absence. Les dépenses, la croissance du royaume, les raids et les combats n'y sont pas simulés ; la simulation complète de la progression demande l'intelligence économique (ROE.07.A), qui jouera les parties à la place d'un joueur.

${JOUEURS.map(([jn, pj]) => `**Joueur à ${jn}**, profil intermédiaire (12 villageois, 4 fermes)

| Horizon | Revenu actif | ${[[0.005, 8], [0.01, 8], [0.02, 8], [0.02, 12], [0.05, 8]].map(([t, h]) => 'Hors ligne ' + t * 100 + ' %, ' + h + ' h').join(' | ')} |
| --- | --- | --- | --- | --- | --- | --- |
${HORIZONS.map(([hn, h]) => { const a = cumul(12, 4, pj, h, 0.01, 8).actif; return `| ${hn} | ${k(a)} | ${[[0.005, 8], [0.01, 8], [0.02, 8], [0.02, 12], [0.05, 8]].map(([t, pl]) => { const c = cumul(12, 4, pj, h, t, pl); return k(c.absent) + ' (' + Math.round(c.absent / Math.max(1, c.actif + c.absent) * 100) + ' % du total)'; }).join(' | ')} |`; }).join('\n')}`).join('\n\n')}
`;
md += `
## Constats

- **L'économie est très rapide par rapport aux coûts.** Avec les trois villageois de départ, une maison se paie en ${tps(secondes(R.B.maison.cost, 3))} de récolte et les trois passages d'âge en ${tps([1, 2, 3].reduce((q, a) => q + secondes(R.AGE_COST[a], 3), 0))} au total. Un joueur peut atteindre le dernier âge en une seule session.
- **La nourriture est le goulot.** Un villageois aux baies rapporte ${(mesure.food * 60).toFixed(0)} par minute, contre ${(mesure.wood * 60).toFixed(0)} au bois ; une ferme vaut ${(pointe.farm / mesure.food).toFixed(1)} villageois aux baies. Or villageois, lanciers, recherches et âges coûtent surtout de la nourriture.
- **Pierre et or dépendent de la distance.** Leur rendement réel est à ${Math.round(mesure.stone / pointe.stone * 100)} % et ${Math.round(mesure.gold / pointe.gold * 100)} % de la cadence de pointe : les trajets pèsent plus que la récolte.
- **Hors ligne, le réglage provisoire (1 %, 8 h) vaut environ ${Math.round(absent(12, 4, 0.01, 8) / actif(12, 4) * 60)} minutes de jeu actif par absence complète.** Sur trente jours, il pèse ${part(0.5)} % du revenu d'un joueur à 30 minutes par jour et ${part(2)} % à 2 heures par jour.
- **L'écart entre débutant et vétéran vient du nombre de villageois**, pas d'un mécanisme réservé : le vétéran gagne environ ${(actif(30, 8) / actif(5, 1)).toFixed(1)} fois plus par heure jouée, et autant hors ligne.
- **Deux mécanismes demandés n'existent pas dans le jeu aujourd'hui** : la capacité de stockage (les stocks sont sans limite) et l'entretien des armées (une unité ne coûte plus rien une fois formée). Les ajouter est une décision de conception, pas un réglage.

## Options de réglage hors ligne à arbitrer

| Option | Taux | Plafond | Équivalent d'une absence complète | Part du revenu sur 30 jours, à 30 min par jour | À 2 h par jour |
| --- | --- | --- | --- | --- | --- |
${[['A, prudent (actuel)', 0.01, 8], ['B, confortable', 0.02, 8], ['C, généreux', 0.02, 12], ['D, très généreux', 0.05, 8]].map(([n, t, h]) => { const p = (pj) => { const c = cumul(12, 4, pj, 720, t, h); return Math.round(c.absent / (c.actif + c.absent) * 100); }; return `| ${n} | ${t * 100} % | ${h} h | ${Math.round(absent(12, 4, t, h) / actif(12, 4) * 60)} min de jeu | ${p(0.5)} % | ${p(2)} % |`; }).join('\n')}

**À lire avec les parties simulées** (docs/progression.md) : ce tableau suppose un royaume qui récolte à plein régime. En partie réelle, un joueur à 30 minutes par jour tire déjà environ la moitié de son revenu de l'absence avec l'option A, et les deux tiers avec l'option B. L'option A est donc déjà généreuse ; monter le taux ne se justifie pas tant que le jeu n'a pas de dépenses de fin de partie.

Aucune option ne pénalise l'absence : au-delà du plafond, le joueur ne perd rien, il cesse seulement de gagner. Le plafond le plus long favorise le joueur qui revient rarement ; le taux le plus haut favorise celui qui ne joue pas.
`;
writeFileSync(path.join(racine, 'docs', 'equilibrage.md'), md);
console.log('docs/equilibrage.md écrit · rendement mesuré par villageois et par minute : ' + RES.map((r) => NOM[r] + ' ' + (mesure[r] * 60).toFixed(1)).join(', '));
