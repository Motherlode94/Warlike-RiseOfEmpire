# Progression simulée (ROE.06, jouée par ROE.07.A)

Produit par `node tools/progression.mjs`. L'intelligence économique joue le royaume avec les règles du joueur (mêmes coûts, mêmes durées, mêmes raids), sur une carte fixée. Elle n'explore pas la carte du monde : ni expéditions, ni marchand, ni assauts. Ce sont des mesures, pas des réglages.

## Jeu continu, par profil

| Profil | Âge II | Âge III | Âge IV | À 30 min | À 1 h | À 8 h |
| --- | --- | --- | --- | --- | --- | --- |
| Bâtisseur | 9 min | 18 min | 61 min | âge 3, 32 villageois, 9 soldats, 6082 en stock | âge 3, 26 villageois, 11 soldats, 5353 en stock | âge 4, 20 villageois, 12 soldats, 19 k en stock |
| Équilibré | 10 min | 23 min | jamais | âge 3, 28 villageois, 18 soldats, 3393 en stock | âge 3, 28 villageois, 9 soldats, 4188 en stock | âge 3, 28 villageois, 17 soldats, 7497 en stock |
| Militaire | 12 min | 22 min | 38 min | âge 3, 22 villageois, 22 soldats, 2745 en stock | âge 4, 26 villageois, 22 soldats, 5837 en stock | âge 4, 26 villageois, 19 soldats, 21 k en stock |
| Prudent | 10 min | 17 min | jamais | âge 3, 26 villageois, 22 soldats, 4404 en stock | âge 3, 25 villageois, 20 soldats, 8058 en stock | âge 3, 26 villageois, 17 soldats, 25 k en stock |

| Profil | Récolté en 8 h | Stock dormant à 8 h | Part du récolté restée en stock | Raids repoussés sur raids subis |
| --- | --- | --- | --- | --- |
| Bâtisseur | 156 k | 19 k (10 k / 2087 / 715 / 6443) | 12 % | 95 sur 96 |
| Équilibré | 90 k | 7497 (3110 / 862 / 138 / 3387) | 8 % | 99 sur 99 |
| Militaire | 126 k | 21 k (8878 / 70 / 226 / 12 k) | 17 % | 101 sur 102 |
| Prudent | 92 k | 25 k (8286 / 23 / 216 / 16 k) | 27 % | 107 sur 107 |

Stock dormant : nourriture / bois / pierre / or.

## Sessions quotidiennes, profil équilibré

| Rythme et réglage hors ligne | Horizon | Âge | Villageois | Soldats | Stock | Récolté en jouant | Reçu hors ligne | Part du hors ligne |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 min par jour · hors ligne 1 %, 8 h | 24 h | 3 | 28 | 18 | 3393 | 11 k | 0 | 0 % |
| 30 min par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 33 | 12 | 34 k | 79 k | 25 k | 24 % |
| 30 min par jour · hors ligne 1 %, 8 h | 30 jours | 4 | 32 | 13 | 48 k | 340 k | 30 k | 8 % |
| 30 min par jour · hors ligne 2 %, 8 h | 24 h | 3 | 28 | 18 | 3393 | 11 k | 0 | 0 % |
| 30 min par jour · hors ligne 2 %, 8 h | 7 jours | 4 | 34 | 11 | 34 k | 75 k | 25 k | 25 % |
| 30 min par jour · hors ligne 2 %, 8 h | 30 jours | 4 | 34 | 9 | 47 k | 330 k | 29 k | 8 % |
| 2 h par jour · hors ligne 1 %, 8 h | 24 h | 3 | 28 | 17 | 4843 | 27 k | 0 | 0 % |
| 2 h par jour · hors ligne 1 %, 8 h | 7 jours | 4 | 34 | 11 | 41 k | 311 k | 20 k | 6 % |

Le rythme de 2 h par jour n'est simulé que sur 7 jours : le calcul sur 30 jours est long.

## Constats

- **Le dernier âge est atteint entre 38 min et 61 min de jeu continu selon le profil** (2 profils sur 4 y arrivent en 8 h). Un joueur à 2 h par jour y est le premier jour.
- **Après le dernier âge, il n'y a plus rien à acheter ; les réserves sont maintenant bornées.** Avant la capacité de stockage et l'entretien des armées, il restait de 47 k à 177 k en stock après 8 h. À 8 h de jeu continu, il reste maintenant en stock 19 k, 7497, 21 k, 25 k selon le profil, dont 33 %, 45 %, 56 %, 65 % d'or.
- **L'or ne s'emballe plus, mais rien ne le consomme.** La prime d'un raid repoussé suit maintenant la taille du raid et s'arrête à la douzième vague (180 d'or) ; avant ce plafond, l'or dépassait 60 k à 8 h et 250 k à 30 jours. Or en stock au dernier relevé des sessions quotidiennes : 23 k (30 min par jour · hors ligne 1 %, 8 h) ; 22 k (30 min par jour · hors ligne 2 %, 8 h) ; 16 k (2 h par jour · hors ligne 1 %, 8 h).
- **Les raids ne sont plus une menace une fois l'armée en place** : 95 sur 96, 99 sur 99, 101 sur 102, 107 sur 107 repoussés en 8 h selon le profil.
- **Une ressource finit par manquer pendant que les autres débordent.** À 8 h de jeu continu, la plus rare est : pierre 715 (Bâtisseur), pierre 138 (Équilibré), bois 70 (Militaire), bois 23 (Prudent). Les sources proches s'épuisent : un arbre repousse toutes les quarante secondes au mieux, loin des bâtiments, et la pierre ne revient pas, alors que bâtiments et murs en demandent toujours. L'intelligence économique n'utilise pas encore le marchand, qui permettrait d'échanger le surplus.
- **Hors ligne, mesuré en partie réelle** : part du revenu venue de l'absence au dernier relevé : 8 % (30 min par jour · hors ligne 1 %, 8 h) ; 8 % (30 min par jour · hors ligne 2 %, 8 h) ; 6 % (2 h par jour · hors ligne 1 %, 8 h). Avant la capacité de stockage, elle atteignait 53 % à 1 % et 69 % à 2 % pour un joueur à 30 minutes par jour : l'absence payait sans limite. Elle remplit maintenant les réserves, puis s'arrête, et le taux ne change presque plus rien une fois les réserves pleines.

## Ce que ces mesures ne disent pas

- L'intelligence économique est une première version : elle ne commerce pas, n'explore pas la carte du monde et répartit mal ses villageois quand une source s'épuise. Un bon joueur fait mieux.
- Une seule carte par mesure. Les ordres de grandeur sont fiables, pas les valeurs à l'unité.
