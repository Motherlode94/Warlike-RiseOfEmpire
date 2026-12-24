# warlike-riseofempire-runtime

Service d'assauts de Rise of Empire, en phase expérimentale. Un Durable Object à stockage SQLite tient les royaumes, les sessions d'assaut et le grand livre du butin ; il rejoue les assauts avec le moteur du jeu (`../server/roe-sim.js`, fabriqué à partir de `../js/game.js`).

Ce Worker est indépendant du site : le site Cloudflare Pages et ses fonctions ne l'appellent pas. Il n'accepte que des royaumes d'essai (identifiants `test-…`) et aucune donnée de joueur n'y est connectée.

## Contenu

| Fichier | Rôle |
| --- | --- |
| `wrangler.toml` | Configuration : nom, Durable Object `Monde`, migration `v1` (classe SQLite), journaux d'exécution |
| `src/index.mjs` | Entrée : état public, page de diagnostic, contrôle du jeton |
| `src/monde.mjs` | Le Durable Object : verrou atomique, transactions, rejeu |
| `src/certif.js` | La suite de certification, la même en local et sur Cloudflare |
| `src/diag.html` | La page de diagnostic |
| `test/monde.test.mjs` | Lance le Worker en local et joue la certification |

## Commandes (dans `worker/`)

    npm install
    npm test         # moteur à jour, puis certification complète dans le moteur d'exécution Cloudflare en local
    npm run build    # vérifie que le Worker se compile, sans rien déployer
    npm run deploy   # déploiement à la main (demande d'être connecté à Cloudflare) ; sinon Cloudflare déploie à chaque envoi sur main

## Routes

| Route | Accès |
| --- | --- |
| `GET /` | Public : nom du service et phase |
| `GET /diag` | Public : page de diagnostic, sans aucun secret |
| `POST /diag/<opération>` | Jeton obligatoire, en-tête `Authorization: Bearer …` |

Sans le secret `DIAG_TOKEN` (24 caractères au moins), toutes les opérations répondent 503. Le jeton se saisit dans Cloudflare, jamais dans le dépôt.

## Lire le temps de calcul réel

Le code ne peut pas le mesurer : sur Cloudflare, l'horloge d'un Worker n'avance pas pendant un calcul. Il se lit dans le tableau de bord, sur la page du Worker, onglet des journaux d'exécution : chaque requête y porte son temps de calcul (CPU) et sa durée. La page de diagnostic, elle, mesure les temps de réponse vus du navigateur.
