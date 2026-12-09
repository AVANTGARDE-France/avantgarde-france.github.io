/* AVANT-GARDE — EXPORT MOBILE VIDEO + CALQUE HTML
   Capture native en temps réel : vidéo décodée par Safari, cadre HTML rasterisé
   une seule fois en PNG transparent, puis superposé sur le canvas.
   Le son original est repris depuis le flux média natif.
*/
const WIDTH = 1080;
const HEIGHT = 1350;
export const AVANTGARDE_VIDEO_ENGINE_VERSION = "20261209-webcodecs03";
const FPS = 30;
const TEST_DURATION_SECONDS = 10;

function waitEvent(target, success, failure, timeoutMs, timeoutMessage) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error(timeoutMessage)); }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      target.removeEventListener(success, onSuccess);
      if (failure) target.removeEventListener(failure, onFailure);
    };
    const onSuccess = () => { cleanup(); resolve(); };
    const onFailure = () => { cleanup(); reject(new Error("Le navigateur a rencontré une erreur pendant la préparation de la vidéo.")); };
    target.addEventListener(success, onSuccess, { once: true });
    if (failure) target.addEventListener(failure, onFailure, { once: true });
  });
}

async function makeOverlay(source, onProgress) {
  if (!source?.getBoundingClientRect) throw new Error("Cadre HTML de la carte introuvable.");
  onProgress("Préparation du cadre HTML transparent…");
  if (document.fonts?.ready) await document.fonts.ready;
  const rect = source.getBoundingClientRect();
  if (!rect.width || !rect.height) throw new Error("La carte doit être visible sur son verso avant l’export.");

  const html2canvasModule = await import("https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm");
  const html2canvas = html2canvasModule.default || html2canvasModule;
  const snapshot = await html2canvas(source, {
    backgroundColor: null,
    scale: Math.min(3, Math.max(2, WIDTH / rect.width)),
    useCORS: true,
    allowTaint: false,
    logging: false,
    width: rect.width,
    height: rect.height,
    onclone: clonedDocument => {
      const clone = clonedDocument.getElementById(source.id);
      if (!clone) return;
      clone.querySelectorAll(".project-card-image-wrap img, .project-card-image-wrap video, .project-card-image-wrap picture, .project-card-image-wrap iframe")
        .forEach(node => { node.style.setProperty("display", "none", "important"); });
      clone.querySelectorAll(".project-card, .project-card-inner, .project-card-face, .project-card-front")
        .forEach(node => {
          node.style.setProperty("background", "transparent", "important");
          node.style.setProperty("background-color", "transparent", "important");
          node.style.setProperty("background-image", "none", "important");
        });
      const media = clone.querySelector(".project-card-image-wrap");
      if (media) {
        media.style.setProperty("background", "transparent", "important");
        media.style.setProperty("background-image", "none", "important");
      }
    }
  });

  const overlay = document.createElement("canvas");
  overlay.width = WIDTH;
  overlay.height = HEIGHT;
  const ctx = overlay.getContext("2d", { alpha: true });
  if (!ctx) throw new Error("Impossible de créer le calque graphique transparent.");
  const scale = Math.min(WIDTH / rect.width, HEIGHT / rect.height);
  const drawWidth = rect.width * scale;
  const drawHeight = rect.height * scale;
  ctx.drawImage(snapshot, (WIDTH - drawWidth) / 2, (HEIGHT - drawHeight) / 2, drawWidth, drawHeight);
  return overlay;
}

export async function generateFastOverlayMp4({ source, sourceFile, onProgress = () => {} }) {
  if (!(sourceFile instanceof Blob) || !sourceFile.size) {
    throw new Error("Le MP4 extrait du ZIP est introuvable.");
  }
  if (typeof VideoDecoder === "undefined" || typeof VideoEncoder === "undefined") {
    throw new Error("WebCodecs n’est pas disponible dans cette version de Safari. Le fichier original reste intact.");
  }

  onProgress("Préparation du cadre HTML…");
  const overlay = await makeOverlay(source, onProgress);
  const media = await import("https://cdn.jsdelivr.net/npm/mediabunny/+esm");
  const {
    Input, ALL_FORMATS, BlobSource, VideoSampleSink, EncodedPacketSink,
    VideoSample, VideoSampleSource, EncodedAudioPacketSource,
    Quality, Output, Mp4OutputFormat, BufferTarget
  } = media;

  if (!Input || !VideoSampleSink || !VideoSampleSource || !EncodedPacketSink || !VideoSample) {
    throw new Error("La version de Mediabunny chargée ne fournit pas les fonctions WebCodecs nécessaires.");
  }

  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(sourceFile) });
  let output = null;
  try {
    onProgress("Analyse du MP4 original…");
    const videoTrack = await input.getPrimaryVideoTrack();
    const audioTrack = await input.getPrimaryAudioTrack();
    if (!videoTrack) throw new Error("Aucune piste vidéo n’a été trouvée dans le MP4.");
    if (!audioTrack) throw new Error("Aucune piste audio n’a été trouvée dans le MP4 original.");

    const canDecode = await videoTrack.canDecode();
    if (!canDecode) throw new Error("Safari ne sait pas décoder le codec vidéo de ce MP4 avec WebCodecs.");
    const audioCodec = await audioTrack.getCodec();
    if (audioCodec !== "aac") {
      throw new Error("La piste audio est en " + audioCodec + " et ne peut pas être copiée directement dans ce MP4. Le fichier original reste intact.");
    }

    const duration = await videoTrack.computeDuration();
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("Durée vidéo source invalide.");
    const exportDuration = Math.min(duration, TEST_DURATION_SECONDS);

    const target = new BufferTarget();
    const videoSource = new VideoSampleSource({
      codec: "avc",
      quality: new Quality({ bitrate: 8000000 }),
      latencyMode: "quality",
      hardwareAcceleration: "no-preference",
      keyFrameInterval: 2
    });
    const audioSource = new EncodedAudioPacketSource(audioCodec);
    output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
    output.addVideoTrack(videoSource, { frameRate: FPS });
    output.addAudioTrack(audioSource);
    await output.start();

    const videoSink = new VideoSampleSink(videoTrack);
    const audioSink = new EncodedPacketSink(audioTrack);
    const audioConfig = await audioTrack.getDecoderConfig();
    let audioPackets = 0;
    let encodedFrames = 0;
    let lastProgress = 0;

    // Copie des paquets AAC d'origine en parallèle du décodage/réencodage vidéo.
    const copyAudio = (async () => {
      for await (const packet of audioSink.packets()) {
        if (packet.timestamp >= exportDuration) break;
        await audioSource.add(packet, audioPackets === 0 ? { decoderConfig: audioConfig } : undefined);
        audioPackets++;
      }
      audioSource.close();
    })();

    const frameCanvas = document.createElement("canvas");
    frameCanvas.width = WIDTH;
    frameCanvas.height = HEIGHT;
    const ctx = frameCanvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Impossible de créer le canvas de traitement vidéo.");

    onProgress("Décodage, incrustation et encodage WebCodecs — traitement hors temps réel…");
    for await (const sample of videoSink.samples(0, exportDuration)) {
      const sampleTimestamp = sample.timestamp;
      try {
        ctx.fillStyle = "#07152d";
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
        const sw = sample.displayWidth || sample.codedWidth;
        const sh = sample.displayHeight || sample.codedHeight;
        const fit = Math.min(WIDTH / sw, HEIGHT / sh);
        const dw = sw * fit;
        const dh = sh * fit;
        sample.draw(ctx, (WIDTH - dw) / 2, (HEIGHT - dh) / 2, dw, dh);
        ctx.drawImage(overlay, 0, 0, WIDTH, HEIGHT);

        const timestamp = Math.max(0, sample.timestamp);
        const frameDuration = sample.duration > 0 ? sample.duration : 1 / FPS;
        const renderedSample = new VideoSample(frameCanvas, {
          timestamp,
          duration: frameDuration
        });
        await videoSource.add(renderedSample);
        renderedSample.close();
      } finally {
        sample.close();
      }

      encodedFrames++;
      const percent = Math.min(99, Math.floor(sampleTimestamp / exportDuration * 100));
      if (percent >= lastProgress + 1) {
        lastProgress = percent;
        onProgress("Traitement WebCodecs : " + percent + " % — " + encodedFrames + " images.");
      }
    }

    videoSource.close();
    await copyAudio;
    if (!encodedFrames) throw new Error("Aucune image n’a pu être décodée et encodée.");
    if (!audioPackets) throw new Error("Aucun paquet audio n’a été trouvé dans le MP4 original.");

    onProgress("Finalisation du MP4 et synchronisation des pistes…");
    await output.finalize();
    const buffer = target.buffer;
    if (!buffer || buffer.byteLength < 10000) throw new Error("Le MP4 final est vide ou incomplet.");

    onProgress("Test de " + exportDuration.toFixed(1) + " secondes terminé : " + encodedFrames + " images, audio original conservé.");
    return new Blob([buffer], { type: "video/mp4" });
  } catch (error) {
    if (output && output.state !== "finalized") {
      try { await output.cancel(); } catch (_) {}
    }
    throw new Error("Export WebCodecs impossible : " + (error?.message || error) + " Le MP4 original reste intact.");
  } finally {
    input.dispose();
  }
}
