# Gnomon · Design system 0.1 — référence

Source de vérité : `css/gnomon.css`. Ce document explique comment s'en servir. Rendu : `reference/fondations.html` et `reference/composants.html`.

## Principes

1. **Le cadran d'abord.** L'interface est neutre : gris et encre. La couleur appartient au tracé et à l'ombre.
2. **Deux niveaux, un seul langage.** Guidé et Expert partagent les mêmes composants ; seule la densité change.
3. **Des nombres sûrs.** Toute valeur mesurée est en chiffres à chasse fixe, avec son unité.

## Jetons de couleur

| Jeton | Clair | Sombre | Usage |
|---|---|---|---|
| `--bg` | `#F4F4F5` | `#0D0E11` | Fond de l'application, rail, colonne des étapes |
| `--surface` | `#FFFFFF` | `#17191E` | Barres, panneau, cartes, champs |
| `--well` | `#E9EAED` | `#0D0E11` | Fond en creux : contrôle segmenté, puces |
| `--canvas` | `#EEEFF1` | `#08090B` | Zone de dessin, derrière la feuille |
| `--paper` | `#FFFFFF` | `#14161A` | La feuille du cadran |
| `--line` | `#E3E4E8` | `#24272E` | Filets de séparation, bord des cartes |
| `--line-strong` | `#CDD0D6` | `#363A44` | Bord des champs, piste des curseurs |
| `--ink` | `#111318` | `#F1F2F4` | Texte principal, bouton principal, états actifs |
| `--ink-2` | `#434852` | `#B9BEC7` | Texte secondaire, libellés de champ |
| `--ink-3` | `#626975` | `#8D94A0` | Aide, unités, éléments au repos |
| `--on-ink` | `#FFFFFF` | `#0D0E11` | Texte posé sur `--ink` |
| `--sun` | `#F26A1B` | `#FF8A3D` | Ombre, instant présent, bande de jour. Jamais de texte dessus |
| `--sun-ink` | `#B8470A` | `#FF9D5C` | Texte orange : heure solaire vraie |
| `--sun-soft` | `#FFF0E6` | `#2B1A0E` | Fond de la puce « Maintenant » |
| `--sky` | `#2563EB` | `#7AA7FF` | Courbes de date, icône d'information |
| `--sky-soft` | `#E9F0FE` | `#14203A` | Fond des messages d'information |
| `--ok` | `#15803D` | `#4ADE80` | État favorable (ombre visible) |
| `--danger` | `#C62828` | `#FF6B6B` | Erreur de saisie, action destructive |
| `--focus` | `#2563EB` | `#7AA7FF` | Anneau de focus |
| `--hover`, `--press` | encre à 5 % et 9 % | blanc à 6 % et 10 % | Fonds de survol et d'appui |

### Tracé du cadran (affichage à l'écran)

| Jeton | Classe | Trait | Usage |
|---|---|---|---|
| `--d-cut` | `d-cut` | 1 | Contour de découpe, rempli de `--paper` |
| `--d-engrave` | `d-engrave` | 0,5 | Limite de gravure |
| `--d-hour` | `d-hour` | 0,8 | Lignes des heures |
| `--d-half` | `d-half` | 0,45 | Subdivisions |
| `--d-decl` | `d-decl` | 0,9 | Courbes de déclinaison |
| `--d-mark` | `d-mark` | 0,5, tirets 3 / 2,2 | Repères, sous-stylaire |
| `--d-shadow` | `d-shadow`, `d-nodus` | 2,2, bouts ronds | Ombre du style et son extrémité |
| `--d-text` | `d-text` | — | Chiffres, avec contour `--paper` de 4 |

Épaisseurs en unités du dessin (millimètres dans la maquette). Deux traits qui doivent se distinguer diffèrent aussi par la clarté ou le motif, pas seulement par la teinte.

## Typographie

Interface : **Inter** (400, 500, 600), avec `font-feature-settings: 'cv11','ss01'`. Données : **JetBrains Mono** (400, 500), chiffres tabulaires.

| Classe | Corps / interligne | Graisse | Usage |
|---|---|---|---|
| `gn-display` | 40 / 44, −0,025em | 600 | Titres de page hors application |
| `gn-title` | 20 / 26, −0,015em | 600 | Question du mode Guidé, titre de dialogue large |
| `gn-h` | 16 / 21, −0,01em | 600 | Titre de panneau, de carte, de dialogue |
| `gn-body` | 14 / 22 | 400 | Texte courant |
| (défaut) | 13 / 19 | 400, 500 pour les contrôles | Toute l'interface |
| `gn-hint` | 12 / 17 | 400 | Aide sous un champ |
| `gn-over` | 11 / 14, 0,06em, capitales | 600 | Sur-titre de groupe |
| `gn-mono` | hérite | 400 ou 500 | Heures, angles, longueurs, coordonnées |

Pas de corps inférieur à 11 px. Pas de capitales en dehors de `gn-over`.

## Forme

- **Espacement** : base 4. Échelle 4, 8, 12, 16, 20, 24, 32, 40, 48, 56. Entre deux champs : 16. Marge intérieure d'un panneau : 20. D'une carte : 20. Entre un libellé et son champ : 6.
- **Rayons** : `--r-1` 6 (contrôles), `--r-2` 10 (cartes, flottants), `--r-3` 14 (dialogues), `--r-pill` (pastilles, puces). La feuille du cadran : 2.
- **Élévation** : `--shadow-1` (contrôles, élément actif), `--shadow-2` (feuille, flottants, toasts), `--shadow-3` (dialogues). Les zones de la coquille n'ont pas d'ombre.
- **Densité** : `--h-control` vaut 36. Compact 28 (`gn-btn--sm`, barre d'outils du dessin). Tactile 44.

## Composants

Tous lisent uniquement les jetons : ils suivent le thème sans autre réglage.

### Bouton — `gn-btn`
Variantes : `gn-btn--primary` (fond `--ink`), `gn-btn--secondary` (fond `--surface`, bord `--line-strong`), sans variante (fantôme), `gn-btn--danger` (texte `--danger`). Modificateurs : `gn-btn--icon` (carré), `gn-btn--sm` (28 px). Icône de 16 px à gauche du libellé, espace de 8. Désactivé : opacité 38 %.

### Contrôle segmenté — `gn-seg`
Groupe de `<button aria-pressed>`. Deux à quatre options exclusives : mode, vue. L'option active est une plaque `--surface` avec `--shadow-1`.

### Groupe d'outils — `gn-group`
Plaque flottante qui réunit des boutons compacts : zoom, navigation de ligne.

### Pastille de calque — `gn-toggle`
`<button aria-pressed>` avec un échantillon de trait `gn-sw` coloré par le jeton du calque. Inactive : texte `--ink-3`, échantillon à 35 %.

### Champ — `gn-field`, `gn-label`, `gn-input`
Libellé au-dessus, aide `gn-hint` en dessous. Champ numérique : ajouter `gn-mono` et placer l'unité dans `gn-unit`, à l'intérieur de `gn-inwrap`. Liste déroulante : `<select class="gn-input">` dans `gn-inwrap` avec l'icône `chev`. Erreur : `aria-invalid="true"` et message `gn-error` sous le champ.

### Curseur — `gn-range`
`<input type="range">`. Variante `gn-range--time` pour la barre de temps : piste transparente posée sur une piste dessinée et la bande de jour.

### Case, interrupteur — `gn-check`, `gn-switch`
La case sert aux options d'affichage d'une liste. L'interrupteur sert à un réglage isolé qui s'applique tout de suite.

### Rail — `gn-railitem`
`<button aria-current="true">` pour la section active. Largeur du rail : 92 px.

### Étape — `gn-step`
`aria-current="step"` pour l'étape en cours, classe `is-done` pour une étape terminée (coche à la place du numéro).

### Carte de choix — `gn-choice`
`<button aria-pressed>` avec une icône de 22 px et un libellé. Deux à quatre par groupe, en grille.

### Surfaces — `gn-card`, `gn-float`, `gn-dialog`, `gn-sheet`
Carte à plat, plaque flottante, dialogue, feuille du cadran.

### Mesure — `gn-readout`
Libellé de 11 px au-dessus d'une valeur `gn-mono` de 13 px. `is-live` colore la valeur en `--sun-ink` : à réserver à l'heure solaire vraie.

### Puce — `gn-chip`, `gn-dot`
Information courte en lecture seule. `gn-chip--sun` pour l'instant présent.

### Retours — `gn-tip`, `gn-toast`, `gn-callout`
Infobulle (fond `--ink`), confirmation brève (2 à 4 secondes, en bas au centre), message d'information en ligne (fond `--sky-soft`).

### Écart cadran et montre
Total en `gn-mono` de 28 px, barre de 10 px de haut dont les segments sont proportionnels aux contributions (longitude en `--sun`, équation du temps en `--sky`), puis une ligne par contribution avec sa valeur signée.

## Icônes

Grille de 24, trait de 1,6, extrémités et jonctions rondes, couleur `currentColor`. 20 px dans le rail, 18 px dans les boutons icône, 16 px dans les boutons avec libellé. Classe `gn-ic`. Fichiers dans `icons/`. Pour une icône manquante, dessiner dans le même style plutôt que mélanger avec une autre bibliothèque.

## Logo

Cercle à l'encre, point central, ombre orange vers le bas à gauche. `icons/_logo.svg` est la version claire ; en thème sombre, le cercle et le point prennent `--ink` et l'ombre `--sun`.
