# Pont Avant-gardE pour Frixty Fetcher

Ce raccordement fait télécharger les vidéos YouTube localement par Frixty Fetcher (yt-dlp + FFmpeg), sans serveur Avant-gardE, sans transfert vidéo par Supabase et sans quota d'API. Il demande le meilleur MP4 combiné image + audio disponible, sans plafond de résolution.

## Installation sur le PC de test

1. Installer le programme natif Frixty Fetcher (frixtyhost, yt-dlp et FFmpeg) selon la procédure officielle de Frixty.
2. Utiliser une copie locale du dossier de l'extension Frixty Fetcher et conserver impérativement sa clé `key` existante dans `manifest.json`.
3. Ajouter `avantgarde-bridge.js` dans le dossier racine de l'extension.
4. Fusionner les entrées de `manifest-additions.json` dans le manifeste existant. Ne pas remplacer les autres permissions ou content scripts.
5. Insérer `background-bridge-snippet.js` dans `background.js`, après la déclaration de `jobs` et de `ensureHostPort` (avant ou après le listener `chrome.runtime.onConnect`).
6. Dans Edge, ouvrir `edge://extensions`, activer le mode développeur, puis charger la copie modifiée non empaquetée. Le programme natif doit autoriser l'identifiant de cette extension : conserver la clé originale est donc indispensable.

## Test

Sur Avant-gardE, ouvrir une carte vidéo YouTube validée, passer au verso et cliquer « Partager via PC ». Frixty ouvre son dialogue d'enregistrement et télécharge le meilleur MP4 combiné disponible, sans plafond de résolution. Après enregistrement, cliquer de nouveau pour sélectionner le MP4 : le montage HTML existant reprend, puis le partage social habituel.

## Limites

Chaque ordinateur doit avoir l'extension modifiée et le programme natif installés. Le site détecte l'absence du pont et signale que Frixty n'est pas disponible. Le téléchargement ne peut pas démarrer tant que le raccordement n'a pas été ajouté à l'extension locale. Les branches GIF, image et mobile ne sont pas modifiées.
