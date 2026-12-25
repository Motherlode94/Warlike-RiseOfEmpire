// Audit de cohérence de l'intelligence économique : que font réellement ses villageois, et où perd-elle du temps ?
//   node tools/audit-ia.mjs [heures]     (3 par défaut)
// Relevé toutes les dix secondes de jeu, carte fixée. Sert à juger l'IA sur des faits avant et après un changement.
import { makeEngine } from '../server/roe-sim.js';
import { creerIA, PROFILS } from '../js/ia-eco.mjs';
const H = Number(process.argv[2] || 3), RES = ['food', 'wood', 'stone', 'gold'], NOM = { food: 'nourriture', wood: 'bois', stone: 'pierre', gold: 'or' };
export async function auditer(profil, heures = H, graine = 4242) {
  const R = await makeEngine(); let a = graine;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  R.setStore(null); R.boot();
  const ia = creerIA(R, profil), m = { releves: 0, villageois: 0, oisifs: 0, surPlein: 0, aContresens: 0, sousCible: 0, logementsPleins: 0, armeeSousCible: 0, minVillageois: 1e9, enferme: 0, toutPlein: 0, sondes: 0, changements: 0, mortsVillageois: 0, ages: {} };
  let avant = null, nvAvant = 0;
  for (let t = 0; t < heures * 3600; t += 2) {
    R.sim(2); ia.decider(2); const ag = R.age(); if (m.ages[ag] === undefined) m.ages[ag] = Math.round(t / 60);
    if (t % 10) continue;
    const S = R.S(), v = R.units().filter((u) => u.type === 'villageois'), taches = v.map((u) => (u.ord.k === 'farm' ? 'food' : u.ord.k === 'gather' && u.ord.p && R.NODE[u.ord.p.type] ? R.NODE[u.ord.p.type][0] : u.ord.k === 'build' ? 'chantier' : u.ord.k === 'idle' ? 'libre' : 'route'));
    const plein = (k) => S.res[k] >= R.stockMax(k), rare = RES.slice().sort((x, y) => S.res[x] / R.stockMax(x) - S.res[y] / R.stockMax(y))[0];
    m.releves++; m.villageois += v.length; m.minVillageois = Math.min(m.minVillageois, v.length);
    m.oisifs += taches.filter((x) => x === 'libre').length;
    if (RES.some((k) => S.res[k] < R.stockMax(k) * 0.8)) m.surPlein += taches.filter((x) => RES.includes(x) && plein(x)).length; else m.toutPlein++;                          // récoltent une ressource dont la réserve est pleine : travail perdu
    if (S.res[rare] < 150) m.aContresens += taches.filter((x) => RES.includes(x) && x !== rare && S.res[x] > 1500).length; // une ressource est à sec, et ils en récoltent une qui déborde
    if (v.length < ia.profil.villageois[ag - 1] * 0.6) m.sousCible++;
    if (R.popUsed() >= R.popCap() && R.popCap() < 80) m.logementsPleins++;
    if (v.length < nvAvant) m.mortsVillageois += nvAvant - v.length; nvAvant = v.length;
    if (t % 60 === 0 && v.length) { m.sondes++; const u = v[0]; if (!R.findPath(Math.round(u.x), Math.round(u.y), R.EC[0] - 2, R.EC[1] - 2, true)) m.enferme++; } // enfermé derrière ses propres bâtiments ?
    const cle = taches.slice().sort().join(); if (avant !== null && cle !== avant) m.changements++; avant = cle;
  }
  const S = R.S(), pc = (n) => Math.round(n / Math.max(1, m.villageois) * 100);
  return { profil: PROFILS[profil].nom, 'âges (min)': m.ages, 'villageois moyens': Math.round(m.villageois / m.releves), 'villageois au plus bas': m.minVillageois, 'villageois perdus': m.mortsVillageois, 'oisifs %': pc(m.oisifs), 'sur réserve pleine alors qu\'une autre manque %': pc(m.surPlein), 'temps toutes réserves pleines %': Math.round(m.toutPlein / m.releves * 100), 'à contresens %': pc(m.aContresens),
    'temps sous 60 % de la cible %': Math.round(m.sousCible / m.releves * 100), 'temps logements pleins %': Math.round(m.logementsPleins / m.releves * 100), 'temps enfermé %': Math.round(m.enferme / Math.max(1, m.sondes) * 100), 'refus': ia.compte.refus + '/' + ia.compte.decisions, 'raids': S.raid.rep + '/' + S.raid.n, 'stocks': RES.map((k) => NOM[k] + ' ' + Math.floor(S.res[k]) + '/' + R.stockMax(k)).join(', ') };
}
if (import.meta.url === 'file://' + process.argv[1]) for (const p of Object.keys(PROFILS)) console.log(JSON.stringify(await auditer(p)));
