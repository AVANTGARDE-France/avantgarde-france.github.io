/* GIF affiché -> MP4 H.264 : capture de l'onglet, aucun fetch du GIF, donc aucune dépendance CORS. */
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function frameDistance(a,b){
 let total=0;for(let i=0;i<a.length;i++)total+=Math.abs(a[i]-b[i]);
 return total/a.length;
}
export async function generateGifVideoShare({source,capturePromise,onProgress=()=>{}}){
 if(!source||!capturePromise)throw new Error("Carte ou capture du navigateur introuvable.");
 if(!("VideoEncoder" in window))throw new Error("L'export MP4 nécessite Chrome ou Edge récent avec WebCodecs.");
 const stream=await capturePromise,track=stream.getVideoTracks()[0];
 if(!track)throw new Error("Le navigateur n'a fourni aucun flux de capture.");
 const video=document.createElement("video");video.muted=true;video.playsInline=true;video.srcObject=stream;
 const stop=()=>{for(const t of stream.getTracks()){try{t.stop()}catch{}}try{video.pause();video.srcObject=null}catch{}};
 let output=null,videoSource=null;
 try{
  onProgress("Préparation de la capture ciblée de la carte…");
  await video.play();
  if(!video.videoWidth||!video.videoHeight)await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error("Flux de capture illisible."));});
  if(track.getSettings?.().displaySurface&&track.getSettings().displaySurface!=="browser")throw new Error("Choisis « Cet onglet » dans la fenêtre de capture pour extraire correctement la carte.");
  const card=source.querySelector(":scope > .project-card")||source.querySelector(".project-card");
  if(!card)throw new Error("Impossible de trouver le recto de la carte.");
  // La permission de partage vient d'être accordée : relancer maintenant
  // les GIF de la carte, et non au clic initial avant la fenêtre native.
  // On conserve strictement la même URL (pas de requête modifiée/CORS).
  const gifImages=[...card.querySelectorAll("img")].filter(img=>{
   const url=img.currentSrc||img.src||img.getAttribute("src")||"";
   try{return /\.gif$/i.test(new URL(url,document.baseURI).pathname)}catch{return false}
  });
  for(const img of gifImages){
   const url=img.currentSrc||img.src;
   if(!url)continue;
   const fresh=img.cloneNode(false);
   fresh.removeAttribute("src");fresh.removeAttribute("srcset");fresh.removeAttribute("sizes");
   fresh.loading="eager";
   const loaded=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error("Le GIF ne s'est pas relancé après autorisation du partage.")),10000);
    fresh.addEventListener("load",()=>{clearTimeout(timer);resolve()},{once:true});
    fresh.addEventListener("error",()=>{clearTimeout(timer);reject(new Error("Le GIF n'a pas pu être relancé avec son URL d'origine."))},{once:true});
   });
   img.replaceWith(fresh);gifImages[gifImages.indexOf(img)]=fresh;fresh.src=url;await loaded;
   if(fresh.decode)await fresh.decode();
  }

  // Region Capture : le navigateur recadre le flux sur l'élément DOM lui-même.
  // Cela conserve le vrai rendu HTML/GIF, sans CORS ni reconstruction canvas,
  // et le recadrage suit l'élément au lieu de suivre le viewport.
  let elementCrop=false;
  if("CropTarget" in window && typeof CropTarget.fromElement==="function" && typeof track.cropTo==="function"){
   try{
    const cropTarget=await CropTarget.fromElement(card);
    await track.cropTo(cropTarget);
    // Laisser le flux vidéo appliquer ses nouvelles dimensions avant
    // de créer le canvas de sortie.
    if(video.requestVideoFrameCallback){
     await new Promise(resolve=>video.requestVideoFrameCallback(()=>resolve()));
     await new Promise(resolve=>video.requestVideoFrameCallback(()=>resolve()));
    }else{
     await pause(120);
    }
    elementCrop=true;
   }catch(error){
    console.warn("Region Capture indisponible, retour au recadrage de l'onglet :",error);
   }
  }
  const initialRect=card.getBoundingClientRect();
  const width=1080,height=Math.round(1080*initialRect.height/initialRect.width),canvas=document.createElement("canvas");
  canvas.width=width;canvas.height=height;
  const getLiveCrop=()=>{
   if(elementCrop)return {x:0,y:0,w:video.videoWidth,h:video.videoHeight};
   const sx=video.videoWidth/innerWidth,sy=video.videoHeight/innerHeight;
   const rect=card.getBoundingClientRect();
   const left=Math.round(rect.left*sx),top=Math.round(rect.top*sy);
   const right=Math.round(rect.right*sx),bottom=Math.round(rect.bottom*sy);
   const x=Math.max(0,left),y=Math.max(0,top);
   const w=Math.min(video.videoWidth-x,right-x),h=Math.min(video.videoHeight-y,bottom-y);
   if(w<2||h<2)throw new Error("La carte est hors de la zone capturée. Choisis « Cet onglet ».");
   return {x,y,w,h};
  };
  getLiveCrop();
  const ctx=canvas.getContext("2d",{alpha:false,willReadFrequently:true});
  if(!ctx)throw new Error("Canvas de capture indisponible.");
  const media=await import("https://cdn.jsdelivr.net/npm/mediabunny/+esm");
  const {Output,Mp4OutputFormat,BufferTarget,CanvasSource,Quality}=media;
  output=new Output({format:new Mp4OutputFormat(),target:new BufferTarget()});
  videoSource=new CanvasSource(canvas,{codec:"avc",quality:new Quality({bitrate:10_000_000})});
  output.addVideoTrack(videoSource,{frameRate:30});
  await output.start();
  onProgress(elementCrop?"Capture directe de la carte (Region Capture)…":"Capture du GIF (recadrage de secours)…");
  const frameMs=1000/30,signatureCanvas=document.createElement("canvas");
  signatureCanvas.width=24;signatureCanvas.height=24;
  const signatureContext=signatureCanvas.getContext("2d",{willReadFrequently:true});
  // Forcer un vrai rechargement réseau du GIF après validation de l'onglet.
  // Un fragment (#...) ne change pas la requête HTTP et ne redémarre pas
  // systématiquement l'animation : utiliser un paramètre de cache unique.
  // Ne pas modifier la source du GIF après l'autorisation de capture :
  // certains hébergements refusent les paramètres ajoutés aux URL (URL signées,
  // CDN), ce qui cassait l'image et interrompait toute la génération.
  // La capture démarre sur le flux déjà autorisé et conserve le cadrage Region Capture.
  // Historique circulaire de signatures : on observe le GIF après l'autorisation
  // du navigateur, sans le redémarrer. Une séquence n'est retenue que si elle
  // réapparaît trois fois ; on attend ensuite la prochaine frontière de cycle
  // et on encode un cycle entier à partir de cette frontière.
  const signatures=[],minLag=15,windowSize=12,started=performance.now();
  let encodedFrames=0,cycleLag=0,cycleStartIndex=0,nextBoundary=0;
  const encodeFrame=async()=>{
   const timestamp=(encodedFrames*frameMs)/1000;
   await videoSource.add(timestamp,frameMs/1000);encodedFrames++;
  };
  // Analyser uniquement la zone réellement animée du GIF, pas toute la carte :
  // le texte, les bordures et le décor fixes empêchaient de distinguer les cycles.
  const gifImage=gifImages[0];
  if(!gifImage)throw new Error("Aucun GIF animé détecté sur le recto de la carte.");
  const getGifCrop=()=>{
   const imageRect=gifImage.getBoundingClientRect(),cardRect=card.getBoundingClientRect();
   if(imageRect.width<2||imageRect.height<2)throw new Error("La zone du GIF est invisible pendant la capture.");
   if(elementCrop){
    const sx=video.videoWidth/cardRect.width,sy=video.videoHeight/cardRect.height;
    return {
     x:Math.max(0,(imageRect.left-cardRect.left)*sx),
     y:Math.max(0,(imageRect.top-cardRect.top)*sy),
     w:Math.min(video.videoWidth, imageRect.width*sx),
     h:Math.min(video.videoHeight, imageRect.height*sy)
    };
   }
   const sx=video.videoWidth/innerWidth,sy=video.videoHeight/innerHeight;
   return {
    x:Math.max(0,imageRect.left*sx),
    y:Math.max(0,imageRect.top*sy),
    w:Math.min(video.videoWidth, imageRect.width*sx),
    h:Math.min(video.videoHeight, imageRect.height*sy)
   };
  };
  const makeSignature=()=>{
   const crop=getGifCrop();
   ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,0,0,width,height);
   signatureContext.drawImage(canvas,0,0,width,height,0,0,24,24);
   const rgba=signatureContext.getImageData(0,0,24,24).data,signature=new Uint8Array(576);
   for(let p=0;p<576;p++){const k=p*4;signature[p]=Math.round(rgba[k]*.299+rgba[k+1]*.587+rgba[k+2]*.114)}
   return signature;
  };
  const matchesAtLag=(history,lag)=>{
   const sample=windowSize,base=history.length-sample;
   if(base-2*lag<0)return false;
   let score=0;
   for(let j=0;j<sample;j++){
    const a=history[base+j],b=history[base+j-lag],d=history[base+j-2*lag];
    if(!a||!b||!d)return false;
    const ab=frameDistance(a,b),ad=frameDistance(a,d);
    if(ab>10||ad>10)return false;
    score+=ab+ad;
   }
   return score/(sample*2)<=5;
  };
  // N'examiner que les retards candidats dont la signature de fin correspond
  // à une signature déjà vue. Cela évite de rescanner tous les retards à chaque
  // image et de faire croître le coût de calcul sans limite.
  const findCycle=history=>{
   if(history.length<windowSize*2+minLag*2)return 0;
   const end=history.length-1,latest=history[end];
   const candidates=[];
   for(let i=0;i<end-windowSize;i++){
    if(frameDistance(latest,history[i])<=10){
     const lag=end-i;
     if(lag>=minLag&&lag<=Math.floor((history.length-windowSize)/2))candidates.push(lag);
    }
   }
   candidates.sort((a,b)=>a-b);
   for(const lag of candidates)if(matchesAtLag(history,lag))return lag;
   return 0;
  };
  const waitNextFrame=async()=>{
   await pause(frameMs);
   if(track.readyState!=="live")throw new Error("Capture arrêtée : export interrompu.");
  };
  onProgress("Synchronisation : analyse de la boucle du GIF…");
  while(!cycleLag){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue.");
   signatures.push(makeSignature());
   cycleLag=findCycle(signatures);
   if(cycleLag){
    cycleStartIndex=signatures.length-windowSize-2*cycleLag;
    const currentIndex=signatures.length-1;
    nextBoundary=cycleStartIndex+(Math.floor((currentIndex-cycleStartIndex)/cycleLag)+1)*cycleLag;
    if(nextBoundary-currentIndex>cycleLag*2)nextBoundary=currentIndex+cycleLag;
   }else if(signatures.length%90===0){
    onProgress("Analyse du GIF : "+Math.round((performance.now()-started)/1000)+" s…");
   }
   await waitNextFrame();
  }
  // Attendre la frontière suivante du cycle observé. Contrairement aux essais
  // précédents, on ne recharge ni ne remplace jamais l'image GIF.
  while(signatures.length<=nextBoundary){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue avant le début du cycle.");
   signatures.push(makeSignature());
   await waitNextFrame();
  }
  onProgress("Frontière du GIF repérée : enregistrement d'un cycle complet…");
  const encodeStarted=performance.now();
  for(let frame=0;frame<cycleLag;frame++){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue avant la fin du cycle.");
   if(frame>0)makeSignature();
   await encodeFrame();
   if(frame%30===0)onProgress("Enregistrement du cycle GIF : "+(frame/30).toFixed(1)+" / "+(cycleLag/30).toFixed(1)+" s…");
   const nextTime=encodeStarted+(frame+1)*frameMs;
   await pause(Math.max(0,nextTime-performance.now()));
  }
  if(encodedFrames<2)throw new Error("Le GIF ne contient pas assez d'images pour créer une vidéo.");
  videoSource.close();
  // Toutes les images sont déjà copiées dans la source MP4 : arrêter immédiatement
  // la capture navigateur avant la finalisation du conteneur, qui peut être lente.
  stop();
  onProgress("Cycle complet capturé ("+(cycleLag/30).toFixed(1)+" s). Finalisation du MP4 H.264…");
  await output.finalize();
  const buffer=output.target.buffer;
  if(!(buffer instanceof ArrayBuffer)&&!(buffer instanceof Uint8Array))throw new Error("Le moteur MP4 n'a retourné aucun fichier.");
  const blob=new Blob([buffer],{type:"video/mp4"});
  if(blob.size<10000)throw new Error("Le MP4 final est vide ou incomplet.");
  onProgress("MP4 prêt.");
  return blob;
 }catch(error){
  try{videoSource?.close()}catch{}
  throw error;
 }finally{stop()}
}
