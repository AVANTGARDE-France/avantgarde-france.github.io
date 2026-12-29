/* GIF affiché -> MP4 H.264 : capture de l'onglet, aucun fetch du GIF, donc aucune dépendance CORS. */
function frameSignature(ctx,width,height){
 const sample=document.createElement("canvas");sample.width=12;sample.height=12;
 const sampleContext=sample.getContext("2d",{willReadFrequently:true});
 sampleContext.drawImage(ctx.canvas,0,0,width,height,0,0,12,12);
 return sampleContext.getImageData(0,0,12,12).data.slice();
}
function sameFrame(a,b){
 let diff=0;for(let i=0;i<a.length;i++)diff+=Math.abs(a[i]-b[i]);
 return diff/a.length<=12;
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function generateGifVideoShare({source,capturePromise,onProgress=()=>{}}){
 if(!source||!capturePromise)throw new Error("Carte ou capture du navigateur introuvable.");
 if(!("VideoEncoder" in window))throw new Error("L'export MP4 nécessite Chrome ou Edge récent avec WebCodecs.");
 const stream=await capturePromise,track=stream.getVideoTracks()[0];
 if(!track)throw new Error("Le navigateur n'a fourni aucun flux de capture.");
 const video=document.createElement("video");video.muted=true;video.playsInline=true;video.srcObject=stream;
 const stop=()=>{for(const t of stream.getTracks()){try{t.stop()}catch{}}try{video.pause();video.srcObject=null}catch{}};
 let output=null,videoSource=null;
 try{
  onProgress("Préparation de la capture du GIF…");
  await video.play();
  if(!video.videoWidth||!video.videoHeight)await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error("Flux de capture illisible."));});
  if(track.getSettings?.().displaySurface&&track.getSettings().displaySurface!=="browser")throw new Error("Choisis « Cet onglet » dans la fenêtre de capture pour extraire correctement la carte.");
  const card=source.querySelector(":scope > .project-card")||source.querySelector(".project-card");
  if(!card)throw new Error("Impossible de trouver le recto de la carte.");
  const rect=card.getBoundingClientRect(),sx=video.videoWidth/innerWidth,sy=video.videoHeight/innerHeight;
  const left=Math.round(rect.left*sx),top=Math.round(rect.top*sy);
  const crop={x:Math.max(0,left),y:Math.max(0,top),w:Math.min(video.videoWidth-left,Math.round(rect.width*sx)),h:Math.min(video.videoHeight-top,Math.round(rect.height*sy))};
  if(crop.w<2||crop.h<2)throw new Error("La carte est hors de la zone capturée. Choisis « Cet onglet ».");
  const width=1080,height=Math.round(1080*crop.h/crop.w);
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{alpha:false,willReadFrequently:true});
  if(!ctx)throw new Error("Canvas de capture indisponible.");
  const media=await import("https://cdn.jsdelivr.net/npm/mediabunny/+esm");
  const {Output,Mp4OutputFormat,BufferTarget,CanvasSource,Quality}=media;
  output=new Output({format:new Mp4OutputFormat(),target:new BufferTarget()});
  videoSource=new CanvasSource(canvas,{codec:"avc",quality:new Quality({bitrate:10_000_000})});
  output.addVideoTrack(videoSource,{frameRate:30});
  await output.start();
  onProgress("Capture du cycle complet du GIF…");
  const signatures=[],pendingFrames=[],windowSize=8,minCycleMs=900,maxDurationMs=60000,frameMs=1000/30;
  const sampleCanvas=document.createElement("canvas");sampleCanvas.width=12;sampleCanvas.height=12;
  const sampleContext=sampleCanvas.getContext("2d",{willReadFrequently:true});
  const started=performance.now();let encodedFrames=0,cycle=false,lastEncodedTimestamp=-frameMs;
  const encodePendingFrame=async frame=>{
   ctx.putImageData(frame.image,0,0);
   const timestamp=Math.max(lastEncodedTimestamp+frameMs,(frame.time-started)/1000);
   await videoSource.add(timestamp,frameMs/1000);
   lastEncodedTimestamp=timestamp;encodedFrames++;
  };
  while(performance.now()-started<maxDurationMs){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue.");
   const now=performance.now();
   ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,0,0,width,height);
   sampleContext.drawImage(canvas,0,0,width,height,0,0,12,12);
   const signature=sampleContext.getImageData(0,0,12,12).data.slice();
   signatures.push(signature);
   pendingFrames.push({image:ctx.getImageData(0,0,width,height),time:now});
   if(signatures.length>=windowSize*2&&now-started>=minCycleMs){
    let matched=true;
    for(let i=0;i<windowSize;i++)if(!sameFrame(signatures[i],signatures[signatures.length-windowSize+i])){matched=false;break}
    if(matched){cycle=true;break}
   }
   // Retarder l'encodage de huit images pour pouvoir retirer proprement le début
   // du cycle suivant, sans accélérer l'animation ni garder les doublons.
   if(pendingFrames.length>windowSize)await encodePendingFrame(pendingFrames.shift());
   if(encodedFrames%30===0)onProgress("Capture du GIF : "+Math.round((now-started)/1000)+" s…");
   await pause(Math.max(0,frameMs-(performance.now()-now)));
  }
  if(!cycle)throw new Error("Impossible d'identifier une boucle complète du GIF après 60 secondes. Aucun MP4 incomplet n'a été généré.");
  // Les huit images en attente correspondent au début du cycle suivant : elles sont écartées.
  if(encodedFrames<2)throw new Error("Le GIF ne contient pas assez d'images pour créer une vidéo.");
  videoSource.close();
  onProgress("Finalisation du MP4 H.264…");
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
