/* Capture du rendu visuel de la carte. La capture d'écran est fournie par le navigateur,
   donc aucune lecture des pixels du GIF cross-origin ni requête vers son hébergeur. */
export async function generateGifShare({source,capturePromise,onProgress=()=>{}}){
 if(!source||!capturePromise)throw new Error("Capture du navigateur non initialisée.");
 const {GIFEncoder,quantize,applyPalette}=await import("https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js");
 if(typeof GIFEncoder!=="function"||typeof quantize!=="function"||typeof applyPalette!=="function")throw new Error("Moteur GIF indisponible.");
 const stream=await capturePromise,track=stream.getVideoTracks()[0];
 if(!track)throw new Error("Le navigateur n'a fourni aucun flux de capture.");
 const video=document.createElement("video");video.muted=true;video.playsInline=true;video.srcObject=stream;
 const stop=()=>{try{track.stop()}catch{};try{video.pause();video.srcObject=null}catch{}};
 try{
  onProgress("Préparation de la capture de l'onglet…");
  await video.play();
  if(!video.videoWidth||!video.videoHeight)await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error("Flux de capture illisible."));});
  const rect=source.getBoundingClientRect(),sx=video.videoWidth/innerWidth,sy=video.videoHeight/innerHeight;
  const crop={x:Math.max(0,rect.left*sx),y:Math.max(0,rect.top*sy),w:Math.min(video.videoWidth-rect.left*sx,rect.width*sx),h:Math.min(video.videoHeight-rect.top*sy,rect.height*sy)};
  if(crop.w<2||crop.h<2)throw new Error("Carte hors zone capturée. Choisis « Cet onglet » dans la fenêtre du navigateur.");
  const width=540,height=Math.round(540*crop.h/crop.w),canvas=document.createElement("canvas");
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true}),frames=[],frameDelay=50,duration=5000,start=performance.now();
  onProgress("Capture de l'animation (5 secondes)…");
  while(performance.now()-start<duration){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue.");
   ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,0,0,width,height);
   frames.push(ctx.getImageData(0,0,width,height));
   await new Promise(resolve=>setTimeout(resolve,frameDelay));
   if(frames.length>=100)break;
  }
  if(frames.length<2)throw new Error("Pas assez d'images capturées.");
  stop();onProgress("Encodage du GIF…");
  const gif=GIFEncoder();
  for(let i=0;i<frames.length;i++){
   const rgba=frames[i].data,palette=quantize(rgba,256),indexed=applyPalette(rgba,palette);
   gif.writeFrame(indexed,width,height,{palette,delay:frameDelay,repeat:0,transparent:false});
   if(i%4===0){onProgress("Encodage du GIF "+Math.round((i+1)/frames.length*100)+" %…");await new Promise(resolve=>setTimeout(resolve,0));}
  }
  gif.finish();const bytes=gif.bytes();
  if(!bytes||bytes.length<1000)throw new Error("Le GIF final n'a pas pu être généré.");
  return new Blob([bytes],{type:"image/gif"});
 }finally{stop()}
}
