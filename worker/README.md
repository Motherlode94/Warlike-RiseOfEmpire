# warlike-riseofempire-runtime

Service d'assauts de Rise of Empire, en phase expérimentale. Un Durable Object à stockage SQLite tient les royaumes, les sessions d'assaut et le grand livre du butin ; il rejoue les assauts avec le moteur du jeu (`../server/roe-sim.js`, fabriqué à partir de `../js/game.js`).

Ce Worker est indépendant du site : le site Cloudflare Pages et ses fonctions ne l'appellent pas. Il n'accepte que des royaumes d'essai (identifiants `test-…`) et aucune donnée de joueur n'y est connectée.

## Contenu

| Fichier | Rôle |
| --- | --- |
| `wrangler.toml` | Configuration : nom, Durable Object `Monde`, migration `v1` (classe SQLite), journaux d'exécution |
| `src/index.mjs` | Entrée : état public, page de diagnostic, contrôle du jeton |
| `src/monde.mjs` | Le Durable Object : verrou atomique, transactions, rejeu |
| `src/economie.mjs` | Règles de l'économie autoritaire, sans stockage |
| `src/certif.js` | La suite de certification, la même en local et sur Cloudflare |
| `src/diag.html` | La page de diagnostic |
| `test/monde.test.mjs` | Lance le Worker en local et joue la certification |

## Commandes (dans `worker/`)

    npm ci
    npm test         # moteur à jour, puis certification complète dans le moteur d'exécution Cloudflare en local
    npm run test:migration   # répétition locale de la migration sur des fiches factices
    npm run build    # vérifie que le Worker se compile, sans rien déployer
    npm run deploy   # déploiement à la main (demande d'être connecté à Cloudflare) ; sinon Cloudflare déploie à chaque envoi sur main

## Routes

| Route | Accès |
| --- | --- |
| `GET /` | Public : nom du service et phase |
| `GET /diag` | Public : page de diagnostic, sans aucun secret |
| `POST /diag/<opération>` | Jeton obligatoire, en-tête `Authorization: Bearer …` |

Sans le secret `DIAG_TOKEN` (24 caractères au moins), toutes les opérations répondent 503. Le jeton se saisit dans Cloudflare, jamais dans le dépôt.

## Certification

La suite (`src/certif.js`) est découpée en scénarios indépendants. Chaque passage crée ses propres royaumes d'essai sous un préfixe unique et ne supprime rien. Une exception dans un scénario est capturée et notée ; les autres continuent. Chaque contrôle échoué affiche ce qui était attendu et ce qui a été obtenu. La page permet de relancer seulement les scénarios échoués.

Les réponses du Worker sont validées avant d'être lues : une réponse sans état officiel donne « réponse inattendue du Worker », avec le statut et le message reçus.

### Vérifier la persistance après un redéploiement

1. Sur `/diag`, cliquer **Poser un marqueur** : un jeton unique est écrit dans le stockage, avec la version du Worker qui l'a posé.
2. Redéployer le Worker (nouvel envoi sur `main`, ou nouvelle exécution du déploiement dans Cloudflare).
3. Cliquer **Vérifier le marqueur**. La persistance est confirmée si le jeton est retrouvé, dans le même stockage, par une version différente du Worker.

Le marqueur et le repère d'identité du stockage vivent dans une table que la purge ne touche jamais. La purge elle-même n'existe que derrière le bouton, avec confirmation.

### Lots de commandes et appareils multiples

Chaque lot porte un identifiant choisi par l'appareil et la version d'état qu'il croit courante.

| Cas | Réponse du serveur |
| --- | --- |
| Version à jour | 200, nouvel état officiel |
| Un autre appareil a joué entre-temps | 409 avec `conflit: true` et l'état officiel ; l'appareil se recale puis renvoie sa propre commande |
| Même lot renvoyé (réponse perdue, navigateur fermé, autre appareil) | 200, la réponse d'origine, marquée `rejoue: true`, sans nouvel effet |

## Économie autoritaire (ROE.04h, en essai)

Le navigateur envoie des commandes, le serveur valide et garde l'état officiel (`src/economie.mjs`). Les coûts, durées, âges et plafonds viennent du moteur du jeu, pas d'une copie.

| Commande | Ce que le serveur vérifie |
| --- | --- |
| `recolte` | Montant borné par ce que les villageois et les fermes ont pu produire, sur 150 s au plus |
| `construire` | Bâtiment permis à cet âge, emplacement libre et dans la carte, coût payé |
| `former` | Bon bâtiment, âge, population, coût ; l'unité n'arrive qu'à la fin du délai |
| `rechercher` | Bon bâtiment, âge, pas de doublon, une recherche par bâtiment, coût |
| `age` | Coût payé, un seul passage à la fois, délai respecté |
| `demolir` | Bâtiment existant et inoccupé |

Un lot de commandes est tout ou rien. Chaque lot porte la version d'état que l'appareil croit courante : si un autre appareil a joué entre-temps, ou si le lot est rejoué, il est refusé et l'état officiel est renvoyé. Chaque opération acceptée laisse une ligne au grand livre économique, dont la somme redonne les stocks.

| `echange` | Le serveur recalcule l'offre du marchand ; le navigateur ne fournit que son numéro. Trois prises par offre et par passage de dix minutes |
| `expedition` | Troupes présentes dans le royaume officiel, lieu existant et peuplé ; la bataille est calculée par le serveur avec son propre tirage |

Les offres du marchand, la carte du monde et les batailles d'expédition viennent du moteur du jeu (`offresMarchand`, `carte`, `expedition`). Une expédition retire les troupes au départ ; survivants et butin ne reviennent qu'à l'heure du retour.

### Armées officielles dans les assauts

Un assaut part avec des troupes prises dans le royaume officiel de l'attaquant : elles en sortent à l'ouverture de la session et les survivants du rejeu y rentrent à la conclusion. Abandon ou session expirée : l'armée rentre entière. Le butin est débité des stocks officiels de la cible et crédité à ceux de l'attaquant dans la même transaction, avec une ligne au grand livre de chacun.

### Intégrité globale

L'opération `integrite` relit tous les royaumes d'un préfixe et vérifie que la somme du grand livre redonne les stocks, qu'aucune valeur n'est négative, que le butin débité égale le butin crédité et qu'aucune session n'est inscrite deux fois.

Pas encore fait : le branchement du jeu sur ce service, l'expérience du chevalier, les ressources protégées du pillage (ROE.05).

## Migration KV vers SQLite (préparation)

| Opération | Effet |
| --- | --- |
| `migration/simuler` | Lit le KV, contrôle chaque fiche, n'écrit rien |
| `migration/sauvegarde` | Renvoie la copie intégrale du KV, jetons compris : à garder hors du dépôt |
| `migration/executer` | Refusée tant que la variable `MIGRATION` ne vaut pas `autorisee` dans Cloudflare |
| `migration/verifier` | Compare chaque fiche migrée à celle du KV, empreinte par empreinte |
| `migration/annuler` | Retire de SQLite tout ce qui vient de la migration |

La migration ne modifie jamais le KV : le retour arrière consiste à lancer `annuler` et à laisser le site sur son service actuel. Ordre prévu le jour venu : `simuler`, `sauvegarde`, pose de la variable, `executer`, `verifier`, retrait de la variable. `npm run test:migration` répète toute la séquence en local sur des fiches factices.

## Un seul objet, ou plusieurs

Aujourd'hui un seul objet tient tout le monde. Il traite ses requêtes une à une : c'est ce qui rend verrous et transactions atomiques sans effort. Mesuré sur Cloudflare le 24 décembre 2026 : 50 assauts conclus au même instant en 2,3 s, soit une vingtaine par seconde. Le quota gratuit de 100 000 requêtes par jour sera atteint bien avant cette cadence.

Si la charge l'exigeait, la répartition se ferait par groupes de royaumes, un objet par groupe. Une transaction ne peut pas couvrir deux objets ; la règle serait donc : le verrou et le débit vivent dans l'objet de la cible, et le crédit de l'attaquant est rejoué jusqu'à réussite, marqué par l'identifiant de session pour n'être compté qu'une fois. Cette répartition n'est pas développée : elle ne le sera qu'avec une certification propre.

## Dépendances

`package-lock.json` est versionné et l'installation se fait par `npm ci`. Le seul paquet de développement est `wrangler`. Audit du 24 décembre 2026 : les quatre alertes de sévérité élevée (sharp, undici, ws, miniflare) venaient toutes de l'émulateur `miniflare` 4, installé pour le premier prototype et jamais présent dans le Worker déployé. Il a été retiré, puisque les essais passent par `wrangler dev` ; `npm audit` ne signale plus rien. Aucun `npm audit fix --force` n'a été lancé.

## Temps : ce qui se mesure, et où

| Grandeur | Où la lire |
| --- | --- |
| CPU du Worker frontal | Journaux Cloudflare du Worker, exécutions « stateless » : 0 à 1 ms, il ne fait que passer la requête |
| CPU du Durable Object | Journaux Cloudflare, exécutions de l'objet `Monde`. Chaque conclusion d'assaut y écrit `{"roe":"conclure",…}` : la ligne qui porte ce message affiche le temps CPU natif du rejeu |
| Temps de réponse HTTP | Mesuré par la certification, depuis le navigateur |
| Attente et contention | L'objet traite ses requêtes une à une : sous charge, le temps de réponse d'une requête est la somme des calculs passés avant elle |
| Transactions SQLite | Opération `profil` : lectures des deux royaumes et transaction complète d'une conclusion, rejouées à blanc puis annulées |

Le code ne peut pas lire le CPU natif. Sur Cloudflare l'horloge d'un Worker est figée pendant un calcul, et un simple minuteur ne la remet pas à l'heure : la première instrumentation rendait 0 ms partout. La mesure actuelle encadre chaque phase par une lecture du KV, qui est une vraie entrée-sortie. Si l'horloge reste figée malgré cela, le scénario est déclaré non concluant, jamais réussi.

Mesures locales du 24 décembre 2026, charge identique (carte fixe pour les royaumes d'essai) : rejeu médian 26 ms ; lectures 0,05 ms ; transaction complète d'une conclusion 0,15 ms ; 50 assauts simultanés 1,1 s ; 20 simultanés, trois passages : 453, 454, 444 ms. Le rejeu représente plus de 98 % du temps, le stockage moins de 1 %.


## Certification expérimentale ROE.04 : close le 24 décembre 2026

Résultats relevés sur Cloudflare (offre gratuite), par le propriétaire du compte :

| Mesure | Résultat |
| --- | --- |
| Contrôles | 152 réussis sur 152 |
| Scénarios | 19 réussis sur 19 |
| Royaumes d'essai audités | 371, aucun écart économique |
| Butin | 431 568 débités, 431 568 crédités |
| 50 assauts simultanés | 2 650 ms |
| Processeur natif de l'objet `Monde`, 16 conclusions | 43 à 63 ms, aucun dépassement |
| Durée totale des mêmes conclusions | 60 à 833 ms |
| Persistance après redéploiement | confirmée par le marqueur |

Ces mesures portent sur des royaumes d'essai. Aucune donnée de production n'a été migrée.

## Routes des joueurs testeurs (ROE.05-INT, version 0.10.0 expérimentale)

Le jeu, ouvert avec `?connecte`, parle au Worker par `/jeu/*`. Ces routes ne demandent jamais le jeton de diagnostic.

| Route | Rôle |
| --- | --- |
| `POST /jeu/inscrire` | crée un royaume d'essai contre le code de testeur ; renvoie un identifiant et un jeton personnel |
| `POST /jeu/etat` | état officiel du royaume |
| `POST /jeu/commandes` | lot de commandes, avec version `v` et identifiant de lot |
| `POST /jeu/marchand`, `carte`, `livre`, `cibles`, `ouvrir`, `conclure`, `abandonner` | mêmes règles que les opérations de diagnostic, limitées au royaume du jeton |

- **Code de testeur** : secret Cloudflare `CODE_TESTEUR` (12 caractères au moins). Sans lui, l'inscription répond 503. Il se pose dans Cloudflare, jamais dans le dépôt : `npx wrangler secret put CODE_TESTEUR`, ou tableau de bord, Worker, Paramètres, Variables et secrets.
- **Jeton personnel** : créé à l'inscription, seule son empreinte SHA-256 est gardée. Le royaume visé est toujours celui du jeton, quel que soit le corps de la requête.
- **Origines admises** : le site Pages du jeu et un poste de développement local.
- L'horloge de diagnostic (`now`) et les pannes simulées sont ignorées sur ces routes.
- 200 joueurs testeurs au plus. Ce sont des royaumes d'essai (`test-j-…`), séparés des royaumes en ligne de la version publique.
- **Récolte** : le serveur ne crédite que ce que les villageois et les chariots officiels ont pu rapporter depuis la dernière déclaration (150 s de réserve au plus).
- **Recensement** : le jeu déclare ses effectifs ; le serveur ne peut que les réduire, jamais les augmenter.

Les comptes WarLike Server remplaceront le code de testeur avant toute ouverture ; ce travail demande le dépôt de WarLike Server et n'est pas commencé.

### Commandes ajoutées pour le jeu connecté

| Commande | Règle du serveur |
| --- | --- |
| `echange` | offre recalculée par le serveur ; trois par offre et par passage |
| `expedition` | bataille calculée ici ; l'effet renvoie le numéro de la marche |
| `quete` | dans l'ordre, une fois ; prime lue dans le moteur ; conditions vérifiées quand l'état officiel le permet |
| `prime` | or des combats, plafonné : un or par seconde, 300 d'avance au plus |
| `perte` | ressources mises à sac par un raid, dans la limite des stocks |
| `ruine` | bâtiment abattu, sans remboursement, avec ses formations et recherches |
| `refugie` | un villageois, seulement si le royaume n'en a plus et ne peut pas en former |

`/jeu/ouvrir` accepte `entrainement` (niveau 1 à 4) à la place de `cible` : pas de royaume pillé, pas de trophée, pas de bouclier, butin fixé par le niveau, dix minutes entre deux assauts du même niveau. `hero: true` emmène le chevalier s'il est au royaume. `/jeu/etat` renvoie aussi les cinq derniers pillages subis.

`/diag/doter` (jeton de diagnostic) donne des ressources, des troupes ou un âge à un royaume d'essai, pour les essais automatiques ; l'opération est inscrite au grand livre.

### Connexion par compte WarLike (préparée, fermée par défaut)

`POST /jeu/compte` reçoit le bearer que le navigateur a obtenu de WarLike Server (parcours PKCE, application `riseofempire`). Le Worker le vérifie lui-même par `GET /api/riseofempire/me`, sans entête Origin, puis l'oublie : il n'est ni gardé ni journalisé. Le royaume est rattaché à l'empreinte de l'identifiant du compte ; une nouvelle connexion du même compte retrouve le même royaume et reçoit un jeton de plus (cinq appareils au plus). `POST /jeu/acces` dit ce qui est ouvert (code de testeur, comptes).

La route répond 503 tant que la variable `COMPTES_URL` n'est pas posée. Seule `https://warlike-server.pages.dev` est admise (ou un poste local pour les essais). À n'ouvrir qu'après la mise en production, côté WarLike Server, de la branche `rise-of-empire-access` et de sa migration 0020.

Essai : `python3 tests/connecte_compte_e2e.py` (11 contrôles) contre un faux serveur de comptes local qui applique le même contrat. Ce n'est pas un essai contre WarLike Server.

### Événements de saison et progression hors ligne

- Compteurs officiels (`etat.stat`) : récoltes créditées par le serveur et formations menées à terme par lui. La commande `evenement` (`id`, `n`) n'accorde une récompense que si ces compteurs atteignent l'objectif, pendant l'événement, une fois par édition (`etat.ev`).
- Progression hors ligne : à chaque appel d'un joueur, son dernier passage est noté (`presence`). Après cinq minutes d'absence au moins, le serveur crédite l'économie au ralenti (`hors-ligne` au grand livre, `etat.absence` pour l'annonce), huit heures au plus.
- `/diag/absence` (jeton de diagnostic) recule le dernier passage d'un royaume d'essai, pour les essais automatiques.

### Profil et sessions (ROE.AUTH)

| Route | Rôle |
| --- | --- |
| `POST /jeu/profil` | nom, compte relié ou non, nombre d'appareils |
| `POST /jeu/renommer` | renomme le royaume |
| `POST /jeu/deconnecter` | ferme cette session ; avec `autres: true`, ferme toutes les autres |
| `POST /jeu/associer` | relie le royaume du jeton à un compte WarLike vérifié ; refusé si le compte ou le royaume est déjà relié |

Le royaume reste sur le serveur après une déconnexion. Un royaume sans compte relié n'est plus accessible une fois sa dernière session fermée.

### Régulateurs économiques (ROE.06)

- Capacité de stockage : `recolte` et le crédit d'absence ne dépassent pas la capacité du royaume officiel (`R.stockMaxDe`). Le travail reste compté dans `etat.stat`.
- Entretien des armées : le temps de jeu d'un joueur s'accumule à chacun de ses appels (`temps_de_jeu`, deux minutes au plus entre deux appels) ; par tranche d'une minute, l'armée officielle présente au royaume mange (`entretien` au grand livre), sans jamais entamer la réserve gardée. Rien n'est prélevé pendant une absence ni pendant un assaut.
