/* MEMO PROJET — NE PAS SUPPRIMER LORS DES ÉVOLUTIONS :
   Une sauvegarde complète du fonctionnement stable existe sur la branche
   GitHub "backup/video-share-stable-20261207".
   Cette sauvegarde est un filet de sécurité pendant les optimisations.
   Quand tous les tests seront validés, supprimer cette branche de backup
   (et uniquement à la demande explicite de l'utilisateur).
*/
/* ==========================================================================
   AVANT-GARDE — INSPIRATIONS VIDEO SHARE
   Module autonome de test : MP4 direct OU YouTube via GenDownload.
   Les fichiers sont traités en mémoire dans le navigateur, sans Supabase.
   Utiliser uniquement des vidéos que l'utilisateur possède ou est autorisé
   à télécharger.
   ========================================================================== */
// OPT16 — retour à 30 FPS pour retrouver une lecture fluide.
const FPS = 30;
const WIDTH = 1080;
const HEIGHT = 1350;
const WEBMOTION = "https://esm.sh/@superhq/webmotion@0.18.2";
const EXTRACT_API = "https://gendownload.com/api/extract";

async function fetchStage(url, options, stage) {
  try {
    return await fetch(url, options);
  } catch (error) {
    const reason = error?.message || String(error);
    throw new Error(stage + " : échec réseau/CORS (« " + reason + " »). Le navigateur n'a pas reçu de réponse exploitable.");
  }
}

function normalizeYouTubeUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    const host = parsed.hostname.replace(/^www\./i, "").replace(/^m\./i, "").toLowerCase();
    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id ? "https://www.youtube.com/watch?v=" + encodeURIComponent(id) : null;
    }
    if (host !== "youtube.com") return null;
    let id = "";
    if (parsed.pathname === "/watch") id = parsed.searchParams.get("v") || "";
    else {
      const match = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/i);
      if (match) id = match[1];
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    return "https://www.youtube.com/watch?v=" + id;
  } catch (_) {
    return null;
  }
}
function isYouTubeUrl(value) { return !!normalizeYouTubeUrl(value); }

function isDirectVideo(value) {
  try {
    return /\.(mp4|m4v)(?:$|[?#])/i.test(new URL(value, document.baseURI).href);
  } catch (_) {
    return false;
  }
}

function waitForMetadata(url) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.crossOrigin = "anonymous";
    const cleanup = () => {
      video.removeEventListener("loadedmetadata", loaded);
      video.removeEventListener("error", failed);
      video.removeAttribute("src");
      video.load();
    };
    const loaded = () => {
      const result = { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
      cleanup();
      if (!Number.isFinite(result.duration) || result.duration <= 0 || !result.width || !result.height) {
        reject(new Error("Durée ou dimensions de la vidéo source indisponibles."));
      } else resolve(result);
    };
    const failed = () => {
      const code = video.error?.code;
      cleanup();
      reject(new Error("Le fichier vidéo récupéré ne peut pas être décodé (erreur média " + (code || "inconnue") + ")."));
    };
    video.addEventListener("loadedmetadata", loaded, { once: true });
    video.addEventListener("error", failed, { once: true });
    video.src = url;
    video.load();
  });
}

export async function prepareYouTubeDownload(youtubeUrl, onProgress = () => {}) {
  const canonicalUrl = normalizeYouTubeUrl(youtubeUrl);
  if (!canonicalUrl) throw new Error("Adresse YouTube non reconnue. Ouvre la vidéo puis copie son lien depuis YouTube.");
  // Indicateur de progression attendu : environ 15 secondes avant que
  // GenDownload ne fournisse l'URL de téléchargement. Ce chrono informe
  // l'utilisateur, mais ne coupe pas l'extraction si elle prend plus longtemps.
  let secondsLeft = 15;
  onProgress("Extraction YouTube : 15 s… Ne ferme pas cette page.");
  const extractionTicker = setInterval(() => {
    secondsLeft--;
    onProgress(secondsLeft > 0
      ? "Extraction YouTube : " + secondsLeft + " s… Ne ferme pas cette page."
      : "Extraction YouTube toujours en cours… Ne ferme pas cette page.");
  }, 1000);
  // GenDownload peut ne jamais répondre : conserver le délai de sécurité.
  const controller = new AbortController();
  const extractionTimeout = setTimeout(() => controller.abort(), 45000);
  let response;
  let data;
  try {
    response = await fetchStage(EXTRACT_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ url: canonicalUrl }),
      signal: controller.signal
    }, "Extraction YouTube GenDownload");
    if (!response.ok) {
      // La lecture du détail d'erreur est elle aussi couverte par le délai.
      let detail = "";
      try {
        const payload = await response.clone().json();
        detail = payload?.error || payload?.message || payload?.detail || payload?.reason || "";
        if (typeof detail !== "string") detail = JSON.stringify(detail);
      } catch (_) {
        try { detail = (await response.text()).slice(0, 1200); } catch (_) {}
      }
      const label = response.status === 422
        ? "GenDownload n'a pas réussi à extraire cette vidéo (HTTP 422)"
        : "GenDownload a répondu HTTP " + response.status;
      throw new Error(label + (detail ? " : " + detail : ".") +
        " Adresse YouTube normalisée envoyée au service : " + canonicalUrl);
    }
    data = await response.json();
  } catch (error) {
    // fetchStage encapsule les erreurs réseau ; après un abort déclenché
    // par notre propre délai, le signal reste la source fiable du diagnostic.
    if (controller.signal.aborted || error?.name === "AbortError") {
      throw new Error("GenDownload n'a pas terminé l'extraction ni transmis son résultat en 45 secondes. Le service est probablement bloqué ou indisponible. Réessaie plus tard.");
    }
    throw error;
  } finally {
    clearTimeout(extractionTimeout);
    clearInterval(extractionTicker);
  }
  if (!Array.isArray(data?.formats)) throw new Error(data.error || data.message || "Aucun format vidéo retourné.");
  const videos = data.formats.filter(f => f?.type === "video" && String(f.ext).toLowerCase() === "mp4" && f.url);
  if (!videos.length) throw new Error("Aucun fichier MP4 proposé par GenDownload.");
  const quality = f => {
    const labelMatch = String(f.label || "").match(/(\d{3,4})\s*p?/i);
    const value = Number(labelMatch?.[1] || f.height || 0);
    return Number.isFinite(value) ? value : 0;
  };
  // Limiter volontairement le téléchargement à 1080p maximum :
  // on choisit le meilleur MP4 disponible sans jamais reprendre le full size.
  const cappedVideos = videos.filter(f => quality(f) > 0 && quality(f) <= 1080);
  if (!cappedVideos.length) {
    throw new Error("GenDownload ne propose aucun MP4 en 1080p ou moins pour cette vidéo.");
  }
  cappedVideos.sort((a,b) => quality(b)-quality(a));
  const format = cappedVideos[0];
  const filesize = Number(format.filesize);
  return {
    url: new URL(format.url, "https://gendownload.com").href,
    filesize: Number.isFinite(filesize) && filesize > 0 ? filesize : null
  };
}


async function probeNativePlayback(url) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  try {
    await new Promise((resolve, reject) => {
      if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return resolve();
      const timer = setTimeout(() => reject(new Error("Le lecteur natif n'a pas chargé assez de données en 15 secondes.")), 15000);
      video.addEventListener("canplay", () => { clearTimeout(timer); resolve(); }, { once: true });
      video.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Erreur média native " + (video.error?.code || "inconnue") + ".")); }, { once: true });
      video.load();
    });
    const start = video.currentTime;
    await video.play();
    const deadline = performance.now() + 5000;
    while (video.currentTime - start < 0.75 && performance.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const advanced = video.currentTime - start;
    video.pause();
    if (advanced < 0.5) throw new Error("La lecture native n'a avancé que de " + advanced.toFixed(2) + " seconde.");
    return { advanced, width: video.videoWidth, height: video.videoHeight };
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
}

function sampleCanvas(canvas) {
  const sample = document.createElement("canvas");
  sample.width = 32;
  sample.height = 32;
  const context = sample.getContext("2d", { willReadFrequently: true });
  context.drawImage(canvas, 0, 0, sample.width, sample.height);
  return context.getImageData(0, 0, 32, 32).data;
}

function compareCanvasSamples(first, second) {
  let changed = 0;
  let totalDifference = 0;
  for (let i = 0; i < first.length; i += 4) {
    const difference = Math.abs(first[i] - second[i]) +
      Math.abs(first[i + 1] - second[i + 1]) +
      Math.abs(first[i + 2] - second[i + 2]);
    if (difference > 24) changed++;
    totalDifference += difference;
  }
  return {
    changedPixels: changed,
    changedPercent: Math.round(changed / (first.length / 4) * 100),
    averageDifference: Math.round(totalDifference / (first.length / 4) / 3)
  };
}

async function exportVideoAwaitingDecodedFrames({ compositionElement, onProgress, diagnostics }) {
  // Utiliser l'export officiel du module elements de WebMotion.
  // Il installe StageLayerPlanner : les <w-video> sont capturés comme calques
  // vivants via wmLiveCanvas(), après wmAwaitFrame(), et non comme DOM statique.
  const elements = await import(WEBMOTION + "/elements?bundle&deps=mp4box@2.4.1");
  if (typeof elements.exportComposition !== "function") {
    throw new Error("L'export officiel exportComposition de WebMotion est indisponible.");
  }
  return await elements.exportComposition(compositionElement, {
    bitrate: 8_000_000,
    onProgress: ({ frame, total }) => {
      const percent = total ? Math.min(100, Math.round(frame / total * 100)) : 0;
      if (diagnostics) {
        diagnostics.encodedFrames = Math.max(diagnostics.encodedFrames || 0, Number(frame) || 0);
        diagnostics.totalFrames = Number(total) || diagnostics.totalFrames || 0;
      }
      onProgress("Création du MP4 " + percent + " %…");
    }
  });
}

async function attachOriginalAudio(renderedVideoBlob, originalMp4Blob, onProgress = () => {}) {
  onProgress("Réintégration de la piste audio originale…");
  const media = await import("https://cdn.jsdelivr.net/npm/mediabunny/+esm");
  const {
    Input, ALL_FORMATS, BlobSource, EncodedPacketSink,
    EncodedVideoPacketSource, EncodedAudioPacketSource,
    Output, Mp4OutputFormat, BufferTarget
  } = media;
  const renderedInput = new Input({ formats: ALL_FORMATS, source: new BlobSource(renderedVideoBlob) });
  const originalInput = new Input({ formats: ALL_FORMATS, source: new BlobSource(originalMp4Blob) });
  try {
    const [videoTrack, audioTrack] = await Promise.all([
      renderedInput.getPrimaryVideoTrack(),
      originalInput.getPrimaryAudioTrack()
    ]);
    if (!videoTrack) throw new Error("La vidéo décorée ne contient aucune piste vidéo exploitable.");
    if (!audioTrack) throw new Error("Aucune piste audio n'est présente dans le MP4 source.");
    const [videoCodec, audioCodec, videoConfig, audioConfig] = await Promise.all([
      videoTrack.getCodec(), audioTrack.getCodec(),
      videoTrack.getDecoderConfig(), audioTrack.getDecoderConfig()
    ]);
    if (!videoCodec || !audioCodec || !videoConfig || !audioConfig)
      throw new Error("Impossible de lire les paramètres des pistes vidéo et audio.");
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat(), target });
    const videoSource = new EncodedVideoPacketSource(videoCodec);
    const audioSource = new EncodedAudioPacketSource(audioCodec);
    output.addVideoTrack(videoSource);
    output.addAudioTrack(audioSource);
    await output.start();
    const videoSink = new EncodedPacketSink(videoTrack);
    const audioSink = new EncodedPacketSink(audioTrack);
    let videoPackets = 0;
    let audioPackets = 0;
    try {
      await Promise.all([
        (async () => {
          for await (const packet of videoSink.packets()) {
            await videoSource.add(packet, videoPackets === 0 ? { decoderConfig: videoConfig } : undefined);
            videoPackets++;
          }
          videoSource.close();
        })(),
        (async () => {
          for await (const packet of audioSink.packets()) {
            await audioSource.add(packet, audioPackets === 0 ? { decoderConfig: audioConfig } : undefined);
            audioPackets++;
          }
          audioSource.close();
        })()
      ]);
      if (!videoPackets) throw new Error("Aucun paquet vidéo n'a été réintégré.");
      if (!audioPackets) throw new Error("Aucun paquet audio n'a été réintégré.");
      await output.finalize();
    } catch (error) {
      try { videoSource.close(); } catch (_) {}
      try { audioSource.close(); } catch (_) {}
      throw error;
    }
    const result = target.buffer;
    if (!(result instanceof ArrayBuffer) || result.byteLength < 10000)
      throw new Error("Le MP4 final avec audio n'a pas été finalisé correctement.");
    onProgress("Vidéo et son réunis dans le MP4 final.");
    return new Blob([result], { type: "video/mp4" });
  } finally {
    renderedInput.dispose();
    originalInput.dispose();
  }
}

export async function generateVideoShare({ source, mediaUrl, sourceFile = null, onProgress = () => {}, onDiagnostics = () => {} }) {
  if (!source || !mediaUrl) throw new Error("Carte ou URL source introuvable.");
  if (sourceFile && !(sourceFile instanceof File)) throw new Error("Fichier vidéo local invalide.");
  if (!("VideoEncoder" in window) || !("OffscreenCanvas" in window)) {
    throw new Error("L'export MP4 nécessite un navigateur Chromium récent (WebCodecs), comme Edge ou Chrome.");
  }

  const diagnosticStartedAt = performance.now();
  const diagnostics = {
    reportVersion: 1,
    optimization: "OPT17 + rapport de diagnostic",
    startedAt: new Date().toISOString(),
    sourceDurationSeconds: null,
    sourceWidth: null,
    sourceHeight: null,
    fps: FPS,
    outputWidth: WIDTH,
    outputHeight: HEIGHT,
    totalFrames: null,
    encodedFrames: 0,
    webMotionCanvasChangedPixels: null,
    audioMuxSeconds: null,
    totalSeconds: null,
    stagesSeconds: {},
    error: null
  };
  let stageStartedAt = diagnosticStartedAt;
  const finishStage = name => {
    diagnostics.stagesSeconds[name] = Number(((performance.now() - stageStartedAt) / 1000).toFixed(2));
    stageStartedAt = performance.now();
  };
  let videoObjectUrl = null;
  let audioObjectUrl = null;
  let composition = null;
  let nativeFrameVideo = null;
  let originalParent = null;
  let originalNext = null;
  let frontContainer = null;
  let originalStyle = null;
  let originalClass = null;
  let mediaWrap = null;
  let originalMediaStyle = null;
  let transparentLayers = [];
  let hiddenMediaNodes = [];
  let screenWakeLock = null;
  let wakeLockRequestPending = false;
  const requestScreenWakeLock = async () => {
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible" ||
        screenWakeLock || wakeLockRequestPending) return;
    wakeLockRequestPending = true;
    try {
      screenWakeLock = await navigator.wakeLock.request("screen");
      screenWakeLock.addEventListener("release", () => { screenWakeLock = null; });
    } catch (error) {
      console.warn("[Inspirations vidéo] Verrouillage écran indisponible :", error);
    } finally {
      wakeLockRequestPending = false;
    }
  };
  const handleVisibilityChange = () => {
    if (document.visibilityState === "visible") requestScreenWakeLock();
  };
  document.addEventListener("visibilitychange", handleVisibilityChange);
  // Demander le maintien de l'écran allumé immédiatement, pendant le
  // décodage image par image comme pendant l'encodage.
  requestScreenWakeLock();

  try {
    let videoSource = mediaUrl;
    let originalAudioBlob = sourceFile || null;

    if (sourceFile) {
      // Le MP4 téléchargé contient la source vidéo et, si elle existe,
      // sa piste audio originale.
      videoObjectUrl = URL.createObjectURL(sourceFile);
      videoSource = videoObjectUrl;
    } else if (isYouTubeUrl(mediaUrl)) {
      throw new Error("Télécharge d'abord le MP4 YouTube, puis sélectionne-le avec le bouton Test.");
    } else if (!isDirectVideo(mediaUrl)) {
      throw new Error("La source doit être un MP4 local ou une URL MP4 directe.");
    }

    onProgress("Analyse de la vidéo récupérée…");
    const metadata = await waitForMetadata(videoSource);
    diagnostics.sourceDurationSeconds = Number(metadata.duration.toFixed(2));
    diagnostics.sourceWidth = metadata.width;
    diagnostics.sourceHeight = metadata.height;
    diagnostics.totalFrames = Math.max(1, Math.ceil(metadata.duration * FPS));
    finishStage("metadata");
    onProgress("Vérification de la lecture native du MP4…");
    const nativeProbe = await probeNativePlayback(videoSource);
    diagnostics.nativeProbe = nativeProbe;
    finishStage("nativeProbe");
    console.info("[Inspirations vidéo] Lecture native MP4 validée :", nativeProbe);
    const durationFrames = Math.max(1, Math.ceil(metadata.duration * FPS));

    onProgress("Chargement du moteur WebMotion…");
    await Promise.all([
      import(WEBMOTION + "/elements?bundle&deps=mp4box@2.4.1"),
      import(WEBMOTION + "/video?bundle&deps=mp4box@2.4.1")
    ]);
    finishStage("webmotionImports");

    const rect = source.getBoundingClientRect();
    if (!rect.width || !rect.height) throw new Error("Le recto agrandi de la carte est introuvable.");

    // Revenir au déplacement du seul élément carte : déplacer tout le visage
    // modal perturbe l'initialisation du moteur d'export WebMotion sur Safari.
    // Le même nœud carte reste utilisé (aucun clone ni doublon graphique).
    frontContainer = source;
    originalParent = source.parentNode;
    originalNext = source.nextSibling;
    originalStyle = source.getAttribute("style");
    originalClass = source.getAttribute("class");
    mediaWrap = source.querySelector(".project-card-image-wrap");
    originalMediaStyle = mediaWrap?.getAttribute("style") ?? null;

    // Le recto agrandi conserve son fond bleu opaque dans le DOM.
    // Dans le rendu vidéo, ce fond recouvrait le calque MP4 placé dessous.
    // On rend transparents uniquement les fonds des conteneurs de carte,
    // sans supprimer les cadres, textes, pseudo-éléments ni décorations.
    const cardRoot = source.querySelector(".project-card");
    const surfaces = [cardRoot, ...source.querySelectorAll(".project-card-inner, .project-card-face, .project-card-front")]
      .filter(Boolean);
    transparentLayers = surfaces.map(el => ({
      el,
      style: el.getAttribute("style")
    }));
    for (const { el } of transparentLayers) {
      el.style.setProperty("background", "transparent", "important");
      el.style.setProperty("background-color", "transparent", "important");
      el.style.setProperty("background-image", "none", "important");
    }

    onProgress("Préparation de la composition vidéo…");
    composition = document.createElement("w-composition");
    composition.setAttribute("width", String(WIDTH));
    composition.setAttribute("height", String(HEIGHT));
    composition.setAttribute("fps", String(FPS));
    composition.setAttribute("duration", String(durationFrames));
    composition.style.cssText = "position:fixed;left:-30000px;top:0;width:1080px;height:1350px;overflow:hidden;pointer-events:none";

    const videoLayer = document.createElement("w-video");
    videoLayer.setAttribute("src", videoSource);
    videoLayer.setAttribute("x", "0");
    videoLayer.setAttribute("y", "0");
    videoLayer.setAttribute("width", String(WIDTH));
    videoLayer.setAttribute("height", String(HEIGHT));
    videoLayer.setAttribute("fit", "contain");
    videoLayer.setAttribute("muted", "");
    composition.appendChild(videoLayer);

    // OPT17 — OPTIMISATION 3 : calque HTML statique séparé du calque vidéo vivant.
    // overlay est un enfant direct de la composition : StageLayerPlanner de
    // WebMotion le rasterise une fois, puis réutilise son canvas tant que le DOM
    // et le CSS ne changent pas. Le <w-video> reste un calque vivant séparé.
    // Ne pas modifier le DOM de la carte dans wmApplyFrame : aucun texte, cadre,
    // police ou décor HTML ne doit être recalculé à chaque image vidéo.
    const overlay = document.createElement("w-el");
    overlay.setAttribute("x", "0");
    overlay.setAttribute("y", "0");
    overlay.setAttribute("width", String(WIDTH));
    overlay.setAttribute("height", String(HEIGHT));
    overlay.style.cssText = "display:block;width:1080px;height:1350px;overflow:hidden";

    const scale = Math.min(WIDTH / rect.width, HEIGHT / rect.height);
    source.style.setProperty("position", "absolute", "important");
    source.style.setProperty("left", ((WIDTH - rect.width * scale) / 2) + "px", "important");
    source.style.setProperty("top", ((HEIGHT - rect.height * scale) / 2) + "px", "important");
    source.style.setProperty("width", rect.width + "px", "important");
    source.style.setProperty("height", rect.height + "px", "important");
    source.style.setProperty("min-width", rect.width + "px", "important");
    source.style.setProperty("min-height", rect.height + "px", "important");
    source.style.setProperty("transform", "scale(" + scale + ")", "important");
    source.style.setProperty("transform-origin", "top left", "important");
    source.style.setProperty("margin", "0", "important");

    // Garder le conteneur et ses dégradés décoratifs, mais masquer toute
    // image/vidéo de prévisualisation qui pourrait recouvrir la vraie vidéo.
    if (mediaWrap) {
      mediaWrap.style.setProperty("background", "transparent", "important");
      mediaWrap.style.setProperty("background-image", "none", "important");
      hiddenMediaNodes = Array.from(mediaWrap.querySelectorAll("img, video, picture, .inspiration-platform-poster-image"))
        .map(el => ({ el, style: el.getAttribute("style"), hidden: el.hidden }));
      for (const item of hiddenMediaNodes) {
        item.el.style.setProperty("visibility", "hidden", "important");
        item.el.style.setProperty("display", "none", "important");
        item.el.hidden = true;
      }
    }
    overlay.appendChild(source);
    composition.appendChild(overlay);
    document.body.appendChild(composition);

    await composition.ready;
    finishStage("compositionReady");
    if (document.fonts?.load) await document.fonts.load('12px "Aldrich"', "vant-gard");
    if (document.fonts?.ready) await document.fonts.ready;

    // Ne pas attendre wmReady : WebMotion tente ici son propre démultiplexage
    // MP4, qui peut rester bloqué sur certains fichiers pourtant lisibles par Safari.
    // On fournit directement au calque un canvas alimenté par le décodeur natif.
    onProgress("Préparation du décodeur vidéo natif…");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const liveVideoCanvas = document.createElement("canvas");
    liveVideoCanvas.width = Math.round(WIDTH * dpr);
    liveVideoCanvas.height = Math.round(HEIGHT * dpr);
    liveVideoCanvas.style.width = WIDTH + "px";
    liveVideoCanvas.style.height = HEIGHT + "px";
    videoLayer.wmLiveCanvas = () => liveVideoCanvas;

    // Le MP4 local reste intact : Safari décode les images, WebMotion compose
    // le calque de décoration. On évite ainsi son démultiplexage interne bloquant.
    nativeFrameVideo = document.createElement("video");
    nativeFrameVideo.muted = true;
    nativeFrameVideo.playsInline = true;
    nativeFrameVideo.preload = "auto";
    nativeFrameVideo.src = videoSource;
    await new Promise((resolve, reject) => {
      if (nativeFrameVideo.readyState >= HTMLMediaElement.HAVE_METADATA) return resolve();
      const timer = setTimeout(() => reject(new Error("Le lecteur vidéo natif n'a pas préparé les images à temps.")), 20000);
      nativeFrameVideo.addEventListener("loadedmetadata", () => { clearTimeout(timer); resolve(); }, { once: true });
      nativeFrameVideo.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Le lecteur natif ne peut pas décoder le MP4 (erreur " + (nativeFrameVideo.error?.code || "inconnue") + ").")); }, { once: true });
      nativeFrameVideo.load();
    });
    if (nativeFrameVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Le navigateur n'a pas fourni la première image décodée du MP4.")), 15000);
        nativeFrameVideo.addEventListener("loadeddata", () => { clearTimeout(timer); resolve(); }, { once: true });
        nativeFrameVideo.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Échec du décodage de la première image MP4.")); }, { once: true });
      });
    }
    const nativeFrameDuration = nativeFrameVideo.duration;
    let nativeFramePending = Promise.resolve();
    let nativeFrameRequest = 0;
    videoLayer.wmApplyFrame = (ctx) => {
      const localFrame = Math.max(0, ctx.frame);
      const targetTime = Math.min(localFrame / ctx.fps, Math.max(0, nativeFrameDuration - 0.001));
      const requestId = ++nativeFrameRequest;
      nativeFramePending = new Promise((resolve, reject) => {
        const draw = () => {
          if (requestId !== nativeFrameRequest) return resolve();
          try {
            const context = liveVideoCanvas.getContext("2d");
            if (!context) throw new Error("Canvas du calque vidéo inaccessible.");
            context.clearRect(0, 0, liveVideoCanvas.width, liveVideoCanvas.height);
            const sw = nativeFrameVideo.videoWidth, sh = nativeFrameVideo.videoHeight;
            const scale = Math.min(liveVideoCanvas.width / sw, liveVideoCanvas.height / sh);
            const dw = sw * scale, dh = sh * scale;
            context.drawImage(nativeFrameVideo, (liveVideoCanvas.width - dw) / 2, (liveVideoCanvas.height - dh) / 2, dw, dh);
            resolve();
          } catch (error) { reject(error); }
        };
        // Les MP4 ont souvent une base de temps différente des 30 fps de sortie.
        // Un seek très proche de l'image courante peut être arrondi par Safari
        // et ne produire aucun événement seeked.
        const frameTolerance = Math.max(0.5 / FPS, 0.012);
        if (Math.abs(nativeFrameVideo.currentTime - targetTime) <= frameTolerance &&
            nativeFrameVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
            !nativeFrameVideo.seeking) {
          draw();
          return;
        }
        const onSeeked = () => { cleanup(); draw(); };
        const onError = () => {
          cleanup();
          reject(new Error("Échec du décodage natif à " + targetTime.toFixed(3) +
            " s (readyState " + nativeFrameVideo.readyState +
            ", currentTime " + nativeFrameVideo.currentTime.toFixed(3) + " s)."));
        };
        const timer = setTimeout(() => {
          // Certains Safari omettent seeked lorsque la cible est arrondie
          // à la même image de la timebase du MP4.
          const closeEnough = Math.abs(nativeFrameVideo.currentTime - targetTime) <= frameTolerance;
          if (closeEnough &&
              nativeFrameVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
              !nativeFrameVideo.seeking) {
            cleanup();
            draw();
            return;
          }
          cleanup();
          reject(new Error("Décodage bloqué à " + targetTime.toFixed(3) +
            " s (position réelle " + nativeFrameVideo.currentTime.toFixed(3) +
            " s, readyState " + nativeFrameVideo.readyState +
            ", seeking " + nativeFrameVideo.seeking +
            ", networkState " + nativeFrameVideo.networkState + ")."));
        }, 12000);
        const cleanup = () => {
          clearTimeout(timer);
          nativeFrameVideo.removeEventListener("seeked", onSeeked);
          nativeFrameVideo.removeEventListener("error", onError);
        };
        nativeFrameVideo.addEventListener("seeked", onSeeked, { once: true });
        nativeFrameVideo.addEventListener("error", onError, { once: true });
        nativeFrameVideo.currentTime = targetTime;
      });
      nativeFramePending.catch(() => {});
    };
    videoLayer.wmAwaitFrame = () => nativeFramePending;
    videoLayer.wmLiveCanvas = () => liveVideoCanvas;

    const expectedCanvasWidth = Math.round(WIDTH * dpr);
    const expectedCanvasHeight = Math.round(HEIGHT * dpr);
    if (liveVideoCanvas.width !== expectedCanvasWidth ||
        liveVideoCanvas.height !== expectedCanvasHeight) {
      throw new Error("Impossible de préparer le canvas vidéo natif.");
    }

    // Le seek déclenche le décodage frame-exact de WebMotion. On attend la
    // promesse du calque après chaque navigation, sans comparer les pixels :
    // deux images légitimement proches ou identiques ne doivent pas bloquer
    // la génération d'une vidéo pourtant décodable.
    // Pour le diagnostic, appeler directement le frame renderer : seek() passe
    // par PlaybackController et peut ne pas peindre immédiatement une frame
    // lorsque la composition est en pause. renderFrameAt() applique le FrameContext
    // de façon synchrone, puis wmAwaitFrame() attend le décodage vidéo réel.
    composition.renderFrameAt(0);
    await videoLayer.wmAwaitFrame();
    const firstFrameContext = liveVideoCanvas.getContext("2d", { willReadFrequently: true });
    if (!firstFrameContext) throw new Error("Canvas du décodeur WebMotion inaccessible.");
    const firstFramePixels = firstFrameContext.getImageData(
      Math.floor(liveVideoCanvas.width / 2),
      Math.floor(liveVideoCanvas.height / 2),
      1, 1
    ).data;
    if (firstFramePixels[3] === 0) {
      throw new Error("WebMotion a créé son canvas, mais n'a pas peint la première image du MP4.");
    }
    const firstFrameSample = sampleCanvas(liveVideoCanvas);
    finishStage("nativeDecoderReady");
    diagnostics.webMotionCanvasChangedPixels = 0;
    diagnostics.webMotionCanvasChangedPercent = 0;
    diagnostics.webMotionCanvasAverageDifference = 0;

    const diagnosticFrame = Math.min(FPS, durationFrames - 1);
    let frameDifference = { changedPixels: 0, changedPercent: 0, averageDifference: 0 };
    if (diagnosticFrame > 0) {
      composition.renderFrameAt(diagnosticFrame);
      await videoLayer.wmAwaitFrame();
      frameDifference = compareCanvasSamples(firstFrameSample, sampleCanvas(liveVideoCanvas));
      diagnostics.webMotionCanvasChangedPixels = frameDifference.changedPixels;
      diagnostics.webMotionCanvasChangedPercent = frameDifference.changedPercent;
      diagnostics.webMotionCanvasAverageDifference = frameDifference.averageDifference;
    }
    console.info("[Inspirations vidéo] Diagnostic des images WebMotion :", {
      nativePlaybackAdvancedSeconds: Number(nativeProbe.advanced.toFixed(2)),
      nativeVideoWidth: nativeProbe.width,
      nativeVideoHeight: nativeProbe.height,
      webMotionCanvasWidth: liveVideoCanvas.width,
      webMotionCanvasHeight: liveVideoCanvas.height,
      comparedFrame: diagnosticFrame,
      ...frameDifference
    });
    if (diagnosticFrame > 0 && frameDifference.changedPixels === 0) {
      throw new Error(
        "Le MP4 se lit bien dans le navigateur (" + nativeProbe.advanced.toFixed(2) +
        " s), mais WebMotion ne transmet aucune image animée à son canvas après " +
        diagnosticFrame + " images. L'export est interrompu pour éviter de produire une vidéo figée. " +
        "Les mesures techniques ont été enregistrées dans la console du navigateur."
      );
    }
    composition.renderFrameAt(0);
    await videoLayer.wmAwaitFrame();
    onProgress("Images animées vérifiées. Vérification de la composition…");
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    // L’exporteur WebMotion attend toutes les promesses wmReady du DOM.
    // Le décodeur WebMotion natif a volontairement été remplacé par le lecteur
    // Safari : sa promesse wmReady d’origine peut donc rester pendante.
    // Le canvas natif est déjà prêt et wmAwaitFrame gère désormais chaque image.
    videoLayer.wmReady = Promise.resolve();
    onProgress("Encodage MP4 : démarrage…");
    const blob = await exportVideoAwaitingDecodedFrames({
      compositionElement: composition,
      onProgress,
      diagnostics
    });
    finishStage("videoEncodingDone");
    if (!(blob instanceof Blob) || blob.size < 10000) throw new Error("WebMotion n'a pas produit de MP4 exploitable.");
    diagnostics.videoBlobBytes = blob.size;
    // Pour une URL MP4 directe, récupérer aussi le conteneur source :
    // WebMotion ne rend que l'image (calque vidéo muet), donc le son doit être
    // réinjecté séparément dans le MP4 décoré. Le fetch respecte le CORS de la
    // source ; en cas de refus, on échoue explicitement plutôt que livrer un MP4 muet.
    if (!originalAudioBlob) {
      onProgress("Récupération de la piste audio originale…");
      const sourceResponse = await fetchStage(videoSource, {
        method: "GET",
        mode: "cors",
        credentials: "omit"
      }, "Récupération du MP4 source pour l'audio");
      if (!sourceResponse.ok) {
        throw new Error("Impossible de récupérer le MP4 source pour réintégrer son audio (HTTP " + sourceResponse.status + ").");
      }
      originalAudioBlob = await sourceResponse.blob();
      if (!originalAudioBlob || originalAudioBlob.size < 10000) {
        throw new Error("Le MP4 source récupéré est vide ou incomplet ; la piste audio ne peut pas être réintégrée.");
      }
    }

    const audioStartedAt = performance.now();
    const finalBlob = await attachOriginalAudio(blob, originalAudioBlob, onProgress);
    diagnostics.audioMuxSeconds = Number(((performance.now() - audioStartedAt) / 1000).toFixed(2));
    diagnostics.finalBlobBytes = finalBlob.size;
    finishStage("audioMuxDone");
    return finalBlob;
  } catch (error) {
    diagnostics.error = {
      name: error?.name || "Error",
      message: error?.message || String(error)
    };
    throw error;
  } finally {
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    if (screenWakeLock) {
      try { await screenWakeLock.release(); } catch (_) {}
      screenWakeLock = null;
    }
    composition?.remove();
    if (originalParent && source.parentNode !== originalParent) {
      if (originalNext && originalNext.parentNode === originalParent) originalParent.insertBefore(source, originalNext);
      else originalParent.appendChild(source);
    }
    if (source) {
      if (originalStyle === null) source.removeAttribute("style");
      else source.setAttribute("style", originalStyle);
      if (originalClass === null) source.removeAttribute("class");
      else source.setAttribute("class", originalClass);
    }
    if (mediaWrap) {
      if (originalMediaStyle === null) mediaWrap.removeAttribute("style");
      else mediaWrap.setAttribute("style", originalMediaStyle);
    }
    for (const item of hiddenMediaNodes) {
      if (item.style === null) item.el.removeAttribute("style");
      else item.el.setAttribute("style", item.style);
      item.el.hidden = item.hidden;
    }
    for (const item of transparentLayers) {
      if (item.style === null) item.el.removeAttribute("style");
      else item.el.setAttribute("style", item.style);
    }
    if (videoObjectUrl) URL.revokeObjectURL(videoObjectUrl);
    nativeFrameVideo?.pause();
    if (nativeFrameVideo) {
      nativeFrameVideo.removeAttribute("src");
      nativeFrameVideo.load();
    }
    if (audioObjectUrl) URL.revokeObjectURL(audioObjectUrl);
    diagnostics.totalSeconds = Number(((performance.now() - diagnosticStartedAt) / 1000).toFixed(2));
    diagnostics.finishedAt = new Date().toISOString();
    diagnostics.browser = navigator.userAgent;
    diagnostics.visibilityAtFinish = document.visibilityState;
    try { onDiagnostics(diagnostics); }
    catch (reportError) { console.warn("[Inspirations vidéo] Impossible de transmettre le diagnostic :", reportError); }
  }
}
