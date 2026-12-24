// Corpus d'assauts de référence, partagé par tests/replay.test.mjs et par le Worker (diagnostic de déterminisme).
// Les résultats attendus sont dans tests/golden-sieges.json.
export function corpusCases(R) {
  const all = Array.from({ length: 80 }, (_, i) => i + 1), cases = [];
  for (let lvl = 1; lvl <= 4; lvl++) for (let k = 0; k < 6; k++) {
    const n = 6 + lvl * 5 + k, army = { lancier: n, archer: lvl > 1 ? 3 + k : 0, catapulte: lvl > 2 ? k % 4 : 0 };
    const log = k === 0 ? [] : k === 1 ? [{ t: 0, k: 'end' }] : [{ t: k * 7, k: 'a', u: all, b: 2 }];
    if (k >= 3) log.push({ t: 200 + k * 30, k: 'm', u: all.slice(0, 5 + k), x: 12 + k, y: 16 }, { t: 400, k: 's', u: [3, 4] }, { t: 520, k: 'a', u: all, b: 2 + (k % 3) });
    if (k === 5) log.push({ t: 900, k: 'a', u: all, f: 3 }, { t: 1500, k: 'end' });
    cases.push({ snap: R.botSnap(lvl), loot: { food: 900, wood: 600, stone: 300, gold: 150 }, army, hero: k % 2 === 1 && lvl > 1, tech: k % 3 === 0 ? ['lames', 'cuir'] : [], age: Math.max(2, lvl), heroLvl: 1 + k, seed: 1000 + lvl * 97 + k * 13, log });
  }
  return cases;
}
