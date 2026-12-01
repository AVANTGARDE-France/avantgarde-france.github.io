/* AVANT-GARDE — EXPORT MOBILE EXPÉRIMENTAL
   Chaîne mobile isolée :
   1) extraction des pistes par GenDownload ;
   2) récupération temporaire des flux dans la mémoire du navigateur ;
   3) multiplexage MP4 local (Mediabunny) ;
   4) proposition d'un seul MP4 à télécharger.

   Aucun fichier vidéo n'est hébergé sur GitHub Pages ou Supabase.
   Ne touche pas au partage ordinateur ni à inspirations-video-share.js.
*/
(() => {
  "use strict";

  const button = document.getElementById("inspirationDownloadTestButton");
  const modal = document.getElementById("projectModal");
  const cardFront = document.getElementById("projectModalFront");
  const statusNode = document.getElementById("inspirationShareStatus");

  const GEN_API = "https://gendownload.com/api/extract";
  const MEDIABUNNY_URL = "https://cdn.jsdelivr.net/npm/mediabunny/+esm";
  const MAX_TRACK_BYTES = 450 * 1024 * 1024;

  if (!button || !modal || !cardFront) return;

  const originalButtonLabel = button.textContent || "Test MP4";

  function isYouTubeUrl(value) {
    try {
      const host = new URL(value).hostname.replace(/^www\./i, "").toLowerCase();
      return host === "youtube.com" || host === "m.youtube.com" ||
        host === "youtu.be" || host.endsWith(".youtube.com");
    } catch (_) {
      return false;
    }
  }

  function getVideoUrl() {
    const media = cardFront.querySelector(
      ".project-card-image-wrap[data-inspiration-media-url]"
    );
    return media?.dataset.inspirationMediaUrl || "";
  }

  function refreshVisibility() {
    button.hidden = !isYouTubeUrl(getVideoUrl());
  }

  new MutationObserver(refreshVisibility).observe(cardFront, {
    childList: true, subtree: true, attributes: true
  });
  new MutationObserver(refreshVisibility).observe(modal, {
    attributes: true, attributeFilter: ["class", "data-card-stage"]
  });
  refreshVisibility();

  let timer = null;
  let startedAt = 0;

  function elapsed() {
    const seconds = Math.floor((Date.now() - startedAt) / 1000);
    return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" +
      String(seconds % 60).padStart(2, "0");
  }

  function stopTimer() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  function setStatus(message) {
    stopTimer();
    if (!statusNode) return;
    statusNode.replaceChildren(document.createTextNode(message));
    statusNode.classList.add("visible");
  }

  function startTimer(label) {
    stopTimer();
    startedAt = Date.now();
    const update = () => {
      if (!statusNode) return;
      statusNode.textContent = label + " " + elapsed() +
        " écoulées. Garde cette page ouverte pendant la préparation.";
      statusNode.classList.add("visible");
    };
    update();
    timer = setInterval(update, 1000);
  }

  function getFormatUrl(format) {
    return format?.url || format?.downloadUrl || format?.download_url ||
      format?.link || "";
  }

  function selectTracks(payload) {
    const formats = Array.isArray(payload?.formats) ? payload.formats : [];
    const videos = formats.filter(item => {
      const type = String(item?.type || "").toLowerCase();
      const ext = String(item?.ext || item?.extension || "").toLowerCase().replace(/^\./, "");
      const label = String(item?.label || item?.quality || "").toLowerCase();
      return type === "video" && (ext === "mp4" || label.includes("mp4"));
    });
    const audios = formats.filter(item => {
      const type = String(item?.type || "").toLowerCase();
      return type === "audio";
    });

    // Préfère la meilleure vidéo MP4 proposée, sans supposer un nom de qualité.
    const video = videos.sort((a, b) =>
      (Number(b.filesize) || 0) - (Number(a.filesize) || 0)
    )[0];
    const audio = audios.sort((a, b) =>
      (Number(b.filesize) || 0) - (Number(a.filesize) || 0)
    )[0];

    if (!video || !audio || !getFormatUrl(video) || !getFormatUrl(audio)) {
      throw new Error(
        "GenDownload n'a pas fourni une piste vidéo MP4 et une piste audio séparées. " +
        "Aucun fichier n'a été téléchargé."
      );
    }
    return { video, audio };
  }

  async function extractWithGenDownload(videoUrl) {
    const response = await fetch(GEN_API, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ url: videoUrl })
    });

    if (!response.ok) {
      throw new Error("Échec de l'extraction GenDownload (HTTP " + response.status + ").");
    }
    const payload = await response.json();
    return selectTracks(payload);
  }

  async function fetchTrack(format, label) {
    const url = getFormatUrl(format);
    const response = await fetch(url, {
      method: "GET",
      mode: "cors",
      credentials: "omit"
    });

    if (!response.ok) {
      throw new Error("Téléchargement de la piste " + label +
        " impossible (HTTP " + response.status + ").");
    }

    const blob = await response.blob();
    if (!blob.size) throw new Error("La piste " + label + " reçue est vide.");
    if (blob.size > MAX_TRACK_BYTES) {
      throw new Error("La piste " + label + " dépasse la limite de sécurité de 450 Mo.");
    }
    return blob;
  }

  async function muxTracks(videoBlob, audioBlob) {
    const mb = await import(MEDIABUNNY_URL);
    const {
      Input, ALL_FORMATS, BlobSource, EncodedPacketSink,
      EncodedVideoPacketSource, EncodedAudioPacketSource,
      Output, Mp4OutputFormat, BufferTarget
    } = mb;

    if (!Input || !EncodedPacketSink || !EncodedVideoPacketSource ||
        !EncodedAudioPacketSource || !Output || !Mp4OutputFormat || !BufferTarget) {
      throw new Error("La bibliothèque de multiplexage n'a pas pu être initialisée.");
    }

    const videoInput = new Input({
      formats: ALL_FORMATS,
      source: new BlobSource(videoBlob)
    });
    const audioInput = new Input({
      formats: ALL_FORMATS,
      source: new BlobSource(audioBlob)
    });

    try {
      const videoTrack = await videoInput.getPrimaryVideoTrack();
      const audioTrack = await audioInput.getPrimaryAudioTrack();

      if (!videoTrack) throw new Error("La piste vidéo extraite n'est pas lisible.");
      if (!audioTrack) throw new Error("La piste audio extraite n'est pas lisible.");

      const videoCodec = await videoTrack.getCodec();
      const audioCodec = await audioTrack.getCodec();
      const videoConfig = await videoTrack.getDecoderConfig();
      const audioConfig = await audioTrack.getDecoderConfig();

      if (!videoCodec || !audioCodec || !videoConfig || !audioConfig) {
        throw new Error(
          "Le codec des pistes n'est pas compatible avec le multiplexage MP4 local."
        );
      }

      const target = new BufferTarget();
      const output = new Output({
        format: new Mp4OutputFormat(),
        target
      });

      const videoSource = new EncodedVideoPacketSource(videoCodec);
      const audioSource = new EncodedAudioPacketSource(audioCodec);

      output.addVideoTrack(videoSource);
      output.addAudioTrack(audioSource);
      await output.start();

      const videoSink = new EncodedPacketSink(videoTrack);
      const audioSink = new EncodedPacketSink(audioTrack);

      let firstVideoPacket = true;
      let firstAudioPacket = true;

      // Les deux pistes sont lues en parallèle pour conserver leur synchronisation
      // et éviter de bloquer le tampon de multiplexage.
      await Promise.all([
        (async () => {
          for await (const packet of videoSink.packets()) {
            if (firstVideoPacket) {
              await videoSource.add(packet, { decoderConfig: videoConfig });
              firstVideoPacket = false;
            } else {
              await videoSource.add(packet);
            }
          }
          videoSource.close();
        })(),
        (async () => {
          for await (const packet of audioSink.packets()) {
            if (firstAudioPacket) {
              await audioSource.add(packet, { decoderConfig: audioConfig });
              firstAudioPacket = false;
            } else {
              await audioSource.add(packet);
            }
          }
          audioSource.close();
        })()
      ]);

      if (firstVideoPacket || firstAudioPacket) {
        throw new Error("Une des pistes extraites ne contient aucun paquet média.");
      }

      await output.finalize();
      const buffer = target.buffer;
      if (!buffer || !buffer.byteLength) {
        throw new Error("Le MP4 final est vide.");
      }
      return new Blob([buffer], { type: "video/mp4" });
    } finally {
      videoInput.dispose();
      audioInput.dispose();
    }
  }

  function showFinalDownload(blob, duration) {
    if (!statusNode) return;

    const url = URL.createObjectURL(blob);
    statusNode.replaceChildren();

    const message = document.createElement("div");
    message.textContent = "Le MP4 avec image et son est prêt (" +
      (blob.size / 1024 / 1024).toFixed(1) + " Mo). ";

    const link = document.createElement("a");
    link.href = url;
    link.download = "avant-garde-inspiration.mp4";
    link.textContent = "Télécharger le MP4";
    link.style.cssText =
      "display:inline-block;margin:8px 0;padding:11px 16px;border-radius:8px;" +
      "background:#d6ad55;color:#07152d;font-weight:700;text-decoration:none";

    const note = document.createElement("div");
    note.style.cssText = "font-size:11px;opacity:.85;margin-top:5px";
    note.textContent = "Préparé en " + duration +
      ". Les pistes intermédiaires sont restées temporaires dans le navigateur.";

    statusNode.append(message, link, note);
    statusNode.classList.add("visible");
  }

  button.addEventListener("click", async () => {
    if (button.disabled) return;

    if (!modal.classList.contains("open") ||
        modal.dataset.cardStage !== "VERSO") {
      setStatus("Retourne la carte sur son verso avant de lancer le téléchargement.");
      return;
    }

    const videoUrl = getVideoUrl();
    if (!isYouTubeUrl(videoUrl)) {
      setStatus("Cette carte ne contient pas de lien YouTube reconnu.");
      return;
    }

    button.disabled = true;
    button.textContent = "Extraction…";

    let videoBlob = null;
    let audioBlob = null;

    try {
      startTimer("Extraction des pistes vidéo et audio en cours…");
      const tracks = await extractWithGenDownload(videoUrl);

      button.textContent = "Récupération…";
      startTimer("Récupération temporaire des deux pistes en cours…");
      [videoBlob, audioBlob] = await Promise.all([
        fetchTrack(tracks.video, "vidéo"),
        fetchTrack(tracks.audio, "audio")
      ]);

      button.textContent = "Multiplexage…";
      startTimer("Assemblage local du MP4 avec son en cours…");

      const finalBlob = await muxTracks(videoBlob, audioBlob);
      const duration = elapsed();
      stopTimer();
      showFinalDownload(finalBlob, duration);
      button.textContent = "MP4 prêt";
    } catch (error) {
      console.error("[Avant-gardE export mobile]", error);
      const message = error?.message || "Erreur inconnue pendant la préparation du MP4.";
      setStatus(message);
      button.textContent = "Réessayer";
      button.disabled = false;
      return;
    } finally {
      // Les Blob sources intermédiaires ne sont pas téléchargés sur l'appareil.
      videoBlob = null;
      audioBlob = null;
    }

    setTimeout(() => {
      button.textContent = originalButtonLabel;
      button.disabled = false;
    }, 5000);
  });

  button.textContent = "Télécharger MP4 avec son";
})();
