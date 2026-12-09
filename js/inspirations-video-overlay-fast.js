/* AVANT-GARDE — EXPORT MOBILE VIDEO + CALQUE HTML
   Capture native en temps réel : vidéo décodée par Safari, cadre HTML rasterisé
   une seule fois en PNG transparent, puis superposé sur le canvas.
   Le son original est repris depuis le flux média natif.
*/
const WIDTH = 1080;
const HEIGHT = 1350;
const FPS = 30;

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

function chooseMp4MimeType() {
  if (!window.MediaRecorder) throw new Error("L’enregistrement vidéo natif n’est pas disponible dans ce navigateur.");
  const candidates = [
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4;codecs=avc1",
    "video/mp4"
  ];
  return candidates.find(type => MediaRecorder.isTypeSupported(type)) || "";
}

async function muxOriginalAudio(videoOnlyBlob, originalFile, onProgress) {
  onProgress("Récupération séparée de la piste audio originale…");
  const media = await import("https://cdn.jsdelivr.net/npm/mediabunny/+esm");
  const {
    Input, ALL_FORMATS, BlobSource, EncodedPacketSink,
    EncodedVideoPacketSource, EncodedAudioPacketSource,
    Output, Mp4OutputFormat, BufferTarget
  } = media;

  const videoInput = new Input({ formats: ALL_FORMATS, source: new BlobSource(videoOnlyBlob) });
  const audioInput = new Input({ formats: ALL_FORMATS, source: new BlobSource(originalFile) });
  let output = null;
  try {
    const videoTrack = await videoInput.getPrimaryVideoTrack();
    const audioTrack = await audioInput.getPrimaryAudioTrack();
    if (!videoTrack) throw new Error("La vidéo créée par Safari ne contient aucune piste vidéo exploitable.");
    if (!audioTrack) throw new Error("Le MP4 original ne contient aucune piste audio exploitable.");

    const videoCodec = await videoTrack.getCodec();
    const audioCodec = await audioTrack.getCodec();
    if (videoCodec !== "avc" && videoCodec !== "h264")
      throw new Error("Le codec vidéo produit par Safari (" + videoCodec + ") ne peut pas être remuxé en MP4 sans réencodage.");
    if (audioCodec !== "aac")
      throw new Error("La piste audio originale utilise le codec " + audioCodec + " ; le remuxage direct AAC est impossible sans réencodage.");

    const videoConfig = await videoTrack.getDecoderConfig();
    const audioConfig = await audioTrack.getDecoderConfig();
    const videoPackets = new EncodedPacketSink(videoTrack);
    const audioPackets = new EncodedPacketSink(audioTrack);
    const firstVideoPacket = await videoPackets.getFirstPacket();
    const firstAudioPacket = await audioPackets.getFirstPacket();
    if (!firstVideoPacket || !firstAudioPacket)
      throw new Error("Impossible de lire les paquets audio/vidéo du fichier source.");

    const videoSource = new EncodedVideoPacketSource(videoCodec);
    const audioSource = new EncodedAudioPacketSource(audioCodec);
    const target = new BufferTarget();
    output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
    output.addVideoTrack(videoSource, { frameRate: FPS });
    output.addAudioTrack(audioSource);
    await output.start();

    let videoCount = 0;
    let audioCount = 0;
    const copyVideo = async () => {
      let packet = firstVideoPacket;
      while (packet) {
        await videoSource.add(packet, videoCount === 0 ? { decoderConfig: videoConfig } : undefined);
        videoCount++;
        packet = await videoPackets.getNextPacket(packet);
      }
    };
    const copyAudio = async () => {
      let packet = firstAudioPacket;
      while (packet) {
        await audioSource.add(packet, audioCount === 0 ? { decoderConfig: audioConfig } : undefined);
        audioCount++;
        packet = await audioPackets.getNextPacket(packet);
      }
    };
    await Promise.all([copyVideo(), copyAudio()]);
    await output.finalize();
    const buffer = target.buffer;
    if (!buffer || buffer.byteLength < 10000)
      throw new Error("Le remuxage audio/vidéo n’a pas produit de MP4 valide.");
    onProgress("Piste audio originale réintégrée sans réencodage.");
    return new Blob([buffer], { type: "video/mp4" });
  } catch (error) {
    if (output && output.state !== "finalized") {
      try { await output.cancel(); } catch (_) {}
    }
    throw new Error("Réintégration du son impossible : " + (error?.message || error));
  }
}

export async function generateFastOverlayMp4({ source, sourceFile, onProgress = () => {} }) {
  if (!(sourceFile instanceof Blob) || !sourceFile.size) throw new Error("Le MP4 extrait du ZIP est introuvable.");
  const mimeType = chooseMp4MimeType();
  if (!mimeType) throw new Error("Safari ne propose pas l’enregistrement MP4 natif sur cet appareil. Aucun ancien mécanisme ne sera lancé automatiquement.");

  const overlay = await makeOverlay(source, onProgress);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas vidéo inaccessible.");

  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  video.controls = false;
  video.src = URL.createObjectURL(sourceFile);
  let wakeLock = null;
  let animationFrame = 0;
  let stopped = false;
  let objectUrl = video.src;
  let recorder = null;

  try {
    onProgress("Ouverture de la vidéo et de sa piste audio…");
    await waitEvent(video, "loadedmetadata", "error", 30000, "Le MP4 n’a pas pu être ouvert en 30 secondes.");
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error("Durée de la vidéo source invalide.");
    video.currentTime = 0;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await waitEvent(video, "loadeddata", "error", 30000, "La première image du MP4 n’a pas pu être décodée.");
    }

    // Safari iOS ne fournit pas toujours video.captureStream() ni sa piste audio.
    // On enregistre uniquement l’image, puis on remuxera les paquets AAC du MP4 original.
    const canvasStream = canvas.captureStream(FPS);
    recorder = new MediaRecorder(canvasStream, {
      mimeType,
      videoBitsPerSecond: 8000000,
      audioBitsPerSecond: 192000
    });
    const chunks = [];
    const recordingDone = new Promise((resolve, reject) => {
      recorder.addEventListener("dataavailable", event => {
        if (event.data?.size) chunks.push(event.data);
      });
      recorder.addEventListener("error", () => reject(new Error("Safari a interrompu l’enregistrement du MP4.")), { once: true });
      recorder.addEventListener("stop", () => resolve(), { once: true });
    });

    const draw = () => {
      if (stopped) return;
      ctx.fillStyle = "#07152d";
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      const sw = video.videoWidth || WIDTH;
      const sh = video.videoHeight || HEIGHT;
      const fit = Math.min(WIDTH / sw, HEIGHT / sh);
      const dw = sw * fit;
      const dh = sh * fit;
      ctx.drawImage(video, (WIDTH - dw) / 2, (HEIGHT - dh) / 2, dw, dh);
      ctx.drawImage(overlay, 0, 0, WIDTH, HEIGHT);
      onProgress("Enregistrement natif " + Math.min(100, Math.floor(video.currentTime / video.duration * 100)) + " % — " +
        Math.floor(video.currentTime) + " / " + Math.ceil(video.duration) + " s…");
      if (video.ended) {
        stopped = true;
        if (recorder.state !== "inactive") recorder.stop();
        return;
      }
      animationFrame = requestAnimationFrame(draw);
    };

    if ("wakeLock" in navigator && document.visibilityState === "visible") {
      try { wakeLock = await navigator.wakeLock.request("screen"); } catch (_) {}
    }
    onProgress("Incrustation du cadre et enregistrement vidéo…");
    recorder.start(1000);
    await video.play();
    draw();
    await recordingDone;

    const videoOnlyBlob = new Blob(chunks, { type: mimeType });
    if (videoOnlyBlob.size < 10000) throw new Error("L’enregistrement natif a produit un fichier MP4 vide ou incomplet.");
    return await muxOriginalAudio(videoOnlyBlob, sourceFile, onProgress);
  } finally {
    stopped = true;
    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch (_) {}
    }
    if (wakeLock) { try { await wakeLock.release(); } catch (_) {} }
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}
