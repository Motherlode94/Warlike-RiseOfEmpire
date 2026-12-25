# Progression simulée (ROE.06, jouée par ROE.07.A)

Produit par `node tools/progression.mjs`. L'intelligence économique joue le royaume avec les règles du joueur (mêmes coûts, mêmes durées, mêmes raids), sur une carte fixée. Elle n'explore pas la carte du monde : ni expéditions, ni marchand, ni assauts. Ce sont des mesures, pas des réglages.

## Jeu continu, par profil

| Profil | Âge II | Âge III | Âge IV | À 30 min | À 1 h | À 8 h |
| --- | --- | --- | --- | --- | --- | --- |
| Bâtisseur | 8 min | 22 min | jamais | âge 3, 34 villageois, 16 soldats, 4580 en stock | âge 3, 34 villageois, 27 soldats, 11 k en stock | âge 3, 14 villageois, 28 soldats, 47 k en stock |
| Équilibré | 10 min | 18 min | 66 min | âge 3, 28 villageois, 21 soldats, 4479 en stock | âge 3, 28 villageois, 13 soldats, 9654 en stock | âge 4, 34 villageois, 16 soldats, 98 k en stock |
| Militaire | 12 min | 23 min | 54 min | âge 3, 22 villageois, 24 soldats, 3797 en stock | âge 4, 7 villageois, 22 soldats, 4012 en stock | âge 4, 15 villageois, 22 soldats, 58 k en stock |
| Prudent | 11 min | 25 min | 51 min | âge 3, 26 villageois, 22 soldats, 6149 en stock | âge 4, 32 villageois, 24 soldats, 14 k en stock | âge 4, 30 villageois, 20 soldats, 177 k en stock |

| Profil | Récolté en 8 h | Stock dormant à 8 h | Part du récolté restée en stock | Raids repoussés sur raids subis |
| --- | --- | --- | --- | --- |
| Bâtisseur | 115 k | 47 k (26 k / 1745 / 138 / 20 k) | 41 % | 94 sur 102 |
| Équilibré | 164 k | 98 k (92 k / 33 / 528 / 5306) | 60 % | 98 sur 100 |
| Militaire | 144 k | 58 k (44 k / 450 / 929 / 12 k) | 40 % | 102 sur 102 |
| Prudent | 166 k | 177 k (148 k / 2677 / 257 / 26 k) | 107 % | 109 sur 109 |

Stock dormant : nourriture / bois / pierre / or.

## Sessions quotidiennes, profil équilibré

| Rythme et réglage hors ligne | Horizon | Âge | Villageois | Soldats | Stock | Récolté en jouant | Reçu hors ligne | Part du hors ligne |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 min par jour · hors ligne 1 %, 8 h | 24 h | 3 | 28 | 21 | 4479 | 12 k | 0 | 0 % |
| 30 min par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 34 | 26 | 107 k | 73 k | 67 k | 48 % |
| 30 min par jour · hors ligne 1 %, 8 h | 30 jours | 4 | 34 | 26 | 504 k | 291 k | 328 k | 53 % |
| 30 min par jour · hors ligne 2 %, 8 h | 24 h | 3 | 28 | 21 | 4479 | 12 k | 0 | 0 % |
| 30 min par jour · hors ligne 2 %, 8 h | 7 jours | 4 | 34 | 26 | 174 k | 73 k | 134 k | 65 % |
| 30 min par jour · hors ligne 2 %, 8 h | 30 jours | 4 | 34 | 26 | 831 k | 291 k | 657 k | 69 % |
| 2 h par jour · hors ligne 1 %, 8 h | 24 h | 4 | 34 | 5 | 19 k | 40 k | 0 | 0 % |
| 2 h par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 34 | 16 | 231 k | 297 k | 69 k | 19 % |

Le rythme de 2 h par jour n'est simulé que sur 7 jours : le calcul sur 30 jours est long.

## Constats

- **Le dernier âge est atteint entre 51 min et 66 min de jeu continu selon le profil** (3 profils sur 4 y arrivent en 8 h). Un joueur à 2 h par jour y est le premier jour.
- **Après le dernier âge, les stocks ne servent plus.** À 8 h de jeu continu, il reste en stock 47 k, 98 k, 58 k, 177 k selon le profil, dont 42 %, 5 %, 22 %, 15 % d'or.
- **L'or ne s'emballe plus, mais rien ne le consomme.** La prime d'un raid repoussé suit maintenant la taille du raid et s'arrête à la douzième vague (180 d'or) ; avant ce plafond, l'or dépassait 60 k à 8 h et 250 k à 30 jours. Or en stock au dernier relevé des sessions quotidiennes : 19 k (30 min par jour · hors ligne 1 %, 8 h) ; 19 k (30 min par jour · hors ligne 2 %, 8 h) ; 4836 (2 h par jour · hors ligne 1 %, 8 h).
- **Les raids ne sont plus une menace une fois l'armée en place** : 94 sur 102, 98 sur 100, 102 sur 102, 109 sur 109 repoussés en 8 h selon le profil.
- **Une ressource finit par manquer pendant que les autres débordent.** À 8 h de jeu continu, la plus rare est : pierre 138 (Bâtisseur), bois 33 (Équilibré), bois 450 (Militaire), pierre 257 (Prudent). Les sources proches s'épuisent : un arbre repousse toutes les quarante secondes au mieux, loin des bâtiments, et la pierre ne revient pas, alors que bâtiments et murs en demandent toujours. L'intelligence économique n'utilise pas encore le marchand, qui permettrait d'échanger le surplus.
- **Hors ligne, mesuré en partie réelle** : part du revenu venue de l'absence au dernier relevé : 53 % (30 min par jour · hors ligne 1 %, 8 h) ; 69 % (30 min par jour · hors ligne 2 %, 8 h) ; 19 % (2 h par jour · hors ligne 1 %, 8 h). C'est nettement plus que le modèle de revenu de `docs/equilibrage.md`, parce qu'un royaume réel récolte moins qu'à plein régime (sources qui s'éloignent, villageois perdus) alors que l'absence paie toujours au même taux.

## Ce que ces mesures ne disent pas

- L'intelligence économique est une première version : elle ne commerce pas, n'explore pas la carte du monde et répartit mal ses villageois quand une source s'épuise. Un bon joueur fait mieux.
- Une seule carte par mesure. Les ordres de grandeur sont fiables, pas les valeurs à l'unité.
