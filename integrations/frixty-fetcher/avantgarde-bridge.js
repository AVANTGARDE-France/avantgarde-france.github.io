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
      window.postMessage({channel: CHANNEL, requestId: message.requestId, ok: false, error: "Adresse YouTube invalide."}, SITE_ORIGIN);
      return;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\\./, "").replace(/^m\\./, "");
    if (host !== "youtube.com" && host !== "youtu.be" && host !== "youtube-nocookie.com") return;
    if (typeof message.requestId !== "string" || !/^ag-[a-f0-9-]{36}$/i.test(message.requestId)) return;

    chrome.runtime.sendMessage({
      type: "avantgarde:download-youtube",
      requestId: message.requestId,
      url: parsed.href,
      title: String(message.title || "avantgarde-inspiration").slice(0, 100),
      maxHeight: 1080
    }, response => {
      const lastError = chrome.runtime.lastError;
      window.postMessage({
        channel: CHANNEL,
        requestId: message.requestId,
        ok: !lastError && !!(response && response.ok),
        error: lastError ? "Pont Frixty indisponible : " + lastError.message :
          (response && response.error || ""),
        jobId: response && response.jobId || ""
      }, SITE_ORIGIN);
    });
  });
})();
