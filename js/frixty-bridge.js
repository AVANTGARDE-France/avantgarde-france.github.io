const CHANNEL = "avantgarde-frixty";
const SITE_ORIGIN = "https://avantgarde-france.github.io";

function validateYoutubeUrl(value) {
  let url;
  try { url = new URL(String(value || "")); } catch (_) {
    throw new Error("Adresse YouTube invalide.");
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  if (host !== "youtube.com" && host !== "youtu.be" && host !== "youtube-nocookie.com") {
    throw new Error("Seules les adresses YouTube sont acceptées.");
  }
  return url.href;
}

export function downloadYoutubeWithFrixty(youtubeUrl, title) {
  if (location.origin !== SITE_ORIGIN) {
    return Promise.reject(new Error("Le pont Frixty est réservé au site Avant-gardE officiel."));
  }
  const url = validateYoutubeUrl(youtubeUrl);
  const requestId = "ag-" + crypto.randomUUID();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("message", onMessage);
      clearTimeout(timer);
      if (error) reject(error); else resolve(value);
    };
    const onMessage = event => {
      const data = event.data;
      if (event.source !== window || event.origin !== SITE_ORIGIN ||
          !data || data.channel !== CHANNEL || data.requestId !== requestId) return;
      if (data.ok) finish(null, data);
      else finish(new Error(data.error || "Frixty Fetcher n'a pas accepté le téléchargement."));
    };
    const timer = setTimeout(() => {
      finish(new Error("Frixty Fetcher n'est pas installé ou son extension n'est pas reliée à Avant-gardE. Le bouton Partager ne peut pas installer de logiciel. Installe d'abord Frixty (extension + application native), puis ajoute le pont Avant-gardE et recharge l'extension. Guide d'installation : https://github.com/avantgarde-france/avantgarde-france.github.io/blob/main/integrations/frixty-fetcher/README.md"));
    }, 5000);
    window.addEventListener("message", onMessage);
    window.postMessage({
      channel: CHANNEL,
      type: "download-youtube",
      requestId,
      url,
      title: String(title || "avantgarde-inspiration").slice(0, 100),
    }, SITE_ORIGIN);
  });
}
