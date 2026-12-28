# TDMD

Guide de progression pour Dofus 3 (Windows) : quêtes, succès, Dofus, quête de l'Ocre, métiers, multi-compte et mode guilde.

TDMD est une application de bureau construite avec [Tauri 2](https://tauri.app), React et TypeScript. Toutes les données du guide sont incluses dans l'application.

## Ce que TDMD ne fait pas

- Il ne lit pas la mémoire du jeu et ne modifie aucun fichier du jeu.
- Il n'automatise aucune action en jeu (pas de clic ni de déplacement automatique).
- Le multi-compte se limite à passer une fenêtre au premier plan quand le joueur appuie sur un raccourci qu'il a lui-même choisi.

## Installation

Télécharger `TDMD_x.y.z_x64-setup.exe` depuis les [releases](https://github.com/846877/TDMD/releases/latest). Les mises à jour suivantes s'installent depuis l'application. Désinstallation : Paramètres Windows › Applications › TDMD › Désinstaller.

## Compiler

```
npm ci
npx tauri build
```

Les installeurs officiels sont compilés par GitHub Actions (`.github/workflows/release.yml`) à partir de ce dépôt public.

## Données personnelles

Voir [PRIVACY.md](PRIVACY.md).

## Signature du code

Voir [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md).

## Licence

Code source sous licence MIT (voir [LICENSE](LICENSE)). Dofus, ses images et ses données sont la propriété d'Ankama ; TDMD est un projet de fans, non affilié à Ankama.
