import { supabase } from "./supabase.js";

const $ = id => document.getElementById(id);
const intro = $("boosterIntro");
const pack = $("boosterPack");
const openButton = $("openBooster");
const reveal = $("revealStage");
const card = $("collectionCard");
const image = $("collectionCardImage");
const mediaMark = $("collectionCardMediaMark");
const title = $("collectionCardTitle");
const tagline = $("collectionCardTagline");
const counter = $("cardCounter");
const previous = $("previousCard");
const next = $("nextCard");
const newBooster = $("newBooster");

const VIDEO_URL = /(?:youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|dai\.ly)|\.(?:mp4|m4v|webm|ogv|ogg|mov|m3u8)(?:[?#]|$)/i;
const BOOSTER_SIZE = 6;

// Chaque source définit sa rareté par défaut. Les futures sources Projet et Équipe
// pourront être ajoutées ici sans modifier le moteur d’ouverture.
const CARD_SOURCES = { inspirations: { rarity: "common" } };
let inspirationCards = [];
let drawnCards = [];
let currentIndex = 0;
let audioContext = null;
let pointerDownX = null;
let pointerDownY = null;
let isOpening = false;

function sound(type = "open") {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audioContext ||= new Audio();
    if (audioContext.state === "suspended") audioContext.resume();
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    const notes = type === "flip" ? [540, 760] : [180, 420, 680];
    oscillator.type = type === "flip" ? "sine" : "triangle";
    oscillator.frequency.setValueAtTime(notes[0], now);
    if (notes.length > 1) oscillator.frequency.exponentialRampToValueAtTime(notes[1], now + .16);
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.exponentialRampToValueAtTime(type === "flip" ? .045 : .075, now + .025);
    gain.gain.exponentialRampToValueAtTime(.0001, now + (type === "flip" ? .2 : .55));
    oscillator.start(now);
    oscillator.stop(now + .58);
  } catch (error) {
    console.debug("Audio booster indisponible", error);
  }
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function safeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function setCard(index, animate = true) {
  if (!drawnCards.length) return;
  currentIndex = (index + drawnCards.length) % drawnCards.length;
  const item = drawnCards[currentIndex];
  card.classList.remove("is-inspecting");
  card.classList.add("is-flipped");
  sound("flip");
  window.setTimeout(() => {
    const isVideo = VIDEO_URL.test(item.photo_url || "");
    if (item.photo_url && !isVideo) { image.src = item.photo_url; image.hidden = false; }
    else { image.removeAttribute("src"); image.hidden = true; }
    mediaMark.textContent = isVideo ? "▶" : "";
    mediaMark.hidden = !isVideo;
    card.dataset.mediaType = isVideo ? "video" : "image";
    image.alt = safeText(item.titre);
    title.textContent = safeText(item.titre);
    tagline.textContent = safeText(item.accroche);
    card.classList.remove("is-flipped");
    counter.textContent = String(currentIndex + 1).padStart(2, "0") + " / " + String(drawnCards.length).padStart(2, "0");
    previous.disabled = drawnCards.length < 2;
    next.disabled = drawnCards.length < 2;
  }, animate ? 230 : 0);
}

function drawBooster() {
  const pool = shuffle(inspirationCards);
  if (!pool.length) return [];
  const selected = pool.slice(0, Math.min(BOOSTER_SIZE, pool.length));
  while (selected.length < BOOSTER_SIZE) selected.push(pool[selected.length % pool.length]);
  const sourceConfig = CARD_SOURCES.inspirations;
  return selected.map(item => ({ ...item, rarity: sourceConfig.rarity, source: "inspirations" }));
}

async function openBooster() {
  if (isOpening) return;
  if (!inspirationCards.length) {
    alert("Aucune carte Inspiration avec un visuel recto n’est disponible pour le moment.");
    return;
  }
  isOpening = true;
  sound("open");
  pack.classList.add("is-tearing");
  await new Promise(resolve => window.setTimeout(resolve, 720));
  drawnCards = drawBooster();
  currentIndex = 0;
  intro.hidden = true;
  reveal.hidden = false;
  reveal.classList.add("is-revealing");
  setCard(0, false);
  window.setTimeout(() => reveal.classList.remove("is-revealing"), 950);
  isOpening = false;
}

async function loadInspirations() {
  const { data, error } = await supabase
    .from("inspiration_contenus")
    .select("id,titre,accroche,photo_url,valide,position")
    .eq("valide", true)
    .order("position", { ascending: true });
  if (error) throw error;
  inspirationCards = (data || []).filter(item => safeText(item.titre));
  if (!inspirationCards.length) {
    openButton.disabled = true;
    openButton.textContent = "AUCUNE CARTE DISPONIBLE";
  }
}

openButton.addEventListener("click", openBooster);
pack.addEventListener("click", openBooster);
pack.addEventListener("pointerdown", event => {
  pointerDownX = event.clientX;
  pointerDownY = event.clientY;
  pack.setPointerCapture?.(event.pointerId);
});
pack.addEventListener("pointerup", event => {
  if (pointerDownX === null) return;
  const dx = Math.abs(event.clientX - pointerDownX);
  const dy = Math.abs(event.clientY - pointerDownY);
  pointerDownX = pointerDownY = null;
  if (dx > 28 || dy > 28) openBooster();
});
previous.addEventListener("click", () => setCard(currentIndex - 1));
next.addEventListener("click", () => setCard(currentIndex + 1));
newBooster.addEventListener("click", () => {
  reveal.hidden = true;
  intro.hidden = false;
  pack.classList.remove("is-tearing");
  drawnCards = [];
  currentIndex = 0;
});

card.addEventListener("click", () => {
  card.classList.toggle("is-flipped");
  sound("flip");
});
card.addEventListener("pointermove", event => {
  if (card.classList.contains("is-flipped")) return;
  const rect = card.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  const rotateY = (x - .5) * 22;
  const rotateX = (.5 - y) * 22;
  card.classList.add("is-inspecting");
  card.style.transform = "rotateX(" + rotateX + "deg) rotateY(" + rotateY + "deg)";
  card.style.setProperty("--pointer-x", (x * 100) + "%");
  card.style.setProperty("--pointer-y", (y * 100) + "%");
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
