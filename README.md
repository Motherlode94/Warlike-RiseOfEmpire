# Warlike – Rise of Empire

Jeu de stratégie / gestion médiéval en vue 3/4 isométrique, **jouable uniquement dans un navigateur**, sur PC et sur Android. Rien à installer.

Aucune dépendance, aucun build : HTML + Canvas 2D + JavaScript.

État : **prototype 0.4**.

## Lancer

En ligne : https://warlike-riseofempire.pages.dev/ (Cloudflare Pages publie la racine de la branche `main`).

En local : servir le dossier avec n'importe quel serveur statique, par exemple `python3 -m http.server 8080`, puis ouvrir http://localhost:8080.

## Commandes

| | Android (tactile) | PC |
| --- | --- | --- |
| Déplacer la carte | glisser | glisser à la souris, flèches ou ZQSD |
| Zoomer | pincer | molette, `+` / `-` |
| Sélectionner | toucher | clic |
| Fermer, annuler | bouton × | Échap |
| Carte du monde | bouton carte en haut à droite | touche `M` |

## Ce qui est jouable

- Royaume isométrique 22 × 22 généré aléatoirement : forêts, rochers, village autour du donjon.
- Quatre ressources (nourriture, bois, pierre, or) et une population limitée par les logements.
- Construction, amélioration jusqu'au niveau 5, démolition : maison, ferme, scierie, carrière, caserne, tour de guet.
- **Chaque personnage a un métier** :
  - les **bâtisseurs** vont sur les chantiers ; un chantier n'avance que s'il y en a un sur place, et leur nombre (2 au départ, +1 par niveau du donjon) limite les chantiers simultanés ;
  - les **villageois** coupent les arbres et minent les rochers qu'on leur désigne, puis rapportent le tout au donjon ;
  - les **charrettes** chargent la production des fermes, scieries et carrières et la livrent au donjon : rien n'entre en stock sans livraison ;
  - le **marchand** passe régulièrement et échange une ressource contre une autre ;
  - le **chevalier**, débloqué au donjon niveau 2, est un héros qui mène les expéditions, donne un bonus de dégâts et gagne des niveaux.
- **Raids** : des brigands attaquent le royaume, pillent le donjon et les convois chargés ; soldats, tours et donjon les combattent en temps réel.
- **Carte du monde** : camps de brigands et Forteresse noire à attaquer en expédition, avec choix des troupes, rapport de bataille et butin.
- Tous les personnages contournent bâtiments et arbres ; les charrettes s'orientent dans le sens de la marche.
- Onze objectifs guidés, couleur de faction au choix, sauvegarde automatique dans le navigateur, production pendant l'absence (1 h max).

Pas encore fait : autres joueurs et alliances, recherche, son.

## Tests

Ouvrir `index.html?test` (en ligne : https://warlike-riseofempire.pages.dev/?test). La page rejoue douze scénarios en accéléré sur une carte fixe et affiche « N scénarios réussis sur N ». Les scénarios sont dans `tests/scenarios.js`.

## Organisation

```
index.html            la page du jeu
css/style.css         l'interface
js/game.js            le jeu (canvas 2D + interface DOM)
assets/sprites/       37 sprites SVG, assets/manifest.json les décrit
tests/scenarios.js    scénarios de non-régression (index.html?test)
tools/gen_assets.py   générateur des sprites isométriques
```

## Assets

| Catégorie | Sprites |
| --- | --- |
| Personnages | villageois, bâtisseur, lancier, archer, chevalier, marchand |
| Ennemis et monde | brigand, brute, camp de brigands, forteresse noire (2 × 2), montagne |
| Véhicules | charrette à bras et chariot bâché (vues de face et de dos), catapulte, bélier |
| Bâtiments | donjon (2 × 2), maison, ferme, scierie, carrière, caserne, tour de guet, chantier |
| Props | sapin, chêne, rocher, tas de bois, tas de pierre, caisse, tonneau, coffre d'or, puits, feu de camp, bannière, clôture |

- Projection 2:1, tuile de 128 × 64 px, contour 3 px, aplats sans dégradé.
- La couleur de faction `#c8452f` est remplacée à la volée par le jeu.
- Bâtiments, véhicules et props sont générés par `python3 tools/gen_assets.py` ; les personnages et les deux ennemis sont dessinés à la main.
