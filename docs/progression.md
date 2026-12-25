# Progression simulée (ROE.06, jouée par ROE.07.A)

Produit par `node tools/progression.mjs`. L'intelligence économique joue le royaume avec les règles du joueur (mêmes coûts, mêmes durées, mêmes raids), sur une carte fixée. Elle commerce avec le marchand de passage, mais n'explore pas la carte du monde : ni expéditions, ni assauts. Ce sont des mesures, pas des réglages.

## Jeu continu, par profil

| Profil | Âge II | Âge III | Âge IV | À 30 min | À 1 h | À 8 h |
| --- | --- | --- | --- | --- | --- | --- |
| Bâtisseur | 9 min | 18 min | 34 min | âge 3, 34 villageois, 15 soldats, 7340 en stock | âge 4, 32 villageois, 23 soldats, 16 k en stock | âge 4, 39 villageois, 28 soldats, 33 k en stock |
| Équilibré | 10 min | 19 min | 51 min | âge 3, 26 villageois, 19 soldats, 3614 en stock | âge 4, 32 villageois, 6 soldats, 10 k en stock | âge 4, 34 villageois, 31 soldats, 33 k en stock |
| Militaire | 12 min | 23 min | 56 min | âge 3, 22 villageois, 22 soldats, 1857 en stock | âge 4, 26 villageois, 20 soldats, 837 en stock | âge 4, 26 villageois, 28 soldats, 32 k en stock |
| Prudent | 10 min | 19 min | 40 min | âge 3, 26 villageois, 25 soldats, 6338 en stock | âge 4, 32 villageois, 28 soldats, 17 k en stock | âge 4, 32 villageois, 37 soldats, 45 k en stock |

| Profil | Récolté en 8 h | Stock dormant à 8 h | Part du récolté restée en stock | Raids repoussés sur raids subis |
| --- | --- | --- | --- | --- |
| Bâtisseur | 189 k | 33 k (10 k / 1508 / 77 / 21 k) | 18 % | 98 sur 105 |
| Équilibré | 184 k | 33 k (9999 / 1341 / 340 / 21 k) | 18 % | 104 sur 104 |
| Militaire | 142 k | 32 k (9999 / 2735 / 301 / 19 k) | 22 % | 104 sur 105 |
| Prudent | 184 k | 45 k (9497 / 6681 / 2443 / 27 k) | 25 % | 110 sur 110 |

Stock dormant : nourriture / bois / pierre / or.

## Sessions quotidiennes, profil équilibré

| Rythme et réglage hors ligne | Horizon | Âge | Villageois | Soldats | Stock | Récolté en jouant | Reçu hors ligne | Part du hors ligne |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 min par jour · hors ligne 1 %, 8 h | 24 h | 3 | 26 | 19 | 3614 | 13 k | 0 | 0 % |
| 30 min par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 34 | 26 | 31 k | 86 k | 19 k | 19 % |
| 30 min par jour · hors ligne 1 %, 8 h | 30 jours | 4 | 34 | 23 | 51 k | 352 k | 22 k | 6 % |
| 30 min par jour · hors ligne 2 %, 8 h | 24 h | 3 | 26 | 19 | 3614 | 13 k | 0 | 0 % |
| 30 min par jour · hors ligne 2 %, 8 h | 7 jours | 4 | 34 | 26 | 31 k | 86 k | 21 k | 20 % |
| 30 min par jour · hors ligne 2 %, 8 h | 30 jours | 4 | 34 | 26 | 51 k | 352 k | 24 k | 6 % |
| 2 h par jour · hors ligne 1 %, 8 h | 24 h | 4 | 34 | 31 | 14 k | 52 k | 0 | 0 % |
| 2 h par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 19 | 31 | 68 k | 297 k | 24 k | 7 % |

Le rythme de 2 h par jour n'est simulé que sur 7 jours : le calcul sur 30 jours est long.

## Constats

- **Le dernier âge est atteint entre 34 min et 56 min de jeu continu selon le profil** (4 profils sur 4 y arrivent en 8 h). Un joueur à 2 h par jour y est le premier jour.
- **Après le dernier âge, il n'y a plus rien à acheter ; les réserves sont maintenant bornées.** Avant la capacité de stockage et l'entretien des armées, il restait de 47 k à 177 k en stock après 8 h. À 8 h de jeu continu, il reste maintenant en stock 33 k, 33 k, 32 k, 45 k selon le profil, dont 64 %, 65 %, 59 %, 59 % d'or.
- **L'or ne s'emballe plus, mais rien ne le consomme.** La prime d'un raid repoussé suit maintenant la taille du raid et s'arrête à la douzième vague (180 d'or) ; avant ce plafond, l'or dépassait 60 k à 8 h et 250 k à 30 jours. Or en stock au dernier relevé des sessions quotidiennes : 25 k (30 min par jour · hors ligne 1 %, 8 h) ; 25 k (30 min par jour · hors ligne 2 %, 8 h) ; 43 k (2 h par jour · hors ligne 1 %, 8 h).
- **Les raids ne sont plus une menace une fois l'armée en place** : 98 sur 105, 104 sur 104, 104 sur 105, 110 sur 110 repoussés en 8 h selon le profil.
- **Une ressource finit par manquer pendant que les autres débordent.** À 8 h de jeu continu, la plus rare est : pierre 77 (Bâtisseur), pierre 340 (Équilibré), pierre 301 (Militaire), pierre 2443 (Prudent). Les sources proches s'épuisent : un arbre repousse toutes les quarante secondes au mieux, loin des bâtiments, et la pierre ne revient pas, alors que bâtiments et murs en demandent toujours. Le marchand de passage permet d'échanger le surplus : depuis que l'intelligence économique s'en sert, les quatre profils atteignent le dernier âge (deux sur quatre avant).
- **Hors ligne, mesuré en partie réelle** : part du revenu venue de l'absence au dernier relevé : 6 % (30 min par jour · hors ligne 1 %, 8 h) ; 6 % (30 min par jour · hors ligne 2 %, 8 h) ; 7 % (2 h par jour · hors ligne 1 %, 8 h). Avant la capacité de stockage, elle atteignait 53 % à 1 % et 69 % à 2 % pour un joueur à 30 minutes par jour : l'absence payait sans limite. Elle remplit maintenant les réserves, puis s'arrête, et le taux ne change presque plus rien une fois les réserves pleines.

## Ce que ces mesures ne disent pas

- L'intelligence économique est une première version : elle n'explore pas la carte du monde et répartit mal ses villageois quand une source s'épuise. Un bon joueur fait mieux.
- Une seule carte par mesure. Les ordres de grandeur sont fiables, pas les valeurs à l'unité.
