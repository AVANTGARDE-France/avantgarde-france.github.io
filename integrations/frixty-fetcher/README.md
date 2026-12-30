# Installation Frixty Fetcher pour le partage vidéo Avant-gardE

Le partage vidéo YouTube depuis un ordinateur utilise Frixty Fetcher et yt-dlp en local. La vidéo ne transite pas par les serveurs Avant-gardE et aucun quota d'API n'est consommé.

## Installation Windows

Depuis le dialogue affiché par le bouton « Partager via PC », télécharge le seul fichier `install-frixty-avantgarde.ps1`.

1. Fais un clic droit sur le fichier téléchargé et choisis **Exécuter avec PowerShell**.
2. Le script télécharge le programme officiel Frixty (environ 232 Mo) et les sources de son extension directement depuis le dépôt GitHub de son développeur.
3. Il vérifie l'empreinte SHA-256 du programme, ajoute le pont Avant-gardE à l'extension officielle, puis installe le moteur local dans ton profil Windows.
4. Dans Edge, active **Mode développeur**, clique sur **Charger l'extension non empaquetée** et sélectionne le dossier ouvert automatiquement par le script.
5. Recharge Avant-gardE.

L'installateur Frixty peut afficher un avertissement Windows SmartScreen : le binaire amont est actuellement non signé. Le script vérifie son empreinte SHA-256 avant de le lancer. Ne désactive pas SmartScreen ni Defender.

## Limite imposée par Edge

Edge ne permet pas à un site web d'installer silencieusement une extension. L'activation du Mode développeur et le chargement du dossier doivent donc être confirmés manuellement. Le script prépare le reste et ouvre directement la page Edge ainsi que le dossier de l'extension.

## Utilisation

Sur une carte vidéo YouTube validée, clique sur « Partager via PC ». Frixty reçoit l'adresse YouTube et lance son parcours natif. Pour télécharger directement sans sélectionner les formats dans la fenêtre Frixty, son réglage YouTube doit être sur **Téléchargement intégré**. Une fois le MP4 enregistré, reclique sur « Partager via PC » et sélectionne le fichier : le montage HTML Avant-gardE et le partage social habituel reprennent.

Les branches GIF, image et mobile ne sont pas modifiées.

## Distribution et bande passante

Avant-gardE héberge le petit script PowerShell et le pont. Le moteur (environ 232 Mo) et l'archive de l'extension sont téléchargés depuis GitHub, chez le développeur Frixty, et non depuis l'hébergement Avant-gardE.

## Références officielles

- [Frixty Fetcher — dépôt et instructions](https://github.com/ilobaak/frixty-fetcher)
- [Dernière version Frixty](https://github.com/ilobaak/frixty-fetcher/releases/latest)
