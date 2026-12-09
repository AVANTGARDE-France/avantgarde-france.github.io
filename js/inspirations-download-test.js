/* MEMO PROJET — NE PAS SUPPRIMER LORS DES ÉVOLUTIONS :
   Une sauvegarde complète du fonctionnement stable existe sur la branche
   GitHub "backup/video-share-stable-20261207".
   Cette sauvegarde est un filet de sécurité pendant les optimisations.
   Quand tous les tests seront validés, supprimer cette branche de backup
   (et uniquement à la demande explicite de l'utilisateur).
*/
/* AVANT-GARDE — EXPORT MOBILE MULTI-TELEPHONES
   1. GenDownload extrait les pistes.
   2. Le navigateur télécharge les deux pistes via leurs liens directs (pas de fetch CORS).
   3. L'utilisateur sélectionne les deux fichiers depuis Fichiers / Téléchargements.
   4. Mediabunny effectue le multiplexage local et produit un MP4.
   Module de test isolé : ne modifie pas le partage ordinateur.
*/
(() => {
  "use strict";
  const button = document.getElementById("inspirationMobileDownloadButton");
  const modal = document.getElementById("projectModal");
  const source = document.getElementById("projectModalFront");
  const statusNode = document.getElementById("inspirationShareStatus");
  const EXTRACT_API = "https://gendownload.com/api/extract";
  const MEDIABUNNY_URL = "https://cdn.jsdelivr.net/npm/mediabunny/+esm";
  if (!button || !modal || !source || !statusNode) return;

  const isYouTubeUrl = value => {
    try {
      const host = new URL(value).hostname.replace(/^www\./i, "").toLowerCase();
      return host === "youtube.com" || host === "m.youtube.com" ||
        host === "youtu.be" || host.endsWith(".youtube.com");
    } catch (_) { return false; }
  };
  const getVideoUrl = () => source.querySelector(
    ".project-card-image-wrap[data-inspiration-media-url]"
  )?.dataset.inspirationMediaUrl || "";
  const refreshVisibility = () => { button.dataset.mobileYoutube = isYouTubeUrl(getVideoUrl()) ? "true" : "false"; };
  new MutationObserver(refreshVisibility).observe(source,{childList:true,subtree:true,attributes:true});
  new MutationObserver(refreshVisibility).observe(modal,{attributes:true,attributeFilter:["class","data-card-stage"]});
  refreshVisibility();

  let timer = null;
  function stopTimer(){if(timer)clearInterval(timer);timer=null}
  function showStatus(message){
    stopTimer();statusNode.replaceChildren(document.createTextNode(message));
    statusNode.classList.add("visible");
  }
  function formatTime(seconds){
    const sec=Math.max(0,Math.ceil(seconds));
    return String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");
  }
  function countdown(label, seconds, finishedMessage){
    stopTimer();
    const duration=Math.max(1,Math.ceil(seconds));
    const deadline=Date.now()+duration*1000;
    const update=()=>{
      const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));
      statusNode.textContent=label+" "+formatTime(remaining)+". Garde cette page ouverte.";
      statusNode.classList.add("visible");
      if(remaining===0){
        stopTimer();
        if(finishedMessage)statusNode.textContent=finishedMessage;
      }
    };
    update();
    if(duration>0)timer=setInterval(update,1000);
  }
  function countdownDownload(label, seconds, finishedMessage){
    stopTimer();
    const authorizationDeadline=Date.now()+20000;
    const updateAuthorization=()=>{
      const remaining=Math.max(0,Math.ceil((authorizationDeadline-Date.now())/1000));
      statusNode.textContent="Autorisation en cours "+formatTime(remaining);
      statusNode.classList.add("visible");
      if(remaining===0){
        stopTimer();
        countdown(label,seconds,finishedMessage);
      }
    };
    updateAuthorization();
    timer=setInterval(updateAuthorization,1000);
  }
  function trackSizeBytes(track){
    const raw=track?.filesize ?? track?.filesize_approx ?? track?.size ?? 0;
    if(typeof raw==="number"&&Number.isFinite(raw)&&raw>0)return raw;
    const value=String(raw||"").trim().replace(",",".");
    const match=value.match(/^([0-9]+(?:\.[0-9]+)?)\s*(B|KB|KIB|MB|MIB|GB|GIB)?$/i);
    if(!match)return 0;
    const amount=Number(match[1]);
    const unit=(match[2]||"B").toUpperCase();
    const multiplier=unit==="GB"||unit==="GIB"?1073741824:
      unit==="MB"||unit==="MIB"?1048576:
      unit==="KB"||unit==="KIB"?1024:1;
    return amount*multiplier;
  }
  function estimatedDownloadSeconds(track){
    const bytes=trackSizeBytes(track);
    const megabytes=bytes>0?bytes/1048576:30;
    return Math.max(1,Math.ceil(megabytes/30*60));
  }
  function formatTrackSize(track){
    const bytes=trackSizeBytes(track);
    return bytes>0?(bytes/1048576).toFixed(1).replace(".",",")+" Mo":"taille inconnue";
  }
  function fileExtension(track,fallback){
    const ext=String(track?.ext||fallback).toLowerCase().replace(/[^a-z0-9]/g,"");
    return ext||fallback;
  }

  async function extractArchive(videoUrl){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),120000);
    try{
      const response=await fetch("https://gendownload.com/api/zip",{
        method:"POST",mode:"cors",credentials:"omit",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({urls:[videoUrl],quality:"best"}),
        signal:controller.signal
      });
      if(!response.ok){
        let detail="";
        try{detail=await response.text()}catch(_){}
        throw new Error("GenDownload ZIP HTTP "+response.status+(detail?" : "+detail.slice(0,200):""));
      }
      const raw=await response.text();
      let data;
      try { data=JSON.parse(raw); }
      catch (_) {
        throw new Error("Réponse GenDownload ZIP illisible ("+raw.length+" caractères) : "+raw.slice(0,160));
      }
      if(!data?.url)throw new Error("GenDownload n’a pas fourni de lien ZIP : "+(data?.error||data?.message||raw.slice(0,160)));
      const archiveUrl=new URL(data.url,"https://gendownload.com");
      if(!/^https?:$/.test(archiveUrl.protocol))throw new Error("GenDownload a fourni un lien ZIP invalide.");
      let sizeBytes=Number(data.filesize||data.fileSize||data.size||data.content_length||data.contentLength||0);
      if(!(sizeBytes>0)){
        try{
          const head=await fetch(archiveUrl.href,{method:"HEAD",mode:"cors",credentials:"omit"});
          sizeBytes=Number(head.headers.get("content-length")||0);
        }catch(_){}
      }
      return {url:archiveUrl.href,sizeBytes:sizeBytes>0?sizeBytes:0};
    }catch(error){
      if(error?.name==="AbortError")throw new Error("La préparation de l’archive dépasse 2 minutes.");
      if(error instanceof TypeError)throw new Error("Safari ne peut pas joindre GenDownload pour préparer l’archive (réseau ou CORS).");
      throw error;
    }finally{clearTimeout(timeout)}
  }

  function safeFilePart(value){
    return String(value||"avant-garde").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
      .replace(/[^a-z0-9_-]+/gi,"-").replace(/^-|-$/g,"").slice(0,40)||"avant-garde";
  }


  function waitSeconds(seconds,label){
    return new Promise(resolve=>{
      stopTimer();
      const duration=Math.max(1,Math.ceil(seconds));
      const deadline=Date.now()+duration*1000;
      const update=()=>{
        const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));
        statusNode.textContent=label+" "+formatTime(left);
        statusNode.classList.add("visible");
        if(left===0){stopTimer();resolve()}
      };
      update();
      timer=setInterval(update,1000);
    });
  }

  function triggerNativeDownload(track){
    const link=document.createElement("a");
    link.href=track.url;
    link.rel="noopener";
    link.style.display="none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }


  function showFilePicker(){
    statusNode.replaceChildren();
    const intro=document.createElement("p");
    intro.textContent="Sélectionne le ZIP téléchargé gendownload.zip puis télécharge.\\nAttention : ne quitte pas la page, même pour lire un SMS !";
    intro.style.cssText="white-space:pre-line;line-height:1.5";
    const input=document.createElement("input");
    input.type="file";input.accept=".zip,application/zip";
    input.style.cssText="display:block;width:100%;padding:10px 0;color:inherit";
    const extract=document.createElement("button");
    extract.type="button";extract.textContent="Télécharger";
    extract.disabled=true;
    extract.style.cssText="margin-top:10px;padding:12px 16px;border:0;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700";
    let selected=null;
    input.addEventListener("change",()=>{selected=input.files?.[0]||null;extract.disabled=!selected});
    extract.addEventListener("click",async()=>{
      if(!selected)return;
      input.disabled=true;extract.disabled=true;
      try{
        showStatus("Ouverture de l’archive ZIP…");
        const JSZip=(await import("https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm")).default;
        const zip=await JSZip.loadAsync(selected);
        const entries=Object.values(zip.files).filter(x=>!x.dir&&/\.mp4$/i.test(x.name));
        if(!entries.length)throw new Error("Aucun fichier MP4 trouvé dans l’archive.");
        const mp4=await entries[0].async("blob");
        if(!mp4.size)throw new Error("Le MP4 extrait est vide.");
        showStatus("Ajout des décorations HTML de la carte…");
        lastExportDiagnostics = null;
        const finalBlob=await decorateMp4(mp4);
        showFinalFile(finalBlob,lastExportDiagnostics);
      }catch(error){
        console.error("[Avant-gardE ZIP export]",error);
        showStatus(error?.message||"Impossible d’extraire le MP4 de l’archive.");
        addDiagnosticsDownload(statusNode,lastExportDiagnostics);
        input.disabled=false;extract.disabled=false;
      }
    });
    statusNode.append(intro,input,extract);statusNode.classList.add("visible");
  }

  let lastExportDiagnostics = null;

  async function decorateMp4(muxedBlob){
    const exporter=await import("./inspirations-video-share.js?v=20261209-progress01");
    if(typeof exporter.generateVideoShare!=="function")
      throw new Error("Le moteur de décoration HTML est indisponible.");
    if(!("VideoEncoder" in window)||!("OffscreenCanvas" in window))
      throw new Error("Ce navigateur ne prend pas en charge l'encodage vidéo nécessaire aux décorations HTML.");
    const file=new File([muxedBlob],"avant-garde-source.mp4",{type:"video/mp4"});
    const url=URL.createObjectURL(file);
    try{
      return await exporter.generateVideoShare({
        source,
        mediaUrl:url,
        sourceFile:file,
        onProgress:message=>showStatus(message),
        onDiagnostics:diagnostics=>{lastExportDiagnostics=diagnostics;}
      });
    }finally{
      URL.revokeObjectURL(url);
    }
  }

  function showArchiveDownload(archive){
    stopTimer();
    statusNode.replaceChildren();

    const intro=document.createElement("p");
    intro.textContent="ÉTAPE 1 — TÉLÉCHARGEMENT DU ZIP";
    intro.style.cssText="font-size:14px;font-weight:700;line-height:1.4;margin:12px 0 6px";

    const link=document.createElement("a");
    link.href=archive.url;
    link.textContent="Télécharger l’archive vidéo";
    link.style.cssText="display:block;width:100%;box-sizing:border-box;padding:13px 18px;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700;text-align:center;text-decoration:none";

    const progress=document.createElement("div");
    progress.setAttribute("role","status");
    progress.setAttribute("aria-live","polite");
    progress.style.cssText="display:none;margin-top:12px;padding:12px;border:1px solid rgba(214,173,85,.55);border-radius:8px;line-height:1.5";
    const progressTitle=document.createElement("strong");
    progressTitle.textContent="Téléchargement lancé dans Safari";
    const progressText=document.createElement("p");
    progressText.textContent="Le ZIP peut être volumineux : cette étape peut prendre plusieurs minutes. Laisse Safari terminer le téléchargement avant de passer à l’étape 2. Garde cette page ouverte.";
    progressText.style.cssText="margin:6px 0 0;font-size:13px";
    const progressTrack=document.createElement("div");
    progressTrack.style.cssText="height:5px;margin-top:10px;background:rgba(127,127,127,.25);border-radius:5px;overflow:hidden";
    const progressBar=document.createElement("div");
    progressBar.style.cssText="height:100%;width:35%;background:#d6ad55;border-radius:5px;animation:avantgardeDownloadIndeterminate 1.4s ease-in-out infinite alternate";
    progressTrack.append(progressBar);
    const progressStyle=document.createElement("style");
    progressStyle.textContent="@keyframes avantgardeDownloadIndeterminate{from{transform:translateX(-100%)}to{transform:translateX(185%)}}";
    progress.append(progressStyle,progressTitle,progressText,progressTrack);

    const hint=document.createElement("p");
    hint.style.cssText="font-size:14px;font-weight:700;line-height:1.4;margin:16px 0 6px";
    hint.textContent="ÉTAPE 2 — APRÈS LA FIN DU TÉLÉCHARGEMENT";

    const confirmation=document.createElement("button");
    confirmation.type="button";
    confirmation.textContent="Le ZIP est entièrement téléchargé — continuer";
    confirmation.disabled=false;
    confirmation.style.cssText="display:block;width:100%;margin:12px 0;padding:13px 18px;border:0;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700;opacity:1";
    let estimateTimer=null;
    confirmation.addEventListener("click",()=>{
      if(confirmation.disabled)return;
      if(estimateTimer){clearInterval(estimateTimer);estimateTimer=null}
      showFilePicker();
    });
    link.addEventListener("click",()=>{
      progress.style.display="block";
      link.textContent="Téléchargement relancé dans Safari";
      progressTitle.textContent="Téléchargement en cours dans Safari";
      const sizeMo=archive.sizeBytes>0?archive.sizeBytes/1048576:0;
      const estimatedMinutes=sizeMo>0?Math.max(1,Math.ceil(sizeMo/30)):0;
      let remaining=estimatedMinutes*60;
      const estimateLine=sizeMo>0
        ?"Taille du ZIP : "+sizeMo.toFixed(1).replace(".",",")+" Mo. Estimation indicative : environ "+estimatedMinutes+" min (base : 30 Mo par minute)."
        :"La taille du ZIP n’est pas communiquée par le serveur : impossible de calculer une durée fiable. Base indicative : 1 min par 30 Mo.";
      const updateEstimate=()=>{
        if(!estimatedMinutes){progressText.textContent=estimateLine+" Safari gère le transfert en arrière-plan ; son avancement réel n’est pas accessible à cette page. Vérifie dans Téléchargements avant de confirmer.";return}
        const minutes=Math.floor(remaining/60),seconds=remaining%60;
        const timerText=minutes+" min "+String(seconds).padStart(2,"0")+" s restantes (estimation)";
        progressText.textContent=estimateLine+"\n"+(remaining>0?timerText:"Durée estimée atteinte : Safari peut encore télécharger. Vérifie dans Téléchargements avant de confirmer.")+"\nSafari ne communique pas les octets reçus à cette page.";
        if(remaining>0)remaining--;
        else{clearInterval(estimateTimer);estimateTimer=null}
      };
      if(estimateTimer)clearInterval(estimateTimer);
      updateEstimate();
      if(estimatedMinutes>0)estimateTimer=setInterval(updateEstimate,1000);
      progressText.style.whiteSpace="pre-line";
      confirmation.textContent="Confirmer la fin du téléchargement — étape 2";
    });

    statusNode.append(intro,link,progress,hint,confirmation);
    statusNode.classList.add("visible");
  }

  async function muxSelectedFiles(files){
    const mb=await import(MEDIABUNNY_URL);
    const {Input,ALL_FORMATS,BlobSource,EncodedPacketSink,EncodedVideoPacketSource,
      EncodedAudioPacketSource,Output,Mp4OutputFormat,BufferTarget}=mb;
    if(!Input||!EncodedPacketSink||!Output||!BufferTarget)
      throw new Error("Le moteur de multiplexage n’a pas pu être chargé.");
    const inputs=files.map(file=>new Input({formats:ALL_FORMATS,source:new BlobSource(file)}));
    try{
      const tracks=await Promise.all(inputs.map(async input=>({
        input,video:await input.getPrimaryVideoTrack(),audio:await input.getPrimaryAudioTrack()
      })));
      const videoEntry=tracks.find(x=>x.video);
      const audioEntry=tracks.find(x=>x.audio);
      if(!videoEntry)throw new Error("Aucun fichier vidéo détecté. Sélectionne la piste vidéo MP4.");
      if(!audioEntry)throw new Error("Aucun fichier audio détecté. Sélectionne la piste audio.");
      if(videoEntry===audioEntry&&videoEntry.audio&&videoEntry.video){
        throw new Error("Un des fichiers contient déjà image et son. Sélectionne séparément la vidéo et l’audio extraits.");
      }
      const vt=videoEntry.video,at=audioEntry.audio;
      const vc=await vt.getCodec(),ac=await at.getCodec();
      const vcfg=await vt.getDecoderConfig(),acfg=await at.getDecoderConfig();
      if(!vc||!ac||!vcfg||!acfg)throw new Error("Codec non reconnu pour le MP4 final.");
      const target=new BufferTarget();
      const output=new Output({format:new Mp4OutputFormat(),target});
      const vs=new EncodedVideoPacketSource(vc),as=new EncodedAudioPacketSource(ac);
      output.addVideoTrack(vs);output.addAudioTrack(as);await output.start();
      const vSink=new EncodedPacketSink(vt),aSink=new EncodedPacketSink(at);
      let vn=0,an=0;
      await Promise.all([
        (async()=>{for await(const packet of vSink.packets()){await vs.add(packet,vn===0?{decoderConfig:vcfg}:undefined);vn++}vs.close()})(),
        (async()=>{for await(const packet of aSink.packets()){await as.add(packet,an===0?{decoderConfig:acfg}:undefined);an++}as.close()})()
      ]);
      if(!vn||!an)throw new Error("Une des pistes sélectionnées est vide.");
      await output.finalize();
      if(!target.buffer?.byteLength)throw new Error("Le MP4 final est vide.");
      return new Blob([target.buffer],{type:"video/mp4"});
    }finally{for(const input of inputs)input.dispose()}
  }

  function downloadDiagnosticsReport(diagnostics){
    if(!diagnostics)return;
    const payload=JSON.stringify(diagnostics,null,2);
    const reportBlob=new Blob([payload],{type:"application/json"});
    const url=URL.createObjectURL(reportBlob);
    const link=document.createElement("a");
    link.href=url;
    link.download="avant-garde-diagnostic-montage-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";
    link.style.display="none";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }

  function addDiagnosticsDownload(container,diagnostics){
    if(!diagnostics)return;
    const reportButton=document.createElement("button");
    reportButton.type="button";
    reportButton.textContent="Télécharger le rapport JSON";
    reportButton.style.cssText="display:block;margin-top:10px;padding:10px 14px;border:0;border-radius:6px;background:#d6ad55;color:#07152d;font-weight:700";
    reportButton.addEventListener("click",()=>downloadDiagnosticsReport(diagnostics));
    container.append(reportButton);
  }

  function showFinalFile(blob,diagnostics){
    statusNode.replaceChildren();
    const info=document.createElement("p");
    info.textContent="MP4 avec image et son prêt — "+(blob.size/1048576).toFixed(1)+" Mo.";
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download="avant-garde-inspiration.mp4";link.textContent="Télécharger le MP4 final";
    link.style.cssText="display:inline-block;padding:12px 16px;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700;text-decoration:none";
    statusNode.append(info,link);
    link.addEventListener("click",()=>{
      const chooser=document.getElementById("inspirationSocialChooser");
      const mobileStep=document.getElementById("inspirationMobileTransferStep");
      const choices=document.getElementById("inspirationSocialChoices");
      if(mobileStep)mobileStep.hidden=true;
      if(choices)choices.hidden=false;
      if(chooser)chooser.hidden=false;
      modal.dispatchEvent(new Event("inspiration:share-complete"));
    });
    if(diagnostics){
      const report=document.createElement("details");
      report.open=true;
      report.style.cssText="margin-top:14px;padding:12px;border:1px solid rgba(214,173,85,.55);border-radius:8px;font-size:13px;line-height:1.55";
      const summary=document.createElement("summary");
      summary.textContent="Diagnostic du montage — "+diagnostics.totalSeconds+" s";
      const list=document.createElement("ul");
      list.style.cssText="margin:8px 0 0;padding-left:20px";
      const rows=[
        ["Durée source",diagnostics.sourceDurationSeconds+" s"],
        ["Décodage / préparation",diagnostics.stagesSeconds.nativeDecoderReady??"n/d"],
        ["Pixels modifiés entre les images 0 et 30",diagnostics.webMotionCanvasChangedPixels],
        ["Encodage vidéo",diagnostics.stagesSeconds.videoEncodingDone??"n/d"],
        ["Réintégration audio",diagnostics.audioMuxSeconds+" s"],
        ["Images encodées",diagnostics.encodedFrames]
      ];
      for(const [label,value] of rows){
        const li=document.createElement("li");li.textContent=label+" : "+value;list.append(li);
      }
      report.append(summary,list);
      const copy=document.createElement("button");
      copy.type="button";copy.textContent="Copier le diagnostic";
      copy.style.cssText="margin-top:10px;padding:8px 12px;border:0;border-radius:6px;background:#d6ad55;color:#07152d;font-weight:700";
      copy.addEventListener("click",async()=>{
        const payload=JSON.stringify(diagnostics,null,2);
        try{await navigator.clipboard.writeText(payload);copy.textContent="Diagnostic copié";}
        catch(_){copy.textContent="Sélectionne le rapport pour le copier";}
      });
      report.append(copy);statusNode.append(report);
      addDiagnosticsDownload(statusNode,diagnostics);
    }
    statusNode.classList.add("visible");
  }

  button.addEventListener("click",async()=>{
    if(button.disabled)return;
    if(!modal.classList.contains("open")||modal.dataset.cardStage!=="VERSO"){
      showStatus("Retourne la carte sur son verso avant de lancer le test.");return;
    }
    const videoUrl=getVideoUrl();
    if(!isYouTubeUrl(videoUrl)){showStatus("Cette carte ne contient pas de lien YouTube reconnu.");return}
    const label=button.querySelector(".inspiration-share-label");
    const originalLabel=label?.innerHTML||"Partager<br>via mobile";
    button.disabled=true;
    try{
      if(label)label.textContent="Préparation…";
      countdown("Préparation de l’archive",15,"GenDownload prépare toujours l’archive…");
      const archive=await extractArchive(videoUrl);
      if(label)label.textContent="Téléchargement…";
      showArchiveDownload(archive);
      if(label)label.textContent="Choisir le ZIP";
    }catch(error){
      console.error("[Avant-gardE mobile extraction]",error);
      showStatus(error?.message||"Échec de l’extraction.");
      if(label)label.textContent="Réessayer";
      button.disabled=false;return;
    }
    setTimeout(()=>{if(label)label.innerHTML=originalLabel;button.disabled=false},1200);
  });
})();