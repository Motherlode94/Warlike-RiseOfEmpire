# Progression simulée (ROE.06, jouée par ROE.07.A)

Produit par `node tools/progression.mjs`. L'intelligence économique joue le royaume avec les règles du joueur (mêmes coûts, mêmes durées, mêmes raids), sur une carte fixée. Elle n'explore pas la carte du monde : ni expéditions, ni marchand, ni assauts. Ce sont des mesures, pas des réglages.

## Jeu continu, par profil

| Profil | Âge II | Âge III | Âge IV | À 30 min | À 1 h | À 8 h |
| --- | --- | --- | --- | --- | --- | --- |
| Bâtisseur | 8 min | 22 min | jamais | âge 3, 34 villageois, 16 soldats, 4580 en stock | âge 3, 34 villageois, 27 soldats, 11 k en stock | âge 3, 28 villageois, 27 soldats, 90 k en stock |
| Équilibré | 10 min | 18 min | 66 min | âge 3, 28 villageois, 21 soldats, 4479 en stock | âge 3, 28 villageois, 13 soldats, 9669 en stock | âge 4, 34 villageois, 10 soldats, 151 k en stock |
| Militaire | 12 min | 23 min | 54 min | âge 3, 22 villageois, 24 soldats, 3797 en stock | âge 4, 7 villageois, 22 soldats, 4027 en stock | âge 4, 15 villageois, 22 soldats, 119 k en stock |
| Prudent | 11 min | 25 min | 51 min | âge 3, 26 villageois, 22 soldats, 6149 en stock | âge 4, 32 villageois, 24 soldats, 14 k en stock | âge 4, 30 villageois, 20 soldats, 248 k en stock |

| Profil | Récolté en 8 h | Stock dormant à 8 h | Part du récolté restée en stock | Raids repoussés sur raids subis |
| --- | --- | --- | --- | --- |
| Bâtisseur | 108 k | 90 k (9554 / 8 / 110 / 81 k) | 84 % | 91 sur 101 |
| Équilibré | 164 k | 151 k (90 k / 33 / 528 / 61 k) | 92 % | 97 sur 99 |
| Militaire | 144 k | 119 k (44 k / 450 / 929 / 74 k) | 83 % | 102 sur 102 |
| Prudent | 166 k | 248 k (148 k / 2677 / 257 / 97 k) | 150 % | 109 sur 109 |

Stock dormant : nourriture / bois / pierre / or.

## Sessions quotidiennes, profil équilibré

| Rythme et réglage hors ligne | Horizon | Âge | Villageois | Soldats | Stock | Récolté en jouant | Reçu hors ligne | Part du hors ligne |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 min par jour · hors ligne 1 %, 8 h | 24 h | 3 | 28 | 21 | 4479 | 12 k | 0 | 0 % |
| 30 min par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 34 | 26 | 116 k | 73 k | 67 k | 48 % |
| 30 min par jour · hors ligne 1 %, 8 h | 30 jours | 4 | 34 | 26 | 743 k | 291 k | 328 k | 53 % |
| 30 min par jour · hors ligne 2 %, 8 h | 24 h | 3 | 28 | 21 | 4479 | 12 k | 0 | 0 % |
| 30 min par jour · hors ligne 2 %, 8 h | 7 jours | 4 | 34 | 26 | 183 k | 73 k | 134 k | 65 % |
| 30 min par jour · hors ligne 2 %, 8 h | 30 jours | 4 | 34 | 26 | 1069 k | 291 k | 657 k | 69 % |
| 2 h par jour · hors ligne 1 %, 8 h | 24 h | 4 | 34 | 5 | 20 k | 40 k | 0 | 0 % |
| 2 h par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 34 | 13 | 427 k | 296 k | 69 k | 19 % |

Le rythme de 2 h par jour n'est simulé que sur 7 jours : le calcul sur 30 jours est long.

## Constats

- **Le dernier âge est atteint entre 51 min et 66 min de jeu continu selon le profil** (3 profils sur 4 y arrivent en 8 h). Un joueur à 2 h par jour y est le premier jour.
- **Après le dernier âge, les stocks ne servent plus.** À 8 h de jeu continu, il reste en stock 90 k, 151 k, 119 k, 248 k selon le profil, dont 89 %, 40 %, 62 %, 39 % d'or.
- **L'or enfle sans limite.** Il vient surtout des raids repoussés, dont la prime grandit à chaque vague, et rien ne le consomme en fin de partie : 260 k d'or (30 min par jour · hors ligne 1 %, 8 h) ; 257 k d'or (30 min par jour · hors ligne 2 %, 8 h) ; 201 k d'or (2 h par jour · hors ligne 1 %, 8 h).
- **Les raids ne sont plus une menace une fois l'armée en place** : 91 sur 101, 97 sur 99, 102 sur 102, 109 sur 109 repoussés en 8 h selon le profil.
- **Une ressource finit par manquer pendant que les autres débordent.** À 8 h de jeu continu, la plus rare est : bois 8 (Bâtisseur), bois 33 (Équilibré), bois 450 (Militaire), pierre 257 (Prudent). Les sources proches s'épuisent : un arbre repousse toutes les quarante secondes au mieux, loin des bâtiments, et la pierre ne revient pas, alors que bâtiments et murs en demandent toujours. L'intelligence économique n'utilise pas encore le marchand, qui permettrait d'échanger le surplus.
- **Hors ligne, mesuré en partie réelle** : part du revenu venue de l'absence au dernier relevé : 53 % (30 min par jour · hors ligne 1 %, 8 h) ; 69 % (30 min par jour · hors ligne 2 %, 8 h) ; 19 % (2 h par jour · hors ligne 1 %, 8 h). C'est nettement plus que le modèle de revenu de `docs/equilibrage.md`, parce qu'un royaume réel récolte moins qu'à plein régime (sources qui s'éloignent, villageois perdus) alors que l'absence paie toujours au même taux.

## Ce que ces mesures ne disent pas

- L'intelligence économique est une première version : elle ne commerce pas, n'explore pas la carte du monde et répartit mal ses villageois quand une source s'épuise. Un bon joueur fait mieux.
- Une seule carte par mesure. Les ordres de grandeur sont fiables, pas les valeurs à l'unité.
