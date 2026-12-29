/* Lit la durée d'un cycle du GIF source à partir de ses délais d'images. */
async function getGifCycleDuration(source){
 const image=[...source.querySelectorAll("img")].find(img=>/\.gif(?:$|[?#])/i.test(img.currentSrc||img.src));
 if(!image)throw new Error("GIF source introuvable.");
 const response=await fetch(image.currentSrc||image.src,{mode:"cors",cache:"force-cache"});
 if(!response.ok)throw new Error("Impossible de lire le GIF source pour calculer sa durée.");
 const bytes=new Uint8Array(await response.arrayBuffer());
 if(bytes.length<13||String.fromCharCode(...bytes.subarray(0,3))!=="GIF")throw new Error("Le fichier source n'est pas un GIF valide.");
 let offset=13,frameCount=0,totalDelay=0,pendingDelay=null;
 const packed=bytes[10];
 if(packed&0x80)offset+=3*(1<<((packed&7)+1));
 const skipSubBlocks=()=>{
  while(offset<bytes.length){
   const size=bytes[offset++];
   if(size===0)break;
   offset+=size;
  }
 };
 while(offset<bytes.length){
  const marker=bytes[offset++];
  if(marker===0x3B)break;
  if(marker===0x21){
   const label=bytes[offset++];
   if(label===0xF9){
    const size=bytes[offset++];
    if(size>=4){
     offset++;
     pendingDelay=bytes[offset]|(bytes[offset+1]<<8);
     offset+=2;
     offset++;
     if(bytes[offset]===0)offset++;
     else skipSubBlocks();
    }else skipSubBlocks();
   }else skipSubBlocks();
  }else if(marker===0x2C){
   if(offset+9>bytes.length)break;
   const imagePacked=bytes[offset+8];
   offset+=9;
   if(imagePacked&0x80)offset+=3*(1<<((imagePacked&7)+1));
   offset++; // taille minimale du code LZW
   skipSubBlocks();
   frameCount++;
   totalDelay+=pendingDelay??10;
   pendingDelay=null;
  }else break;
 }
 if(!frameCount)throw new Error("Aucune image animée détectée dans le GIF source.");
 return Math.max(100, totalDelay*10);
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
  const ctx=canvas.getContext("2d",{willReadFrequently:true}),frames=[],captureInterval=40;
  const duration=await getGifCycleDuration(source),start=performance.now();
  onProgress("Capture du recto (un cycle complet du GIF : "+(duration/1000).toFixed(1)+" s)…");
  while(performance.now()-start<duration){
   if(track.readyState!=="live")throw new Error("La capture de l'onglet a été interrompue.");
   const capturedAt=performance.now();
   ctx.drawImage(video,crop.x,crop.y,crop.w,crop.h,0,0,width,height);
   frames.push({image:ctx.getImageData(0,0,width,height),capturedAt});
   await new Promise(resolve=>setTimeout(resolve,captureInterval));
  }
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
