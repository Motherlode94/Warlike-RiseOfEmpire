# Progression simulée (ROE.06, jouée par ROE.07.A)

Produit par `node tools/progression.mjs`. L'intelligence économique joue le royaume avec les règles du joueur (mêmes coûts, mêmes durées, mêmes raids), sur une carte fixée. Elle commerce avec le marchand de passage, mais n'explore pas la carte du monde : ni expéditions, ni assauts. Ce sont des mesures, pas des réglages.

## Jeu continu, par profil

| Profil | Âge II | Âge III | Âge IV | À 30 min | À 1 h | À 8 h |
| --- | --- | --- | --- | --- | --- | --- |
| Bâtisseur | 9 min | 15 min | 19 min | âge 4, 40 villageois, 18 soldats, 17 k en stock | âge 4, 40 villageois, 28 soldats, 28 k en stock | âge 4, 40 villageois, 28 soldats, 47 k en stock |
| Équilibré | 10 min | 15 min | 37 min | âge 3, 28 villageois, 24 soldats, 14 k en stock | âge 4, 34 villageois, 36 soldats, 27 k en stock | âge 4, 34 villageois, 35 soldats, 51 k en stock |
| Militaire | 10 min | 17 min | 26 min | âge 4, 26 villageois, 29 soldats, 7796 en stock | âge 4, 26 villageois, 32 soldats, 26 k en stock | âge 4, 26 villageois, 34 soldats, 48 k en stock |
| Prudent | 11 min | 17 min | 36 min | âge 3, 26 villageois, 28 soldats, 11 k en stock | âge 4, 32 villageois, 36 soldats, 26 k en stock | âge 4, 32 villageois, 36 soldats, 51 k en stock |

| Profil | Récolté en 8 h | Stock dormant à 8 h | Part du récolté restée en stock | Raids repoussés sur raids subis |
| --- | --- | --- | --- | --- |
| Bâtisseur | 372 k | 47 k (12 k / 8500 / 6773 / 19 k) | 13 % | 114 sur 114 |
| Équilibré | 354 k | 51 k (12 k / 8500 / 7354 / 22 k) | 14 % | 116 sur 116 |
| Militaire | 174 k | 48 k (9995 / 8500 / 6087 / 24 k) | 28 % | 116 sur 116 |
| Prudent | 159 k | 51 k (10 k / 8415 / 5734 / 27 k) | 32 % | 115 sur 115 |

Stock dormant : nourriture / bois / pierre / or.

## Sessions quotidiennes, profil équilibré

| Rythme et réglage hors ligne | Horizon | Âge | Villageois | Soldats | Stock | Récolté en jouant | Reçu hors ligne | Part du hors ligne |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 min par jour · hors ligne 1 %, 8 h | 24 h | 3 | 28 | 24 | 14 k | 23 k | 0 | 0 % |
| 30 min par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 34 | 36 | 36 k | 165 k | 7886 | 5 % |
| 30 min par jour · hors ligne 1 %, 8 h | 30 jours | 4 | 34 | 37 | 72 k | 667 k | 8897 | 1 % |
| 30 min par jour · hors ligne 2 %, 8 h | 24 h | 3 | 28 | 24 | 14 k | 23 k | 0 | 0 % |
| 30 min par jour · hors ligne 2 %, 8 h | 7 jours | 4 | 34 | 35 | 36 k | 163 k | 9422 | 5 % |
| 30 min par jour · hors ligne 2 %, 8 h | 30 jours | 4 | 34 | 37 | 73 k | 661 k | 12 k | 2 % |
| 2 h par jour · hors ligne 1 %, 8 h | 24 h | 4 | 34 | 35 | 31 k | 86 k | 0 | 0 % |
| 2 h par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 34 | 38 | 68 k | 644 k | 1495 | 0 % |

Le rythme de 2 h par jour n'est simulé que sur 7 jours : le calcul sur 30 jours est long.

## Constats

- **Le dernier âge est atteint entre 19 min et 37 min de jeu continu selon le profil** (4 profils sur 4 y arrivent en 8 h). Un joueur à 2 h par jour y est le premier jour.
- **Après le dernier âge, il n'y a plus rien à acheter ; les réserves sont maintenant bornées.** Avant la capacité de stockage et l'entretien des armées, il restait de 47 k à 177 k en stock après 8 h. À 8 h de jeu continu, il reste maintenant en stock 47 k, 51 k, 48 k, 51 k selon le profil, dont 42 %, 44 %, 49 %, 52 % d'or.
- **L'or ne s'emballe plus, mais rien ne le consomme.** La prime d'un raid repoussé suit maintenant la taille du raid et s'arrête à la douzième vague (180 d'or) ; avant ce plafond, l'or dépassait 60 k à 8 h et 250 k à 30 jours. Or en stock au dernier relevé des sessions quotidiennes : 43 k (30 min par jour · hors ligne 1 %, 8 h) ; 44 k (30 min par jour · hors ligne 2 %, 8 h) ; 39 k (2 h par jour · hors ligne 1 %, 8 h).
- **Les raids ne sont plus une menace une fois l'armée en place** : 114 sur 114, 116 sur 116, 116 sur 116, 115 sur 115 repoussés en 8 h selon le profil.
- **Une ressource finit par manquer pendant que les autres débordent.** À 8 h de jeu continu, la plus rare est : pierre 6773 (Bâtisseur), pierre 7354 (Équilibré), pierre 6087 (Militaire), pierre 5734 (Prudent). Les sources proches s'épuisent : un arbre repousse toutes les quarante secondes au mieux, loin des bâtiments, et la pierre ne revient pas, alors que bâtiments et murs en demandent toujours. Le marchand de passage permet d'échanger le surplus : depuis que l'intelligence économique s'en sert, les quatre profils atteignent le dernier âge (deux sur quatre avant).
- **Hors ligne, mesuré en partie réelle** : part du revenu venue de l'absence au dernier relevé : 1 % (30 min par jour · hors ligne 1 %, 8 h) ; 2 % (30 min par jour · hors ligne 2 %, 8 h) ; 0 % (2 h par jour · hors ligne 1 %, 8 h). Avant la capacité de stockage, elle atteignait 53 % à 1 % et 69 % à 2 % pour un joueur à 30 minutes par jour : l'absence payait sans limite. Elle remplit maintenant les réserves, puis s'arrête, et le taux ne change presque plus rien une fois les réserves pleines.

## Ce que ces mesures ne disent pas

- L'intelligence économique est une première version : elle n'explore pas la carte du monde et répartit mal ses villageois quand une source s'épuise. Un bon joueur fait mieux.
- Une seule carte par mesure. Les ordres de grandeur sont fiables, pas les valeurs à l'unité.
