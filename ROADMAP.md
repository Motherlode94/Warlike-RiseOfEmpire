# Feuille de route vers la version 1.0

Version publique : 0.9.3 (événements de saison, progression hors ligne, régulateurs économiques). Version en préparation : 0.10.0 expérimentale. Les lots se traitent un par un, dans l'ordre des dépendances.

Règles permanentes : navigateur seulement (PC, Android, tablette, même priorité) ; mode hors ligne autonome ; royaumes locaux séparés des royaumes compétitifs ; aucun achat en argent réel ; couronnes gagnées seulement en jouant ; aucun avantage militaire direct ; aucune obligation de connexion quotidienne ; pas de discussion libre sans modération ; infrastructure gratuite ; aucune migration des données de production sans autorisation.

| Lot | Contenu | État | Dépend de |
| --- | --- | --- | --- |
| ROE.04 | Serveur autoritaire : assauts, verrous, économie, armées, intégrité | certifié en essai le 24 décembre 2026 (152 contrôles sur 152) | |
| ROE.05-INT | Branchement du jeu au serveur autoritaire (0.10.0 expérimentale) | en cours | ROE.04 |
| ROE.05 | Progression hors ligne | fait en local et en mode connecté (crédit par le serveur) ; valeurs à régler en ROE.06 | ROE.05-INT |
| ROE.EVENT | Événements de saison réutilisables | système en place, Noël livré ; les autres événements viendront un par un, sans interrompre le gameplay | ROE.05-INT |
| ROE.AUTH | Comptes WarLike : connexion, profil, sessions, association d'un royaume | pull request 79 fusionnée par le propriétaire, WarLike Server 0.6.0 en production, connexion ouverte dans le jeu ; reste l'essai réel d'un compte | ROE.05-INT |
| ROE.06 | Équilibrage économique | mesures et parties simulées faites ; premiers réglages : prime de raid plafonnée, capacité de stockage, entretien des armées ; restent les dépenses de fin de partie et la rareté de la pierre | ROE.05 |
| ROE.06b | Équilibrage militaire | à faire | ROE.06 |
| ROE.07.A | Intelligence artificielle économique (mêmes règles que le joueur, plusieurs profils) | première version faite, cohérence auditée et corrigée (`tools/audit-ia.mjs` : plus de villageois envoyés à la garnison ennemie, plus de royaume emmuré, replis et rues) (`js/ia-eco.mjs`, quatre profils, commerce avec le marchand) ; restent la carte du monde et son emploi par les civilisations | ROE.06 étape 1 |
| ROE.07 | Intelligence militaire et stratégique des civilisations | à faire | ROE.07.A |
| ROE.EVENT.02 | Calendrier des événements | fiches préparées dans le jeu (`CALENDRIER`) ; missions à écrire une par une | ROE.EVENT |
| ROE.08 à ROE.19 | Rétention, couronnes, social, saisons, certification finale | à faire, détail dans la feuille de suivi | ROE.05 à ROE.07 |

## ROE.05-INT, point par point

| Point | Fait | Reste |
| --- | --- | --- |
| INT.01 Couche API, modes séparés | `js/connecte.js`, chargé seulement avec `?connecte` ; royaumes d'essai seulement | |
| INT.02 Synchronisation | ressources, constructions, recrutement, recherches, âges, marchand, expéditions, chevalier, assauts, trophées, boucliers, objectifs, primes de combat, pertes aux raids ; réalignement des bâtiments et des unités | simulation des raids côté serveur (aujourd'hui bornés, pas rejoués) |
| INT.03 Résilience | reconnexion, conflits de version, lots idempotents, reprise après fermeture, file d'attente, serveur indisponible, pas de duplication | |
| INT.04 Identité | code de testeur, jeton personnel, aucun jeton de diagnostic dans le client | connexion par compte WarLike : code prêt côté jeu (fermé) et côté WarLike Server (pull request 79 en brouillon, authentification commune aux jeux WarLike, non fusionnée) ; reste la mise en production de WarLike Server, sur décision du propriétaire |
| INT.05 Interface | pastille (état, attente, trophées, bouclier) et panneau (liaison, royaume officiel, journal) | |
| INT.06 Certification | non-régression automatique : dix suites, dont 49 contrôles de parcours en navigateur | charge mixte et quotas sur Cloudflare ; appareils réels |

## ROE.EVENT, calendrier prévu

Vision à long terme du propriétaire : chacun des trois jeux WarLike aura peu à peu son propre calendrier d'événements, sur les mêmes rendez-vous de l'année. Ce dépôt ne porte que la colonne Rise of Empire ; Tactical et Rapid Rescue ont leurs propres dépôts.

| Rendez-vous | Rise of Empire | Tactical | Rapid Rescue |
| --- | --- | --- | --- |
| Noël | Royaume enneigé | Champs de bataille hivernaux | Sauvetage polaire |
| Nouvel An | Festival royal | Opérations spéciales | Courses festives |
| Printemps | Festival des récoltes | Cartes printanières | Rivières et crues |
| Été | Tournoi royal | Cartes désertiques | Sauvetage tropical |
| Halloween | Royaume maudit | Missions nocturnes | Îles mystérieuses |
| Anniversaire WarLike | Récompenses exclusives | Missions commémoratives | Défis spéciaux |

État pour Rise of Empire :

| Événement | Période envisagée | État |
| --- | --- | --- |
| Noël : royaume enneigé | 20 décembre au 6 janvier | livré |
| Nouvel An : festival royal | à placer sans chevaucher Noël | à faire |
| Printemps : festival des récoltes | mars à avril | à faire |
| Pâques | date mobile | à faire |
| Été : tournoi royal | juillet à août | à faire |
| Halloween : royaume maudit | fin octobre | à faire |
| Anniversaire WarLike : récompenses exclusives | date à fixer par le propriétaire | à faire |
| Événements propres aux civilisations | après ROE.07 | à faire |

Les événements se développent un par un, sans interrompre les chantiers de gameplay. Une récompense « exclusive » reste cosmétique ou économique : aucun avantage militaire direct.
