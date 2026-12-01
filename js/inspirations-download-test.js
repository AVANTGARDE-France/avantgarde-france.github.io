/* AVANT-GARDE — ÉTAPE 1 : EXTRACTION YOUTUBE VIA NOTUBE
   Aucun moteur de décoration ni de partage n'est lancé ici.
   Le bouton ouvre NoTube et copie l'URL de la vidéo pour la convertir en MP4.
*/
(() => {
  "use strict";
  const button = document.getElementById("inspirationDownloadTestButton");
  const modal = document.getElementById("projectModal");
  const source = document.getElementById("projectModalFront");
  const statusNode = document.getElementById("inspirationShareStatus");
  if (!button || !modal || !source) return;

  const refreshVisibility = () => {
    const media = source.querySelector(".project-card-image-wrap[data-inspiration-media-url]");
    const url = media?.dataset.inspirationMediaUrl || "";
    button.hidden = !/(?:youtube\\.com|youtu\\.be)/i.test(url);
  };
  new MutationObserver(refreshVisibility).observe(source, {
    childList: true, subtree: true, attributes: true
  });
  new MutationObserver(refreshVisibility).observe(modal, {
    attributes: true, attributeFilter: ["class", "data-card-stage"]
  });
  refreshVisibility();

  const status = message => {
    if (!statusNode) return;
    statusNode.textContent = message;
    statusNode.classList.add("visible");
  };

  button.addEventListener("click", async () => {
    if (!modal.classList.contains("open") || modal.dataset.cardStage !== "VERSO") {
      status("Retourne la carte pour afficher son verso, puis relance l’extraction.");
      return;
    }
    const media = source.querySelector(".project-card-image-wrap[data-inspiration-media-url]");
    const videoUrl = media?.dataset.inspirationMediaUrl || "";
    if (!/(?:youtube\\.com|youtu\\.be)/i.test(videoUrl)) {
      status("Cette carte ne contient pas de lien YouTube reconnu.");
      return;
    }

    // Open synchronously from the click so Safari does not block the new tab.
    const tab = window.open("https://notube.video/", "_blank", "noopener");
    if (!tab) {
      status("Safari a bloqué l’ouverture de NoTube. Autorise les fenêtres surgissantes pour ce site, puis réessaie.");
      return;
    }

    let copied = false;
    try {
      await navigator.clipboard.writeText(videoUrl);
      copied = true;
    } catch (error) {
      // Clipboard access may be unavailable in some browser contexts.
      const field = document.createElement("textarea");
      field.value = videoUrl;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      try { copied = document.execCommand("copy"); } catch (_) {}
      field.remove();
    }

    if (copied) {
      status("NoTube est ouvert et le lien YouTube est copié. Dans NoTube, colle le lien, choisis MP4, puis lance la conversion et le téléchargement.");
    } else {
      status("NoTube est ouvert. Copie ce lien YouTube depuis la carte et colle-le dans NoTube : " + videoUrl);
    }
    button.textContent = "NoTube ouvert";
    setTimeout(() => { button.textContent = "Extraire MP4"; }, 4000);
  });

  button.textContent = "Extraire MP4";
})();
