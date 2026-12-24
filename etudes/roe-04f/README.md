# ROE.04f — Prototype du verrou atomique des royaumes

Hors production : rien ici n'est branché sur le jeu.

## Le problème

Le service en ligne range ses données dans un espace KV, qui n'a ni transaction ni écriture conditionnelle. Deux requêtes simultanées peuvent lire le même état puis l'écraser l'une après l'autre : un verrou atomique y est impossible.

## Les trois architectures étudiées

| | A. Durable Object SQLite | B. Base D1 dédiée | C. Tables `roe_` dans une base partagée |
| --- | --- | --- | --- |
| Verrou atomique | Oui : un objet traite ses requêtes une à une | Oui : mise à jour conditionnelle | Oui, comme B |
| Transactions | Oui, avec retour en arrière | Oui, par lots | Oui, par lots |
| Calcul du rejeu | Dans l'objet (30 s par requête d'après la documentation, à confirmer par mesure) | Dans la fonction Pages (10 ms sur l'offre gratuite) | Comme B |
| Coût | 0 € dans les quotas gratuits | 0 € | 0 € |
| Effet sur d'autres applications | Aucun | Demande une place parmi les 10 bases de l'offre gratuite | Quota et sauvegardes partagés |
| Déploiement | Un Worker à part : Pages ne peut pas héberger de Durable Object | Liaison dans `wrangler.toml` | Liaison dans `wrangler.toml` |

Quotas gratuits des Durable Objects relevés dans la documentation Cloudflare : 100 000 requêtes par jour, 13 000 Go-s de durée par jour, 5 millions de lignes lues et 100 000 lignes écrites par jour, 5 Go de stockage, stockage SQLite seulement.

## Le prototype

`worker.mjs` : un Durable Object à stockage SQLite tient royaumes, sessions d'assaut et grand livre du butin, et rejoue les assauts avec le moteur du jeu (`server/roe-sim.js`). `test.mjs` le fait tourner dans le moteur d'exécution de Cloudflare en local.

    npm install
    npm test

Contrôles couverts :

- vingt ouvertures simultanées sur une cible : une seule passe ;
- panne provoquée au milieu d'une transaction : butin, bouclier et verrou restent comme avant ;
- douze fins d'assaut simultanées avec des journaux différents : un seul résultat, une seule ligne au grand livre, réserves et trophées concordants ;
- abandon : verrou libéré tout de suite ; session jamais conclue : verrou levé à l'expiration ;
- quinze assauts conclus en parallèle sur quinze cibles : réserves exactes partout ;
- le rejeu dans l'objet donne le même résultat que le moteur seul.

## Découpage du rejeu en plusieurs étapes

Il faudrait enregistrer l'état complet du combat entre deux requêtes (unités, ordres en cours, chemins, tirage du hasard) et le recharger à l'identique ; chaque oubli ferait diverger le serveur du navigateur. Faisable mais fragile, et inutile si le rejeu tourne dans un Durable Object. Gardé en réserve.
