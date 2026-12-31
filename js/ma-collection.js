import { supabase } from "./supabase.js";

/* Ma Collection : machine à états unique, sans anciens gestionnaires parallèles. */
const $ = id => document.getElementById(id);
const ui = {
 intro:$("boosterIntro"),pack:$("boosterPack"),hint:$("boosterHint"),open:$("openBooster"),
 reveal:$("revealStage"),pile:$("boosterCardPile"),hand:$("cardHand"),detail:$("cardDetailPanel"),
 detailFront:$("cardDetailFront"),add:$("addToCollection"),nextModule:$("collectionNextModule"),
 cardDisplay:$("cardDisplay"),card:$("collectionCard"),image:$("collectionCardImage"),
 mediaMark:$("collectionCardMediaMark"),title:$("collectionCardTitle"),tagline:$("collectionCardTagline"),
 counter:$("cardCounter"),previous:$("previousCard"),next:$("nextCard"),recap:$("showRecap"),
 newBooster:$("newBooster"),collected:$("collectedCards")
};
for(const [key,value] of Object.entries(ui)) if(!value) throw new Error("Ma Collection : élément manquant "+key);
const COUNT=6,AUDIO_BASE="https://politi-cards.com/audio/boosters/";
const sounds=Object.fromEntries(["tear","release","slide","flip","turn","foil","gather"].map(n=>[n,new Audio(AUDIO_BASE+n+".mp3")]));
let sourceCards=[],cards=[],phase="loading",selected=-1,recapVisible=false,touchStartY=null,generation=0;
const wait=ms=>new Promise(resolve=>window.setTimeout(resolve,ms));
const text=value=>String(value??"").replace(/\s+/g," ").trim();
const isVideo=url=>/(?:youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|dai\.ly)|\.(?:mp4|m4v|webm|ogv|ogg|mov|m3u8)(?:[?#]|$)/i.test(String(url||""));
function play(name,volume=.7){const original=sounds[name];if(!original)return;try{const a=original.cloneNode();a.volume=volume;a.play().catch(()=>{});}catch(_){}}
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
 ui.counter.textContent=String(selected+1).padStart(2,"0")+" / 06";
 [...ui.hand.children].forEach(node=>{const active=Number(node.dataset.cardIndex)===selected;node.classList.toggle("is-active",active);node.setAttribute("aria-current",active?"true":"false");});
}
function setFanPosition(button,index){const mobile=window.matchMedia("(max-width: 600px)").matches;const step=Math.min(window.innerWidth*(mobile?.16:.132),mobile?83:145);button.style.setProperty("--fan-x",((index-2.5)*step)+"px");button.style.setProperty("--fan-rot",((index-2.5)*(mobile?6:7))+"deg");}
function makeFanCard(item,index){
 const b=document.createElement("button");b.type="button";b.className="hand-card";b.dataset.cardIndex=String(index);setFanPosition(b,index);
 b.setAttribute("aria-label","Afficher le recto et le verso de la carte "+(index+1)+" : "+text(item.titre));
 const back=document.createElement("span");back.className="hand-card-back";back.innerHTML="<b>AG</b><i>AVANT-GARDE</i><small>PATRIE · SOUVERAINETÉ</small>";
 const front=document.createElement("span");front.className="hand-card-front";const img=document.createElement("img");if(item.photo_url&&!isVideo(item.photo_url))img.src=item.photo_url;img.alt="";
 const caption=document.createElement("strong");caption.textContent=text(item.titre);front.append(img,caption);b.append(back,front);
 b.addEventListener("click",()=>openPreview(index));return b;
}
function openPreview(index){
 if(!["fan","preview"].includes(phase)||!cards[index])return;
 if(phase==="preview"&&selected===index){closePreview();return;}
 updateCard(index);ui.card.classList.remove("is-flipped","is-inspecting","is-turning");ui.card.style.transform="";
 if(ui.cardDisplay.parentElement!==ui.detailFront)ui.detailFront.append(ui.cardDisplay);
 setPhase("preview");play("foil",.35);
}
function closePreview(){
 if(phase!=="preview")return;ui.reveal.append(ui.cardDisplay);ui.card.classList.remove("is-flipped","is-inspecting","is-turning");ui.card.style.transform="";setPhase("fan");
}
function makePileCard(item,index,token){
 const b=document.createElement("button");b.type="button";b.className="pile-card";
 b.setAttribute("aria-label","Carte face cachée "+(index+1)+". Premier clic : retourner. Second clic : placer dans l’éventail.");
 const back=document.createElement("span");back.className="pile-card-back";back.innerHTML="<b>AG</b><i>AVANT-GARDE</i><small>PATRIE · SOUVERAINETÉ</small>";
 const front=document.createElement("span");front.className="pile-card-front";const img=document.createElement("img");if(item.photo_url&&!isVideo(item.photo_url))img.src=item.photo_url;img.alt="";
 const label=document.createElement("strong");label.textContent=text(item.titre);front.append(img,label);b.append(back,front);
 b.addEventListener("click",async()=>{
  if(token!==generation||phase!=="pile"||b.classList.contains("is-moving"))return;
  if(!b.classList.contains("is-flipped")){b.classList.add("is-flipped");b.setAttribute("aria-label","Carte retournée. Clique encore pour la placer dans l’éventail.");play("flip",.85);return;}
  b.classList.add("is-moving");play("gather",.55);const fan=makeFanCard(item,index);ui.hand.append(fan);await wait(480);
  if(token!==generation)return;b.remove();fan.classList.add("is-dealt");
  if(!ui.pile.children.length){ui.intro.hidden=true;setPhase("fan");play("release",.65);}
 });return b;
}
function renderPile(token){ui.pile.replaceChildren();ui.hand.replaceChildren();cards.forEach((item,index)=>ui.pile.append(makePileCard(item,index,token)));}
window.addEventListener("resize",()=>{[...ui.hand.children].forEach(node=>setFanPosition(node,Number(node.dataset.cardIndex)));});
async function openBooster(){
 if(phase!=="ready"||!sourceCards.length)return;const token=++generation;setPhase("tearing");ui.open.hidden=true;ui.hint.textContent="OUVERTURE DU BOOSTER…";play("tear",.9);
 await wait(2000);if(token!==generation)return;play("release",.75);cards=drawCards();selected=-1;ui.collected.replaceChildren();
 ui.hint.hidden=true;ui.reveal.hidden=false;ui.reveal.classList.remove("is-recap");ui.recap.textContent="VOIR LES 6 CARTES ▦";setPhase("pile");
 await wait(500);if(token===generation)renderPile(token);
}
async function loadCards(){
 const {data,error}=await supabase.from("inspiration_contenus").select("id,titre,accroche,photo_url,valide,position").eq("valide",true).order("position",{ascending:true});
 if(error)throw error;sourceCards=(data||[]).filter(item=>text(item.titre));
 if(!sourceCards.length){phase="unavailable";ui.open.disabled=true;ui.open.textContent="AUCUNE CARTE DISPONIBLE";}else{phase="ready";ui.open.disabled=false;}
}
function resetBooster(){
 generation++;cards=[];selected=-1;recapVisible=false;ui.reveal.hidden=true;ui.intro.hidden=false;
 ui.intro.classList.remove("is-tearing","is-opened");ui.pack.classList.remove("is-tearing","is-opened");
 ui.hint.hidden=false;ui.hint.textContent="TON BOOSTER EST PRÊT";ui.open.hidden=false;ui.pile.replaceChildren();ui.hand.replaceChildren();
 ui.detail.hidden=true;ui.add.hidden=true;ui.nextModule.hidden=true;ui.reveal.append(ui.cardDisplay);
 ui.card.classList.remove("is-flipped","is-inspecting","is-turning");ui.card.style.transform="";ui.reveal.classList.remove("is-fan-ready","is-recap");phase="ready";
}
ui.pack.addEventListener("click",openBooster);ui.open.addEventListener("click",openBooster);
ui.pack.addEventListener("pointerdown",e=>{touchStartY=e.clientY;});
ui.pack.addEventListener("pointerup",e=>{if(touchStartY===null)return;const dy=e.clientY-touchStartY;touchStartY=null;if(dy<-28)openBooster();});
ui.detail.addEventListener("click",e=>{if(e.target.closest(".card-detail-grid"))closePreview();});
ui.add.addEventListener("click",()=>{if(phase!=="fan")return;setPhase("next");play("gather",.55);ui.nextModule.scrollIntoView({behavior:"smooth",block:"start"});});
ui.previous.addEventListener("click",()=>{if(phase==="preview")updateCard(selected-1);});
ui.next.addEventListener("click",()=>{if(phase==="preview")updateCard(selected+1);});
ui.recap.addEventListener("click",()=>{if(phase!=="preview")return;recapVisible=!recapVisible;ui.reveal.classList.toggle("is-recap",recapVisible);ui.recap.textContent=recapVisible?"REVENIR À LA CARTE ↗":"VOIR LES 6 CARTES ▦";play("gather",.45);});
ui.newBooster.addEventListener("click",resetBooster);
ui.card.addEventListener("click",()=>{ui.card.classList.toggle("is-flipped");play("flip",.8);});
ui.card.addEventListener("pointerenter",()=>play("foil",.3));
ui.card.addEventListener("pointermove",e=>{
 if(ui.card.classList.contains("is-flipped")||e.pointerType==="touch")return;const r=ui.card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
 ui.card.classList.add("is-inspecting");ui.card.style.transform="rotateX("+((.5-y)*12)+"deg) rotateY("+((x-.5)*16)+"deg)";
 ui.card.style.setProperty("--pointer-x",(x*100)+"%");ui.card.style.setProperty("--pointer-y",(y*100)+"%");
});
ui.card.addEventListener("pointerleave",()=>{ui.card.classList.remove("is-inspecting");if(!ui.card.classList.contains("is-flipped"))ui.card.style.transform="";});
loadCards().catch(error=>{console.error("Chargement des cartes Inspirations impossible",error);phase="unavailable";ui.open.disabled=true;ui.open.textContent="CARTES INDISPONIBLES";});
