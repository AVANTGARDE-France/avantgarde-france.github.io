/* Avant-gardE — export GIF animé des cartes Inspirations.
   Traitement local au navigateur : aucun proxy, serveur ou quota Supabase. */
export async function generateGifShare({source,onProgress=()=>{}}){
 if(!source)throw new Error("Recto de la carte introuvable.");
 const {parseGIF,decompressFrames}=await import("https://esm.sh/gifuct-js@2.1.2");
 const gifencModule = await import("https://esm.sh/gifenc@1.0.3?bundle");
 const gifencApi = gifencModule.default;
 const GIFEncoder = gifencModule.GIFEncoder
  || gifencApi?.GIFEncoder
  || (typeof gifencApi === "function" ? gifencApi : null);
 const quantize = gifencModule.quantize || gifencApi?.quantize;
 const applyPalette = gifencModule.applyPalette || gifencApi?.applyPalette;
 if(typeof GIFEncoder!=="function"||typeof quantize!=="function"||typeof applyPalette!=="function"){
  throw new Error("Module GIF incompatible : exports reçus = "+Object.keys(gifencModule).join(", "));
 }
 const {toCanvas}=await import("https://esm.sh/html-to-image@1.11.11");
 const images=[...source.querySelectorAll("img")];
 const layers=[];
 let totalDuration=0;
 const replacements=[];
 const clampDelay=value=>Math.max(40,Math.min(1000,Number(value)||100));
 try{
  onProgress("Lecture des animations…");
  for(const img of images){
   const url=img.currentSrc||img.src;
   if(!url)continue;
   const isGif=/\.gif(?:$|[?#])/i.test(url);
   if(!isGif)continue;
   let response;
   try{response=await fetch(url,{mode:"cors",credentials:"omit"});}
   catch(error){
    if(isGif)throw new Error("Le GIF est hébergé sur un domaine qui bloque le CORS. Pour l'intégrer au nouveau GIF, il faut une source autorisant le partage ou un fichier GIF local.");
    continue;
   }
   if(!response.ok){if(isGif)throw new Error("Impossible de récupérer le GIF source (HTTP "+response.status+").");continue;}
   const buffer=await response.arrayBuffer();
   let parsed,frames;
   try{parsed=parseGIF(buffer);frames=decompressFrames(parsed,true);}
   catch(error){throw new Error("Le GIF source n'a pas pu être décodé.");}
   if(!frames||frames.length<2)continue;
   const logical=parsed.lsd||parsed.header||{};
   const width=logical.width||img.naturalWidth;
   const height=logical.height||img.naturalHeight;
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
    snapshot.getContext("2d").drawImage(base,0,0);
    decoded.push(snapshot);
    const delay=clampDelay((frame.delay||10)*10);durations.push(delay);
    if(frame.disposalType===2){
     if(frame.transparentIndex===bgIndex||!bg)ctx.clearRect(frame.dims.left,frame.dims.top,frame.dims.width,frame.dims.height);
     else{ctx.fillStyle="rgb("+bg.join(",")+")";ctx.fillRect(frame.dims.left,frame.dims.top,frame.dims.width,frame.dims.height);}
    }else if(frame.disposalType===3&&prior)ctx.putImageData(prior,0,0);
   }
   const duration=durations.reduce((a,b)=>a+b,0);
   totalDuration=Math.max(totalDuration,duration);
   const canvas=document.createElement("canvas");
   canvas.width=img.naturalWidth||width;canvas.height=img.naturalHeight||height;
   canvas.className=img.className;canvas.style.cssText=img.style.cssText;
   canvas.setAttribute("aria-hidden","true");
   img.replaceWith(canvas);replacements.push({img,canvas});
   layers.push({canvas,frames:decoded,durations,total:duration,width,height});
  }
  if(!layers.length)throw new Error("Aucun GIF animé n'a été trouvé sur le recto de cette carte.");
  const rect=source.getBoundingClientRect();
  if(!rect.width||!rect.height)throw new Error("Le recto agrandi est introuvable.");
  const scale=Math.min(1080/rect.width,1350/rect.height);
  const fps=10,step=100;
  const frameCount=Math.max(2,Math.min(80,Math.ceil(Math.min(totalDuration,8000)/step)));
  const gif=GIFEncoder();
  if(!gif||typeof gif.writeFrame!=="function")throw new Error("Le moteur GIF ne peut pas être initialisé.");
  const pickFrame=(layer,time)=>{
   let t=time%layer.total,index=0;
   while(index<layer.durations.length-1&&t>=layer.durations[index]){t-=layer.durations[index];index++;}
   return layer.frames[index];
  };
  for(let n=0;n<frameCount;n++){
   const time=n*step;
   for(const layer of layers){
    const ctx=layer.canvas.getContext("2d");
    ctx.clearRect(0,0,layer.canvas.width,layer.canvas.height);
    ctx.drawImage(pickFrame(layer,time),0,0,layer.canvas.width,layer.canvas.height);
   }
   onProgress("Composition du GIF "+Math.round((n+1)/frameCount*85)+" %…");
   const rendered=await toCanvas(source,{width:rect.width,height:rect.height,pixelRatio:scale,cacheBust:true,backgroundColor:"#07152d"});
   const out=document.createElement("canvas");out.width=1080;out.height=1350;
   const outCtx=out.getContext("2d",{willReadFrequently:true});
   outCtx.drawImage(rendered,0,0,1080,1350);
   const rgba=outCtx.getImageData(0,0,1080,1350).data;
   const palette=quantize(rgba,256);
   const indexed=applyPalette(rgba,palette);
   gif.writeFrame(indexed,1080,1350,{palette,delay:step,repeat:0,transparent:false});
   if(n%2===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  onProgress("Finalisation du GIF…");
  gif.finish();
  const bytes=gif.bytes();
  if(!bytes||bytes.length<1000)throw new Error("Le GIF final n'a pas pu être généré.");
  return new Blob([bytes],{type:"image/gif"});
 }finally{
  for(const item of replacements.reverse())if(item.canvas.parentNode)item.canvas.replaceWith(item.img);
 }
}
