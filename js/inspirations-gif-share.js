/* Signature visuelle compacte : fonctionne même si le GIF est hébergé sans CORS. */
function makeFrameSignature(data,width,height){
 const signature=new Uint8Array(12*12*3);
 let n=0;
 for(let y=0;y<12;y++){
  const py=Math.min(height-1,Math.floor((y+0.5)*height/12));
  for(let x=0;x<12;x++){
   const px=Math.min(width-1,Math.floor((x+0.5)*width/12));
   const p=(py*width+px)*4;
   signature[n++]=data[p];
   signature[n++]=data[p+1];
   signature[n++]=data[p+2];
  }
 }
 return signature;
}
function signaturesMatch(a,b){
 let difference=0;
 for(let i=0;i<a.length;i++)difference+=Math.abs(a[i]-b[i]);
 return difference/(a.length)<=12;
}
/* Capture de la face avant agrandie : recadrage sur la carte elle-même, sans CORS. */
export async function generateGifShare({source,capturePromise,onProgress=()=>{}}){
 if(!source||!capturePromise)throw new Error("Capture du navigateur non initialisée.");
 const {GIFEncoder,quantize,applyPalette}=await import("https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js");
 if(typeof GIFEncoder!=="function"||typeof quantize!=="function"||typeof applyPalette!=="function")throw new Error("Moteur GIF indisponible.");
 const stream=await capturePromise,track=stream.getVideoTracks()[0];
 if(!track)throw new Error("Le navigateur n'a fourni aucun flux de capture.");
 const video=document.createElement("video");video.muted=true;video.playsInline=true;video.srcObject=stream;
 const stop=()=>{try{track.stop()}catch{};try{video.pause();video.srcObject=null}catch{}};
 try{
  onProgress("Préparation du recto agrandi…");
  await video.play();
  if(!video.videoWidth||!video.videoHeight)await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error("Flux de capture illisible."));});
  const card=source.querySelector(":scope > .project-card")||source.querySelector(".project-card");
  if(!card)throw new Error("Impossible de trouver le recto de la carte.");
  // Une seule géométrie de référence : ne jamais suivre le hover image par image.
  const rect=card.getBoundingClientRect();
  const sx=video.videoWidth/innerWidth,sy=video.videoHeight/innerHeight;
  const left=Math.round(rect.left*sx),top=Math.round(rect.top*sy);
  const crop={x:Math.max(0,left),y:Math.max(0,top),w:Math.min(video.videoWidth-left,Math.round(rect.width*sx)),h:Math.min(video.videoHeight-top,Math.round(rect.height*sy))};
  if(crop.w<2||crop.h<2)throw new Error("Le recto est hors de la zone capturée. Choisis « Cet onglet ».");
  const scale=Math.min(1,1080/crop.w),width=Math.max(2,Math.round(crop.w*scale)),height=Math.max(2,Math.round(crop.h*scale));
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true}),frames=[],signatures=[],captureInterval=50;
  const start=performance.now(),signatureWindow=8,minCycleDuration=1000,maxCaptureDuration=60000;
  onProgress("Détection automatique d’un cycle complet du GIF…");
  let cycleDetected=false;
  while(performance.now()-start<maxCaptureDuration){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue.");
   const capturedAt=performance.now();
   ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,0,0,width,height);
   const image=ctx.getImageData(0,0,width,height);
   const signature=makeFrameSignature(image.data,width,height);
   frames.push({image,capturedAt});
   signatures.push(signature);
   // Le retour à la séquence visuelle initiale indique un nouveau tour du GIF.
   if(signatures.length>=signatureWindow*2&&capturedAt-start>=minCycleDuration){
    let matches=true;
    for(let i=0;i<signatureWindow;i++){
     if(!signaturesMatch(signatures[i],signatures[signatures.length-signatureWindow+i])){matches=false;break;}
    }
    if(matches){cycleDetected=true;break;}
   }
   await new Promise(resolve=>setTimeout(resolve,captureInterval));
  }
  if(!cycleDetected)throw new Error("Impossible de détecter la fin d’un cycle du GIF après 60 secondes. Vérifie que le GIF est animé et qu’il boucle.");
  // Retirer la seconde occurrence de la séquence initiale : elle marque le début du cycle suivant.
  frames.splice(frames.length-signatureWindow,signatureWindow);
  if(frames.length<2)throw new Error("Pas assez d'images capturées.");
  stop();onProgress("Encodage du GIF…");
  // Palette globale commune à toutes les images pour préserver les couleurs et éviter le scintillement.
  // Échantillonnage stratifié plus dense, réparti sur toute l'animation.
  // Un buffer typé évite le surcoût mémoire d'un grand tableau JavaScript.
  const pixelCount=width*height;
  const sampleStep=8;
  const samplesPerFrame=Math.ceil(pixelCount/sampleStep);
  const sampleBuffer=new Uint8Array(frames.length*samplesPerFrame*4);
  let sampleOffset=0;
  for(const frame of frames){
   const data=frame.image.data;
   for(let p=0;p<data.length;p+=4*sampleStep){
    sampleBuffer[sampleOffset++]=data[p];
    sampleBuffer[sampleOffset++]=data[p+1];
    sampleBuffer[sampleOffset++]=data[p+2];
    sampleBuffer[sampleOffset++]=data[p+3];
   }
  }
  const palette=quantize(sampleBuffer.subarray(0,sampleOffset),256);
  const gif=GIFEncoder();
  for(let i=0;i<frames.length;i++){
   const indexed=applyPalette(frames[i].image.data,palette);
   // Conserver le temps réellement écoulé entre deux captures : le traitement
   // Canvas peut dépasser l'intervalle d'attente demandé.
   const measuredDelay=i+1<frames.length
    ? frames[i+1].capturedAt-frames[i].capturedAt
    : (i>0?frames[i].capturedAt-frames[i-1].capturedAt:captureInterval);
   const delay=Math.max(20,Math.round(measuredDelay/10)*10);
   gif.writeFrame(indexed,width,height,{palette,delay,repeat:0,transparent:false});
   if(i%4===0){onProgress("Encodage du GIF "+Math.round((i+1)/frames.length*100)+" %…");await new Promise(resolve=>setTimeout(resolve,0));}
  }
  gif.finish();const bytes=gif.bytes();
  if(!bytes||bytes.length<1000)throw new Error("Le GIF final n'a pas pu être généré.");
  return new Blob([bytes],{type:"image/gif"});
 }finally{stop()}
}
