/* Export PNG du recto complet : capture visuelle du navigateur, sans fetch de l'image ni dépendance CORS. */
export async function generateImageShare({source,capturePromise,onProgress=()=>{}}){
 if(!source||!capturePromise)throw new Error("Carte ou capture du navigateur introuvable.");
 const stream=await capturePromise,track=stream.getVideoTracks()[0];
 if(!track)throw new Error("Le navigateur n'a fourni aucun flux de capture.");
 const video=document.createElement("video");video.muted=true;video.playsInline=true;video.srcObject=stream;
 const stop=()=>{for(const t of stream.getTracks()){try{t.stop()}catch{}}try{video.pause();video.srcObject=null}catch{}};
 try{
  onProgress("Préparation de la carte…");
  await video.play();
  if(!video.videoWidth||!video.videoHeight)await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error("Flux de capture illisible."));});
  if(track.getSettings?.().displaySurface&&track.getSettings().displaySurface!=="browser")throw new Error("Choisis « Cet onglet » dans la fenêtre de capture pour conserver exactement le cadre de la carte.");
  const card=source.querySelector(":scope > .project-card")||source.querySelector(".project-card");
  if(!card)throw new Error("Impossible de trouver le recto de la carte.");
  const rect=card.getBoundingClientRect(),sx=video.videoWidth/innerWidth,sy=video.videoHeight/innerHeight;
  const left=Math.round(rect.left*sx),top=Math.round(rect.top*sy);
  const x=Math.max(0,left),y=Math.max(0,top),w=Math.min(video.videoWidth-left,Math.round(rect.width*sx)),h=Math.min(video.videoHeight-top,Math.round(rect.height*sy));
  if(w<2||h<2)throw new Error("La carte est hors de la zone capturée. Choisis « Cet onglet ».");
  const scale=Math.min(2,1080/w),canvas=document.createElement("canvas");
  canvas.width=Math.max(2,Math.round(w*scale));canvas.height=Math.max(2,Math.round(h*scale));
  const ctx=canvas.getContext("2d",{alpha:false});
  if(!ctx)throw new Error("Canvas de capture indisponible.");
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  ctx.drawImage(video,x,y,w,h,0,0,canvas.width,canvas.height);
  onProgress("Préparation du fichier image…");
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Impossible de produire l'image PNG.")),"image/png"));
  if(blob.size<10000)throw new Error("L'image exportée est vide ou incomplète.");
  return blob;
 }finally{stop()}
}
