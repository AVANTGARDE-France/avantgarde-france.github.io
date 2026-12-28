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
  const scale=Math.min(1,1000/crop.w),width=Math.max(2,Math.round(crop.w*scale)),height=Math.max(2,Math.round(crop.h*scale));
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true}),frames=[],frameDelay=100,duration=5000,start=performance.now();
  onProgress("Capture du recto avec cadrage fixe (5 secondes)…");
  while(performance.now()-start<duration){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue.");
   ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,0,0,width,height);
   frames.push(ctx.getImageData(0,0,width,height));
   await new Promise(resolve=>setTimeout(resolve,frameDelay));
   if(frames.length>=60)break;
  }
  if(frames.length<2)throw new Error("Pas assez d'images capturées.");
  stop();onProgress("Encodage du GIF…");
  // Palette globale commune à toutes les images pour préserver les couleurs et éviter le scintillement.
  const sampleParts=[];
  for(const frame of frames){
   const data=frame.data,step=16;
   for(let p=0;p<data.length;p+=4*step)sampleParts.push(data[p],data[p+1],data[p+2],data[p+3]);
  }
  const palette=quantize(new Uint8Array(sampleParts),256);
  const gif=GIFEncoder();
  for(let i=0;i<frames.length;i++){
   const indexed=applyPalette(frames[i].data,palette);
   gif.writeFrame(indexed,width,height,{palette,delay:frameDelay,repeat:0,transparent:false});
   if(i%4===0){onProgress("Encodage du GIF "+Math.round((i+1)/frames.length*100)+" %…");await new Promise(resolve=>setTimeout(resolve,0));}
  }
  gif.finish();const bytes=gif.bytes();
  if(!bytes||bytes.length<1000)throw new Error("Le GIF final n'a pas pu être généré.");
  return new Blob([bytes],{type:"image/gif"});
 }finally{stop()}
}
