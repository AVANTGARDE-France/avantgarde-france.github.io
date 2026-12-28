/* Avant-gardE — export GIF animé des cartes Inspirations.
   Décodage et recomposition entièrement locaux : aucun proxy, serveur ou quota Supabase. */
export async function generateGifShare({source,sourceFile=null,onProgress=()=>{}}){
 if(!source)throw new Error("Recto de la carte introuvable.");
 const {parseGIF,decompressFrames}=await import("https://esm.sh/gifuct-js@2.1.2");
 const gifencModule=await import("https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js");
 const {GIFEncoder,quantize,applyPalette}=gifencModule;
 if(typeof GIFEncoder!=="function"||typeof quantize!=="function"||typeof applyPalette!=="function")throw new Error("Moteur GIF indisponible.");
 const {toCanvas}=await import("https://esm.sh/html-to-image@1.11.11");
 const images=[...source.querySelectorAll("img")];
 const layers=[],replacements=[];
 let totalDuration=0,localFileUsed=false;
 const readLocalFile=async()=>{
  if(!sourceFile||localFileUsed)return null;
  localFileUsed=true;
  return await sourceFile.arrayBuffer();
 };
 try{
  onProgress("Lecture des animations…");
  for(const img of images){
   const url=img.currentSrc||img.src;
   if(!url||!(/\.gif(?:$|[?#])/i.test(url)))continue;
   let buffer=null;
   if(sourceFile&&!localFileUsed)buffer=await readLocalFile();
   else{
    let response;
    try{response=await fetch(url,{mode:"cors",credentials:"omit"});}
    catch(error){throw new Error("Le GIF distant bloque le CORS. Sur PC, relance le partage et sélectionne le fichier GIF original quand le navigateur le demande.");}
    if(!response.ok)throw new Error("Impossible de récupérer le GIF source (HTTP "+response.status+").");
    buffer=await response.arrayBuffer();
   }
   let parsed,frames;
   try{parsed=parseGIF(buffer);frames=decompressFrames(parsed,true);}
   catch(error){throw new Error("Le fichier GIF sélectionné ou distant n'a pas pu être décodé.");}
   if(!frames||frames.length<2)continue;
   const logical=parsed.lsd||parsed.header||{};
   const width=logical.width||img.naturalWidth,height=logical.height||img.naturalHeight;
   if(!width||!height)throw new Error("Dimensions du GIF source indisponibles.");
   const base=document.createElement("canvas");base.width=width;base.height=height;
   const ctx=base.getContext("2d",{willReadFrequently:true});
   const patchCanvas=document.createElement("canvas"),patchCtx=patchCanvas.getContext("2d");
   if(!ctx||!patchCtx)throw new Error("Décodage GIF indisponible sur ce navigateur.");
   const bgIndex=logical.backgroundColorIndex;
   const bg=Array.isArray(parsed.gct)&&parsed.gct[bgIndex]?parsed.gct[bgIndex]:null;
   const first=frames[0];
   if(bg&&first?.transparentIndex!==bgIndex){ctx.fillStyle="rgb("+bg.join(",")+")";ctx.fillRect(0,0,width,height);}
   const decoded=[],durations=[];
   for(const frame of frames){
    const prior=frame.disposalType===3?ctx.getImageData(0,0,width,height):null;
    patchCanvas.width=frame.dims.width;patchCanvas.height=frame.dims.height;
    patchCtx.putImageData(new ImageData(new Uint8ClampedArray(frame.patch),frame.dims.width,frame.dims.height),0,0);
    ctx.drawImage(patchCanvas,frame.dims.left,frame.dims.top);
    const snapshot=document.createElement("canvas");snapshot.width=width;snapshot.height=height;
    snapshot.getContext("2d").drawImage(base,0,0);decoded.push(snapshot);
    // GIF encode les délais en centièmes de seconde : conserver les délais sources.
    durations.push(Math.max(20,(Number(frame.delay)||10)*10));
    if(frame.disposalType===2){
     if(frame.transparentIndex===bgIndex||!bg)ctx.clearRect(frame.dims.left,frame.dims.top,frame.dims.width,frame.dims.height);
     else{ctx.fillStyle="rgb("+bg.join(",")+")";ctx.fillRect(frame.dims.left,frame.dims.top,frame.dims.width,frame.dims.height);}
    }else if(frame.disposalType===3&&prior)ctx.putImageData(prior,0,0);
   }
   const duration=durations.reduce((a,b)=>a+b,0);totalDuration=Math.max(totalDuration,duration);
   const canvas=document.createElement("canvas");canvas.width=img.naturalWidth||width;canvas.height=img.naturalHeight||height;
   canvas.className=img.className;canvas.style.cssText=img.style.cssText;canvas.setAttribute("aria-hidden","true");
   img.replaceWith(canvas);replacements.push({img,canvas});
   layers.push({canvas,frames:decoded,durations,total:duration});
  }
  if(!layers.length)throw new Error("Aucun GIF animé n'a été trouvé sur le recto de cette carte.");
  const rect=source.getBoundingClientRect();
  if(!rect.width||!rect.height)throw new Error("Le recto agrandi est introuvable.");
  const scale=Math.min(1080/rect.width,1350/rect.height);
  // Synchronise les couches sur leurs vrais changements d'image : aucun échantillonnage fixe à 10 fps.
  const boundaries=new Set([0,totalDuration]);
  for(const layer of layers){
   let t=0;
   while(t<totalDuration){
    for(const delay of layer.durations){t+=delay;if(t<totalDuration)boundaries.add(t);else break;}
   }
  }
  const timeline=[...boundaries].sort((a,b)=>a-b);
  const pickFrame=(layer,time)=>{
   let t=time%layer.total,index=0;
   while(index<layer.durations.length-1&&t>=layer.durations[index]){t-=layer.durations[index];index++;}
   return layer.frames[index];
  };
  const gif=GIFEncoder();
  if(!gif||typeof gif.writeFrame!=="function")throw new Error("Le moteur GIF ne peut pas être initialisé.");
  for(let n=0;n<timeline.length-1;n++){
   const time=timeline[n],delay=timeline[n+1]-time;
   if(delay<=0)continue;
   for(const layer of layers){
    const ctx=layer.canvas.getContext("2d");
    ctx.clearRect(0,0,layer.canvas.width,layer.canvas.height);
    ctx.drawImage(pickFrame(layer,time),0,0,layer.canvas.width,layer.canvas.height);
   }
   onProgress("Composition du GIF "+Math.round((n+1)/(timeline.length-1)*85)+" %…");
   const rendered=await toCanvas(source,{width:rect.width,height:rect.height,pixelRatio:scale,cacheBust:true,backgroundColor:"#07152d"});
   const out=document.createElement("canvas");out.width=1080;out.height=1350;
   const outCtx=out.getContext("2d",{willReadFrequently:true});
   outCtx.drawImage(rendered,0,0,1080,1350);
   const rgba=outCtx.getImageData(0,0,1080,1350).data;
   const palette=quantize(rgba,256);
   const indexed=applyPalette(rgba,palette);
   gif.writeFrame(indexed,1080,1350,{palette,delay,repeat:0,transparent:false});
   if(n%2===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  onProgress("Finalisation du GIF…");gif.finish();
  const bytes=gif.bytes();
  if(!bytes||bytes.length<1000)throw new Error("Le GIF final n'a pas pu être généré.");
  return new Blob([bytes],{type:"image/gif"});
 }finally{
  for(const item of replacements.reverse())if(item.canvas.parentNode)item.canvas.replaceWith(item.img);
 }
}
