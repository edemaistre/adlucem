# Gnomon · Design system 0.1 — kit pour Claude Code

Ce dossier contient tout ce qu'il faut pour remplacer l'interface actuelle de Gnomon (thèmes Épure, Pierre, Atelier) par le nouveau design system.

## Contenu

| Fichier | Rôle |
|---|---|
| `INSTRUCTIONS.md` | Le brief d'intégration : périmètre, étapes, layout, correspondance ancien/nouveau, critères d'acceptation. **À lire en premier.** |
| `DESIGN_SYSTEM.md` | La référence : jetons, typographie, composants, règles d'usage. |
| `css/gnomon.css` | La feuille de style source : jetons clair/sombre + composants `gn-*` + classes de tracé `d-*`. |
| `tokens/tokens.json` | Les mêmes jetons en JSON, plus les dimensions de layout. |
| `icons/*.svg` | Les 30 icônes (grille 24, trait 1,6) et le logo. |
| `reference/*.html` | Maquettes statiques qui utilisent `css/gnomon.css` : `expert.html`, `guide.html`, `fondations.html`, `composants.html`. À ouvrir dans un navigateur. |

## Utilisation

1. Décompressez ce dossier dans le dépôt de Gnomon, par exemple sous `design/gnomon-design-system/`.
2. Lancez Claude Code à la racine du dépôt et donnez-lui ce message :

```
Lis design/gnomon-design-system/INSTRUCTIONS.md puis DESIGN_SYSTEM.md, et ouvre les maquettes
de design/gnomon-design-system/reference/ pour voir la cible.

Commence par l'étape 0 : explore le dépôt et propose-moi un plan d'intégration
(fichiers touchés, ordre des étapes, questions ouvertes) avant d'écrire du code.
Ne modifie pas le moteur de calcul gnomonique.
```

3. Validez le plan, puis laissez-le avancer étape par étape. Chaque étape de `INSTRUCTIONS.md` peut faire l'objet d'un commit séparé.

## À savoir

- Les maquettes sont des **références visuelles**, pas du code à copier tel quel : le balisage doit être réécrit dans les composants du dépôt.
- Les maquettes n'ont pas été testées dans un navigateur avant livraison : si un détail de rendu diffère de `DESIGN_SYSTEM.md`, c'est le document qui fait foi.
- Les polices sont chargées depuis Google Fonts dans les maquettes. L'application doit les embarquer en local (voir `INSTRUCTIONS.md`, étape 1).
