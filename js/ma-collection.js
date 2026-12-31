import { supabase } from "./supabase.js";

const $ = id => document.getElementById(id);
const intro = $("boosterIntro");
const pack = $("boosterPack");
const hint = $("boosterHint");
const openButton = $("openBooster");
const reveal = $("revealStage");
const hand = $("cardHand");
const pile = $("boosterCardPile");
const collected = $("collectedCards");
const collectedIndexes = new Set();
const card = $("collectionCard");
const image = $("collectionCardImage");
const mediaMark = $("collectionCardMediaMark");
const title = $("collectionCardTitle");
const tagline = $("collectionCardTagline");
const counter = $("cardCounter");
const previous = $("previousCard");
const next = $("nextCard");
const newBooster = $("newBooster");
const showRecap = $("showRecap");
const detailPanel = $("cardDetailPanel");
const detailFront = $("cardDetailFront");
const addToCollection = $("addToCollection");
const nextModule = $("collectionNextModule");
const cardDisplay = $("cardDisplay");

const BOOSTER_SIZE = 6;
const CARD_SOURCES = { inspirations: { rarity: "common" } };
const AUDIO_BASE = "https://politi-cards.com/audio/boosters/";
const AUDIO = Object.fromEntries(["tear","foil","release","slide","flip","turn","rare","beam","crown","mist","gather"].map(name => [name, new Audio(AUDIO_BASE + name + ".mp3")]));
let inspirationCards = [];
let drawnCards = [];
let currentIndex = 0;
let isOpening = false;
let pointerStart = null;
let zoomed = false;
let recapVisible = false;

function sound(name, volume = 0.7) {
  const audio = AUDIO[name];
  if (!audio) return;
  try {
    const copy = audio.cloneNode();
    copy.volume = volume;
    copy.play().catch(() => {});
  } catch (_) {}
}
function wait(ms) { return new Promise(resolve => window.setTimeout(resolve, ms)); }
function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function safeText(value) { return String(value || "").replace(/\s+/g, " ").trim(); }
function isVideo(url) { return /(?:youtube\\.com|youtu\\.be|vimeo\\.com|dailymotion\\.com|dai\\.ly)|\\.(?:mp4|m4v|webm|ogv|ogg|mov|m3u8)(?:[?#]|$)/i.test(url || ""); }

function drawBooster() {
  const pool = shuffle(inspirationCards);
  if (!pool.length) return [];
  const selected = pool.slice(0, BOOSTER_SIZE);
  while (selected.length < BOOSTER_SIZE) selected.push(pool[selected.length % pool.length]);
  return selected.map(item => ({ ...item, rarity: CARD_SOURCES.inspirations.rarity, source: "inspirations" }));
}

function createHandCard(item, index) {
  const mini = document.createElement("button");
  mini.type = "button";
  mini.className = "hand-card is-dealt";
  mini.setAttribute("aria-label", "Examiner la carte " + (index + 1) + " : " + safeText(item.titre));
  const back = document.createElement("span");
  back.className = "hand-card-back";
  const mark = document.createElement("b");
  mark.textContent = "AG";
  const brand = document.createElement("i");
  brand.textContent = "AVANT-GARDE";
  back.append(mark, brand);
  const front = document.createElement("span");
  front.className = "hand-card-thumb";
  const thumb = document.createElement("img");
  if (item.photo_url && !isVideo(item.photo_url)) thumb.src = item.photo_url;
  thumb.alt = "";
  const thumbTitle = document.createElement("small");
  thumbTitle.textContent = safeText(item.titre);
  front.append(thumb, thumbTitle);
  mini.append(back, front);
  mini.addEventListener("click", () => openCardDetail(index));
  return mini;
}

function openCardDetail(index) {
  if (!drawnCards[index]) return;
  if (!detailPanel.hidden && currentIndex === index) {
    detailPanel.hidden = true;
    reveal.classList.remove("has-card-detail");
    reveal.appendChild(cardDisplay);
    syncHand();
    return;
  }
  currentIndex = index;
  setCard(index, false);
  card.classList.remove("is-flipped", "is-inspecting", "is-turning");
  card.style.transform = "";
  if (cardDisplay.parentElement !== detailFront) detailFront.appendChild(cardDisplay);
  detailPanel.hidden = false;
  addToCollection.hidden = true;
  nextModule.hidden = true;
  reveal.classList.add("has-card-detail");
  syncHand();
}

function renderPile() {
  pile.innerHTML = "";
  hand.innerHTML = "";
  pile.innerHTML = "";
  reveal.classList.remove("is-fan-ready");
  drawnCards.forEach((item, index) => {
    const layer = document.createElement("button");
    layer.type = "button";
    layer.className = "pile-card";
    layer.style.setProperty("--pile-index", index);
    layer.setAttribute("aria-label", "Carte face cachée " + (index + 1) + ". Clique pour la retourner.");
    const back = document.createElement("span");
    back.className = "pile-card-back";
    back.innerHTML = '<b>AG</b><i>AVANT-GARDE</i><small>PATRIE · SOUVERAINETÉ</small>';
    const front = document.createElement("span");
    front.className = "pile-card-front";
    const art = document.createElement("img");
    if (item.photo_url && !isVideo(item.photo_url)) art.src = item.photo_url;
    art.alt = "";
    const name = document.createElement("strong");
    name.textContent = safeText(item.titre);
    front.append(art, name);
    layer.append(back, front);
    layer.addEventListener("click", () => {
      if (layer.classList.contains("is-moving") || layer.classList.contains("is-moved")) return;
      if (!layer.classList.contains("is-flipped")) {
        layer.classList.add("is-flipped");
        layer.setAttribute("aria-label", "Carte " + (index + 1) + " retournée. Clique encore pour la placer dans l’éventail.");
        sound("flip", .85);
        return;
      }
      layer.classList.add("is-moving");
      sound("gather", .65);
      const mini = createHandCard(item, index);
      hand.appendChild(mini);
      setCard(index, false);
      window.setTimeout(() => {
        layer.classList.add("is-moved");
        layer.remove();
        if (pile.children.length === 0) {
          reveal.classList.add("is-fan-ready");
          addToCollection.hidden = false;
          syncHand();
        }
      }, 520);
    });
    pile.appendChild(layer);
  });
}

function syncHand() {
  [...hand.children].forEach((el, index) => {
    el.classList.toggle("is-active", index === currentIndex);
    el.setAttribute("aria-current", index === currentIndex ? "true" : "false");
  });
}

async function setCard(index, animate = true) {
  if (!drawnCards.length) return;
  currentIndex = (index + drawnCards.length) % drawnCards.length;
  const item = drawnCards[currentIndex];
  card.classList.remove("is-inspecting");
  card.style.transform = "";
  if (animate) {
    card.classList.add("is-turning");
    sound("turn", .55);
    await wait(210);
    card.classList.remove("is-turning");
    card.classList.add("is-flipped");
    sound("flip", .75);
    await wait(260);
  }
  const video = isVideo(item.photo_url);
  if (item.photo_url && !video) { image.src = item.photo_url; image.hidden = false; }
  else { image.removeAttribute("src"); image.hidden = true; }
  mediaMark.textContent = video ? "▶" : "";
  mediaMark.hidden = !video;
  card.dataset.mediaType = video ? "video" : "image";
  image.alt = safeText(item.titre);
  title.textContent = safeText(item.titre);
  tagline.textContent = safeText(item.accroche);
  card.classList.remove("is-flipped");
  counter.textContent = String(currentIndex + 1).padStart(2, "0") + " / 06";
  syncHand();
}

async function enterZoom() {
  if (zoomed || isOpening) return;
  zoomed = true;
  intro.classList.add("is-zoomed");
  hint.textContent = "FAIS GLISSER VERS LE HAUT POUR DÉCHIRER LE SACHET";
  openButton.hidden = false;
  sound("slide", .45);
}

async function openBooster() {
  if (isOpening) return;
  if (!inspirationCards.length) {
    alert("Aucune carte Inspiration publiée n’est disponible pour le moment.");
    return;
  }
  isOpening = true;
  pack.classList.add("is-tearing");
  sound("tear", .9);
  await wait(4000); // 2 s pour l’arrachement, puis 2 s pour le détachement complet
  sound("release", .85);
  drawnCards = drawBooster();
  currentIndex = 0;
  collectedIndexes.clear();
  collected.innerHTML = "";
  intro.classList.add("is-opened");
  hint.hidden = true;
  openButton.hidden = true;
  reveal.hidden = false;
  reveal.classList.add("is-revealing");
  detailPanel.hidden = true;
  addToCollection.hidden = true;
  nextModule.hidden = true;
  renderPile();
  await wait(500);
  window.setTimeout(() => reveal.classList.remove("is-revealing"), 1200);
  isOpening = false;
}

async function loadInspirations() {
  const { data, error } = await supabase.from("inspiration_contenus")
    .select("id,titre,accroche,photo_url,valide,position")
    .eq("valide", true).order("position", { ascending: true });
  if (error) throw error;
  inspirationCards = (data || []).filter(item => safeText(item.titre));
  if (!inspirationCards.length) {
    openButton.disabled = true;
    openButton.textContent = "AUCUNE CARTE DISPONIBLE";
  }
}

pack.addEventListener("click", openBooster);
openButton.addEventListener("click", openBooster);
pack.addEventListener("pointerdown", event => {
  pointerStart = { x: event.clientX, y: event.clientY };
});
pack.addEventListener("pointerup", event => {
  if (!pointerStart || isOpening) { pointerStart = null; return; }
  const dy = event.clientY - pointerStart.y;
  pointerStart = null;
  if (dy < -28) openBooster();
});
previous.addEventListener("click", () => setCard(currentIndex - 1));
next.addEventListener("click", () => setCard(currentIndex + 1));
detailPanel.querySelector(".card-detail-grid").addEventListener("click", () => {
  detailPanel.hidden = true;
  reveal.classList.remove("has-card-detail");
  reveal.appendChild(cardDisplay);
  syncHand();
});

addToCollection.addEventListener("click", () => {
  detailPanel.hidden = true;
  addToCollection.hidden = true;
  reveal.classList.remove("has-card-detail");
  nextModule.hidden = false;
  sound("gather", .55);
  nextModule.scrollIntoView({ behavior: "smooth", block: "start" });
});

newBooster.addEventListener("click", () => {
  detailPanel.hidden = true;
  addToCollection.hidden = true;
  reveal.classList.remove("has-card-detail");
  nextModule.hidden = true;
  reveal.appendChild(cardDisplay);
  reveal.hidden = true;
  intro.hidden = false;
  intro.classList.remove("is-zoomed", "is-opened");
  hint.hidden = false;
  pack.classList.remove("is-tearing");
  openButton.hidden = false;
  hint.textContent = "TON BOOSTER EST PRÊT";
  hand.innerHTML = "";
  drawnCards = [];
  currentIndex = 0;
  zoomed = false;
  recapVisible = false;
  reveal.classList.remove("is-recap");
  card.classList.remove("is-flipped", "is-inspecting", "is-turning");
  card.style.transform = "";
  showRecap.textContent = "VOIR LES 6 CARTES ▦";
});
showRecap.addEventListener("click", () => {
  recapVisible = !recapVisible;
  reveal.classList.toggle("is-recap", recapVisible);
  showRecap.textContent = recapVisible ? "REVENIR À LA CARTE ↗" : "VOIR LES 6 CARTES ▦";
  sound("gather", .5);
});

card.addEventListener("click", () => {
  card.classList.toggle("is-flipped");
  sound("flip", .8);
});
card.addEventListener("pointerenter", () => sound("foil", .3));
card.addEventListener("pointermove", event => {
  if (card.classList.contains("is-flipped") || event.pointerType === "touch") return;
  const rect = card.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  card.classList.add("is-inspecting");
  card.style.transform = "rotateX(" + ((.5-y)*19) + "deg) rotateY(" + ((x-.5)*23) + "deg) translateZ(8px)";
  card.style.setProperty("--pointer-x", (x*100) + "%");
  card.style.setProperty("--pointer-y", (y*100) + "%");
});
card.addEventListener("pointerleave", () => {
  card.classList.remove("is-inspecting");
  if (!card.classList.contains("is-flipped")) card.style.transform = "";
});

loadInspirations().catch(error => {
  console.error("Chargement des cartes Inspirations impossible", error);
  openButton.disabled = true;
  openButton.textContent = "CARTES INDISPONIBLES";
});
