# Installation Frixty Fetcher pour le partage vidéo Avant-gardE

Le partage vidéo YouTube depuis un ordinateur utilise Frixty Fetcher et yt-dlp en local. La vidéo ne transite pas par les serveurs Avant-gardE et aucun quota d'API n'est consommé.

## Installation Windows simplifiée

Depuis le dialogue affiché par le bouton « Partager via PC », télécharge le seul fichier `install-frixty.cmd`, puis double-clique dessus.

1. Le lanceur récupère le préparateur PowerShell depuis Avant-gardE et l'exécute sans demander de modifier la stratégie PowerShell de Windows.
2. Le préparateur télécharge le programme officiel Frixty (environ 232 Mo) et les sources de son extension directement depuis le dépôt GitHub de son développeur.
3. Il vérifie l'empreinte SHA-256 du programme, ajoute le petit pont Avant-gardE à l'extension officielle, puis installe le moteur local dans ton profil Windows.
4. Dans Edge, active **Mode développeur**, clique sur **Charger l'extension non empaquetée** et sélectionne le dossier ouvert automatiquement par le script.
5. Recharge Avant-gardE.

L'installateur Frixty peut afficher l'avertissement Windows SmartScreen : le binaire amont est actuellement non signé. Le script vérifie son SHA-256 avant de le lancer. L'installation du moteur est par utilisateur et ne nécessite normalement pas de droits administrateur.

## Limite imposée par le navigateur

Frixty Fetcher ne possède pas de fiche Microsoft Edge Add-ons. Edge ne permet donc pas à un site web d'installer silencieusement cette extension. L'activation du Mode développeur et le chargement du dossier doivent être confirmés manuellement dans Edge. Le script prépare tout le reste et ouvre directement la bonne page ainsi que le dossier.

## Utilisation

Sur une carte vidéo YouTube validée, clique sur « Partager via PC ». Frixty reçoit l'adresse YouTube et lance son parcours natif. Pour télécharger directement sans sélectionner les formats dans la fenêtre Frixty, son réglage YouTube doit être sur **Téléchargement intégré**. Une fois le MP4 enregistré, reclique sur « Partager via PC » et sélectionne le fichier : le montage HTML Avant-gardE et le partage social habituel reprennent.

Les branches GIF, image et mobile ne sont pas modifiées.

## Distribution et bande passante

Avant-gardE héberge uniquement le petit lanceur, le préparateur PowerShell et le code du pont. Le moteur (environ 232 Mo) et l'archive de l'extension sont téléchargés depuis GitHub, chez l'éditeur de Frixty. Ces téléchargements ne consomment donc pas la bande passante de GitHub Pages Avant-gardE.

## Références officielles

- [Frixty Fetcher — dépôt et instructions](https://github.com/ilobaak/frixty-fetcher)
- [Dernière version Frixty](https://github.com/ilobaak/frixty-fetcher/releases/latest)
