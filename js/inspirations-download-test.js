/* AVANT-GARDE — TEST MOBILE : EXTRACTION YOUTUBE VIA GENDOWNLOAD
   Module autonome : extraction puis téléchargement direct du MP4 sur le téléphone.
   Ne lance aucun moteur de décoration ou de partage et ne modifie aucun autre module.
*/
(() => {
  "use strict";

  const button = document.getElementById("inspirationDownloadTestButton");
  const modal = document.getElementById("projectModal");
  const source = document.getElementById("projectModalFront");
  const statusNode = document.getElementById("inspirationShareStatus");
  const EXTRACT_API = "https://gendownload.com/api/extract";

  if (!button || !modal || !source) return;

  const isYouTubeUrl = value => {
    try {
      const host = new URL(value).hostname.replace(/^www\./i, "").toLowerCase();
      return host === "youtube.com" || host === "m.youtube.com" ||
        host === "youtu.be" || host.endsWith(".youtube.com");
    } catch (_) {
      return false;
    }
  };

  const getVideoUrl = () => {
    const media = source.querySelector(".project-card-image-wrap[data-inspiration-media-url]");
    return media?.dataset.inspirationMediaUrl || "";
  };

  const refreshVisibility = () => {
    button.hidden = !isYouTubeUrl(getVideoUrl());
  };

  new MutationObserver(refreshVisibility).observe(source, {
    childList: true, subtree: true, attributes: true
  });
  new MutationObserver(refreshVisibility).observe(modal, {
    attributes: true, attributeFilter: ["class", "data-card-stage"]
  });
  refreshVisibility();

  let progressTimer = null;
  let extractionStartedAt = 0;

  const formatElapsed = milliseconds => {
    const total = Math.floor(milliseconds / 1000);
    return String(Math.floor(total / 60)).padStart(2, "0") + ":" +
      String(total % 60).padStart(2, "0");
  };

  const stopProgressTimer = () => {
    if (progressTimer) clearInterval(progressTimer);
    progressTimer = null;
  };

  const showExtractionProgress = () => {
    if (!statusNode) return;
    stopProgressTimer();
    extractionStartedAt = Date.now();
    const update = () => {
      const elapsed = Date.now() - extractionStartedAt;
      statusNode.textContent =
        "Extraction de la vidéo en cours… " + formatElapsed(elapsed) +
        " écoulées. Cela peut prendre jusqu’à 3 minutes selon la vidéo et le service.";
      statusNode.classList.add("visible");
    };
    update();
    progressTimer = setInterval(update, 1000);
  };

  const status = message => {
    stopProgressTimer();
    if (!statusNode) return;
    statusNode.textContent = message;
    statusNode.classList.add("visible");
  };

  const showDownloadLink = downloadUrl => {
    if (!statusNode) return;
    statusNode.replaceChildren();
    const message = document.createElement("span");
    message.textContent = "Le MP4 a été extrait. ";
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Appuie ici pour télécharger la vidéo";
    link.style.cssText = "display:inline-block;margin:8px 0;padding:10px 14px;border-radius:8px;background:#07152d;color:#f0d58a;font-weight:700;text-decoration:underline";
    link.setAttribute("aria-label", "Télécharger le fichier MP4");
    statusNode.append(message, link);
    statusNode.classList.add("visible");
  };

  async function extractMp4(videoUrl) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    let response;
    try {
      response = await fetch(EXTRACT_API, {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({ url: videoUrl }),
        signal: controller.signal
      });
    } catch (error) {
      if (error?.name === "AbortError") {
        throw new Error("L’extraction a dépassé une minute. Réessaie.");
      }
      throw new Error("Le service d’extraction n’a pas répondu (réseau ou autorisation CORS).");
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      let detail = "";
      try {
        const payload = await response.json();
        detail = payload?.error || payload?.message || payload?.detail || "";
      } catch (_) {}
      throw new Error(
        "GenDownload n’a pas pu extraire cette vidéo (HTTP " +
        response.status + ")" + (detail ? " : " + detail : ".")
      );
    }

    const data = await response.json();
    if (!Array.isArray(data.formats)) {
      throw new Error(data?.error || data?.message || "Aucun format vidéo n’a été retourné.");
    }

    const mp4s = data.formats.filter(format =>
      format?.type === "video" &&
      String(format.ext || "").toLowerCase() === "mp4" &&
      typeof format.url === "string" &&
      format.url
    );
    if (!mp4s.length) throw new Error("Aucun fichier MP4 n’est proposé pour cette vidéo.");

    const quality = format => {
      const match = String(format.label || "").match(/(\d{3,4})p?/i);
      return match ? Number(match[1]) : 0;
    };
    mp4s.sort((a, b) => quality(b) - quality(a));
    return new URL(mp4s[0].url, "https://gendownload.com").href;
  }

  button.addEventListener("click", async () => {
    if (button.disabled) return;

    if (!modal.classList.contains("open") || modal.dataset.cardStage !== "VERSO") {
      status("Retourne la carte pour afficher son verso, puis relance l’extraction.");
      return;
    }

    const videoUrl = getVideoUrl();
    if (!isYouTubeUrl(videoUrl)) {
      status("Cette carte ne contient pas de lien YouTube reconnu.");
      return;
    }

    const originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = "Extraction…";
    showExtractionProgress();

    try {
      const downloadUrl = await extractMp4(videoUrl);
      const elapsed = formatElapsed(Date.now() - extractionStartedAt);
      stopProgressTimer();
      // Safari iOS peut ignorer une navigation déclenchée après un await.
      // Afficher le lien permet un vrai geste utilisateur sur l'URL de stream
      // fournie par GenDownload (réponse attachment), sans proxy vidéo local.
      showDownloadLink(downloadUrl);
      if (statusNode) {
        const note = document.createElement("div");
        note.textContent = "Extraction terminée en " + elapsed +
          ". Le téléchargement démarre lorsque tu appuies sur le lien. Safari gère ensuite sa propre progression.";
        note.style.cssText = "margin-top:6px;font-size:13px;opacity:.85";
        statusNode.appendChild(note);
      }
      button.textContent = "MP4 extrait";
    } catch (error) {
      console.error("[Avant-gardE mobile MP4]", error);
      status(error?.message || "Échec de l’extraction MP4.");
      button.textContent = "Réessayer";
      button.disabled = false;
      return;
    }

    // Le navigateur peut quitter la page pour gérer la réponse de téléchargement.
    setTimeout(() => {
      button.textContent = originalLabel || "Extraire MP4";
      button.disabled = false;
    }, 5000);
  });

  button.textContent = "Extraire MP4";
})();
