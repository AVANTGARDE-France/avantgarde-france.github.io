/* AVANT-GARDE — EXPORT MOBILE MULTI-TELEPHONES
   1. GenDownload extrait les pistes.
   2. Le navigateur télécharge les deux pistes via leurs liens directs (pas de fetch CORS).
   3. L'utilisateur sélectionne les deux fichiers depuis Fichiers / Téléchargements.
   4. Mediabunny effectue le multiplexage local et produit un MP4.
   Module de test isolé : ne modifie pas le partage ordinateur.
*/
(() => {
  "use strict";
  const button = document.getElementById("inspirationDownloadTestButton");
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
  const refreshVisibility = () => { button.hidden = !isYouTubeUrl(getVideoUrl()); };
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

  async function extractTracks(videoUrl){
    const request=async()=>{
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),35000);
      try{
        const response=await fetch(EXTRACT_API,{
          method:"POST",mode:"cors",credentials:"omit",
          headers:{"Content-Type":"application/json","Accept":"application/json"},
          body:JSON.stringify({url:videoUrl}),
          signal:controller.signal
        });
        if(!response.ok)throw new Error("HTTP "+response.status);
        const data=await response.json();
        if(!Array.isArray(data.formats))throw new Error(data?.error||data?.message||"Réponse GenDownload invalide.");
        return data;
      }finally{clearTimeout(timeout)}
    };
    let data;
    try{
      data=await request();
    }catch(firstError){
      console.warn("[Avant-gardE] Première tentative GenDownload échouée",firstError);
      try{
        await new Promise(resolve=>setTimeout(resolve,1500));
        data=await request();
      }catch(secondError){
        console.error("[Avant-gardE] Deuxième tentative GenDownload échouée",secondError);
        if(secondError?.name==="AbortError")
          throw new Error("GenDownload n’a pas répondu en 35 secondes. La requête a été interrompue ; réessaie dans un instant.");
        if(firstError?.name==="AbortError")
          throw new Error("GenDownload n’a pas répondu après deux tentatives. Vérifie le réseau ou le contrôle CORS.");
        throw new Error("Safari n’a pas pu lire la réponse de GenDownload (réseau ou CORS). Le contrôle préalable OPTIONS ou la connexion a probablement échoué.");
      }
    }
    const videos=data.formats.filter(x=>x?.type==="video"&&String(x.ext||"").toLowerCase()==="mp4"&&x.url);
    const audios=data.formats.filter(x=>x?.type==="audio"&&x.url);
    if(!videos.length)throw new Error("GenDownload ne propose aucune piste vidéo MP4.");
    if(!audios.length)throw new Error("GenDownload n’a fourni aucune piste audio séparée.");
    const quality=x=>Number((String(x.label||"").match(/(\\d{3,4})p?/i)||[])[1]||0);
    const audioRank=x=>{
      const ext=String(x.ext||"").toLowerCase();
      const label=String(x.label||"").toLowerCase();
      return ext==="m4a"?3:ext==="aac"?2:label.includes("m4a")?3:label.includes("aac")?2:1;
    };
    videos.sort((a,b)=>quality(b)-quality(a)||trackSizeBytes(b)-trackSizeBytes(a));
    audios.sort((a,b)=>audioRank(b)-audioRank(a)||trackSizeBytes(b)-trackSizeBytes(a));
    return {
      video:{...videos[0],url:new URL(videos[0].url,"https://gendownload.com").href},
      audio:{...audios[0],url:new URL(audios[0].url,"https://gendownload.com").href}
    };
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
    intro.textContent="Les deux demandes de téléchargement ont été déclenchées. Vérifie que les deux fichiers sont bien terminés dans Téléchargements, puis sélectionne-les ici pour l'assemblage.";
    const pickerLabel=document.createElement("label");
    pickerLabel.textContent="Sélectionner les deux fichiers téléchargés";
    pickerLabel.style.cssText="display:block;margin:12px 0 6px;font-weight:700";
    const input=document.createElement("input");
    input.type="file";input.multiple=true;input.accept="video/*,audio/*,.mp4,.m4a,.webm,.mp3,.aac,.opus";
    input.style.cssText="display:block;width:100%;padding:10px 0;color:inherit";
    const assemble=document.createElement("button");
    assemble.type="button";assemble.textContent="Assembler et décorer la vidéo";
    assemble.disabled=true;
    assemble.style.cssText="margin-top:10px;padding:12px 16px;border:0;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700";
    const selection=document.createElement("p");
    selection.style.cssText="font-size:12px;opacity:.85";
    let chosen=[];
    input.addEventListener("change",()=>{
      chosen=Array.from(input.files||[]);
      assemble.disabled=chosen.length!==2;
      selection.textContent=chosen.length===2
        ?"2 fichiers sélectionnés. Vérifie qu'il s'agit bien de la vidéo et de l'audio."
        :chosen.length+" fichier(s) sélectionné(s) — sélectionne exactement les deux pistes.";
    });
    assemble.addEventListener("click",async()=>{
      if(chosen.length!==2)return;
      assemble.disabled=true;input.disabled=true;
      try{
        showStatus("Assemblage local des pistes en MP4…");
        const muxed=await muxSelectedFiles(chosen);
        showStatus("Ajout des décorations HTML de la carte…");
        const finalBlob=await decorateMp4(muxed);
        showFinalFile(finalBlob);
      }catch(error){
        console.error("[Avant-gardE mobile export]",error);
        showStatus(error?.message||"Impossible de finaliser la vidéo.");
        assemble.disabled=false;input.disabled=false;
      }
    });
    statusNode.append(intro,pickerLabel,input,selection,assemble);
    statusNode.classList.add("visible");
  }

  async function decorateMp4(muxedBlob){
    const exporter=await import("./inspirations-video-share.js");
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

  function showTrackDownloads(tracks){
    stopTimer();
    statusNode.replaceChildren();
    const intro=document.createElement("p");
    intro.textContent="Télécharge chaque piste en touchant directement son lien. Ce sont les liens GenDownload d’origine : Safari reçoit directement le flux, sans copie intermédiaire ni renommage.";
    const links=document.createElement("div");
    links.style.cssText="display:flex;flex-direction:column;gap:10px;margin:12px 0";
    const makeLink=(track,label)=>{
      const link=document.createElement("a");
      link.href=track.url;
      // Safari iOS: open the direct GenDownload response in its own tab.
      // This is a genuine user-tapped anchor, not window.open() or a synthetic click.
      link.target="_blank";
      link.rel="noopener";
      link.textContent="Télécharger la piste "+label+" ("+formatTrackSize(track)+")";
      link.style.cssText="display:block;width:100%;box-sizing:border-box;padding:13px 18px;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700;text-align:center;text-decoration:none";
      link.addEventListener("click",()=>{
        link.textContent="Demande de téléchargement "+label+" transmise à Safari";
      },{once:true});
      links.appendChild(link);
    };
    makeLink(tracks.video,"vidéo");
    makeLink(tracks.audio,"audio");
    const hint=document.createElement("p");
    hint.style.cssText="font-size:13px;line-height:1.45";
    hint.textContent="Sur iPhone, touche d'abord la vidéo, puis reviens ici et touche l'audio. Attends que les deux fichiers soient terminés dans Téléchargements avant de les sélectionner ci-dessous.";
    const pickerButton=document.createElement("button");
    pickerButton.type="button";
    pickerButton.textContent="Sélectionner les deux fichiers";
    pickerButton.style.cssText="display:block;width:100%;margin:12px 0;padding:13px 18px;border:0;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700";
    pickerButton.addEventListener("click",showFilePicker,{once:true});
    statusNode.append(intro,links,hint,pickerButton);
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
    info.textContent="MP4 avec image et son prêt — "+(blob.size/1048576).toFixed(1)+" Mo.";
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download="avant-garde-inspiration.mp4";link.textContent="Télécharger le MP4 final";
    link.style.cssText="display:inline-block;padding:12px 16px;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700;text-decoration:none";
    statusNode.append(info,link);statusNode.classList.add("visible");
  }

  button.addEventListener("click",async()=>{
    if(button.disabled)return;
    if(!modal.classList.contains("open")||modal.dataset.cardStage!=="VERSO"){
      showStatus("Retourne la carte sur son verso avant de lancer le test.");return;
    }
    const videoUrl=getVideoUrl();
    if(!isYouTubeUrl(videoUrl)){showStatus("Cette carte ne contient pas de lien YouTube reconnu.");return}
    const label=button.textContent||"Extraire les pistes";
    button.disabled=true;
    try{
      button.textContent="Extraction…";
      countdown("Extraction",15,"Extraction : le délai est dépassé, GenDownload travaille toujours…");
      const tracks=await extractTracks(videoUrl);
      button.textContent="Téléchargement…";
      await showTrackDownloads(tracks);
      button.textContent="Choisir les fichiers";
    }catch(error){
      console.error("[Avant-gardE mobile extraction]",error);
      showStatus(error?.message||"Échec de l’extraction.");
      button.textContent="Réessayer";
      button.disabled=false;return;
    }
    setTimeout(()=>{button.textContent=label;button.disabled=false},1200);
  });
  button.textContent="Extraire + assembler MP4";
})();