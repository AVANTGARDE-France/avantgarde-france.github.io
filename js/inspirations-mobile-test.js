/* AVANT-GARDE — LABORATOIRE PARTAGE IPHONE
 * Module autonome : ne modifie pas le moteur de partage existant.
 * POC 1 : capture du recto (y compris GIF animé) par instantanés DOM
 * successifs, assemblés dans un canvas puis enregistrés par MediaRecorder.
 */
(() => {
  "use strict";
  const testButton = document.getElementById("inspirationMobileTestButton");
  const shareButton = document.getElementById("inspirationMobileShareButton");
  const statusNode = document.getElementById("inspirationMobileTestStatus");
  if (!testButton || testButton.dataset.mobileTestReady === "true") return;
  testButton.dataset.mobileTestReady = "true";

  let generatedFile = null;
  let generatedUrl = null;
  let busy = false;

  function status(message) {
    if (!statusNode) return;
    statusNode.textContent = message;
    statusNode.classList.add("visible");
  }
  function wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
  function supportedMime() {
    if (!window.MediaRecorder) return "";
    const candidates = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    return candidates.find(type => MediaRecorder.isTypeSupported?.(type)) || "";
  }
  function safeName(value) {
    return (value || "inspiration").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "").slice(0, 48) || "inspiration";
  }
  async function snapshotCard() {
    const source = document.getElementById("projectModalFront");
    const modal = document.getElementById("projectModal");
    if (!source || !modal?.classList.contains("open")) {
      throw new Error("Ouvre d'abord une carte Inspiration en grand, puis son verso.");
    }
    const original = source.querySelector(".project-card");
    if (!original) throw new Error("Le recto de la carte est introuvable.");
    const clone = original.cloneNode(true);
    clone.querySelectorAll("button,a,input,video,iframe").forEach(node => node.remove());
    clone.querySelectorAll(".project-card-inner").forEach(node => { node.style.transform = "none"; });
    clone.style.cssText += ";position:relative!important;left:auto!important;top:auto!important;width:360px!important;height:450px!important;min-width:360px!important;min-height:450px!important;max-width:none!important;max-height:none!important;transform:none!important;margin:0!important";
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:fixed;left:-12000px;top:0;width:360px;height:450px;overflow:hidden;z-index:-1;pointer-events:none";
    host.appendChild(clone);
    document.body.appendChild(host);
    try {
      const images = [...clone.querySelectorAll("img")];
      await Promise.all(images.map(img => {
        if (!img.complete) return new Promise(resolve => {
          img.addEventListener("load", resolve, {once:true});
          img.addEventListener("error", resolve, {once:true});
        });
        return Promise.resolve();
      }));
      const { toCanvas } = await import("https://esm.sh/html-to-image@1.11.11");
      const capture = async () => {
        const canvas = await toCanvas(clone, {
          width: 360, height: 450, pixelRatio: 1,
          backgroundColor: "#07152d",
          cacheBust: false,
          skipAutoScale: true
        });
        if (!canvas.width || !canvas.height) throw new Error("La capture de la carte est vide.");
        return canvas;
      };
      return { capture, host };
    } catch (error) {
      host.remove();
      throw error;
    }
  }

  async function makeRecording() {
    if (!navigator.mediaDevices && !HTMLCanvasElement.prototype.captureStream) {
      throw new Error("Safari ne propose pas captureStream sur ce téléphone.");
    }
    if (!HTMLCanvasElement.prototype.captureStream || !window.MediaRecorder) {
      throw new Error("L'enregistrement vidéo du canvas n'est pas disponible dans ce Safari.");
    }
    const mimeType = supportedMime();
    if (!mimeType) throw new Error("Safari ne propose aucun format vidéo MediaRecorder reconnu (MP4/WebM).");
    const { capture, host } = await snapshotCard();
    const firstFrame = await capture();
    const output = document.createElement("canvas");
    output.width = 720;
    output.height = 900;
    const context = output.getContext("2d", { alpha: false });
    if (!context) { host.remove(); throw new Error("Canvas 2D indisponible."); }
    const stream = output.captureStream(10);
    let recorder;
    const chunks = [];
    try {
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1800000 });
      const stopped = new Promise((resolve, reject) => {
        recorder.addEventListener("dataavailable", event => {
          if (event.data?.size) chunks.push(event.data);
        });
        recorder.addEventListener("stop", resolve, {once:true});
        recorder.addEventListener("error", event => reject(event.error || new Error("Erreur MediaRecorder.")), {once:true});
      });
      recorder.start(250);
      const started = performance.now();
      let frameCount = 0;
      context.drawImage(firstFrame, 0, 0, output.width, output.height);
      frameCount++;
      host.remove();
      status("Capture iPhone en cours… " + frameCount + " images.");
      while (performance.now() - started < 3000) {
        const frame = await capture();
        context.clearRect(0, 0, output.width, output.height);
        context.drawImage(frame, 0, 0, output.width, output.height);
        frameCount++;
        status("Capture iPhone en cours… " + frameCount + " images.");
        await wait(100);
      }
      recorder.stop();
      await stopped;
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
      if (blob.size < 12000) throw new Error("Le fichier vidéo généré est trop petit ou vide.");
      return { blob, frameCount, mimeType: blob.type || mimeType };
    } finally {
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch (_) {}
      }
      stream.getTracks().forEach(track => track.stop());
      host.remove();
    }
  }

  testButton.addEventListener("click", async event => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    busy = true;
    testButton.disabled = true;
    shareButton.hidden = true;
    status("Vérification des capacités Safari…");
    try {
      const mediaWrap = document.querySelector("#projectModalFront .project-card-image-wrap[data-inspiration-media-url]");
      const mediaUrl = mediaWrap?.dataset.inspirationMediaUrl || "";
      if (/(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|dai\.ly)/i.test(mediaUrl)) {
        throw new Error("Test vidéo YouTube non inclus dans cette première version : Safari ne permet pas de capturer directement le contenu d'une iframe protégée. Je prépare ensuite le test avec un MP4 choisi sur le téléphone.");
      }
      if (/\.(mp4|m4v|mov|webm|m3u8)(?:[?#]|$)/i.test(mediaUrl)) {
        throw new Error("Cette carte utilise une vidéo. Le premier prototype teste les cartes photo/GIF. Le test MP4 sur iPhone sera la prochaine étape.");
      }
      const result = await makeRecording();
      generatedFile = new File([result.blob], "avantgarde-test-iphone." + (result.mimeType.includes("mp4") ? "mp4" : "webm"), {type: result.mimeType});
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
      generatedUrl = URL.createObjectURL(generatedFile);
      const link = document.createElement("a");
      link.href = generatedUrl;
      link.download = generatedFile.name;
      link.textContent = "Enregistrer le fichier test";
      link.style.cssText = "display:inline-block;margin:8px;color:#f0d58a";
      status("Vidéo de test créée (" + Math.round(generatedFile.size / 1024) + " Ko, " + result.frameCount + " captures). Appuie sur « Partager le test » pour ouvrir la feuille de partage iOS, ou utilise le lien ci-dessous.\nFormat : " + result.mimeType);
      statusNode.appendChild(document.createElement("br"));
      statusNode.appendChild(link);
      shareButton.hidden = false;
    } catch (error) {
      console.error("[Test iPhone Avant-gardE]", error);
      status(error?.message || "Échec du test iPhone. Consulte la console Safari.");
    } finally {
      busy = false;
      testButton.disabled = false;
    }
  });

  shareButton.addEventListener("click", async event => {
    event.preventDefault();
    event.stopPropagation();
    if (!generatedFile) { status("Aucun fichier test à partager."); return; }
    try {
      if (navigator.canShare?.({ files: [generatedFile] }) && navigator.share) {
        await navigator.share({ files: [generatedFile], title: "Test carte Avant-gardE" });
        status("Feuille de partage iOS ouverte.");
      } else {
        status("Le partage de fichier n'est pas disponible dans cette configuration Safari. Utilise le lien « Enregistrer le fichier test ».");
      }
    } catch (error) {
      if (error?.name !== "AbortError") status("Partage iOS impossible : " + (error?.message || "erreur inconnue"));
    }
  });
  console.info("[Test iPhone Avant-gardE] Module expérimental chargé.");
})();
