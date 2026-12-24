# Feuille de route vers la version 1.0

Version publique : 0.9.1. Version en préparation : 0.10.0 expérimentale. Les lots se traitent un par un, dans l'ordre des dépendances.

Règles permanentes : navigateur seulement (PC, Android, tablette, même priorité) ; mode hors ligne autonome ; royaumes locaux séparés des royaumes compétitifs ; aucun achat en argent réel ; couronnes gagnées seulement en jouant ; aucun avantage militaire direct ; aucune obligation de connexion quotidienne ; pas de discussion libre sans modération ; infrastructure gratuite ; aucune migration des données de production sans autorisation.

| Lot | Contenu | État | Dépend de |
| --- | --- | --- | --- |
| ROE.04 | Serveur autoritaire : assauts, verrous, économie, armées, intégrité | certifié en essai le 24 décembre 2026 (152 contrôles sur 152) | |
| ROE.05-INT | Branchement du jeu au serveur autoritaire (0.10.0 expérimentale) | en cours | ROE.04 |
| ROE.05 | Production hors connexion | à faire | ROE.05-INT |
| ROE.06 | Équilibrage économique et militaire | à faire | ROE.05-INT |
| ROE.07 | Intelligence des civilisations adverses | à faire | ROE.06 |
| ROE.08 à ROE.19 | Rétention, couronnes, social, saisons, certification finale | à faire, détail dans la feuille de suivi | ROE.05 à ROE.07 |

## ROE.05-INT, point par point

| Point | Fait | Reste |
| --- | --- | --- |
| INT.01 Couche API, modes séparés | `js/connecte.js`, chargé seulement avec `?connecte` ; royaumes d'essai seulement | |
| INT.02 Synchronisation | ressources, constructions, recrutement, recherches, âges, marchand, expéditions, chevalier, assauts, trophées, boucliers, objectifs, primes de combat, pertes aux raids ; réalignement des bâtiments et des unités | simulation des raids côté serveur (aujourd'hui bornés, pas rejoués) |
| INT.03 Résilience | reconnexion, conflits de version, lots idempotents, reprise après fermeture, file d'attente, serveur indisponible, pas de duplication | |
| INT.04 Identité | code de testeur, jeton personnel, aucun jeton de diagnostic dans le client | connexion par compte WarLike : code prêt côté jeu (fermé) et côté WarLike Server (branche `rise-of-empire-access`, non fusionnée) ; reste la mise en production de WarLike Server, sur décision du propriétaire |
| INT.05 Interface | pastille (état, attente, trophées, bouclier) et panneau (liaison, royaume officiel, journal) | |
| INT.06 Certification | non-régression automatique : dix suites, dont 49 contrôles de parcours en navigateur | charge mixte et quotas sur Cloudflare ; appareils réels |
