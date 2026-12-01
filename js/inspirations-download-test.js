/* AVANT-GARDE — TEST ISOLÉ DU TÉLÉCHARGEMENT MP4
   Ce bouton teste le moteur vidéo sans déclencher le partage,
   la copie du verso, l'authentification ou l'ouverture des réseaux sociaux.
*/
(() => {
  "use strict";
  const button = document.getElementById("inspirationDownloadTestButton");
  const modal = document.getElementById("projectModal");
  const source = document.getElementById("projectModalFront");
  const statusNode = document.getElementById("inspirationShareStatus");
  if (!button || !modal || !source) return;

  let busy = false;
  const refreshVisibility = () => {
    const hasVideo = !!source.querySelector(".project-card-image-wrap[data-inspiration-media-url]");
    button.hidden = !hasVideo;
  };
  new MutationObserver(refreshVisibility).observe(source, { childList: true, subtree: true, attributes: true });
  new MutationObserver(refreshVisibility).observe(modal, { attributes: true, attributeFilter: ["class", "data-card-stage"] });
  refreshVisibility();
  const status = message => {
    if (!statusNode) return;
    statusNode.textContent = message;
    statusNode.classList.add("visible");
  };
  const download = (blob, title) => {
    const name = String(title || "inspiration")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "")
      .slice(0, 55) || "inspiration";
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "avantgarde-test-" + name + ".mp4";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  };

  button.addEventListener("click", async () => {
    if (busy) return;
    if (!modal.classList.contains("open") || modal.dataset.cardStage !== "VERSO") {
      status("Ouvre le verso d’une carte Inspiration avant de lancer le test.");
      return;
    }
    const mediaWrap = source.querySelector(".project-card-image-wrap[data-inspiration-media-url]");
    const mediaUrl = mediaWrap?.dataset.inspirationMediaUrl || "";
    if (!mediaUrl) {
      status("Cette carte ne contient pas de vidéo MP4 à tester.");
      return;
    }

    busy = true;
    button.disabled = true;
    const originalLabel = button.textContent;
    button.textContent = "Préparation…";
    try {
      const videoShare = await import("./inspirations-video-share.js?v=20261201-1");
      let sourceFile = null;
      const isYoutube = /(?:youtube\\.com|youtu\\.be)/i.test(new URL(mediaUrl, location.href).hostname);
      if (isYoutube) {
        status("Extraction du MP4 YouTube…");
        const result = await videoShare.prepareYouTubeDownload(mediaUrl, message => {
          button.textContent = message.length > 22 ? "Extraction…" : message;
        });
        const link = document.createElement("a");
        link.href = result.url;
        link.target = "_blank";
        link.rel = "noopener";
        document.body.appendChild(link);
        link.click();
        link.remove();
        const picker = document.createElement("input");
        picker.type = "file";
        picker.accept = "video/mp4,.mp4,.m4v";
        picker.hidden = true;
        document.body.appendChild(picker);
        sourceFile = await new Promise(resolve => {
          picker.addEventListener("change", () => resolve(picker.files?.[0] || null), { once: true });
          status("Télécharge le MP4 proposé, puis sélectionne-le dans la fenêtre de fichier.");
          button.textContent = "Choisir MP4";
          picker.click();
        });
        picker.remove();
        if (!sourceFile) {
          status("Test annulé : aucun fichier MP4 sélectionné.");
          return;
        }
      }

      const blob = await videoShare.generateVideoShare({
        source,
        mediaUrl,
        sourceFile,
        onProgress: message => {
          button.textContent = message.startsWith("Création du MP4 ")
            ? message.replace("Création du MP4 ", "Test ")
            : message.length > 24 ? "Test en cours…" : message;
        }
      });
      download(blob, document.getElementById("projectModalTitle")?.textContent?.trim());
      status("Test terminé : le fichier MP4 a été envoyé dans les téléchargements. Aucun partage n’a été lancé.");
      button.textContent = "Test réussi";
    } catch (error) {
      console.error("[Test téléchargement Avant-gardE]", error);
      status("Échec du test : " + (error?.message || "erreur inconnue"));
      button.textContent = "Réessayer";
    } finally {
      busy = false;
      button.disabled = false;
      if (button.textContent === "Préparation…" || button.textContent === "Choisir MP4") {
        button.textContent = originalLabel;
      }
    }
  });
})();
