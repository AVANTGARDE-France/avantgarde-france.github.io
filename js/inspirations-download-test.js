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
  let startTime = 0;
  function stopTimer(){if(timer)clearInterval(timer);timer=null}
  function showStatus(message){
    stopTimer();statusNode.replaceChildren(document.createTextNode(message));
    statusNode.classList.add("visible");
  }
  function progress(label){
    stopTimer();startTime=Date.now();
    const update=()=>{statusNode.textContent=label+" "+formatTime(Date.now()-startTime)+". Garde cette page ouverte.";statusNode.classList.add("visible")};
    update();timer=setInterval(update,1000);
  }
  function formatTime(ms){
    const sec=Math.floor(ms/1000);
    return String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");
  }

  async function extractTracks(videoUrl){
    let response;
    try{
      response=await fetch(EXTRACT_API,{
        method:"POST",mode:"cors",credentials:"omit",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({url:videoUrl})
      });
    }catch(_){throw new Error("GenDownload n’a pas répondu. Vérifie le réseau puis réessaie.")}
    if(!response.ok)throw new Error("Erreur GenDownload (HTTP "+response.status+").");
    const data=await response.json();
    if(!Array.isArray(data.formats))throw new Error(data?.error||data?.message||"Aucun format retourné par GenDownload.");
    const videos=data.formats.filter(x=>x?.type==="video"&&String(x.ext||"").toLowerCase()==="mp4"&&x.url);
    const audios=data.formats.filter(x=>x?.type==="audio"&&x.url);
    if(!videos.length)throw new Error("GenDownload ne propose aucune piste vidéo MP4.");
    if(!audios.length)throw new Error("GenDownload n’a fourni aucune piste audio séparée.");
    const quality=x=>Number((String(x.label||"").match(/(\d{3,4})p?/i)||[])[1]||0);
    videos.sort((a,b)=>quality(b)-quality(a));
    audios.sort((a,b)=>(Number(b.filesize)||0)-(Number(a.filesize)||0));
    return {
      video:{...videos[0],url:new URL(videos[0].url,"https://gendownload.com").href},
      audio:{...audios[0],url:new URL(audios[0].url,"https://gendownload.com").href}
    };
  }

  function safeFilePart(value){
    return String(value||"avant-garde").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
      .replace(/[^a-z0-9_-]+/gi,"-").replace(/^-|-$/g,"").slice(0,40)||"avant-garde";
  }

  function showTrackDownloads(tracks){
    stopTimer();
    statusNode.replaceChildren();
    const intro=document.createElement("p");
    intro.textContent="Extraction terminée. Télécharge les deux pistes en une seule action, sans ouvrir de nouvel onglet. Ensuite, sélectionne les deux fichiers pour créer le MP4.";
    const downloadButton=document.createElement("button");
    downloadButton.type="button";
    downloadButton.textContent="Télécharger les 2 pistes";
    downloadButton.style.cssText="display:inline-block;margin:12px 0;padding:12px 16px;border:0;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700";
    const title=safeFilePart(document.getElementById("projectModalTitle")?.textContent);
    const tracksToDownload=[
      {track:tracks.video,filename:title+"-video.mp4",label:"vidéo"},
      {track:tracks.audio,filename:title+"-audio",label:"audio"}
    ];
    downloadButton.addEventListener("click",()=>{
      downloadButton.disabled=true;
      downloadButton.textContent="Téléchargement des deux pistes demandé…";
      // Déclencher les deux téléchargements depuis le même geste utilisateur.
      // Aucun target=_blank : Safari ne doit pas ouvrir de pages blanches.
      for(const item of tracksToDownload){
        const a=document.createElement("a");
        a.href=item.track.url;
        a.download=item.filename;
        a.rel="noopener";
        a.style.display="none";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      showStatus("Les deux téléchargements ont été demandés à Safari. Vérifie Fichiers / Téléchargements : selon les réglages iOS, Safari peut demander l’autorisation de plusieurs téléchargements.");
      downloadButton.textContent="Téléchargements demandés";
    });
    const hint=document.createElement("p");
    hint.textContent="Si Safari ne télécharge qu’une piste, ou ignore le nom de fichier, cela vient des règles de téléchargement du serveur GenDownload ou de Safari. Dans ce cas, on ne pourra pas forcer le téléchargement automatique depuis cette page sans un accès CORS autorisé par GenDownload.";
    hint.style.cssText="font-size:13px;line-height:1.5";
    const pickerLabel=document.createElement("label");
    pickerLabel.textContent="Sélectionner les deux fichiers téléchargés";
    pickerLabel.style.cssText="display:block;margin:12px 0 6px;font-weight:700";
    const input=document.createElement("input");
    input.type="file";input.multiple=true;input.accept="video/*,audio/*,.mp4,.m4a,.webm,.mp3,.aac,.opus";
    input.style.cssText="display:block;width:100%;padding:10px 0;color:inherit";
    const assemble=document.createElement("button");
    assemble.type="button";assemble.textContent="Assembler les deux fichiers en MP4";
    assemble.disabled=true;
    assemble.style.cssText="margin-top:10px;padding:12px 16px;border:0;border-radius:8px;background:#d6ad55;color:#07152d;font-weight:700";
    const selection=document.createElement("p");
    selection.style.cssText="font-size:12px;opacity:.85";
    let chosen=[];
    input.addEventListener("change",()=>{
      chosen=Array.from(input.files||[]);
      assemble.disabled=chosen.length!==2;
      selection.textContent=chosen.length===2
        ?"2 fichiers sélectionnés. Vérifie qu’il s’agit bien de la vidéo et de l’audio."
        :chosen.length+" fichier(s) sélectionné(s) — sélectionne exactement les deux pistes.";
    });
    assemble.addEventListener("click",async()=>{
      if(chosen.length!==2)return;
      assemble.disabled=true;input.disabled=true;
      try{
        progress("Assemblage local en cours");
        const result=await muxSelectedFiles(chosen);
        stopTimer();showFinalFile(result);
      }catch(error){
        console.error("[Avant-gardE mux local]",error);
        showStatus(error?.message||"Impossible d’assembler les fichiers.");
      }
    });
    statusNode.append(intro,downloadButton,hint,pickerLabel,input,selection,assemble);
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
      progress("Extraction");
      const tracks=await extractTracks(videoUrl);
      button.textContent="Téléchargement…";
      showTrackDownloads(tracks);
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