// AVANT-GARDE BRIDGE — à intégrer dans extension/background.js
// Requiert les variables/fonctions déjà présentes dans Frixty Fetcher : jobs et ensureHostPort().
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "avantgarde:download-youtube") return false;

  try {
    const senderUrl = sender && sender.tab && sender.tab.url ? new URL(sender.tab.url) : null;
    if (!senderUrl || senderUrl.origin !== "https://avantgarde-france.github.io") {
      sendResponse({ ok: false, error: "Origine du site non autorisée." });
      return false;
    }

    const videoUrl = new URL(String(message.url || ""));
    const host = videoUrl.hostname.toLowerCase().replace(/^www\\./, "").replace(/^m\\./, "");
    if (host !== "youtube.com" && host !== "youtu.be" && host !== "youtube-nocookie.com") {
      sendResponse({ ok: false, error: "Adresse YouTube non autorisée." });
      return false;
    }

    const requestId = String(message.requestId || "");
    if (!/^ag-[a-f0-9-]{36}$/i.test(requestId)) {
      sendResponse({ ok: false, error: "Identifiant de demande invalide." });
      return false;
    }

    const jobId = "avantgarde-" + crypto.randomUUID();
    const title = String(message.title || "avantgarde-inspiration")
      .replace(/[^a-z0-9 _.-]/gi, "").trim().slice(0, 70) || "avantgarde-inspiration";

    jobs.set(jobId, {
      url: videoUrl.href,
      selection: { kind: "combined", height: 1080 },
      status: "running",
      progress: null,
      path: null,
      error: null
    });

    ensureHostPort().postMessage({
      action: "download",
      jobId,
      url: videoUrl.href,
      selection: { kind: "combined", height: 1080 },
      destDir: "",
      askPath: true,
      defaultFileName: "avantgarde-" + title,
      startDir: "",
      dialogTitle: "Télécharger la vidéo YouTube pour Avant-gardE",
      filenameTemplate: "",
      albumName: "",
      cookiesText: ""
    });

    sendResponse({ ok: true, jobId });
  } catch (error) {
    sendResponse({ ok: false, error: error && error.message ? error.message : "Impossible de lancer Frixty Fetcher." });
  }
  return false;
});
// FIN AVANT-GARDE BRIDGE
