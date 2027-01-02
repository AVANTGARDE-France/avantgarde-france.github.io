import { supabase } from "./supabase.js";
import { buildInspirationCardMarkup } from "./inspiration-card-renderer.js";

/* Ma Collection : machine à états unique, sans anciens gestionnaires parallèles. */
const $ = id => document.getElementById(id);
const ui = {
 intro:$("boosterIntro"),pack:$("boosterPack"),hint:$("boosterHint"),open:$("openBooster"),
 reveal:$("revealStage"),pile:$("boosterCardPile"),hand:$("cardHand"),detail:$("cardDetailPanel"),
 detailFront:$("cardDetailFront"),detailBack:$("cardDetailBack"),previewCard:$("preview2Card"),previewInner:$("preview2CardInner"),previewDescription:$("preview2Description"),add:$("addToCollection"),nextModule:$("collectionNextModule"),
 cardDisplay:$("cardDisplay"),card:$("collectionCard"),image:$("collectionCardImage"),
 mediaMark:$("collectionCardMediaMark"),title:$("collectionCardTitle"),tagline:$("collectionCardTagline"),
 counter:$("cardCounter"),previous:$("previousCard"),next:$("nextCard"),recap:$("showRecap"),
 newBooster:$("newBooster"),collected:$("collectedCards")
};
for(const [key,value] of Object.entries(ui)) if(!["hint","open","counter","previous","next","recap","newBooster"].includes(key)&&!value) throw new Error("Ma Collection : élément manquant "+key);
const COUNT=6;let inspirationMenus=[],inspirationSubmenus=[];const AUDIO_BASE="https://politi-cards.com/audio/boosters/";
const sounds=Object.fromEntries(["tear","release","slide","flip","turn","foil","gather"].map(n=>{const audio=new Audio(AUDIO_BASE+n+".mp3");audio.preload="auto";audio.load();return[n,audio];}));
let sourceCards=[],cards=[],creatorProfiles=new Map(),phase="loading",selected=-1,recapVisible=false,touchStartY=null,generation=0;
const wait=ms=>new Promise(resolve=>window.setTimeout(resolve,ms));
const text=value=>String(value??"").replace(/\s+/g," ").trim();
const isVideo=url=>/(?:youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|dai\.ly)|\.(?:mp4|m4v|webm|ogv|ogg|mov|m3u8)(?:[?#]|$)/i.test(String(url||""));
function play(name,volume=.7){const audio=sounds[name];if(!audio)return;try{audio.pause();audio.currentTime=0;audio.volume=volume;const playback=audio.play();if(playback&&typeof playback.catch==="function")playback.catch(()=>{});}catch(_){}}
function shuffle(values){const a=[...values];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function drawCards(){if(!sourceCards.length)return[];const a=shuffle(sourceCards).slice(0,COUNT);while(a.length<COUNT)a.push(sourceCards[a.length%sourceCards.length]);return a.map(item=>({...item}));}
function setPhase(value){
 phase=value;ui.reveal.dataset.phase=value;
 const opened=["pile","fan","preview","next"].includes(value);
 ui.intro.classList.toggle("is-tearing",value==="tearing");
 ui.intro.classList.toggle("is-opened",opened);
 ui.pack.classList.toggle("is-tearing",value==="tearing");
 ui.pack.classList.toggle("is-opened",opened);
 ui.reveal.classList.toggle("is-fan-ready",["fan","preview","next"].includes(value));
 ui.detail.hidden=value!=="preview";ui.add.hidden=value!=="fan";ui.nextModule.hidden=value!=="next";
}
function updateCard(index){
 if(!cards.length)return;selected=(index+cards.length)%cards.length;const item=cards[selected],video=isVideo(item.photo_url);
 if(item.photo_url&&!video){ui.image.src=item.photo_url;ui.image.hidden=false;}else{ui.image.removeAttribute("src");ui.image.hidden=true;}
 ui.mediaMark.textContent=video?"▶":"";ui.mediaMark.hidden=!video;ui.card.dataset.mediaType=video?"video":"image";
 ui.image.alt=text(item.titre);ui.title.textContent=text(item.titre);ui.tagline.textContent=text(item.accroche);
 
 [...ui.hand.children].forEach(node=>{const active=Number(node.dataset.cardIndex)===selected;node.classList.toggle("is-active",active);node.setAttribute("aria-current",active?"true":"false");});
}
function setFanPosition(button,index){const mobile=window.matchMedia("(max-width: 600px)").matches;const cardWidth=button.getBoundingClientRect().width||(mobile?84:132);const safeStep=Math.max(0,(window.innerWidth-cardWidth-32)/5);const step=Math.min(mobile?41:84,safeStep);const offset=index-2.5;const arcY=-(2.5-Math.abs(offset))*(mobile?10:13.5);button.style.setProperty("--fan-x",(offset*step)+"px");button.style.setProperty("--fan-y",arcY+"px");button.style.setProperty("--fan-rot",(offset*(mobile?17:19))+"deg");}
function makeFanCard(item,index){
 const b=document.createElement("button");b.type="button";b.className="hand-card";b.dataset.cardIndex=String(index);setFanPosition(b,index);
 b.setAttribute("aria-label","Afficher le recto de la carte "+(index+1)+" : "+text(item.titre));
 const front=document.createElement("span");front.className="hand-card-front";
 front.append(buildInspirationFront(item));
 b.append(front);fitNativeCardToFrame(front,b);
 b.addEventListener("click",()=>openPreview(index));return b;
}
function buildInspirationFront(item){
 const menuName=inspirationMenus.find(x=>String(x.id)===String(item.menu_id))?.titre||"";
 const subName=inspirationSubmenus.find(x=>String(x.id)===String(item.sous_menu_id))?.titre||"";
 const template=document.createElement("template");
 template.innerHTML=buildInspirationCardMarkup(item,{menuName,subName,interactive:false});
 return template.content.firstElementChild;
}
/* Reproduit les dimensions réelles du recto dans Inspirations, puis réduit
   toute la carte d'un seul bloc. Le container query doit rester sur la carte
   source, pas sur son petit cadre de destination, pour conserver la typo native. */
function fitNativeCardToFrame(front,frame){
 const card=front?.querySelector(":scope > .project-card");
 if(!card||!frame)return;
 const mobile=window.matchMedia("(max-width:620px)").matches;
 const previewWidth=mobile?Math.min(window.innerWidth*.66,270):Math.max(230,Math.min(window.innerWidth*.34,330));
 const sourceWidth=previewWidth*1.25;
 const targetWidth=frame.getBoundingClientRect().width;
 if(!targetWidth){requestAnimationFrame(()=>fitNativeCardToFrame(front,frame));return;}
 const scale=targetWidth/sourceWidth;
 card.style.setProperty("position","absolute","important");
 card.style.setProperty("left","0","important");
 card.style.setProperty("top","0","important");
 card.style.setProperty("width",sourceWidth+"px","important");
 card.style.setProperty("height",(sourceWidth*5/4)+"px","important");
 card.style.setProperty("min-width",sourceWidth+"px","important");
 card.style.setProperty("max-width","none","important");
 card.style.setProperty("aspect-ratio","4/5","important");
 card.style.setProperty("box-sizing","border-box","important");
 card.style.setProperty("container-type","inline-size","important");
 card.style.setProperty("margin","0","important");
 card.style.setProperty("transform-origin","top left","important");
 card.style.setProperty("transform","scale("+scale+")","important");
 card.style.removeProperty("zoom");
}
function buildInspirationBack(item){
 const back=document.createElement("div");back.className="collection-inspiration-back";
 if(item.photo_url&&!isVideo(item.photo_url)){const art=document.createElement("img");art.className="project-modal-back-art";art.src=item.photo_url;art.alt="";art.setAttribute("aria-hidden","true");back.append(art);}
 const title=document.createElement("h2");title.textContent=text(item.titre);
 const content=document.createElement("div");content.className="project-modal-content";content.innerHTML=item.html||"<p>Cette inspiration ne comporte pas encore de verso.</p>";
 back.append(title,content);return back;
}
/* Fige les GIF du fan pendant l’inspection. On attend le décodage des images
   déjà chargées, puis on capture leur frame courante dans un canvas. Les img
   d’origine sont conservées en mémoire et restaurées à la fermeture : aucune
   nouvelle URL ni nouvelle requête n’est créée pour retrouver l’animation. */
let frozenFanImages=[];
let fanFreezeGeneration=0;
async function freezeFanGifAnimations(){
 restoreFanGifAnimations();
 const generation=fanFreezeGeneration;
 const images=[...ui.hand.querySelectorAll(".hand-card .project-card-image")]
  .filter(img=>/\.gif(?:[?#]|$)/i.test(img.currentSrc||img.src));
 await Promise.all(images.map(img=>{
  if(img.complete&&img.naturalWidth)return Promise.resolve();
  if(typeof img.decode==="function")return img.decode().catch(()=>{});
  return new Promise(resolve=>{
   img.addEventListener("load",resolve,{once:true});
   img.addEventListener("error",resolve,{once:true});
  });
 }));
 if(generation!==fanFreezeGeneration||phase!=="preview")return;
 images.forEach(img=>{
  if(!img.isConnected||!img.complete||!img.naturalWidth||!img.naturalHeight)return;
  const parent=img.parentNode;
  if(!parent)return;
  try{
   const canvas=document.createElement("canvas");
   canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
   canvas.className=img.className;canvas.style.cssText=img.style.cssText;
   canvas.setAttribute("aria-hidden","true");
   const context=canvas.getContext("2d",{alpha:true});
   if(!context)return;
   context.drawImage(img,0,0,canvas.width,canvas.height);
   parent.replaceChild(canvas,img);
   frozenFanImages.push({parent,img,canvas});
  }catch(error){
   /* En cas d’échec de capture, conserver l’image animée plutôt que l’altérer. */
  }
 });
}
function restoreFanGifAnimations(){
 fanFreezeGeneration++;
 frozenFanImages.forEach(({parent,img,canvas})=>{
  if(canvas.parentNode===parent)parent.replaceChild(img,canvas);
 });
 frozenFanImages=[];
}
function openPreview(index){
 if(!["fan","preview"].includes(phase)||!cards[index])return;
 if(phase==="preview"&&selected===index){closePreview();return;}
 selected=index;freezeFanGifAnimations();const item=cards[index];
 ui.detailFront.replaceChildren(buildInspirationFront(item));
 // Quatre chants physiques relient les deux faces dans le même espace 3D.
 ui.previewInner.querySelectorAll(".preview-2-edge").forEach(edge=>edge.remove());
 ["top","right","bottom","left"].forEach(side=>{
  const edge=document.createElement("i");edge.className="preview-2-edge preview-2-edge-"+side;edge.setAttribute("aria-hidden","true");ui.previewInner.append(edge);
 });
 const back=document.createElement("div");back.className="preview-2-original-back";
 const backGif=document.createElement("img");backGif.className="preview-2-back-gif";backGif.src="image/verso%20effect.gif";backGif.alt="Verso animé de la carte";backGif.draggable=false;
 back.append(backGif);ui.detailBack.replaceChildren(back);
 ui.previewInner.style.transform="rotateY(0deg)";
 ui.previewCard.style.setProperty("--preview-x","0px");ui.previewCard.style.setProperty("--preview-y","0px");
 const creator= item.created_by ? creatorProfiles.get(String(item.created_by)) : null;
 ui.previewDescription.replaceChildren();
 const description=document.createElement("div");description.className="preview-2-description-content";
 description.innerHTML=item.html||"<p>Cette inspiration ne comporte pas encore de description.</p>";
 ui.previewDescription.append(description);
 const signature=document.createElement("div");signature.className="preview-2-signature";
 const name=creator?(creator.anonyme?"Membre anonyme":(creator.nom||"Créateur")):"Avant-gardE";
 signature.textContent=name;ui.previewDescription.append(signature);
 let rotationY=0,rotationX=0,dragStart=null,dragRotationY=0,dragRotationX=0,activePointerId=null;
 let lastPointer=null,velocityY=0,velocityX=0,inertiaFrame=0,inertiaActive=false;
 const renderPreview=()=>{ui.previewInner.style.transform="rotateY("+rotationY+"deg) rotateX("+rotationX+"deg)";};
 const stopPreviewInertia=()=>{
  if(inertiaFrame)cancelAnimationFrame(inertiaFrame);
  inertiaFrame=0;inertiaActive=false;velocityY=0;velocityX=0;
 };
 const startPreviewInertia=()=>{
  if(Math.abs(velocityY)<.012&&Math.abs(velocityX)<.012)return;
  inertiaActive=true;let previous=performance.now();
  const tick=now=>{
   const elapsed=Math.min(40,Math.max(1,now-previous));previous=now;
   const scale=elapsed/16.667;
   rotationY+=velocityY*elapsed;rotationX+=velocityX*elapsed;
   const friction=Math.pow(.94,scale);
   velocityY*=friction;velocityX*=friction;renderPreview();
   if(Math.abs(velocityY)<.012&&Math.abs(velocityX)<.012){stopPreviewInertia();return;}
   inertiaFrame=requestAnimationFrame(tick);
  };
  inertiaFrame=requestAnimationFrame(tick);
 };
 const endPreviewDrag=(e)=>{
  if(activePointerId===null||(e&&e.pointerId!==undefined&&e.pointerId!==activePointerId))return;
  const id=activePointerId;activePointerId=null;dragStart=null;lastPointer=null;
  ui.previewCard.classList.remove("is-dragging");
  try{if(ui.previewCard.hasPointerCapture?.(id))ui.previewCard.releasePointerCapture(id);}catch(_){}
  startPreviewInertia();
 };
 ui.previewCard.dataset.flipped="false";
 ui.previewCard.onpointerdown=e=>{
  if(e.pointerType==="mouse"&&e.button!==0)return;
  if(!e.isPrimary||activePointerId!==null)return;
  e.preventDefault();e.stopPropagation();stopPreviewInertia();
  activePointerId=e.pointerId;
  dragStart={x:e.clientX,y:e.clientY};
  lastPointer={x:e.clientX,y:e.clientY,time:performance.now()};
  dragRotationY=rotationY;dragRotationX=rotationX;
  ui.previewCard.classList.add("is-dragging");
  try{ui.previewCard.setPointerCapture(e.pointerId);}catch(_){}
 };
 ui.previewCard.onpointermove=e=>{
  if(activePointerId!==null){
   if(e.pointerId!==activePointerId)return;
   e.preventDefault();
   const now=performance.now(),dt=lastPointer?Math.max(1,now-lastPointer.time):16;
   const dx=e.clientX-lastPointer.x,dy=e.clientY-lastPointer.y;
   const instantY=dx*.9/dt,instantX=-dy*.9/dt;
   velocityY=velocityY*.35+instantY*.65;velocityX=velocityX*.35+instantX*.65;
   lastPointer={x:e.clientX,y:e.clientY,time:now};
   rotationY=dragRotationY+(e.clientX-dragStart.x)*.9;
   rotationX=dragRotationX-(e.clientY-dragStart.y)*.9;
   renderPreview();return;
  }
  if(inertiaActive)return;
  if(e.pointerType==="mouse"){
   const r=ui.previewCard.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
   rotationY=(x-.5)*48;rotationX=(.5-y)*38;renderPreview();
  }
 };
 ui.previewCard.onpointerup=e=>endPreviewDrag(e);
 ui.previewCard.onpointercancel=e=>endPreviewDrag(e);
 ui.previewCard.onlostpointercapture=e=>endPreviewDrag(e);
 ui.previewCard.onpointerleave=()=>{if(activePointerId===null&&!inertiaActive&&rotationY===0&&rotationX===0)renderPreview();};
 ui.previewCard.onclick=e=>e.stopPropagation();
 ui.previewCard.onkeydown=e=>{
  if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();rotationY+=(e.key==="ArrowRight"?15:-15);renderPreview();}
  else if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();rotationX+=(e.key==="ArrowDown"?15:-15);renderPreview();}
  else if(e.key===" "||e.key==="Enter"){e.preventDefault();rotationY+=180;renderPreview();}
 };
 [...ui.hand.children].forEach(node=>{const active=Number(node.dataset.cardIndex)===selected;node.classList.toggle("is-active",active);node.setAttribute("aria-current",active?"true":"false");});
 setPhase("preview");
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const root=document.scrollingElement||document.documentElement;
  root.scrollTo({top:0,left:0,behavior:"smooth"});
  document.body.scrollTop=0;
  window.scrollTo({top:0,left:0,behavior:"smooth"});
 }));
 play("foil",.35);
}
function closePreview(){
 if(phase!=="preview")return;
 restoreFanGifAnimations();
 ui.detailFront.replaceChildren();ui.detailBack.replaceChildren();ui.previewDescription.replaceChildren();
 ui.previewCard.onpointerdown=null;ui.previewCard.onpointermove=null;ui.previewCard.onpointerup=null;ui.previewCard.onpointercancel=null;ui.previewCard.onpointerleave=null;ui.previewCard.onclick=null;ui.previewCard.onkeydown=null;
 ui.previewInner.style.transform="";ui.previewCard.dataset.flipped="false";ui.previewCard.style.removeProperty("--preview-x");ui.previewCard.style.removeProperty("--preview-y");
 setPhase("fan");
}
function makePileCard(item,index,token){
 const b=document.createElement("button");b.type="button";b.className="pile-card";
 b.setAttribute("aria-label","Carte face cachée "+(index+1)+". Premier clic : retourner. Second clic : placer dans l’éventail.");
 const back=document.createElement("span");back.className="pile-card-back";const backImage=document.createElement("img");backImage.src="image/verso%20card.png";backImage.alt="";backImage.draggable=false;back.append(backImage);
 const front=document.createElement("span");front.className="pile-card-front";
 front.append(buildInspirationFront(item));b.append(back,front);fitNativeCardToFrame(front,b);
 b.addEventListener("click",async()=>{
  if(token!==generation||phase!=="pile"||b.classList.contains("is-moving"))return;
  if(!b.classList.contains("is-flipped")){b.classList.add("is-flipped");b.setAttribute("aria-label","Carte retournée. Clique encore pour la placer dans l’éventail.");play("flip",.85);return;}
  b.classList.add("is-moving");play("gather",.55);const fan=makeFanCard(item,index);ui.hand.append(fan);await wait(150);
  if(token!==generation)return;b.remove();fan.classList.add("is-dealt");
  if(!ui.pile.children.length){ui.intro.hidden=true;setPhase("fan");play("release",.65);}
 });return b;
}
function renderPile(token){ui.pile.replaceChildren();ui.hand.replaceChildren();cards.forEach((item,index)=>ui.pile.append(makePileCard(item,index,token)));}
window.addEventListener("resize",()=>{
 [...ui.hand.children].forEach(node=>{setFanPosition(node,Number(node.dataset.cardIndex));fitNativeCardToFrame(node.querySelector(".hand-card-front"),node);});
 [...ui.pile.children].forEach(node=>fitNativeCardToFrame(node.querySelector(".pile-card-front"),node));
});
async function openBooster(){
 if(phase!=="ready"||!sourceCards.length)return;const token=++generation;setPhase("tearing");if(ui.open)ui.open.hidden=true;if(ui.hint)ui.hint.textContent="";play("tear",.9);
 await wait(1500);if(token!==generation)return;play("release",.75);cards=drawCards();selected=-1;ui.collected.replaceChildren();
 if(ui.hint)ui.hint.hidden=true;ui.reveal.hidden=false;ui.reveal.classList.remove("is-recap");setPhase("pile");
 if(token===generation)renderPile(token);
}
async function loadCards(){
 const [contentResult,menuResult,subResult]=await Promise.all([
  supabase.from("inspiration_contenus").select("*").eq("valide",true).order("position",{ascending:true}),
  supabase.from("inspiration_menus").select("id,titre").eq("valide",true).order("position",{ascending:true}),
  supabase.from("inspiration_sous_menus").select("id,titre,menu_id").eq("valide",true).order("position",{ascending:true})
 ]);
 for(const result of [contentResult,menuResult,subResult])if(result.error)throw result.error;
 sourceCards=(contentResult.data||[]).filter(item=>text(item.titre));
 const creatorIds=[...new Set(sourceCards.map(item=>item.created_by).filter(Boolean).map(String))];
 if(creatorIds.length){const profiles=await supabase.from("profiles").select("id,nom,anonyme").in("id",creatorIds);if(profiles.error)throw profiles.error;creatorProfiles=new Map((profiles.data||[]).map(profile=>[String(profile.id),profile]));}
 inspirationMenus=menuResult.data||[];inspirationSubmenus=subResult.data||[];
 if(!sourceCards.length){phase="unavailable";if(ui.open){ui.open.disabled=true;ui.open.textContent="AUCUNE CARTE DISPONIBLE";}}else{phase="ready";if(ui.open)ui.open.disabled=false;}
}
function resetBooster(){
 generation++;cards=[];selected=-1;recapVisible=false;ui.reveal.hidden=true;ui.intro.hidden=false;
 ui.intro.classList.remove("is-tearing","is-opened");ui.pack.classList.remove("is-tearing","is-opened");
 if(ui.hint){ui.hint.hidden=true;ui.hint.textContent="";}if(ui.open)ui.open.hidden=true;ui.pile.replaceChildren();ui.hand.replaceChildren();
 ui.detail.hidden=true;ui.add.hidden=true;ui.nextModule.hidden=true;ui.detailFront.replaceChildren();ui.detailBack.replaceChildren();ui.previewDescription.replaceChildren();
 ui.card.classList.remove("is-flipped","is-inspecting","is-turning");ui.card.style.transform="";ui.reveal.classList.remove("is-fan-ready","is-recap");phase="ready";
}
ui.pack.addEventListener("click",openBooster);
ui.pack.addEventListener("pointerdown",e=>{touchStartY=e.clientY;});
ui.pack.addEventListener("pointerup",e=>{if(touchStartY===null)return;const dy=e.clientY-touchStartY;touchStartY=null;if(dy<-28)openBooster();});
ui.detail.addEventListener("click",()=>closePreview());

function launchJackpot(){
 const overlay=document.createElement("div");overlay.className="collection-jackpot";overlay.setAttribute("aria-hidden","true");
 const burst=document.createElement("div");burst.className="jackpot-burst";overlay.append(burst);
 const headline=document.createElement("div");headline.className="jackpot-headline";headline.textContent="BRAVO !";overlay.append(headline);
 const items=Array.from({length:12},(_,i)=>cards[i%Math.max(1,cards.length)]).filter(Boolean);
 const width=window.innerWidth,height=window.innerHeight;
 items.forEach((item,i)=>{
  const card=document.createElement("div");card.className="jackpot-card";
  const img=document.createElement("img");if(item.photo_url&&!isVideo(item.photo_url))img.src=item.photo_url;img.alt="";
  const title=document.createElement("strong");title.textContent=text(item.titre);
  card.append(img,title);
  const col=i%4,row=Math.floor(i/4);
  card.style.left=(12+col*25)+"%";card.style.top=(22+row*23)+"%";
  card.style.setProperty("--jackpot-x",(width/2-(width*(.12+col*.25)))+"px");
  card.style.setProperty("--jackpot-y",(height+180-(height*(.22+row*.23)))+"px");
  card.style.setProperty("--jackpot-rot",((i%2?1:-1)*(150+i*9))+"deg");
  card.style.animationDelay=(i*22)+"ms";overlay.append(card);
 });
 for(let i=0;i<100;i++){const p=document.createElement("i");p.className="jackpot-confetti";p.style.left=(Math.random()*100)+"%";p.style.top=(Math.random()*55)+"%";p.style.setProperty("--confetti-x",((Math.random()-.5)*420)+"px");p.style.setProperty("--confetti-y",(180+Math.random()*height*.75)+"px");p.style.animationDelay=(Math.random()*450)+"ms";overlay.append(p);}
 document.body.append(overlay);
 const messages=["BRAVO !","FÉLICITATIONS !","VICTOIRE !"];let step=0;
 const timer=window.setInterval(()=>{step++;if(step<messages.length){headline.textContent=messages[step];headline.classList.remove("jackpot-pop");void headline.offsetWidth;headline.classList.add("jackpot-pop");}else{window.clearInterval(timer);}},850);
 try{const AudioContext=window.AudioContext||window.webkitAudioContext;if(AudioContext){const ctx=new AudioContext();const start=ctx.currentTime;[0,1,2,3,4,5].forEach((n)=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type="triangle";osc.frequency.setValueAtTime(240+n*115,start+n*.12);osc.frequency.exponentialRampToValueAtTime(700+n*95,start+n*.12+.18);gain.gain.setValueAtTime(.0001,start+n*.12);gain.gain.exponentialRampToValueAtTime(.16,start+n*.12+.025);gain.gain.exponentialRampToValueAtTime(.0001,start+n*.12+.24);osc.connect(gain);gain.connect(ctx.destination);osc.start(start+n*.12);osc.stop(start+n*.12+.26);});[880,1175,1480].forEach((f,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type="sine";o.frequency.value=f;g.gain.setValueAtTime(.0001,start+1.05);g.gain.exponentialRampToValueAtTime(.12,start+1.1);g.gain.exponentialRampToValueAtTime(.0001,start+2.1);o.connect(g);g.connect(ctx.destination);o.start(start+1.05);o.stop(start+2.15);});window.setTimeout(()=>ctx.close().catch(()=>{}),3500);}}catch(_){}
 window.setTimeout(()=>overlay.remove(),3900);
}
ui.add.addEventListener("click",()=>{if(phase!=="fan")return;setPhase("next");launchJackpot();play("gather",.55);ui.nextModule.scrollIntoView({behavior:"smooth",block:"start"});});

ui.card.addEventListener("click",()=>{ui.card.classList.toggle("is-flipped");play("flip",.8);});
ui.card.addEventListener("pointerenter",()=>play("foil",.3));
ui.card.addEventListener("pointermove",e=>{
 if(ui.card.classList.contains("is-flipped")||e.pointerType==="touch")return;const r=ui.card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
 ui.card.classList.add("is-inspecting");ui.card.style.transform="rotateX("+((.5-y)*12)+"deg) rotateY("+((x-.5)*16)+"deg)";
 ui.card.style.setProperty("--pointer-x",(x*100)+"%");ui.card.style.setProperty("--pointer-y",(y*100)+"%");
});
ui.card.addEventListener("pointerleave",()=>{ui.card.classList.remove("is-inspecting");if(!ui.card.classList.contains("is-flipped"))ui.card.style.transform="";});
loadCards().catch(error=>{console.error("Chargement des cartes Inspirations impossible",error);phase="unavailable";ui.open.disabled=true;ui.open.textContent="CARTES INDISPONIBLES";});
