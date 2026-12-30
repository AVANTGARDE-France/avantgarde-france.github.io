# Pont Avant-gardE pour Frixty Fetcher

Le site envoie une demande au content script Frixty. Celui-ci réutilise la commande YouTube native déjà prise en charge par Frixty (`yt:trigger-fetch`) : le téléchargement est géré localement par Frixty et son programme natif, sans serveur Avant-gardE, sans transfert vidéo par Supabase et sans quota d'API.

## Installation sur le PC de test

1. Installer et lancer le programme natif Frixty Fetcher (frixtyhost, yt-dlp et FFmpeg) selon la procédure officielle.
2. Ouvrir la copie locale du dossier de l'extension Frixty Fetcher.
3. Ajouter le fichier `avantgarde-bridge.js` à la racine.
4. Fusionner les entrées de `manifest-additions.json` dans le manifeste existant, sans retirer les permissions ni scripts déjà présents.
5. Il n'est PAS nécessaire de modifier `background.js` : le pont utilise le message YouTube natif `yt:trigger-fetch` de Frixty.
6. Dans Edge, ouvrir `edge://extensions`, activer le mode développeur, puis recharger l'extension modifiée. Si Frixty est déjà chargé depuis un dossier, utiliser le bouton Recharger.

## Test

Sur Avant-gardE, ouvrir une carte vidéo YouTube validée, passer au verso et cliquer « Partager via PC ». Frixty déclenche son parcours YouTube natif et télécharge la meilleure version combinée disponible selon ses réglages. Une fois le fichier enregistré, revenir dans Avant-gardE et sélectionner le MP4 : le montage HTML existant reprend, puis le partage social habituel.

## Important

Le réglage « Téléchargement intégré » de Frixty pour YouTube doit être activé. Si le comportement YouTube est réglé sur « Fetch », Frixty ouvrira sa fenêtre de récupération des formats au lieu de télécharger directement. L'extension et son programme natif doivent être installés sur chaque ordinateur qui utilise ce parcours. Les branches GIF, image et mobile ne sont pas modifiées.
