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

Pas encore couverts : échanges avec le marchand, expéditions, et le lien entre l'armée d'un assaut et l'état officiel.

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

## Lire le temps de calcul réel

Le code ne peut pas le mesurer : sur Cloudflare, l'horloge d'un Worker n'avance pas pendant un calcul. Il se lit dans le tableau de bord, sur la page du Worker, onglet des journaux d'exécution : chaque requête y porte son temps de calcul (CPU) et sa durée. La page de diagnostic, elle, mesure les temps de réponse vus du navigateur.
