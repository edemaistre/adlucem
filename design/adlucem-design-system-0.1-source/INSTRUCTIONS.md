# Intégrer le design system Gnomon 0.1

Brief destiné à Claude Code. Langue de l'interface : français par défaut (l'application est déjà multilingue, ne rien retirer).

## 1. Contexte

Gnomon est un logiciel de conception de cadrans solaires : web d'abord, puis applications macOS, Windows et Linux. Deux publics : les gnomonistes (mode Expert) et les amateurs (mode Guidé).

L'interface actuelle propose trois « aspects » (Épure, Pierre, Atelier). Ils sont abandonnés. Problèmes à corriger :

- les onglets de sections s'empilent sur quatre lignes dans le panneau gauche ;
- fonds texturés, bordures épaisses, dégradés, polices à empattements ou à chasse fixe pour l'interface ;
- la barre du haut mélange navigation, historique, réglages et documents sans hiérarchie ;
- le dessin du cadran occupe trop peu de place et la légende des calques prend une ligne entière.

## 2. Objectif

Remplacer toute la couche visuelle et la structure de page par le design system de ce dossier, **sans changer le comportement** : mêmes fonctions, mêmes réglages, mêmes calculs, mêmes textes (sauf mention contraire en section 6).

Cible visuelle : `reference/expert.html` et `reference/guide.html`. Référence des règles : `DESIGN_SYSTEM.md`.

## 3. Périmètre

**Dans le périmètre**
- jetons, polices, composants de base ;
- coquille de l'application (barre du haut, rail, panneau, zone de dessin, barre de temps) ;
- mode Guidé ;
- styles du tracé SVG du cadran à l'écran ;
- thème clair, thème sombre, suivi du réglage système ;
- adaptations bureau (barre de titre) et petites largeurs.

**Hors périmètre, ne pas toucher**
- le moteur de calcul gnomonique et astronomique ;
- le format de fichier `.gnomon.json` et les liens de partage ;
- le rendu des exports (PDF, SVG, DXF ou autres) : l'export garde ses propres couleurs et épaisseurs de trait, indépendantes du thème d'écran ;
- les parcours et le contenu des étapes : toute idée d'amélioration d'UX est à **proposer**, pas à appliquer.

## 4. Étapes

Un commit par étape. À la fin de chaque étape : l'application se lance, les tests existants passent.

### Étape 0 — Explorer et planifier (aucun code)
- Identifier la pile technique, le système de styles actuel, l'endroit où sont définis les trois aspects et le sélecteur « Aspect ».
- Lister les composants existants (onglets, champs, boutons, dialogue Documents, barre de temps, vues Cadran / 3D / Cadran et montre) et où ils sont utilisés.
- Repérer comment le tracé SVG reçoit ses couleurs et épaisseurs, et si l'export partage ce code.
- Produire un plan : fichiers touchés, ordre, risques, questions ouvertes (voir section 9). Attendre la validation.

### Étape 1 — Jetons et polices
- Intégrer `css/gnomon.css` dans le système de styles du dépôt. Si le dépôt utilise des modules CSS, du CSS-in-JS ou Tailwind, traduire les jetons dans ce système en gardant **les mêmes noms** (`--bg`, `--ink`, `--sun`…). Les jetons peuvent passer de `.gn` à `:root` si c'est plus simple.
- Embarquer Inter (400, 500, 600) et JetBrains Mono (400, 500) en local, en `woff2`, sous licence OFL. Aucune requête vers Google Fonts dans l'application : elle doit fonctionner hors ligne dans les versions de bureau.
- Appliquer le thème par `data-theme="light|dark"` sur l'élément racine.

### Étape 2 — Composants de base
Créer ou restyler, dans l'ordre : bouton, contrôle segmenté, champ texte, champ numérique avec unité, liste déroulante, curseur, case à cocher, interrupteur, pastille de calque, carte de choix, mesure, puce, infobulle, toast, message d'information, dialogue. Spécifications dans `DESIGN_SYSTEM.md`, rendu dans `reference/composants.html`.

Réutiliser les composants existants quand ils existent : changer leur style et leur balisage, pas leur API, sauf si elle empêche d'atteindre la cible.

### Étape 3 — Coquille du mode Expert
Appliquer la structure de la section 5. Remplacer les onglets du panneau gauche par le rail. Déplacer les éléments selon la table de la section 6.

### Étape 4 — Zone de dessin et barre de temps
- Feuille du cadran centrée sur un fond `--canvas`, ombre `--shadow-2`, largeur maximale 540 px à 100 % de zoom.
- Barre d'outils au-dessus : vues à gauche, navigation de ligne et zoom à droite.
- Calques sous la feuille, en pastilles, qui servent aussi de légende.
- Barre de temps : voir section 5.4.

### Étape 5 — Tracé SVG à l'écran
Brancher les couleurs et épaisseurs du tracé sur les jetons `--d-*` (classes `d-*` de `gnomon.css`) pour l'affichage uniquement. Les chiffres du cadran reçoivent un contour de la couleur du papier (`paint-order: stroke`) pour rester lisibles au-dessus des lignes. Vérifier que l'export n'est pas affecté.

### Étape 6 — Mode Guidé
Structure de `reference/guide.html` : étapes numérotées à gauche, une question par écran au centre, aperçu à droite. Conserver les sept étapes existantes et leur contenu.

### Étape 7 — Thèmes
- Supprimer les aspects Épure, Pierre et Atelier, leurs textures et leurs feuilles de style.
- Remplacer le sélecteur « Aspect » par un réglage à trois valeurs : Clair, Sombre, Système (`prefers-color-scheme`). Valeur par défaut : Système. Mémoriser le choix là où l'application mémorise déjà ses préférences.
- Si une URL ou un fichier enregistré contient un ancien nom d'aspect (`?theme=drafting` par exemple), l'ignorer sans erreur.
- La vue 3D lit ses couleurs de fond, de plaque et d'ombre dans les jetons.

### Étape 8 — Bureau
- La barre du haut sert de barre de titre et de poignée de fenêtre. Les boutons, champs et menus sont exclus de la zone de glissement.
- Réserver 78 px à gauche sur macOS, 138 px à droite sur Windows et Linux, rien sur le web. Exposer ces valeurs par des variables CSS (`--titlebar-inset-left`, `--titlebar-inset-right`) que l'enveloppe native renseigne.
- Si l'enveloppe native n'existe pas encore dans le dépôt, préparer seulement les variables et le signaler.

### Étape 9 — Petites largeurs
Voir section 5.5.

### Étape 10 — Accessibilité et vérification
Voir sections 7 et 8.

## 5. Structure de page

### 5.1 Vue d'ensemble (Expert, fenêtre de 1440 × 900)

```
┌────────────────────────────────────────────────────────────────────────┐
│ Barre du haut · 52 px                                                    │
├──────┬───────────────┬─────────────────────────────────────────────────┤
│ Rail │ Panneau       │ Barre d'outils du dessin · 60 px                  │
│ 92   │ 320           ├─────────────────────────────────────────────────┤
│      │               │ Zone de dessin (prend tout l'espace restant)      │
│      │               ├─────────────────────────────────────────────────┤
│      │               │ Calques · 50 px                                   │
│      │               ├─────────────────────────────────────────────────┤
│      │               │ Barre de temps · environ 118 px                   │
└──────┴───────────────┴─────────────────────────────────────────────────┘
```

Surfaces : barre du haut, panneau et barre de temps sur `--surface` ; rail sur `--bg` ; zone de dessin sur `--canvas` ; feuille sur `--paper`. Séparations : filet de 1 px `--line`, jamais d'ombre entre les zones.

La fenêtre ne défile pas en mode Expert : seul le panneau défile verticalement si son contenu dépasse.

### 5.2 Barre du haut
De gauche à droite :
1. logo et nom ;
2. filet vertical ;
3. bouton du document (nom du cadran, lieu en gris, chevron) : ouvre le dialogue Documents ;
4. au centre, contrôle segmenté Guidé / Expert ;
5. à droite : Annuler, Rétablir (boutons icône avec `aria-label` et infobulle), filet, thème, langue, Partager (secondaire), Exporter (principal).

Un seul bouton principal dans toute la fenêtre : Exporter.

### 5.3 Rail et panneau
- Rail : un bouton par section, icône de 20 px au-dessus d'un libellé de 11 px. Section active : fond `--surface`, ombre `--shadow-1`, texte `--ink`.
- Panneau : titre de section (`gn-h`), une phrase d'aide (`gn-hint`), puis les champs en colonne, espacés de 16 px. Les sous-groupes sont séparés par un filet et introduits par un sur-titre (`gn-over`). Deux champs courts liés (latitude et longitude, largeur et hauteur) partagent une ligne.
- Pied du panneau : résumé de la section en chiffres à chasse fixe à gauche, bouton vers la section suivante à droite.
- Texte d'aide : une ligne sous le champ, jamais plus de deux. Les explications longues actuelles (définition d'une ligne de déclinaison, d'un analemme) passent dans une infobulle ou un bloc repliable « En savoir plus ».

### 5.4 Barre de temps
Première ligne : bouton de date, heure légale en grand (`gn-mono`, 22 px) suivie du fuseau, curseur de la journée, puis Maintenant, Journée, Année.

- Le curseur couvre 0 h à 24 h. Une bande `--sun` à 45 % d'opacité marque l'intervalle entre lever et coucher du Soleil, **calculé par le moteur** pour la date et le lieu. Le pouce a une bordure `--sun`.
- Sous le curseur, repères 0 h, 6 h, 12 h, 18 h, 24 h en `gn-mono` 11 px.

Seconde ligne : les mesures, séparées par des filets verticaux : solaire vrai, solaire moyen, heure légale, équation du temps, hauteur, azimut, déclinaison, état de l'ombre. La valeur « solaire vrai » est en `--sun-ink` : c'est celle que lit le cadran. Toutes les autres sont en `--ink`.

### 5.5 Petites largeurs
- Sous 1100 px : le panneau devient un tiroir qui recouvre la zone de dessin, ouvert par le rail.
- Sous 720 px : le rail passe en bas de l'écran en barre horizontale défilante ; la barre du haut ne garde que le logo, le nom du document et un menu ; la barre de temps ne montre que la date, l'heure et le curseur, les mesures passent dans un panneau repliable.
- Cibles tactiles de 44 px quand le pointeur est grossier (`@media (pointer: coarse)` : `--h-control: 44px`).

### 5.6 Mode Guidé
Trois colonnes : étapes (220 px, fond `--bg`), formulaire (400 px, fond `--surface`), aperçu (reste, fond `--canvas`).

- Étapes : terminée (coche, texte `--ink-2`), en cours (fond `--surface`, pastille pleine `--ink`), à venir (`--ink-3`). Toutes cliquables.
- Formulaire : « Étape n sur 7 », question en `gn-title`, une phrase d'aide, les champs, puis en pied Retour (secondaire, à gauche) et Continuer (principal, à droite, avec le nom de l'étape suivante).
- Aperçu : la feuille, puis une carte avec la phrase en clair sur l'écart entre la montre et le cadran, le curseur de la journée et le lien « Pourquoi cet écart ? » qui ouvre la vue Cadran et montre.
- En mode Guidé, le bouton principal est Continuer ; Exporter dans la barre du haut passe en secondaire jusqu'à la dernière étape.

## 6. Correspondance ancien → nouveau

| Aujourd'hui | Devient |
|---|---|
| Onglets Lieu, Mur ou plan, Contour, Gnomon, Heure, Lignes, Mise en page | Boutons du rail, même ordre. Libellé court « Mur » pour « Mur ou plan ». |
| Onglet « Autres instruments » | Bouton du rail « Instruments ». |
| Onglet « Trouver l'orientation de mon mur » | Bouton du rail « Orientation ». Le libellé complet reste dans le titre du panneau et dans le bouton du mode Guidé. |
| Onglet « Export » | Bouton principal « Exporter » de la barre du haut, qui ouvre le même contenu dans le panneau ou dans un dialogue. |
| Bouton « Documents » | Bouton du document dans la barre du haut. |
| Boutons « Annuler » et « Rétablir » | Boutons icône. Raccourcis clavier inchangés. |
| Sélecteur « Aspect » | Réglage Clair / Sombre / Système (bouton de thème). |
| Sélecteur « Langue » | Bouton qui affiche le code de la langue et ouvre la même liste. |
| Bouton « À propos et données » | Entrée dans le menu ouvert par le bouton du document, ou dans un menu d'aide. **À confirmer avec l'utilisateur.** |
| Onglets de vue Cadran, 3D, Cadran et montre | Contrôle segmenté dans la barre d'outils du dessin. |
| Boutons +, -, Ajuster | Groupe de zoom avec le pourcentage affiché. |
| Boutons « Ligne précédente », « Ligne suivante » | Groupe avec deux chevrons et le nom de la ligne courante. `aria-label` complets conservés. |
| Cases à cocher des calques (Contour de découpe, Gravure, Heures, Déclinaison, Repères, Texte) | Pastilles sous la feuille. **Garder exactement les calques existants** : la maquette montre « Ombre » à la place de « Texte » à titre d'illustration seulement. |
| Tuiles de mesures sous la barre de temps | Seconde ligne de la barre de temps. |
| Barre empilée de la vue « Cadran et montre » | Composant « Écart cadran et montre » (voir `reference/composants.html`). |
| Fonds quadrillés, papier, rayons de soleil décoratifs | Supprimés. |

## 7. Règles

**Toujours**
- Lire les couleurs, rayons, ombres et polices dans les jetons. Aucune valeur en dur dans les composants.
- Écrire toute valeur mesurée (heure, angle, longueur, coordonnée) en `gn-mono`, avec son unité, selon les conventions de la langue (virgule décimale en français, vrai signe moins « − »).
- Utiliser de vrais éléments : `<button>`, `<a href>`, `<input>` avec `<label>`. `aria-pressed` pour les bascules, `aria-current` pour la section ou l'étape active, `aria-label` sur les boutons icône.
- Garder un anneau de focus visible : 2 px `--focus`, décalage de 2 px.
- Respecter `prefers-reduced-motion`. Les transitions durent 150 ms au plus et ne concernent que couleur, opacité et position du pouce.

**Jamais**
- De texture, de dégradé, de motif de fond, d'emoji.
- De couleur d'accent sur un élément d'interface : l'orange `--sun` est réservé à l'ombre, à l'instant présent et à l'heure solaire ; le bleu `--sky` aux courbes de date, aux messages d'information et au focus.
- De texte blanc sur fond `--sun` (contraste insuffisant). Pour un texte orange, utiliser `--sun-ink`.
- De bordure de plus de 1 px, sauf la carte de choix active et le pouce des curseurs.
- De second bouton principal dans la même fenêtre.
- De police à chasse fixe pour du texte courant ou des libellés.

## 8. Critères d'acceptation

- [ ] Plus aucune référence aux aspects Épure, Pierre, Atelier dans le code ni dans l'interface.
- [ ] À 1440 × 900 et à 1280 × 720, le mode Expert tient sans défilement de la fenêtre et les sections du rail tiennent sur une colonne.
- [ ] La feuille du cadran fait au moins 480 px de côté à 1440 × 900.
- [ ] Thèmes clair et sombre complets, vue 3D et dialogues compris ; le réglage Système suit le système en direct.
- [ ] Contraste du texte d'au moins 4,5:1 dans les deux thèmes, y compris textes d'aide et libellés de 11 px.
- [ ] Toute l'interface est utilisable au clavier ; l'ordre de tabulation suit : barre du haut, rail, panneau, dessin, barre de temps.
- [ ] Aucune requête réseau pour les polices.
- [ ] Un export fait avant et après l'intégration, avec le même document, est identique.
- [ ] Un fichier `.gnomon.json` et un lien de partage créés avant l'intégration s'ouvrent sans erreur.
- [ ] Les tests existants passent ; les tests de capture d'écran, s'il y en a, sont régénérés et relus.
- [ ] Toutes les langues existantes s'affichent sans texte coupé dans le rail et la barre du haut (prévoir le retour à la ligne des libellés du rail sur deux lignes).

## 9. Questions à poser avant de commencer

1. Où placer « À propos et données » ?
2. Le contenu de l'onglet Export s'ouvre-t-il dans le panneau ou dans un dialogue ?
3. Les exports doivent-ils garder leurs couleurs actuelles, ou adopter la palette de tracé claire (`--d-*` du thème clair) ?
4. Faut-il conserver une compatibilité avec le paramètre d'URL `?theme=` ?
5. Quelle enveloppe native est prévue pour le bureau (Tauri, Electron, autre) ?
