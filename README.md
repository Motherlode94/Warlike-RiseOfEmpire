# Warlike – Rise of Empire

Jeu de stratégie / gestion médiéval en vue 3/4 isométrique, **jouable uniquement dans un navigateur**, sur PC et sur Android. Rien à installer.

Aucune dépendance, aucun build : HTML + Canvas 2D + JavaScript.

État : **prototype 0.9.1**.

## Lancer

En ligne : https://warlike-riseofempire.pages.dev/ (Cloudflare Pages publie la racine de la branche `main`).

En local : servir le dossier avec n'importe quel serveur statique, par exemple `python3 -m http.server 8080`, puis ouvrir http://localhost:8080.

## Commandes

| | Android (tactile) | PC |
| --- | --- | --- |
| Sélectionner une unité ou un bâtiment | toucher | clic gauche |
| Sélectionner tout un type | toucher deux fois une unité | double clic |
| Sélectionner un groupe | bouton cadre, puis glisser | glisser avec le bouton gauche |
| Donner un ordre à la sélection | toucher la cible | clic droit sur la cible |
| Déplacer la carte | glisser | glisser avec le bouton droit, flèches ou ZQSD |
| Zoomer | pincer | molette, `+` / `-` |
| Désélectionner | bouton × | Échap ou clic dans le vide |
| Carte du monde | bouton carte en haut à droite | touche `M` |

La cible décide de l'ordre : le sol pour avancer, un arbre, un rocher, un filon d'or ou des baies pour récolter, une ferme pour la cultiver, un chantier pour construire, un ennemi ou un de ses bâtiments pour attaquer.

## Principes de jeu

Le jeu reprend les bases des grands jeux de stratégie temps réel médiévaux, dans un royaume persistant.

- **Unités commandées directement.** On démarre avec un donjon et trois villageois.
- **Villageois** : ils récoltent le bois, la pierre, l'or et les baies, cultivent les fermes (2 par ferme) et bâtissent. Ils rapportent leur charge au dépôt le plus proche : scierie pour le bois, carrière pour la pierre et l'or, donjon pour tout. Un chantier n'avance qu'avec un villageois sur place, plus vite à plusieurs.
- **Charrettes** : chaque scierie, carrière et ferme a la sienne, qui livre au donjon ce qui y est entreposé.
- **Quatre âges** : Pionniers, Seigneurs, Forteresses, Empire. On les franchit au donjon ; ils débloquent la tour de guet, les archers et le chevalier, puis les catapultes.
- **Brouillard de guerre** : la carte se découvre avec les unités ; on ne voit les ennemis que là où l'on a des yeux.
- **Civilisation ennemie sur la même carte** : une forteresse et ses camps à l'autre bout du royaume, une garnison qui se renforce, des raids qui partent de là pour attaquer vos bâtiments et vos convois. Détruire la forteresse fait tomber toute la base ; un ennemi plus fort revient un quart d'heure plus tard.
- **Armée** : lanciers, archers, catapultes (efficaces contre les bâtiments) et le chevalier, héros qui gagne des niveaux.
- **Carte du monde** : camps de brigands et Forteresse noire à attaquer en expédition, avec choix des troupes, rapport de bataille et butin.
- **Recherches** : dix améliorations à acheter dans les bâtiments (haches, charrue, pics, maçonnerie, brouette, lames, armures, flèches, ingénierie de siège, meurtrières), débloquées par les âges.
- **Murs** : palissades, murs de pierre et portes. Un mur se trace en touchant son début puis sa fin ; les villageois enchaînent les segments. L'ennemi doit ouvrir une brèche ; la porte ne laisse passer que vos unités.
- **Son** : bruitages synthétisés par le navigateur (récolte, chantier, combat, alerte de raid…), sans fichier audio. Réglage dans le menu.
- **Marchand itinérant** : il passe régulièrement près du donjon et échange une ressource contre une autre.
- Douze objectifs guidés, couleur de faction au choix, sauvegarde automatique dans le navigateur. Pendant l'absence, chantiers, âges, formations et expéditions continuent (1 h max).

Pas encore fait : autres joueurs (demande un serveur), musique.

## Tests

Ouvrir `index.html?test` (en ligne : https://warlike-riseofempire.pages.dev/?test). La page rejoue vingt-quatre scénarios en accéléré sur une carte fixe et affiche « N scénarios réussis sur N ». Les scénarios sont dans `tests/scenarios.js`.

## Organisation

```
index.html            la page du jeu
css/style.css         l'interface
js/game.js            le jeu (canvas 2D + interface DOM)
assets/sprites/       42 sprites SVG, assets/manifest.json les décrit
tests/scenarios.js    scénarios de non-régression (index.html?test)
tools/gen_assets.py   générateur des sprites isométriques
```

## Assets

| Catégorie | Sprites |
| --- | --- |
| Personnages | villageois, bâtisseur, lancier, archer, chevalier, marchand |
| Ennemis et monde | brigand, brute, camp de brigands, forteresse noire (2 × 2), montagne |
| Véhicules | charrette à bras et chariot bâché (vues de face et de dos), catapulte, bélier |
| Bâtiments | donjon (2 × 2), maison, ferme, scierie, carrière, caserne, tour de guet, chantier, palissade, mur de pierre, porte |
| Props | sapin, chêne, rocher, filon d'or, buisson à baies, tas de bois, tas de pierre, caisse, tonneau, coffre d'or, puits, feu de camp, bannière, clôture |

- Projection 2:1, tuile de 128 × 64 px, contour 3 px, aplats sans dégradé.
- La couleur de faction `#c8452f` est remplacée à la volée par le jeu.
- Bâtiments, véhicules et props sont générés par `python3 tools/gen_assets.py` ; les personnages et les deux ennemis sont dessinés à la main.

## Autres joueurs (attaques en différé)

Sur la carte du monde, des royaumes rivaux apparaissent : trois royaumes d'entraînement tenus par l'ordinateur (toujours présents, sans connexion), puis les royaumes d'autres joueurs une fois le jeu en ligne rejoint depuis le menu (« En ligne », nom du royaume, « Rejoindre »).

On envoie une armée, puis on lance l'assaut à son arrivée : le royaume de la cible se charge avec ses bâtiments, ses murs, ses tours et sa garnison. L'assaut dure 3 minutes au plus. Donjon abattu : 2 étoiles (3 si 60 % du royaume est détruit) ; sinon 1 étoile à partir de 40 %. Le butin vaut un tiers par étoile de ce qui est pillable (un quart des réserves de la cible, plafonné selon son âge). Le joueur attaqué découvre le pillage à son retour et reçoit un bouclier d'une heure.

Le service en ligne est une fonction Cloudflare Pages (`functions/api/[[route]].js`) qui range les royaumes dans un espace KV (liaison `KV` de `wrangler.toml`).

### Qui décide du résultat d'un assaut

Le serveur, pas le navigateur de l'attaquant.

1. `assault/start` : le serveur ouvre une session. Il fige le royaume de la cible, valide l'armée (population, unités et recherches permises par l'âge) et tire la graine du hasard.
2. Le joueur mène l'assaut. Le combat avance à pas fixe (20 tours par seconde) et chaque ordre est noté avec son numéro de tour.
3. `assault/finish` : le navigateur n'envoie que ce journal d'ordres. Le serveur rejoue l'assaut avec le moteur du jeu lui-même (`server/roe-sim.js`, fabriqué à partir de `js/game.js` par `node tools/build_engine.mjs`) et en tire le résultat officiel : étoiles, butin, pertes, bouclier.

Chaque effet porte l'identifiant de la session : une requête rejouée, même en parallèle, n'est comptée qu'une fois. Une session est liée à son joueur, expire au bout de 15 minutes, et une cible ne peut être rouverte par le même joueur avant 30 minutes.

Limites connues : le contenu d'un royaume (bâtiments, âge, réserves) reste déclaré par le navigateur de son propriétaire ; le stockage KV n'a pas de verrou, donc deux joueurs qui ouvrent une session sur la même cible au même instant peuvent passer tous les deux.

Après toute modification de `js/game.js`, relancer `node tools/build_engine.mjs` (`--check` signale un moteur serveur en retard).

## Deux royaumes

Le navigateur garde deux royaumes distincts. Le royaume hors ligne se joue sans réseau, n'est jamais publié et peut être exporté ou importé. Le royaume en ligne naît neuf au moment de rejoindre le jeu en ligne : lui seul est visible des autres joueurs, et il ne s'importe pas. Le menu permet de passer de l'un à l'autre.

## Sauvegarde

La partie est rangée dans le stockage du navigateur. Toute sauvegarde lue est réparée avant d'être installée (champs manquants, valeurs illisibles, bâtiments ou unités inconnus). Une copie de secours de la dernière sauvegarde saine est gardée : si la sauvegarde est abîmée, c'est elle qui est reprise, et le fichier abîmé est mis de côté. Le menu permet d'exporter la partie dans un fichier et de l'importer, par exemple pour passer du PC au téléphone.

## Essais

| Essai | Commande ou page |
| --- | --- |
| Scénarios du jeu | ouvrir `index.html?test` |
| Attaque entre deux joueurs, contre le vrai service | ouvrir `index.html?duel` sur le site |
| Service en ligne, sécurité et concurrence | `node tests/api.test.mjs` |
| Rejeu des assauts : résultats identiques au corpus, temps de calcul et temps écoulé | `node tests/replay.test.mjs` |
| Moteur serveur à jour | `node tools/build_engine.mjs --check` |
| Jeu complet en local, service compris | `node tools/serve.mjs` puis http://localhost:8765 |

## Mode connecté expérimental (0.10.0)

La version publique est la 0.9.3 : la 0.9.2 (événements de saison, progression hors ligne) plus les régulateurs économiques (capacité de stockage, entretien des armées, prime de raid plafonnée). Le mode connecté ne se charge qu'avec `index.html?connecte` et il est réservé aux testeurs qui ont reçu un code.

- Le serveur (`worker/`) valide chaque action et garde le royaume officiel. Le jeu continue d'animer le royaume à l'écran.
- Trois royaumes séparés dans le navigateur : hors ligne, en ligne (0.9.1), connecté (0.10.0). Le mode local reste entièrement autonome.
- La pastille en haut de l'écran indique : mode local ou connecté, synchronisation en cours, hors ligne, erreur, nombre de commandes en attente. Un appui ouvre le détail (dernière synchronisation, version officielle, conflits, refus).
- Sans réseau, les commandes attendent dans le navigateur, y compris après fermeture, puis partent une seule fois chacune.
- Si un autre appareil a joué, le royaume affiché est rebâti depuis l'état officiel.

Ce que le serveur décide en mode connecté :

| Domaine | Règle |
| --- | --- |
| Construction, démolition, recrutement, recherches, âges | coûts, durées et conditions vérifiés ; un refus ramène l'écran à l'état officiel |
| Récolte | créditée dans la limite de ce que villageois et fermes officiels ont pu rapporter |
| Marchand | offres tirées par le serveur, les mêmes sur tous les appareils, trois échanges par offre et par passage |
| Expéditions | bataille calculée par le serveur avec son propre tirage ; trajet réglé sur son horloge ; butin et survivants crédités au retour |
| Chevalier | niveau et expérience officiels ; il part en expédition et à l'assaut seulement s'il est au royaume |
| Assauts | contre un autre testeur ou un royaume d'entraînement : session ouverte par le serveur, ordres rejoués par lui, butin débité au défenseur et crédité à l'attaquant |
| Trophées et boucliers | 10 trophées par étoile ; le royaume pillé est protégé une heure ; le défenseur voit le pillage dans son journal |
| Objectifs | validés dans l'ordre, une fois chacun ; sept sur douze sont vérifiés sur l'état officiel |
| Or des combats (ennemis abattus, raid repoussé, camp détruit) | déclaré par le jeu, plafonné par le serveur : un or par seconde, 300 d'avance au plus |
| Raids subis | ressources mises à sac et bâtiments abattus sont retirés aussi du royaume officiel ; les unités tombées aussi |

Réalignement : quand plus aucune commande n'attend, l'écran est comparé à l'état officiel. Les bâtiments manquants sont ajoutés, ceux en trop retirés, les unités en trop retirées, sans déplacer le reste. Le royaume n'est rebâti en entier qu'à la première ouverture sur un appareil.

Limites connues : le serveur ne simule pas les combats du royaume (raids, ennemis), il borne ce qu'ils rapportent ; cinq objectifs sur douze ne sont pas vérifiables par lui ; un royaume d'entraînement peut être attaqué toutes les dix minutes ; la connexion par compte WarLike est prête des deux côtés mais fermée : elle attend la mise en production de la modification de WarLike Server (identité par code de testeur d'ici là).

Essais de bout en bout dans un navigateur réel, profils PC, téléphone Android et tablette émulés : `python3 tests/connecte_e2e.py` (liaison, 25 contrôles) et `python3 tests/connecte_jeu_e2e.py` (jeu, 24 contrôles).

## Comptes WarLike dans le jeu (ROE.AUTH)

Ouvert depuis le 24 décembre 2026, en mode connecté expérimental (`?connecte`).

- **Connexion et inscription** : « Se connecter avec WarLike » envoie vers WarLike Server, où le mot de passe se saisit ; « Créer un compte » ouvre sa page d'inscription. Le jeu ne voit jamais le mot de passe.
- **Profil et sessions** : identité, nombre d'appareils connectés, renommage du royaume, « Déconnecter les autres appareils », « Se déconnecter » en deux temps.
- **Reconnexion** : le même compte retrouve le même royaume, sur n'importe quel appareil (cinq au plus). Une session fermée ailleurs ramène au mode local avec un message.
- **Association d'un royaume existant** : un royaume créé par code de testeur peut être relié à un compte, seulement depuis une session ouverte sur ce royaume, et jamais à un compte qui a déjà un royaume.
- **Mode local sans compte** : inchangé. Aucun royaume local n'est envoyé au serveur ; se connecter crée ou retrouve un royaume de serveur distinct, et se déconnecter rend le royaume local tel qu'il était.

Essai : `python3 tests/connecte_compte_e2e.py` (23 contrôles) contre un faux serveur de comptes qui applique le contrat de WarLike Server. WarLike Server 0.6.0 est en production depuis le 24 décembre 2026 et la connexion par compte est ouverte ; `GET /sante` sur le Worker dit si le serveur de comptes répond. La connexion réelle d'un compte reste à essayer par le propriétaire.

## Intelligence économique (ROE.07.A)

`js/ia-eco.mjs` dirige un royaume avec les règles du joueur : elle ne paie, ne bâtit, ne forme et ne cherche que par les actions du jeu (`R.actions`, les mêmes que l'interface), et donne aux villageois les ordres d'un joueur. Elle répartit les villageois selon les pénuries, garde un minimum sur chaque ressource, loge avant d'être bloquée, suit la force des raids, rebâtit ce qui tombe, change d'âge quand ses réserves le permettent. Quatre profils : bâtisseur, équilibré, militaire, prudent.

Cohérence de l'IA : `node tools/audit-ia.mjs [heures]` relève toutes les dix secondes ce que font ses villageois (sans tâche, sur une réserve pleine, à contresens du besoin, perdus, enfermés, logements pleins). Cet audit a montré trois fautes, corrigées : elle envoyait ses villageois à la file sur les sources au pied de la base ennemie, où la garnison les tuait (jusqu'à 544 pertes en trois heures) ; elle bâtissait en anneau serré et finissait par s'emmurer derrière ses propres maisons ; elle abandonnait un changement de poste dès que la ressource la plus demandée n'avait plus de source. Elle garde maintenant des rues (une rangée sur trois), évite les sources à moins de neuf cases de la base ennemie, replie les villageois menacés derrière le donjon, envoie l'armée au-devant des raids et loge sa population d'avance. Après correction, sur trois heures : 0 à 8 villageois perdus selon le profil, logements jamais pleins, jamais enfermée. Reste 12 à 21 % du travail fait sur une réserve pleine en fin de partie, quand presque tout déborde et qu'il n'y a plus rien à acheter (ROE.06.FIN).

### Villageois autonomes

Un villageois resté sans tâche trois secondes se met de lui-même au travail : il choisit la ressource la plus basse par rapport à sa réserve (ceux qui y travaillent déjà comptent, pour qu'ils se répartissent), prend une ferme libre pour la nourriture, sinon une source proche du donjon, jamais au pied de la base ennemie ni à côté d'assaillants. Un ordre du joueur n'est jamais remplacé ; si toutes les réserves sont pleines, ils se reposent. Réglage dans le menu (« Villageois autonomes », activé par défaut, gardé dans le navigateur). Le moteur du serveur et les rejeux d'assauts ne l'utilisent pas. Essais : `node tests/autonomie.test.mjs`.

### Menu de test (`?triche`)

`index.html?triche` ajoute un bouton « Test » : ressources (+1 000, remplir, vider), unités (villageois, lanciers, archers, catapultes, soins, niveau du chevalier), royaume (finir chantiers, formations et recherches en cours, toutes les recherches, âge suivant, carte révélée), ennemis (déclencher un raid, chasser les assaillants), absence simulée (1, 8 ou 24 h) et vitesse du jeu (×1 à ×10). Sans `?triche`, rien n'est chargé. Les outils ne servent que dans le royaume hors ligne : ils sont refusés dans le royaume en ligne, en mode connecté et pendant un assaut, pour ne pas fausser le jeu des autres joueurs. Un royaume qui s'en est servi garde la marque `triche` dans sa sauvegarde. Les unités ajoutées ne tiennent pas compte des logements : bâtir des maisons avant de former d'autres unités. Essais : `python3 tests/triche_e2e.py` (23 contrôles).

Elle commerce avec le marchand de passage (surplus contre pénurie, jamais l'inverse). Première version : elle n'explore pas la carte du monde et n'anime pas encore les civilisations adverses (ROE.07). Elle sert aujourd'hui à simuler la progression. Essai : `node tests/ia.test.mjs` (41 contrôles).

## Équilibrage économique (ROE.06)

Deux rapports, produits à partir du moteur du jeu.

- [docs/equilibrage.md](docs/equilibrage.md), par `node tools/equilibrage.mjs` : rendement réel des villageois, coûts rapportés au rendement, taux et plafonds hors ligne comparés sur un modèle de revenu.
- [docs/progression.md](docs/progression.md), par `node tools/progression.mjs` : parties jouées par l'intelligence économique, en continu (30 minutes, 1 heure, 8 heures, quatre profils) et par sessions quotidiennes (24 heures, 7 jours, 30 jours, deux réglages hors ligne).

Réglages tirés de ces mesures :

- **Prime de raid** : elle s'arrête à la douzième vague, là où les raids cessent de grossir (elle montait sans fin, et l'or avec elle).
- **Capacité de stockage** : 2 000 par ressource à l'âge I, plus 1 500 par âge ; une scierie ajoute 2 000 de bois, une carrière 1 500 de pierre et d'or, une ferme 500 de nourriture. Au-delà, les récoltes ne rentrent plus ; la pastille de la ressource passe en doré avec la mention « max », et un toucher donne le stock, la capacité et ce qui l'agrandit. Rien d'autre n'est limité (butins, primes, cadeaux, échanges), et un stock déjà supérieur n'est jamais repris : les sauvegardes existantes ne perdent rien.
- **Entretien des armées** : lancier et archer mangent 2 de nourriture par minute de jeu, la catapulte 4. Jamais pendant une absence, jamais sous une réserve de 100 de nourriture gardée pour former des villageois, et aucun soldat ne part.

En mode connecté, le serveur applique les mêmes règles avec ses propres chiffres. Essai : `node tests/regulateurs.test.mjs` (67 contrôles).

Ce que les parties simulées montrent : le dernier âge est atteint en une heure environ ; ensuite les stocks s'accumulent sans emploi ; la pierre finit par manquer (le marchand permet de la compenser : depuis que l'intelligence économique commerce, les quatre profils atteignent le dernier âge) ; et il n'y a toujours rien à acheter en fin de partie. Les réserves, elles, sont maintenant bornées : de 32 000 à 45 000 après 8 heures, dont les deux tiers d'or, contre 47 000 à 177 000 avant.

## Événements de saison (ROE.EVENT)

Un événement est une entrée du tableau `EVENTS` de `js/game.js` : dates, décor (teintes du sol, arbres de remplacement, monument devant le donjon, météo), objectifs, récompenses et textes. `js/evenement.js` affiche n'importe quel événement sans en connaître aucun. Les décorations sont produites par `tools/gen_assets.py` et restent dans `assets/sprites`, pour resservir.

Premier événement : **Noël au royaume**, du 20 décembre au 6 janvier, pour tous les joueurs et dans tous les modes. Royaume sous la neige, arbres enneigés, sapin décoré devant le donjon, et trois cadeaux à gagner en jouant (rentrer 150 de bois, rentrer 150 de nourriture, former 3 unités), une fois par hiver, sans limite de jour.

En mode connecté, le serveur tient ses propres compteurs : récoltes qu'il a lui-même créditées, formations qu'il a lui-même menées à terme. Un objectif n'est validé que sur ces compteurs ; ceux du navigateur ne comptent pas, et le panneau affiche la progression officielle.

Les rendez-vous à venir sont préparés dans le tableau `CALENDRIER` de `js/game.js` (fiches : nom, thème, dates) : Nouvel An, printemps, Pâques, été, Halloween, anniversaire WarLike, fêtes des civilisations. Une fiche ne s'active pas ; elle devient un événement quand son décor et ses objectifs sont écrits. Chaque événement revient seul chaque année à ses dates. Deux événements ne peuvent pas se chevaucher (un essai le vérifie).

Le décor ne change ni les règles ni les combats. `?evenement=non` le retire, `?evenement=noel` le montre hors saison. Essais : `node tests/evenement.test.mjs` (dates et définitions) et `python3 tests/evenement_e2e.py` (18 contrôles en navigateur).

## Progression hors ligne (ROE.05)

Navigateur fermé, les villageois restés à la récolte et les fermes produisent au ralenti : 1 % de leur cadence de pointe, à partir de 5 minutes d'absence et pour 8 heures au plus. Trois villageois au bois pendant deux heures rapportent 270 de bois. Chantiers, formations, recherches et expéditions avancent comme avant. Aucun raid pendant l'absence. Le gain est annoncé au retour.

En mode connecté, c'est le serveur qui crédite l'absence, d'après son horloge, les villageois et les fermes officiels, et la répartition observée lors de la dernière récolte créditée. Une attaque subie ne compte pas comme une présence. Essai : `python3 tests/hors_ligne_e2e.py` (11 contrôles). Les valeurs sont un premier réglage, à revoir avec l'équilibrage (ROE.06).

## Non-régression automatique

`node tools/regression.mjs` enchaîne toutes les suites (moteur, rejeu, service 0.9.1, Worker, migration, audit, scénarios du jeu, duel, mode connecté) et affiche un bilan. `--rapide` saute les parcours en navigateur. La même commande tourne sur GitHub à chaque envoi sur `main` (`.github/workflows/regression.yml`), contre un Worker local et sans aucun secret.

Feuille de route : [ROADMAP.md](ROADMAP.md).

## Worker expérimental

`worker/` contient `warlike-riseofempire-runtime`, un service d'assauts à part du site, en phase d'essai : verrou atomique des royaumes et transactions dans un Durable Object à stockage SQLite, avec le même moteur que le jeu. Le site ne l'appelle pas encore. Voir `worker/README.md`.
