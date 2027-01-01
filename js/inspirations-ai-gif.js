import { supabase } from "./supabase.js";

const $ = id => document.getElementById(id);
const modal=$("inspirationAiGifModal"), openButton=$("inspirationCreateAiGifButton");
const theme=$("inspirationAiGifTheme"), chat=$("inspirationAiGifChatGPT");
const sourceInput=$("inspirationAiGifSource"), sourcePreview=$("inspirationAiGifSourcePreview");
const generate=$("inspirationAiGifGenerate"), progress=$("inspirationAiGifProgress");
const previewWrap=$("inspirationAiGifPreviewWrap"), preview=$("inspirationAiGifPreview");
const status=$("inspirationAiGifStatus"), retry=$("inspirationAiGifRetry"), validate=$("inspirationAiGifValidate");
const photo=$("inspirationCreatePhoto");
let sourceFile=null, gifBlob=null, gifUrl=null, busy=false, sourceObjectUrl=null;

const stylePrompt=[
"Créer une image originale pour Avant-gardE, mouvement d’idées français.",
"Format vertical 4:5, haute qualité, composition lisible et forte.",
"Style sombre, cinématographique et dystopique : architecture monumentale, fumées, ombres et atmosphère dramatique.",
"Palette noir profond, gris acier, rouge profond et or. Éclairage dramatique, textures réalistes.",
"Ne pas ajouter de texte, logo ou signature sauf si explicitement demandé.",
"Thème ou message à illustrer :"
].join("\n");

const motionPrompt=[
"Use the provided image as the sole visual reference. Animate this exact scene; do not redesign or recreate it.",
"Keep the camera completely locked. No zoom, pan, tilt, rotation, crop, reframing, perspective shift or camera shake.",
"Preserve the original composition, objects, subjects, architecture, colors and details as faithfully as possible.",
"Only animate ambient elements already visible in the source: sky and clouds, smoke, flags, reflections and subtle light glows.",
"Do not introduce new objects, people, text or visual elements. Do not remove anything.",
"Very subtle, slow, realistic cinematic movement. Seamless natural motion. Duration 4.5 seconds."
].join(" ");

function say(message,error=false){ if(status){status.textContent=message;status.style.color=error?"#ff8c82":"#f0d58a";}}
function setProgress(message){if(progress)progress.textContent=message||"";}
function revokeGif(){if(gifUrl)URL.revokeObjectURL(gifUrl);gifUrl=null;gifBlob=null;preview.removeAttribute("src");previewWrap.hidden=true;retry.disabled=true;validate.disabled=true;}
function setBusy(value){busy=value;generate.disabled=value||!sourceFile;retry.disabled=value||!gifBlob;validate.disabled=value||!gifBlob;generate.textContent=value?"Génération en cours…":"Générer le GIF animé";}
function open(){modal.hidden=false;document.body.style.overflow="hidden";say("Décris ton idée, puis crée ton image dans ChatGPT.");}
function close(){modal.hidden=true;document.body.style.overflow="";}
openButton?.addEventListener("click",open);
$("inspirationAiGifClose")?.addEventListener("click",close);
modal?.addEventListener("click",e=>{if(e.target===modal&&!busy)close();});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!modal.hidden&&!busy)close();});

chat?.addEventListener("click",()=>{
 const value=String(theme.value||"").trim();if(!value){say("Décris d’abord le thème à illustrer.",true);theme.focus();return;}
 window.open("https://chatgpt.com/?q="+encodeURIComponent(stylePrompt+"\n"+value),"_blank","noopener,noreferrer");
 say("ChatGPT est ouvert. Enregistre l’image générée puis sélectionne-la ici.");
});

sourceInput?.addEventListener("change",()=>{
 const file=sourceInput.files?.[0];if(!file)return;
 if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>8*1024*1024){sourceInput.value="";say("Image invalide : PNG, JPG ou WebP de 8 Mo maximum.",true);return;}
 sourceFile=file;if(sourceObjectUrl)URL.revokeObjectURL(sourceObjectUrl);
 sourceObjectUrl=URL.createObjectURL(file);sourcePreview.src=sourceObjectUrl;sourcePreview.hidden=false;
 revokeGif();generate.disabled=busy?true:false;say("Image prête. Clique sur « Générer le GIF animé ».");
});

async function waitForGifLibrary(){
 if(window.GIF)return;
 await new Promise((resolve,reject)=>{
  const script=document.createElement("script");script.src="https://cdnjs.cloudflare.com/ajax/libs/gif.js/0.2.0/gif.js";
  script.onload=resolve;script.onerror=()=>reject(new Error("Impossible de charger le moteur de conversion GIF."));document.head.appendChild(script);
 });
 if(!window.GIF)throw new Error("Le moteur de conversion GIF n’est pas disponible.");
}

async function generateVideo(file){
 const form=new FormData();form.append("image",file,file.name||"avantgarde.png");form.append("prompt",motionPrompt);
 const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
 if(sessionError)throw sessionError;
 if(!sessionData?.session?.access_token)throw new Error("Connecte-toi pour lancer une génération.");
 const response=await fetch("https://wlhtegrciehmtxqecopv.supabase.co/functions/v1/generate-inspiration-video",{
  method:"POST",body:form,headers:{apikey:"sb_publishable_eBPx2UZFdHbLzxSgoBor-Q_FJobVvjs",Authorization:"Bearer "+sessionData.session.access_token}
 });
 if(!response.ok||!response.body){let detail="";try{detail=(await response.clone().json()).error||"";}catch{}throw new Error(detail||"Le moteur vidéo est indisponible ("+response.status+").");}
 const videoBlob=await response.blob();
 if(!videoBlob.size||videoBlob.size>18*1024*1024)throw new Error("MP4 vide ou trop volumineux.");
 if(!videoBlob.type.includes("video"))throw new Error("Le moteur Wan 2.2 n’a pas retourné une vidéo MP4 valide.");
 return videoBlob;
}

function errorMessage(value){
 if(value==null)return "";
 if(typeof value==="string")return value.trim();
 if(Array.isArray(value))return value.map(errorMessage).filter(Boolean).join(" — ");
 if(typeof value==="object"){
  for(const key of ["message","error","detail","description","exception","title"])if(value[key])return errorMessage(value[key]);
  try{return JSON.stringify(value);}catch{return String(value);}
 }
 return String(value);
}

async function videoToPingPongGif(videoSource){
 await waitForGifLibrary();
 let localVideoUrl=videoSource;
 let releaseVideoUrl=null;
 if(videoSource instanceof Blob){
  localVideoUrl=URL.createObjectURL(videoSource);
  releaseVideoUrl=localVideoUrl;
 }else if(typeof videoSource==="string"&&videoSource.startsWith("data:video/")){
  const response=await fetch(videoSource);
  if(!response.ok)throw new Error("Impossible de préparer le fichier vidéo local.");
  const videoBlob=await response.blob();
  localVideoUrl=URL.createObjectURL(videoBlob);
  releaseVideoUrl=localVideoUrl;
 }
 const video=document.createElement("video");video.muted=true;video.playsInline=true;video.preload="auto";video.src=localVideoUrl;
 await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error("La vidéo générée ne peut pas être lue pour la conversion GIF (accès vidéo/CORS)."));});
 const duration=Math.min(4.5,video.duration||4.5),fps=8,total=Math.max(2,Math.floor(duration*fps));
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
 const maxW=640,scale=Math.min(1,maxW/video.videoWidth);canvas.width=Math.max(2,Math.round(video.videoWidth*scale));canvas.height=Math.max(2,Math.round(video.videoHeight*scale));
 const frames=[];
 let diagnosticStage="initialisation de la capture vidéo";
 await new Promise((resolve,reject)=>{
  let nextFrame=0,raf=0;
  const timeout=setTimeout(()=>{cancelAnimationFrame(raf);video.pause();reject(new Error("La lecture de la vidéo générée est trop lente pour préparer le GIF."));},15000);
  const finish=()=>{clearTimeout(timeout);cancelAnimationFrame(raf);video.pause();resolve();};
  const capture=()=>{
   if(video.readyState>=2&&nextFrame<total&&video.currentTime+0.03>=nextFrame/fps){
    diagnosticStage="dessin de l’image vidéo sur le canvas";
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    diagnosticStage="lecture des pixels du canvas";
    frames.push(ctx.getImageData(0,0,canvas.width,canvas.height));
    nextFrame++;
    setProgress("Préparation de la boucle : "+Math.round(nextFrame/total*50)+" %");
   }
   if(nextFrame>=total||video.ended){finish();return;}
   raf=requestAnimationFrame(capture);
  };
  video.currentTime=0;
  video.play().then(()=>{raf=requestAnimationFrame(capture);}).catch(error=>{clearTimeout(timeout);reject(new Error("Impossible de lire la vidéo générée : "+(error?.message||"lecture refusée")));});
 }); 
 if(!frames.length)throw new Error("Aucune image n’a pu être extraite de la vidéo générée.");
 while(frames.length<total)frames.push(frames[frames.length-1]);
 diagnosticStage="initialisation du worker GIF local";
 const gif=new window.GIF({workers:2,quality:10,width:canvas.width,height:canvas.height,workerScript:"/js/gif.worker.js",repeat:0});
 diagnosticStage="transfert des images vers le moteur GIF";
 for(const frame of frames)gif.addFrame(frame,{delay:125,copy:true});
 for(let i=frames.length-2;i>0;i--)gif.addFrame(frames[i],{delay:125,copy:true});
 try{
  return await new Promise((resolve,reject)=>{gif.on("progress",p=>setProgress("Encodage du GIF : "+Math.round(p*100)+" %"));gif.on("finished",resolve);gif.on("abort",()=>reject(new Error("Conversion GIF interrompue.")));diagnosticStage="démarrage de l’encodage GIF";gif.render();});
 }catch(error){throw new Error("Safari a bloqué l’étape « "+diagnosticStage+" » ("+(error?.name||"Erreur")+") : "+(error?.message||String(error)));}finally{
  video.pause();video.removeAttribute("src");video.load();
  if(releaseVideoUrl)URL.revokeObjectURL(releaseVideoUrl);
 }
}


generate?.addEventListener("click",async()=>{
 if(!sourceFile||busy)return;setBusy(true);revokeGif();say("Envoi de l’image au moteur vidéo gratuit…");setProgress("Connexion au GPU partagé…");
 try{
  const videoBlob=await generateVideo(sourceFile);setProgress("Vidéo reçue. Création de la boucle GIF…");
  gifBlob=await videoToPingPongGif(videoBlob);if(gifBlob.size>20*1024*1024)throw new Error("Le GIF dépasse 20 Mo. Une optimisation supplémentaire sera nécessaire.");
  gifUrl=URL.createObjectURL(gifBlob);preview.src=gifUrl;previewWrap.hidden=false;
  say("GIF prêt ! Vérifie l’aperçu, puis valide ou recommence.");retry.disabled=false;validate.disabled=false;setProgress("Animation terminée : boucle aller-retour.");
 }catch(e){console.error("AI GIF generation failed",e);say(e?.message||"Échec de la génération. Réessaie.",true);setProgress("");}
 finally{setBusy(false);}
});

retry?.addEventListener("click",()=>{revokeGif();say("Prêt pour un nouvel essai. Relance la génération.");generate.disabled=!sourceFile;setProgress("");});
validate?.addEventListener("click",async()=>{
 if(!gifBlob||busy)return;setBusy(true);say("Hébergement du GIF sur Catbox…");
 try{
  const {data:sessionData,error:sessionError}=await supabase.auth.getSession();if(sessionError)throw sessionError;
  if(!sessionData?.session?.access_token)throw new Error("Connecte-toi pour héberger le GIF.");
  const body=new FormData();body.append("file",gifBlob,"avantgarde.gif");
  const {data,error:uploadError}=await supabase.functions.invoke("host-inspiration-gif",{body});if(uploadError)throw uploadError;
  const url=String(data?.url||""),parsed=new URL(url);
  if(parsed.protocol!=="https:"||parsed.hostname!=="files.catbox.moe"||!/\.gif$/i.test(parsed.pathname))throw new Error("Adresse d’hébergement inattendue.");
  if(photo){photo.value=url;photo.dispatchEvent(new Event("input",{bubbles:true}));photo.dispatchEvent(new Event("change",{bubbles:true}));}
  say("GIF hébergé et URL ajoutée à ta carte.");close();
 }catch(e){say(e?.message||"Échec de l’hébergement.",true);}
 finally{setBusy(false);}
});
setBusy(false);
