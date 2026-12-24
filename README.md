# Warlike – Rise of Empire

Jeu de stratégie / gestion médiéval en vue 3/4 isométrique, pensé pour l'écran tactile : il tourne dans le navigateur et en application Android.

État : **prototype 0.3** jouable.

## Ce qui est jouable

- Carte isométrique 22 × 22 générée aléatoirement (forêts, rochers, village de départ autour du donjon).
- Commandes tactiles : glisser pour déplacer la carte, pincer pour zoomer, toucher pour sélectionner (molette à la souris).
- Quatre ressources (nourriture, bois, pierre, or) et une population limitée par les logements.
- Construction : maison, ferme, scierie, carrière, caserne, tour de guet, avec chantier et barre de progression.
- Amélioration des bâtiments jusqu'au niveau 5, démolition avec remboursement de moitié.
- Récolte directe des arbres et rochers en les touchant.
- Caserne : formation de lanciers et d'archers avec file d'attente.
- Caserne niveau 2 : catapultes, utiles contre les remparts.
- **Raids** : des brigands attaquent régulièrement le royaume ; soldats, tours de guet et donjon les combattent en temps réel, sinon ils pillent les réserves.
- **Carte du monde** (bouton en haut à droite) : onze camps de brigands et la Forteresse noire à attaquer en expédition, avec choix des troupes, temps de trajet, rapport de bataille et butin. Les camps détruits reviennent plus forts.
- Onze objectifs guidés avec récompense en or.
- Vie du village : villageois, bâtisseurs, soldats et charrettes se déplacent entre les bâtiments en les contournant ; les charrettes s'orientent dans le sens de la marche.
- Couleur de faction au choix (menu), sauvegarde automatique sur l'appareil, production pendant l'absence (1 h max).

Pas encore fait : autres joueurs et alliances, héros, recherche, son.

## Version web

Le dossier `www/` est un site statique sans dépendance, sans commande de build. Deux façons de l'héberger (Cloudflare Pages, GitHub Pages…) :

- publier le dossier `www` (réglage « Build output directory » = `www` sur Cloudflare Pages) : le jeu est à la racine du site ;
- publier la racine du dépôt : le fichier `index.html` de la racine redirige vers `www/`.

```bash
npm run serve        # en local, puis ouvrir http://localhost:8080
npm run single       # produit dist/rise-of-empire.html, un fichier unique autonome
```

## Version Android

Le projet natif est dans `android/` ; le même dossier `www/` tourne dans la WebView de l'application grâce à [Capacitor](https://capacitorjs.com).

```bash
npm ci
npx cap sync android     # copie www/ dans le projet Android, après chaque modification
npx cap open android     # ouvre Android Studio pour lancer sur un appareil ou un émulateur
```

Prérequis : Node 20+, JDK 21, Android Studio. Android 6.0 (API 23) minimum.

- Plein écran immersif et écran maintenu allumé (`MainActivity.java`).
- Le bouton retour ferme le panneau ou la fenêtre ouverte, revient de la carte du monde au royaume, puis réduit l'application.
- Le workflow `.github/workflows/android.yml` construit un APK de debug à chaque push sur `main` et à chaque pull request ; il se télécharge dans l'onglet Actions (artefact `rise-of-empire-debug-apk`).

Reste à faire avant une publication : icône et écran de lancement définitifs, signature de l'APK de release, fiche Play Store.

## Assets

Tous les sprites sont des SVG dans `www/assets/sprites/` (37 au départ) :

| Catégorie | Sprites |
| --- | --- |
| Personnages | villageois, bâtisseur, lancier, archer, chevalier, marchand |
| Ennemis et monde | brigand, brute, camp de brigands, forteresse noire (2 × 2), montagne |
| Véhicules | charrette à bras et chariot bâché (vues de face et de dos), catapulte, bélier |
| Bâtiments | donjon (2 × 2), maison, ferme, scierie, carrière, caserne, tour de guet, chantier |
| Props | sapin, chêne, rocher, tas de bois, tas de pierre, caisse, tonneau, coffre d'or, puits, feu de camp, bannière, clôture |

- Projection 2:1, tuile de 128 × 64 px, contour 3 px, aplats sans dégradé.
- La couleur de faction `#c8452f` est remplacée à la volée par le jeu.
- Bâtiments, véhicules et props sont générés par `tools/gen_assets.py` (`npm run assets`) ; modifier le script puis le relancer pour ajouter ou corriger un sprite. Les personnages et les deux ennemis sont dessinés à la main.
- `www/assets/manifest.json` décrit chaque sprite (taille, point d'ancrage, catégorie).

## Organisation

```
android/                             projet Android natif (Capacitor)
www/index.html, style.css, game.js   le jeu (canvas 2D + interface DOM)
www/assets/                          sprites et manifeste
tools/gen_assets.py                  générateur de sprites isométriques
tools/build_single.py                build en un seul fichier HTML
capacitor.config.json                configuration de l'app Android
```
