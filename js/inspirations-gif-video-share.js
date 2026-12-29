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
  signatureCanvas.width=4;signatureCanvas.height=4;
  const signatureContext=signatureCanvas.getContext("2d",{willReadFrequently:true});
  // Forcer un vrai rechargement réseau du GIF après validation de l'onglet.
  // Un fragment (#...) ne change pas la requête HTTP et ne redémarre pas
  // systématiquement l'animation : utiliser un paramètre de cache unique.
  // Ne pas modifier la source du GIF après l'autorisation de capture :
  // certains hébergements refusent les paramètres ajoutés aux URL (URL signées,
  // CDN), ce qui cassait l'image et interrompait toute la génération.
  // La capture démarre sur le flux déjà autorisé et conserve le cadrage Region Capture.
  const signatures=[],maxFrames=150,minLag=30,windowSize=8,started=performance.now();
  let encodedFrames=0,lastEncodedTimestamp=-frameMs,cycleDetected=false,cycleLag=0;
  const encodeFrame=async()=>{
   const timestamp=(encodedFrames*frameMs)/1000;
   await videoSource.add(timestamp,frameMs/1000);lastEncodedTimestamp=timestamp;encodedFrames++;
  };
  const makeSignature=()=>{
   const crop=getLiveCrop();
   ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,0,0,width,height);
   signatureContext.drawImage(canvas,0,0,width,height,0,0,4,4);
   const rgba=signatureContext.getImageData(0,0,4,4).data,signature=new Uint8Array(16);
   for(let p=0;p<16;p++){const k=p*4;signature[p]=Math.round(rgba[k]*.299+rgba[k+1]*.587+rgba[k+2]*.114)}
   return signature;
  };
  const matchesAtLag=(history,lag)=>{
   for(let j=0;j<windowSize;j++){
    const a=history[history.length-windowSize+j],b=history[history.length-windowSize+j-lag];
    if(!a||!b||frameDistance(a,b)>17)return false;
   }
   return true;
  };
  const findCycle=history=>{
   if(history.length<windowSize*2+minLag)return 0;
   const maxLag=Math.min(history.length-windowSize,minLag+Math.floor((history.length-minLag)/3)*3);
   for(let lag=minLag;lag<=maxLag;lag++)if(matchesAtLag(history,lag))return lag;
   return 0;
  };
  const waitNextFrame=async()=>{
   const before=performance.now();
   await pause(Math.max(0,frameMs-(performance.now()-before)));
  };
  // PHASE 1 — observation uniquement : attendre une frontière naturelle
  // de boucle du GIF après que l'utilisateur a validé le partage navigateur.
  onProgress("Synchronisation : recherche du début naturel du GIF…");
  let firstCycle=false;
  while(!firstCycle){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue.");
   if(signatures.length>=maxFrames)throw new Error("La boucle du GIF n’a pas été reconnue en 5 secondes. La capture a été arrêtée.");
   signatures.push(makeSignature());
   cycleLag=findCycle(signatures);
   if(cycleLag){firstCycle=true;break;}
   if(signatures.length%30===0)onProgress("Synchronisation du GIF : "+Math.round((performance.now()-started)/1000)+" s…");
   await pause(frameMs);
  }
  // PHASE 2 — on commence exactement sur la frontière détectée et on encode
  // une boucle complète. Les 8 images de fin qui répètent le début restent
  // dans le tampon et sont écartées : le MP4 boucle sans doublon ni saut.
  onProgress("Début du cycle complet : enregistrement…");
  signatures.length=0;
  const pendingFrames=[];
  cycleDetected=false;
  while(!cycleDetected){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue.");
   if(signatures.length>=Math.min(maxFrames,cycleLag+windowSize+30))throw new Error("La fin de boucle du GIF n’a pas été reconnue. La capture a été arrêtée.");
   const signature=makeSignature();
   signatures.push(signature);
   pendingFrames.push(true);
   if(pendingFrames.length>windowSize){
    pendingFrames.shift();
    await encodeFrame();
   }
   if(signatures.length>=windowSize*2+minLag){
    const foundLag=findCycle(signatures);
    // Accepter uniquement le retour correspondant à la durée du cycle
    // mesurée pendant la phase d'observation, pas une ressemblance locale.
    if(foundLag&&Math.abs(foundLag-cycleLag)<=3){cycleDetected=true;break;}
   }
   if(signatures.length%30===0)onProgress("Enregistrement du cycle GIF : "+(signatures.length/30).toFixed(1)+" s…");
   await pause(frameMs);
  }
  if(encodedFrames<2)throw new Error("Le GIF ne contient pas assez d'images pour créer une vidéo.");
  videoSource.close();
  onProgress("Cycle détecté ("+(cycleLag/30).toFixed(1)+" s). Finalisation du MP4 H.264…");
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
