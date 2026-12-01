/* AVANT-GARDE — TEST MOBILE : ARGONFETCH (MP4 AVEC AUDIO)
   Module expérimental autonome.
   Ne modifie pas le moteur de partage ordinateur ni les décorations existantes.
   ArgonFetch assemble les pistes distantes et renvoie un seul flux MP4.
*/
(() => {
  "use strict";

  const button = document.getElementById("inspirationDownloadTestButton");
  const modal = document.getElementById("projectModal");
  const source = document.getElementById("projectModalFront");
  const statusNode = document.getElementById("inspirationShareStatus");
  const API_BASE = "https://app.argonfetch.dev";

  if (!button || !modal || !source) return;

  const isYouTubeUrl = value => {
    try {
      const host = new URL(value).hostname.replace(/^www\\./i, "").toLowerCase();
      return host === "youtube.com" || host === "m.youtube.com" ||
        host === "youtu.be" || host.endsWith(".youtube.com");
    } catch (_) { return false; }
  };

  const getVideoUrl = () => {
    const media = source.querySelector(".project-card-image-wrap[data-inspiration-media-url]");
    return media?.dataset.inspirationMediaUrl || "";
  };

  const refreshVisibility = () => { button.hidden = !isYouTubeUrl(getVideoUrl()); };
  new MutationObserver(refreshVisibility).observe(source, {childList:true,subtree:true,attributes:true});
  new MutationObserver(refreshVisibility).observe(modal, {attributes:true,attributeFilter:["class","data-card-stage"]});
  refreshVisibility();

  let timer = null;
  let startedAt = 0;
  const elapsed = () => {
    const seconds = Math.floor((Date.now()-startedAt)/1000);
    return String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");
  };
  const stopTimer = () => { if(timer) clearInterval(timer); timer=null; };
  const status = message => {
    stopTimer();
    if(!statusNode) return;
    statusNode.textContent=message;
    statusNode.classList.add("visible");
  };
  const showProgress = () => {
    if(!statusNode) return;
    stopTimer();
    startedAt=Date.now();
    const update=()=>{
      statusNode.textContent="Préparation du MP4 avec son… "+elapsed()+
        " écoulées. Le service assemble les pistes ; cela peut prendre plusieurs minutes.";
      statusNode.classList.add("visible");
    };
    update();
    timer=setInterval(update,1000);
  };

  function findCombinedRenditions(root) {
    const found=[];
    const seen=new Set();
    const walk=value=>{
      if(!value || typeof value!=="object" || seen.has(value)) return;
      seen.add(value);
      if(Array.isArray(value)){ value.forEach(walk); return; }
      const ext=String(value.fileExtension||value.ext||"").toLowerCase();
      const mime=String(value.mimeType||value.contentType||"").toLowerCase();
      const type=String(value.type||"").toLowerCase();
      const isVideo=type==="video" || mime.includes("video/") || ext===".mp4" || ext==="mp4";
      if(isVideo && (value.urlType==="Combined" || typeof value.downloadUrl==="string" || value.urlType==="combined")) {
        found.push(value);
      }
      Object.values(value).forEach(walk);
    };
    walk(root);
    return found;
  }

  async function resolveCombinedMp4(videoUrl) {
    const endpoint=API_BASE+"/api/Fetch/GetResource?url="+encodeURIComponent(videoUrl);
    const response=await fetch(endpoint,{method:"GET",mode:"cors",credentials:"omit",headers:{Accept:"application/json"}});
    if(!response.ok) throw new Error("ArgonFetch répond HTTP "+response.status+".");
    const data=await response.json();
    const candidates=findCombinedRenditions(data);
    const usable=candidates.map(item=>{
      if(item.downloadUrl) return item.downloadUrl;
      if(item.key && (item.urlType==="Combined" || item.urlType==="combined"))
        return API_BASE+"/api/Stream/Combined/"+encodeURIComponent(item.key);
      return null;
    }).filter(Boolean);
    if(!usable.length) {
      throw new Error("ArgonFetch n’a renvoyé aucun format vidéo MP4 assemblé (audio + image).");
    }
    return usable[0];
  }

  const showDownloadLink=url=>{
    if(!statusNode) return;
    statusNode.replaceChildren();
    const intro=document.createElement("div");
    intro.textContent="Le MP4 avec son est prêt. ";
    const link=document.createElement("a");
    link.href=url;
    link.target="_blank";
    link.rel="noopener";
    link.textContent="Télécharger le MP4";
    link.style.cssText="display:inline-block;margin:8px 0;padding:11px 16px;border-radius:8px;background:#07152d;color:#f0d58a;font-weight:700;text-decoration:underline";
    statusNode.append(intro,link);
    statusNode.classList.add("visible");
  };

  button.addEventListener("click",async()=>{
    if(button.disabled) return;
    if(!modal.classList.contains("open") || modal.dataset.cardStage!=="VERSO"){
      status("Retourne la carte sur son verso avant de lancer le test mobile.");
      return;
    }
    const videoUrl=getVideoUrl();
    if(!isYouTubeUrl(videoUrl)){
      status("Cette carte ne contient pas de lien YouTube reconnu.");
      return;
    }
    const original=button.textContent;
    button.disabled=true;
    button.textContent="Assemblage…";
    showProgress();
    try{
      const downloadUrl=await resolveCombinedMp4(videoUrl);
      const duration=elapsed();
      stopTimer();
      showDownloadLink(downloadUrl);
      if(statusNode){
        const note=document.createElement("div");
        note.style.cssText="font-size:13px;opacity:.85;margin-top:6px";
        note.textContent="MP4 assemblé en "+duration+". Le lien ouvre le téléchargement direct depuis ArgonFetch ; aucun fichier vidéo ne transite par GitHub ou Supabase.";
        statusNode.appendChild(note);
      }
      button.textContent="MP4 avec son prêt";
    }catch(error){
      console.error("[Avant-gardE mobile ArgonFetch]",error);
      status(error?.message||"Impossible de préparer le MP4.");
      button.textContent="Réessayer";
      button.disabled=false;
      return;
    }
    setTimeout(()=>{button.textContent=original||"Tester le MP4";button.disabled=false;},5000);
  });

  button.textContent="Tester MP4 avec son";
})();
