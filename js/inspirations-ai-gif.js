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
"ENVIRONMENTAL CINEMATIC ANIMATION ONLY. The source image is the finished composition and must remain visually locked and unchanged.",
"ABSOLUTE LOCKED CAMERA: the camera must be perfectly static for the entire clip. No camera movement of any kind: absolutely no zoom, dolly, push-in, pull-out, pan, tilt, orbit, roll, shake, drift, parallax, lens movement, reframing, perspective change or crop. The framing and every edge of the image must remain fixed from the first frame to the last.",
"DO NOT ANIMATE THE SCENE OR ITS SUBJECTS. Keep all people, faces, bodies, buildings, monuments, vehicles, objects, architecture, foreground silhouettes, signs, symbols and text completely still. Do not make them breathe, move, deform, morph, sway or change.",
"ANIMATE THE ATMOSPHERE AROUND THE STATIC SCENE: move only environmental effects that already exist in the image. Clouds should drift slowly; existing smoke, mist and fog should billow and flow naturally; existing flags may ripple gently; existing reflections may shimmer; existing light beams, glows and illumination may subtly flicker, pulse or shift across the atmosphere. Keep these effects in their original locations and consistent with the scene's lighting and perspective.",
"Atmospheric motion must be clearly visible while remaining elegant, restrained and photorealistic. Create depth through moving haze and light in the environment, NOT through camera movement or parallax.",
"Preserve the exact original composition, geometry, proportions, colors, details and visual identity. Do not add, remove, invent or replace anything. No new objects, people, lights, smoke sources, text, logos or effects that are not already suggested by the source image.",
"Priority order: 1) absolutely static camera and framing; 2) completely static subjects and architecture; 3) animate only existing atmospheric elements. If an element is not clearly environmental, leave it still.",
"Slow, cinematic, realistic atmospheric movement. Stable image, no flicker or warping. Duration 4.5 seconds."
].join(" ");

function say(message,error=false){ if(status){status.textContent=message;status.style.color=error?"#ff8c82":"#f0d58a";}}
function setProgress(message){if(progress)progress.textContent=message||"";}
function revokeGif(){if(gifUrl)URL.revokeObjectURL(gifUrl);gifUrl=null;gifBlob=null;preview.removeAttribute("src");previewWrap.hidden=true;retry.disabled=true;validate.disabled=true;}
function setBusy(value){busy=value;generate.disabled=value||!sourceFile;generate.hidden=!value;retry.disabled=value||!gifBlob;validate.disabled=value||!gifBlob;generate.textContent="Génération en cours…";}
function open(){modal.hidden=false;document.body.style.overflow="hidden";say("Décris ton idée, puis choisis la fonctionnalité souhaitée.");}
function close(){modal.hidden=true;document.body.style.overflow="";}

const inspirationButton=$("inspirationAiGifInspiration");
const inspirationStatus=$("inspirationAiGifInspirationStatus");
inspirationButton?.addEventListener("click",()=>{
 const title=String($("inspirationCreateTitle")?.value||"").trim();
 const idea=String(theme?.value||"").trim();
 if(!title&&!idea){if(inspirationStatus)inspirationStatus.textContent="Renseigne le titre de la carte ou le thème, slogan ou citation.";return;}
 const prompt=`Tu es le porte-parole éditorial d’Avant-gardE. Rédige UN seul texte court destiné aux réseaux sociaux, directement publiable, à partir des éléments ci-dessous.

TITRE DE LA CARTE : ${title||"Non renseigné"}
THÈME, SLOGAN OU CITATION FOURNI PAR LE CRÉATEUR : ${idea||"Non renseigné"}

LIGNE ÉDITORIALE
- Texte court, polarisant, convaincant, incisif et mémorable.
- Défends clairement les positions d’Avant-gardE. Tu es son porte-parole, pas un observateur neutre.
- Évite la langue de bois, les fausses symétries, les précautions inutiles et les formules creuses.
- Fais ressortir une idée forte, un angle ou une contradiction concrète.
- N’invente jamais une position officielle, un fait, une citation ou une statistique.
- Intègre une position officielle uniquement si elle est documentée sur le site d’Avant-gardE.
- Ajoute des chiffres uniquement s’ils sont vérifiables et issus de sources fiables ; sinon, n’en ajoute pas.
- Si aucune position officielle ne couvre précisément le thème, reste compatible avec la ligne du mouvement sans lui attribuer une position inexistante.
- Ne paraphrase pas simplement les éléments fournis : transforme-les en message convaincant et publiable.
- Donne uniquement le texte final, sans préambule, sans explication, sans variantes ni hashtags automatiques.

SOURCES OFFICIELLES À CONSULTER
Manifeste : https://avantgarde-france.github.io/manifeste.html
Site : https://avantgarde-france.github.io/
Vérifie les positions dans ces sources et toute statistique dans une source fiable et récente avant de l’utiliser.`;
 const win=window.open("https://chatgpt.com/?q="+encodeURIComponent(prompt),"_blank","noopener,noreferrer");
 if(inspirationStatus)inspirationStatus.textContent=win?"ChatGPT est ouvert avec le titre et le texte saisi.":"Autorise l’ouverture de ChatGPT dans ton navigateur.";
});

const dictateButton=$("inspirationAiGifDictate");
const dictationStatus=$("inspirationAiGifDictationStatus");
let recognition=null,dictating=false;
dictateButton?.addEventListener("click",()=>{
 const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SpeechRecognition){
  if(dictationStatus)dictationStatus.textContent="La dictée directe n’est pas disponible dans ce navigateur. Utilise le micro de ton clavier (sur iPhone : touche micro).";
  theme?.focus();return;
 }
 if(dictating){recognition?.stop();return;}
 recognition=new SpeechRecognition();
 recognition.lang="fr-FR";recognition.continuous=true;recognition.interimResults=true;
 const initial=String(theme?.value||"").trim();
 let finalTranscript="";
 recognition.onstart=()=>{dictating=true;dictateButton.textContent="■ Arrêter la dictée";if(dictationStatus)dictationStatus.textContent="Je t’écoute…";};
 recognition.onresult=event=>{
  let interim="";
  for(let i=event.resultIndex;i<event.results.length;i++){
   const transcript=event.results[i][0]?.transcript||"";
   if(event.results[i].isFinal)finalTranscript+=transcript+" ";else interim+=transcript;
  }
  if(theme)theme.value=[initial,finalTranscript.trim(),interim.trim()].filter(Boolean).join(" ");
 };
 recognition.onerror=event=>{if(dictationStatus)dictationStatus.textContent=event.error==="not-allowed"?"Autorise l’accès au microphone dans ton navigateur.":"Dictée interrompue : "+event.error;};
 recognition.onend=()=>{dictating=false;dictateButton.textContent="🎙 Dicter";if(dictationStatus&&dictationStatus.textContent==="Je t’écoute…")dictationStatus.textContent="Dictée terminée.";};
 try{recognition.start();}catch(error){if(dictationStatus)dictationStatus.textContent="Impossible de démarrer la dictée. Utilise le micro de ton clavier.";}
});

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
 revokeGif();generate.disabled=busy?true:false;say("Image chargée. La génération du GIF démarre automatiquement.");
 if(!busy)generate.click();
});

async function waitForGifLibrary(){
 if(window.GIF)return;
 await new Promise((resolve,reject)=>{
  const script=document.createElement("script");script.src="https://cdnjs.cloudflare.com/ajax/libs/gif.js/0.2.0/gif.js";
  script.onload=resolve;script.onerror=()=>reject(new Error("Impossible de charger le moteur de conversion GIF."));document.head.appendChild(script);
 });
 if(!window.GIF)throw new Error("Le moteur de conversion GIF n’est pas disponible.");
}

const NEGATIVE_PROMPT="色调艳丽, 过曝, 静态, 细节模糊不清, 字幕, 风格, 作品, 画作, 画面, 静止, 整体发灰, 最差质量, 低质量, JPEG压缩残留, 丑陋的, 残缺的, 多余的手指, 画得不好的手部, 画得不好的脸部, 畸形的, 毁容的, 形态畸形的肢体, 手指融合, 静止不动的画面, 杂乱的背景, 三条腿, 背景人很多, 倒着走";
const HF_SPACE="https://cbensimon-wan2-2-fp8da-aoti-preview2.hf.space";
const HF_FN_NAME="generate_video";

async function generateVideo(file){
 let stage="connexion directe à Hugging Face";
 const checked=async(response,label)=>{
  if(!response.ok)throw new Error(label+" HTTP "+response.status+" : "+(await response.text().catch(()=>"")).slice(0,700));
  return response;
 };
 try{
  stage="lecture de la configuration Wan 2.2";
  const configResponse=await fetch(HF_SPACE+"/config",{cache:"no-store",credentials:"omit"});
  await checked(configResponse,"Configuration Hugging Face");
  const config=await configResponse.json();
  const apiPrefix=config.api_prefix||"/gradio_api";
  const dependency=(config.dependencies||[]).find(item=>item.api_name==="/"+HF_FN_NAME||item.api_name===HF_FN_NAME);
  if(!dependency||typeof dependency.id!=="number")throw new Error("Endpoint /"+HF_FN_NAME+" absent de la configuration Gradio.");
  stage="transfert direct de l’image vers Hugging Face";
  const upload=new FormData();upload.append("files",file,file.name||"avantgarde.png");
  const uploadResponse=await fetch(HF_SPACE+apiPrefix+"/upload",{method:"POST",body:upload,cache:"no-store",credentials:"omit"});
  await checked(uploadResponse,"Upload de l’image");
  const paths=await uploadResponse.json();
  if(!Array.isArray(paths)||!paths[0])throw new Error("Hugging Face n’a retourné aucun chemin d’image.");
  const inputImage={path:paths[0],url:HF_SPACE+apiPrefix+"/file="+paths[0],orig_name:file.name||"avantgarde.png",size:file.size,mime_type:file.type,meta:{_type:"gradio.FileData"}};
  stage="mise en file d’attente Wan 2.2";
  const sessionHash="avtg"+crypto.randomUUID().replaceAll("-","");
  const data=[inputImage,null,motionPrompt,4,NEGATIVE_PROMPT,2.5,1,1,42,true,6,"UniPCMultistep",3.0,16,false,true];
  const joinResponse=await fetch(HF_SPACE+apiPrefix+"/queue/join",{
   method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({data,fn_index:dependency.id,event_data:null,trigger_id:null,session_hash:sessionHash}),
   cache:"no-store",credentials:"omit"
  });
  await checked(joinResponse,"File d’attente Wan");
  const joinResult=await joinResponse.json();
  if(joinResult?.success===false)throw new Error("Gradio a refusé la tâche : "+JSON.stringify(joinResult).slice(0,700));
  stage="attente du GPU Wan 2.2";
  const queueResponse=await fetch(HF_SPACE+apiPrefix+"/queue/data?session_hash="+encodeURIComponent(sessionHash),{
   headers:{Accept:"text/event-stream"},cache:"no-store",credentials:"omit"
  });
  await checked(queueResponse,"Flux de file Wan");
  if(!queueResponse.body)throw new Error("Le flux de progression est inaccessible.");
  const reader=queueResponse.body.getReader(),decoder=new TextDecoder();
  let buffer="",outputs=null,completed=false;
  while(!completed){
   const {value,done}=await reader.read();
   if(done)break;
   buffer+=decoder.decode(value,{stream:true});
   const events=buffer.split(/\r?\n\r?\n/);buffer=events.pop()||"";
   for(const event of events){
    const line=event.split(/\r?\n/).find(item=>item.startsWith("data:"));
    if(!line)continue;
    const raw=line.slice(5).trim();if(!raw)continue;
    let message;try{message=JSON.parse(raw);}catch{continue;}
    if(message.msg==="unexpected_error"){
     const detail=message.message||message.error||JSON.stringify(message);
     if(/ZeroGPU.*(runs limit|quota exceeded)|exceeded.*ZeroGPU/i.test(detail))throw new Error("Limite ZeroGPU atteinte pour cette adresse IP ou cette session. "+detail);
     throw new Error("Erreur Gradio : "+String(detail).slice(0,900));
    }
    if(message.msg==="process_completed"){
     if(!message.success)throw new Error("La tâche GPU a échoué : "+JSON.stringify(message.output||message).slice(0,900));
     outputs=message.output?.data||null;completed=true;break;
    }
    if(message.msg==="estimation"||message.msg==="process_starts")setProgress("Wan 2.2 : génération en cours…");
   }
  }
  if(!outputs&&buffer.trim()){
   const tailLine=buffer.split(/\r?\n/).find(item=>item.startsWith("data:"));
   if(tailLine){
    try{
     const tailMessage=JSON.parse(tailLine.slice(5).trim());
     if(tailMessage.msg==="process_completed"&&tailMessage.success)outputs=tailMessage.output?.data||null;
     else if(tailMessage.msg==="unexpected_error"){
      const detail=tailMessage.message||tailMessage.error||JSON.stringify(tailMessage);
      if(/ZeroGPU.*(runs limit|quota exceeded)|exceeded.*ZeroGPU/i.test(detail))throw new Error("Limite ZeroGPU atteinte pour cette adresse IP ou cette session. "+detail);
      throw new Error("Erreur Gradio : "+String(detail).slice(0,900));
     }
    }catch(error){if(error instanceof Error)throw error;}
   }
  }
  if(!outputs)throw new Error("Le flux GPU s’est terminé sans résultat complet.");
  stage="récupération du MP4";
  const videoFile=outputs[0]||outputs[1];
  if(!videoFile||typeof videoFile!=="object")throw new Error("Wan 2.2 n’a retourné aucun fichier vidéo.");
  let videoUrl=videoFile.url;
  if(!videoUrl&&videoFile.path)videoUrl=HF_SPACE+apiPrefix+"/file="+videoFile.path;
  else if(videoUrl&&videoUrl.startsWith("/"))videoUrl=HF_SPACE+videoUrl;
  if(!videoUrl)throw new Error("Adresse du MP4 absente de la réponse Gradio.");
  const videoResponse=await fetch(videoUrl,{cache:"no-store",credentials:"omit"});
  await checked(videoResponse,"Téléchargement MP4");
  const videoBlob=await videoResponse.blob();
  if(!videoBlob.size||videoBlob.size>18*1024*1024)throw new Error("MP4 vide ou trop volumineux.");
  return videoBlob;
 }catch(error){
  if(error instanceof TypeError&&/fetch/i.test(error.message))throw new Error("Connexion directe à Hugging Face impossible. Le navigateur a peut-être bloqué la requête CORS ou la connexion au Space. Étape : "+stage+".");
  throw new Error("Échec pendant : "+stage+". "+(error?.message||String(error)));
 }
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
