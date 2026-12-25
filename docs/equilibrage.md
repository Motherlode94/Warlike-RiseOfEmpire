# Équilibrage économique (ROE.06) : état des lieux mesuré

Produit par `node tools/equilibrage.mjs` à partir du moteur du jeu. Ce document mesure et compare ; il ne change aucun réglage.

## Rendement réel des villageois

Trois villageois, dix minutes de jeu, source la plus proche du donjon, trajets compris ; moyenne sur huit cartes fixées.

| Ressource | Par villageois et par minute | Cadence de pointe | Part du temps réellement passée à récolter |
| --- | --- | --- | --- |
| nourriture | 20.0 | 75.0 | 27 % |
| bois | 48.4 | 75.0 | 64 % |
| pierre | 23.6 | 75.0 | 31 % |
| or | 28.5 | 75.0 | 38 % |
| ferme (par ferme) | 27.0 | 27.0 | sans trajet |

## Coûts rapportés au rendement

Temps pour réunir chaque coût avec les trois villageois de départ, puis avec douze.

| Élément | Coût | Durée propre | 3 villageois | 12 villageois |
| --- | --- | --- | --- | --- |
| Maison | 30 bois | 10 s | 12 s | 3 s |
| Ferme | 60 bois | 12 s | 25 s | 6 s |
| Scierie | 80 bois | 12 s | 33 s | 8 s |
| Carrière | 80 bois | 12 s | 33 s | 8 s |
| Caserne | 150 bois | 18 s | 62 s | 16 s |
| Tour de guet | 40 bois, 120 pierre | 16 s | 1.7 min | 25 s |
| Palissade | 8 bois | 4 s | 3 s | 1 s |
| Mur de pierre | 12 pierre | 6 s | 10 s | 3 s |
| Porte | 20 bois, 40 pierre | 10 s | 34 s | 8 s |
| Villageois | 50 nourriture | 10 s | 50 s | 13 s |
| Lancier | 45 nourriture, 15 or | 9 s | 45 s | 11 s |
| Archer | 30 bois, 30 or | 10 s | 21 s | 5 s |
| Catapulte | 160 bois, 100 or | 20 s | 70 s | 18 s |
| Recherche : Haches doubles | 100 nourriture, 50 or | 25 s | 1.7 min | 25 s |
| Recherche : Charrue | 80 nourriture, 80 bois | 25 s | 80 s | 20 s |
| Recherche : Pics d'acier | 120 nourriture, 80 or | 30 s | 2.0 min | 30 s |
| Recherche : Maçonnerie | 200 pierre, 100 or | 40 s | 2.8 min | 42 s |
| Recherche : Brouette | 150 nourriture, 100 bois | 35 s | 2.5 min | 38 s |
| Recherche : Lames trempées | 120 nourriture, 100 or | 30 s | 2.0 min | 30 s |
| Recherche : Armures de cuir | 150 nourriture, 80 or | 30 s | 2.5 min | 38 s |
| Recherche : Flèches empennées | 150 bois, 120 or | 35 s | 84 s | 21 s |
| Recherche : Ingénierie de siège | 250 bois, 250 or | 45 s | 2.9 min | 44 s |
| Recherche : Meurtrières | 150 pierre, 100 or | 35 s | 2.1 min | 32 s |
| Passage à l'âge 2 | 400 nourriture, 150 or | 40 s | 6.7 min | 1.7 min |
| Passage à l'âge 3 | 800 nourriture, 200 pierre, 400 or | 70 s | 13.3 min | 3.3 min |
| Passage à l'âge 4 | 1400 nourriture, 500 pierre, 900 or | 100 s | 23.3 min | 5.8 min |

## Progression hors ligne : taux et plafonds comparés

Réglage actuel, provisoire : 1 % de la cadence de pointe, 8 heures au plus. Le tableau donne le gain d'une absence complète, toutes ressources confondues, et entre parenthèses son équivalent en minutes de jeu actif.

**Débutant** (5 villageois, 1 ferme ; une heure jouée rapporte environ 11 k)

| Taux | Plafond 4 h | Plafond 8 h | Plafond 12 h | Plafond 24 h |
| --- | --- | --- | --- | --- |
| 0.5 % | 482 (3 min) | 965 (5 min) | 1447 (8 min) | 2894 (16 min) |
| 1 % | 965 (5 min) | 1930 (11 min) | 2894 (16 min) | 5789 (33 min) |
| 2 % | 1930 (11 min) | 3859 (22 min) | 5789 (33 min) | 12 k (65 min) |
| 5 % | 4824 (27 min) | 9648 (54 min) | 14 k (82 min) | 29 k (163 min) |

**Intermédiaire** (12 villageois, 4 fermes ; une heure jouée rapporte environ 28 k)

| Taux | Plafond 4 h | Plafond 8 h | Plafond 12 h | Plafond 24 h |
| --- | --- | --- | --- | --- |
| 0.5 % | 1210 (3 min) | 2419 (5 min) | 3629 (8 min) | 7258 (15 min) |
| 1 % | 2419 (5 min) | 4838 (10 min) | 7258 (15 min) | 15 k (31 min) |
| 2 % | 4838 (10 min) | 9677 (21 min) | 15 k (31 min) | 29 k (62 min) |
| 5 % | 12 k (26 min) | 24 k (52 min) | 36 k (77 min) | 73 k (155 min) |

**Vétéran** (30 villageois, 8 fermes ; une heure jouée rapporte environ 67 k)

| Taux | Plafond 4 h | Plafond 8 h | Plafond 12 h | Plafond 24 h |
| --- | --- | --- | --- | --- |
| 0.5 % | 2959 (3 min) | 5918 (5 min) | 8878 (8 min) | 18 k (16 min) |
| 1 % | 5918 (5 min) | 12 k (11 min) | 18 k (16 min) | 36 k (32 min) |
| 2 % | 12 k (11 min) | 24 k (21 min) | 36 k (32 min) | 71 k (63 min) |
| 5 % | 30 k (26 min) | 59 k (53 min) | 89 k (79 min) | 178 k (159 min) |

## Revenu cumulé selon le temps de jeu

Modèle de revenu seulement : une session par jour, puis absence. Les dépenses, la croissance du royaume, les raids et les combats n'y sont pas simulés ; la simulation complète de la progression demande l'intelligence économique (ROE.07.A), qui jouera les parties à la place d'un joueur.

**Joueur à 30 min par jour**, profil intermédiaire (12 villageois, 4 fermes)

| Horizon | Revenu actif | Hors ligne 0.5 %, 8 h | Hors ligne 1 %, 8 h | Hors ligne 2 %, 8 h | Hors ligne 2 %, 12 h | Hors ligne 5 %, 8 h |
| --- | --- | --- | --- | --- | --- | --- |
| 30 min | 14 k | 0 (0 % du total) | 0 (0 % du total) | 0 (0 % du total) | 0 (0 % du total) | 0 (0 % du total) |
| 1 h | 14 k | 151 (1 % du total) | 302 (2 % du total) | 605 (4 % du total) | 605 (4 % du total) | 1512 (10 % du total) |
| 8 h | 14 k | 2268 (14 % du total) | 4536 (24 % du total) | 9072 (39 % du total) | 9072 (39 % du total) | 23 k (62 % du total) |
| 24 h | 14 k | 2419 (15 % du total) | 4838 (26 % du total) | 9677 (41 % du total) | 15 k (51 % du total) | 24 k (63 % du total) |
| 7 jours | 99 k | 17 k (15 % du total) | 34 k (26 % du total) | 68 k (41 % du total) | 102 k (51 % du total) | 169 k (63 % du total) |
| 30 jours | 422 k | 73 k (15 % du total) | 145 k (26 % du total) | 290 k (41 % du total) | 435 k (51 % du total) | 726 k (63 % du total) |

**Joueur à 2 h par jour**, profil intermédiaire (12 villageois, 4 fermes)

| Horizon | Revenu actif | Hors ligne 0.5 %, 8 h | Hors ligne 1 %, 8 h | Hors ligne 2 %, 8 h | Hors ligne 2 %, 12 h | Hors ligne 5 %, 8 h |
| --- | --- | --- | --- | --- | --- | --- |
| 30 min | 14 k | 0 (0 % du total) | 0 (0 % du total) | 0 (0 % du total) | 0 (0 % du total) | 0 (0 % du total) |
| 1 h | 28 k | 0 (0 % du total) | 0 (0 % du total) | 0 (0 % du total) | 0 (0 % du total) | 0 (0 % du total) |
| 8 h | 56 k | 1814 (3 % du total) | 3629 (6 % du total) | 7258 (11 % du total) | 7258 (11 % du total) | 18 k (24 % du total) |
| 24 h | 56 k | 2419 (4 % du total) | 4838 (8 % du total) | 9677 (15 % du total) | 15 k (20 % du total) | 24 k (30 % du total) |
| 7 jours | 394 k | 17 k (4 % du total) | 34 k (8 % du total) | 68 k (15 % du total) | 102 k (20 % du total) | 169 k (30 % du total) |
| 30 jours | 1690 k | 73 k (4 % du total) | 145 k (8 % du total) | 290 k (15 % du total) | 435 k (20 % du total) | 726 k (30 % du total) |

## Constats

- **L'économie est très rapide par rapport aux coûts.** Avec les trois villageois de départ, une maison se paie en 12 s de récolte et les trois passages d'âge en 43.3 min au total. Un joueur peut atteindre le dernier âge en une seule session.
- **La nourriture est le goulot.** Un villageois aux baies rapporte 20 par minute, contre 48 au bois ; une ferme vaut 1.4 villageois aux baies. Or villageois, lanciers, recherches et âges coûtent surtout de la nourriture.
- **Pierre et or dépendent de la distance.** Leur rendement réel est à 31 % et 38 % de la cadence de pointe : les trajets pèsent plus que la récolte.
- **Hors ligne, le réglage provisoire (1 %, 8 h) vaut environ 10 minutes de jeu actif par absence complète.** Sur trente jours, il pèse 26 % du revenu d'un joueur à 30 minutes par jour et 8 % à 2 heures par jour.
- **L'écart entre débutant et vétéran vient du nombre de villageois**, pas d'un mécanisme réservé : le vétéran gagne environ 6.3 fois plus par heure jouée, et autant hors ligne.
- **Deux mécanismes demandés n'existent pas dans le jeu aujourd'hui** : la capacité de stockage (les stocks sont sans limite) et l'entretien des armées (une unité ne coûte plus rien une fois formée). Les ajouter est une décision de conception, pas un réglage.

## Options de réglage hors ligne à arbitrer

| Option | Taux | Plafond | Équivalent d'une absence complète | Part du revenu sur 30 jours, à 30 min par jour | À 2 h par jour |
| --- | --- | --- | --- | --- | --- |
| A, prudent (actuel) | 1 % | 8 h | 10 min de jeu | 26 % | 8 % |
| B, confortable | 2 % | 8 h | 21 min de jeu | 41 % | 15 % |
| C, généreux | 2 % | 12 h | 31 min de jeu | 51 % | 20 % |
| D, très généreux | 5 % | 8 h | 52 min de jeu | 63 % | 30 % |

**À lire avec les parties simulées** (docs/progression.md) : ce tableau suppose un royaume qui récolte à plein régime. En partie réelle, un joueur à 30 minutes par jour tire déjà environ la moitié de son revenu de l'absence avec l'option A, et les deux tiers avec l'option B. L'option A est donc déjà généreuse ; monter le taux ne se justifie pas tant que le jeu n'a pas de dépenses de fin de partie.

Aucune option ne pénalise l'absence : au-delà du plafond, le joueur ne perd rien, il cesse seulement de gagner. Le plafond le plus long favorise le joueur qui revient rarement ; le taux le plus haut favorise celui qui ne joue pas.
