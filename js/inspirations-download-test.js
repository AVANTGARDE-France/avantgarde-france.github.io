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
      return {url:archiveUrl.href};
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
        const finalBlob=await decorateMp4(mp4);
        showFinalFile(finalBlob);
      }catch(error){
        console.error("[Avant-gardE ZIP export]",error);
        showStatus(error?.message||"Impossible d’extraire le MP4 de l’archive.");
        input.disabled=false;extract.disabled=false;
      }
    });
    statusNode.append(intro,input,extract);statusNode.classList.add("visible");
  }

  async function decorateMp4(muxedBlob){
    const exporter=await import("./inspirations-video-share.js?v=20261209-audiofix01");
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
        onProgress:message=>showStatus(message)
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
    progress.append(progressTitle);

    const hint=document.createElement("p");
    hint.style.cssText="font-size:14px;font-weight:700;line-height:1.4;margin:16px 0 6px";
    hint.textContent="ÉTAPE 2 — APRÈS LA FIN DU TÉLÉCHARGEMENT";

    const confirmation=document.createElement("button");
    confirmation.type="button";
    confirmation.textContent="Passer à l’étape 2 — mon téléchargement est prêt";
    confirmation.disabled=false;
    confirmation.style.cssText="display:none;width:100%;margin:12px 0;padding:13px 18px;border:0;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700;opacity:1";
    confirmation.addEventListener("click",()=>{
      if(confirmation.disabled)return;
      showFilePicker();
    });
    link.addEventListener("click",()=>{
      progress.style.display="block";
      link.textContent="Téléchargement relancé dans Safari";
      progressTitle.textContent="Téléchargement en cours dans Safari";
      confirmation.style.display="block";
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

  function showFinalFile(blob){
    statusNode.replaceChildren();
    const info=document.createElement("p");
    info.textContent="Vidéo avec son prête — "+(blob.size/1048576).toFixed(1)+" Mo.";
    const saveButton=document.createElement("button");
    saveButton.type="button";
    saveButton.textContent="Enregistrer la vidéo";
    saveButton.style.cssText="display:block;width:100%;padding:13px 18px;border:0;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700;cursor:pointer";
    saveButton.addEventListener("click",async()=>{
      if(saveButton.disabled)return;
      saveButton.disabled=true;
      const file=new File([blob],"avant-garde-inspiration.mp4",{type:"video/mp4",lastModified:Date.now()});
      try{
        if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
          await navigator.share({files:[file],title:"Vidéo Avant-gardE"});
          const chooser=document.getElementById("inspirationSocialChooser");
          const mobileStep=document.getElementById("inspirationMobileTransferStep");
          const choices=document.getElementById("inspirationSocialChoices");
          if(mobileStep)mobileStep.hidden=true;
          if(choices)choices.hidden=false;
          if(chooser)chooser.hidden=false;
          modal.dispatchEvent(new Event("inspiration:share-complete"));
          showStatus("Feuille de partage iOS ouverte : choisis « Enregistrer la vidéo » pour l’ajouter à Photos.");
        }else{
          const url=URL.createObjectURL(blob);
          const link=document.createElement("a");
          link.href=url;link.download="avant-garde-inspiration.mp4";link.style.display="none";
          document.body.appendChild(link);link.click();link.remove();
          setTimeout(()=>URL.revokeObjectURL(url),120000);
          showStatus("Téléchargement lancé. Safari enregistre le MP4 dans Fichiers/Téléchargements ; pour l’ajouter à Photos, ouvre le fichier puis utilise Partager > Enregistrer la vidéo.");
        }
      }catch(error){
        if(error?.name!=="AbortError")showStatus(error?.message||"Impossible d’ouvrir la feuille de partage iOS.");
      }finally{saveButton.disabled=false}
    });
    statusNode.append(info,saveButton);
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