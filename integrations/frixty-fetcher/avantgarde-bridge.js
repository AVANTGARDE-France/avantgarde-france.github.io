(() => {
  "use strict";
  const SITE_ORIGIN = "https://avantgarde-france.github.io";
  const CHANNEL = "avantgarde-frixty";

  window.addEventListener("message", event => {
    const message = event.data;
    if (event.source !== window || event.origin !== SITE_ORIGIN ||
        !message || message.channel !== CHANNEL ||
        message.type !== "download-youtube") return;

    let parsed;
    try { parsed = new URL(message.url); } catch (_) {
      window.postMessage({
        channel: CHANNEL, requestId: message.requestId,
        ok: false, error: "Adresse YouTube invalide."
      }, SITE_ORIGIN);
      return;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
    if (host !== "youtube.com" && host !== "youtu.be" && host !== "youtube-nocookie.com") {
      window.postMessage({
        channel: CHANNEL, requestId: message.requestId,
        ok: false, error: "Adresse YouTube non autorisée."
      }, SITE_ORIGIN);
      return;
    }
    if (typeof message.requestId !== "string" || !/^ag-[a-f0-9-]{36}$/i.test(message.requestId)) return;

    chrome.runtime.sendMessage({
      type: "yt:trigger-fetch",
      url: parsed.href,
      currentTime: 0
    }, response => {
      const runtimeError = chrome.runtime.lastError;
      const error = runtimeError
        ? "Frixty ne répond pas : " + runtimeError.message
        : (!response || !response.ok
          ? (response && response.error ? "Frixty : " + response.error :
             "Frixty n'a pas répondu à la commande YouTube. Vérifie que le content script est chargé dans l'extension.")
          : "");
      window.postMessage({
        channel: CHANNEL,
        requestId: message.requestId,
        ok: !error,
        error: error,
        jobId: ""
      }, SITE_ORIGIN);
    });
  });
})();
