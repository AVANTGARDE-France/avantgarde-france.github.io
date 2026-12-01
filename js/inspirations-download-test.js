/* AVANT-GARDE — TEST MOBILE : EXTRACTION GENDOWNLOAD + MULTIPLEXAGE
   Étape 1 : conserve l'appel GenDownload déjà validé.
   Étape 2 : récupère les deux pistes en mémoire et les assemble en MP4.
   Aucun fichier intermédiaire n'est enregistré dans Téléchargements.
   Module isolé : ne modifie pas le partage ordinateur ni les décorations.
*/
(() => {
  "use strict";

  const button = document.getElementById("inspirationDownloadTestButton");
  const modal = document.getElementById("projectModal");
  const source = document.getElementById("projectModalFront");
  const statusNode = document.getElementById("inspirationShareStatus");
  const EXTRACT_API = "https://gendownload.com/api/extract";
  const MEDIABUNNY_URL = "https://cdn.jsdelivr.net/npm/mediabunny/+esm";
  const MAX_TRACK_BYTES = 350 * 1024 * 1024;

  if (!button || !modal || !source) return;

  const isYouTubeUrl = value => {
    try {
      const host = new URL(value).hostname.replace(/^www\./i, "").toLowerCase();
      return host === "youtube.com" || host === "m.youtube.com" ||
        host === "youtu.be" || host.endsWith(".youtube.com");
    } catch (_) { return false; }
  };

  const getVideoUrl = () => {
    const media = source.querySelector(".project-card-image-wrap[data-inspiration-media-url]");
    return media?.dataset.inspirationMediaUrl || "";
  };

  const refreshVisibility = () => { button.hidden = !isYouTubeUrl(getVideoUrl()); };
  new MutationObserver(refreshVisibility).observe(source, {
    childList: true, subtree: true, attributes: true
  });
  new MutationObserver(refreshVisibility).observe(modal, {
    attributes: true, attributeFilter: ["class", "data-card-stage"]
  });
  refreshVisibility();

  let progressTimer = null;
  let startedAt = 0;
  const formatElapsed = ms => {
    const total = Math.floor(ms / 1000);
    return String(Math.floor(total / 60)).padStart(2, "0") + ":" +
      String(total % 60).padStart(2, "0");
  };
  const stopTimer = () => {
    if (progressTimer) clearInterval(progressTimer);
    progressTimer = null;
  };
  const status = message => {
    stopTimer();
    if (!statusNode) return;
    statusNode.textContent = message;
    statusNode.classList.add("visible");
  };
  const showProgress = label => {
    stopTimer();
    startedAt = Date.now();
    const update = () => {
      if (!statusNode) return;
      statusNode.textContent = label + " " +
        formatElapsed(Date.now() - startedAt) +
        " écoulées. Garde cette page ouverte.";
      statusNode.classList.add("visible");
    };
    update();
    progressTimer = setInterval(update, 1000);
  };

  // Même endpoint, même POST et même lecture JSON que l'extracteur validé.
  async function extractTracks(videoUrl) {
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
      throw new Error("GenDownload n’a pas répondu (réseau ou autorisation CORS).");
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      let detail = "";
      try {
        const payload = await response.json();
        detail = payload?.error || payload?.message || payload?.detail || "";
      } catch (_) {}
      throw new Error("GenDownload : erreur HTTP " + response.status +
        (detail ? " — " + detail : "."));
    }

    const data = await response.json();
    if (!Array.isArray(data.formats)) {
      throw new Error(data?.error || data?.message || "Aucun format retourné par GenDownload.");
    }

    const mp4s = data.formats.filter(format =>
      format?.type === "video" &&
      String(format.ext || "").toLowerCase() === "mp4" &&
      typeof format.url === "string" && format.url
    );
    const audios = data.formats.filter(format =>
      format?.type === "audio" &&
      typeof format.url === "string" && format.url
    );

    if (!mp4s.length) throw new Error("GenDownload ne propose aucun flux vidéo MP4.");
    if (!audios.length) {
      throw new Error("GenDownload a extrait la vidéo, mais n’a fourni aucune piste audio séparée.");
    }

    const quality = format => {
      const match = String(format.label || "").match(/(\d{3,4})p?/i);
      return match ? Number(match[1]) : 0;
    };
    mp4s.sort((a, b) => quality(b) - quality(a));
    audios.sort((a, b) => (Number(b.filesize) || 0) - (Number(a.filesize) || 0));

    return {
      video: { ...mp4s[0], url: new URL(mp4s[0].url, "https://gendownload.com").href },
      audio: { ...audios[0], url: new URL(audios[0].url, "https://gendownload.com").href }
    };
  }

  // Les URL /api/stream sont lues en mémoire, jamais enregistrées séparément.
  async function fetchTrack(format, label) {
    let response;
    try {
      response = await fetch(format.url, {
        method: "GET",
        mode: "cors",
        credentials: "omit"
      });
    } catch (_) {
      throw new Error("GenDownload a bien extrait les pistes, mais Safari ne peut pas les lire directement (CORS ou réseau). Le multiplexage ne peut pas commencer.");
    }
    if (!response.ok) {
      throw new Error("Impossible de récupérer la piste " + label +
        " (HTTP " + response.status + ").");
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error("La piste " + label + " reçue est vide.");
    if (blob.size > MAX_TRACK_BYTES) {
      throw new Error("La piste " + label + " dépasse 350 Mo : arrêt pour protéger la mémoire de l’iPhone.");
    }
    return blob;
  }

  async function muxMp4(videoBlob, audioBlob) {
    const mb = await import(MEDIABUNNY_URL);
    const {
      Input, ALL_FORMATS, BlobSource, EncodedPacketSink,
      EncodedVideoPacketSource, EncodedAudioPacketSource,
      Output, Mp4OutputFormat, BufferTarget
    } = mb;

    const videoInput = new Input({ formats: ALL_FORMATS, source: new BlobSource(videoBlob) });
    const audioInput = new Input({ formats: ALL_FORMATS, source: new BlobSource(audioBlob) });

    try {
      const videoTrack = await videoInput.getPrimaryVideoTrack();
      const audioTrack = await audioInput.getPrimaryAudioTrack();
      if (!videoTrack) throw new Error("Le fichier vidéo reçu n’est pas lisible.");
      if (!audioTrack) throw new Error("Le fichier audio reçu n’est pas lisible.");

      const videoCodec = await videoTrack.getCodec();
      const audioCodec = await audioTrack.getCodec();
      const videoConfig = await videoTrack.getDecoderConfig();
      const audioConfig = await audioTrack.getDecoderConfig();
      if (!videoCodec || !audioCodec || !videoConfig || !audioConfig) {
        throw new Error("Les codecs des pistes ne sont pas compatibles avec le MP4 final.");
      }

      const target = new BufferTarget();
      const output = new Output({ format: new Mp4OutputFormat(), target });
      const videoSource = new EncodedVideoPacketSource(videoCodec);
      const audioSource = new EncodedAudioPacketSource(audioCodec);
      output.addVideoTrack(videoSource);
      output.addAudioTrack(audioSource);
      await output.start();

      const videoSink = new EncodedPacketSink(videoTrack);
      const audioSink = new EncodedPacketSink(audioTrack);
      let videoCount = 0;
      let audioCount = 0;

      await Promise.all([
        (async () => {
          for await (const packet of videoSink.packets()) {
            await videoSource.add(packet, videoCount === 0 ? { decoderConfig: videoConfig } : undefined);
            videoCount++;
          }
          videoSource.close();
        })(),
        (async () => {
          for await (const packet of audioSink.packets()) {
            await audioSource.add(packet, audioCount === 0 ? { decoderConfig: audioConfig } : undefined);
            audioCount++;
          }
          audioSource.close();
        })()
      ]);

      if (!videoCount || !audioCount) throw new Error("Une des deux pistes ne contient aucune donnée.");
      await output.finalize();
      if (!target.buffer?.byteLength) throw new Error("Le fichier MP4 assemblé est vide.");
      return new Blob([target.buffer], { type: "video/mp4" });
    } finally {
      videoInput.dispose();
      audioInput.dispose();
    }
  }

  function showFinalFile(blob) {
    if (!statusNode) return;
    const url = URL.createObjectURL(blob);
    statusNode.replaceChildren();
    const message = document.createElement("div");
    message.textContent = "MP4 avec image et son prêt — " +
      (blob.size / 1024 / 1024).toFixed(1) + " Mo.";
    const link = document.createElement("a");
    link.href = url;
    link.download = "avant-garde-inspiration.mp4";
    link.textContent = "Télécharger le MP4 final";
    link.style.cssText = "display:inline-block;margin:8px 0;padding:10px 14px;border-radius:8px;background:#07152d;color:#f0d58a;font-weight:700;text-decoration:underline";
    statusNode.append(message, link);
    statusNode.classList.add("visible");
  }

  button.addEventListener("click", async () => {
    if (button.disabled) return;
    if (!modal.classList.contains("open") || modal.dataset.cardStage !== "VERSO") {
      status("Retourne la carte sur son verso avant de lancer le test.");
      return;
    }
    const videoUrl = getVideoUrl();
    if (!isYouTubeUrl(videoUrl)) {
      status("Cette carte ne contient pas de lien YouTube reconnu.");
      return;
    }

    const originalLabel = button.textContent || "Extraire MP4";
    button.disabled = true;

    let videoBlob = null;
    let audioBlob = null;
    try {
      button.textContent = "Extraction…";
      showProgress("Extraction GenDownload en cours…");
      const tracks = await extractTracks(videoUrl);

      button.textContent = "Téléchargement des pistes…";
      showProgress("Récupération temporaire de la vidéo et du son…");
      [videoBlob, audioBlob] = await Promise.all([
        fetchTrack(tracks.video, "vidéo"),
        fetchTrack(tracks.audio, "audio")
      ]);

      button.textContent = "Assemblage…";
      showProgress("Multiplexage local du MP4 avec son…");
      const finalBlob = await muxMp4(videoBlob, audioBlob);
      stopTimer();
      showFinalFile(finalBlob);
      button.textContent = "MP4 assemblé";
    } catch (error) {
      console.error("[Avant-gardE mobile mux]", error);
      status(error?.message || "Échec de la préparation du MP4.");
      button.textContent = "Réessayer";
      button.disabled = false;
      return;
    } finally {
      videoBlob = null;
      audioBlob = null;
    }

    setTimeout(() => {
      button.textContent = originalLabel;
      button.disabled = false;
    }, 5000);
  });

  button.textContent = "Extraire + assembler MP4";
})();
