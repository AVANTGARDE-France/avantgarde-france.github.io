import { supabase } from "./supabase.js";

const modal = document.getElementById("inspirationAiGifModal");
const openButton = document.getElementById("inspirationCreateAiGifButton");
const closeButton = document.getElementById("inspirationAiGifClose");
const themeInput = document.getElementById("inspirationAiGifTheme");
const chatButton = document.getElementById("inspirationAiGifChatGPT");
const sourceInput = document.getElementById("inspirationAiGifSource");
const comfyButton = document.getElementById("inspirationAiGifComfy");
const copyPromptButton = document.getElementById("inspirationAiGifCopyPrompt");
const wanPrompt = document.getElementById("inspirationAiGifWanPrompt");
const resultInput = document.getElementById("inspirationAiGifResult");
const previewWrap = document.getElementById("inspirationAiGifPreviewWrap");
const preview = document.getElementById("inspirationAiGifPreview");
const status = document.getElementById("inspirationAiGifStatus");
const retryButton = document.getElementById("inspirationAiGifRetry");
const validateButton = document.getElementById("inspirationAiGifValidate");
const photoInput = document.getElementById("inspirationCreatePhoto");

let sourceUrl = null;
let resultUrl = null;
let selectedGif = null;
let uploading = false;

const visualStyle = [
  "Créer une image originale pour Avant-gardE, mouvement d’idées français.",
  "Style sombre, cinématographique et dystopique, architecture monumentale, fumées et ombres, atmosphère dramatique.",
  "Palette noir profond, acier, rouge profond et or, lumière contrastée, composition forte et lisible.",
  "Format vertical 4:5, haute définition, composition stable, sans logo ni texte ajouté sauf si le texte demandé ci-dessous doit apparaître.",
  "Ne pas inventer de signature ni de slogan supplémentaire. Respecter fidèlement le thème et le texte fournis."
].join("\n");

const wanInstructions = [
  "IMAGE-TO-VIDEO avec l’image source comme référence unique et absolue.",
  "Ne pas recréer la scène. Préserver les sujets, objets, proportions, détails, couleurs, composition et disposition de l’image source.",
  "Aucun recadrage. Conserver exactement le cadrage et le rapport d’aspect ; conserver la résolution d’origine autant que le modèle le permet.",
  "Caméra totalement fixe : aucun zoom, travelling, panoramique, rotation, recadrage, tremblement ni changement de perspective.",
  "Animer uniquement, de façon subtile et réaliste, les éléments d’ambiance déjà présents dans l’image : ciel, nuages, fumées, drapeaux, reflets et lueurs lumineuses.",
  "Tout élément absent de l’image doit rester absent. Aucun nouvel objet, personnage, texte ou détail ne doit apparaître.",
  "Mouvement lent, fluide, discret et cohérent. Durée de la séquence : 5 secondes.",
  "La séquence finale sera ensuite concaténée avec sa lecture inversée pour former une boucle aller-retour continue de 10 secondes."
].join("\n");

function setStatus(message, isError = false) {
  if (!status) return;
  status.textContent = message || "";
  status.style.color = isError ? "#ff8c82" : "#f0d58a";
}

function setPreview(file) {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = URL.createObjectURL(file);
  preview.src = resultUrl;
  previewWrap.hidden = false;
  selectedGif = file;
  retryButton.disabled = false;
  validateButton.disabled = false;
  setStatus("Aperçu prêt. Vérifie la boucle avant de valider.");
}

function resetResult() {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = null;
  selectedGif = null;
  resultInput.value = "";
  preview.removeAttribute("src");
  previewWrap.hidden = true;
  retryButton.disabled = true;
  validateButton.disabled = true;
  setStatus("Sélectionne le GIF exporté depuis ComfyUI.");
}

function openModal() {
  if (!modal) return;
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  wanPrompt.value = wanInstructions;
  setStatus("Commence par décrire ton idée.");
}

function closeModal() {
  if (!modal) return;
  modal.hidden = true;
  document.body.style.overflow = "";
}

openButton?.addEventListener("click", openModal);
closeButton?.addEventListener("click", closeModal);
modal?.addEventListener("click", event => {
  if (event.target === modal) closeModal();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && modal && !modal.hidden) closeModal();
});

chatButton?.addEventListener("click", () => {
  const theme = String(themeInput?.value || "").trim();
  if (!theme) {
    setStatus("Décris d’abord le thème ou le message à illustrer.", true);
    themeInput?.focus();
    return;
  }
  const prompt = visualStyle + "\n\nTHÈME / MESSAGE À ILLUSTRER :\n" + theme;
  window.open("https://chatgpt.com/?q=" + encodeURIComponent(prompt), "_blank", "noopener,noreferrer");
  setStatus("ChatGPT est ouvert. Génère ton image, enregistre-la, puis sélectionne-la à l’étape 2.");
});

sourceInput?.addEventListener("change", () => {
  const file = sourceInput.files?.[0];
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    sourceInput.value = "";
    setStatus("Choisis une image PNG, JPG ou WebP.", true);
    return;
  }
  if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  sourceUrl = URL.createObjectURL(file);
  setStatus("Image source sélectionnée : " + file.name + ". Charge-la dans ton workflow Wan 2.2 dans ComfyUI.");
});

comfyButton?.addEventListener("click", () => {
  window.open("http://127.0.0.1:8188", "_blank", "noopener,noreferrer");
  setStatus("ComfyUI est ouvert si le serveur local fonctionne. Charge l’image source et lance ton workflow Wan 2.2.");
});

copyPromptButton?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(wanPrompt.value);
    setStatus("Prompt Wan 2.2 copié.");
  } catch {
    wanPrompt.focus();
    wanPrompt.select();
    setStatus("Sélectionne le prompt puis copie-le avec Ctrl+C.");
  }
});

resultInput?.addEventListener("change", () => {
  const file = resultInput.files?.[0];
  if (!file) return;
  if (file.type !== "image/gif" && !/\.gif$/i.test(file.name)) {
    resetResult();
    setStatus("Le fichier sélectionné n’est pas un GIF.", true);
    return;
  }
  if (file.size > 150 * 1024 * 1024) {
    resetResult();
    setStatus("Le GIF dépasse la limite de 150 Mo pour cet envoi.", true);
    return;
  }
  setPreview(file);
});

retryButton?.addEventListener("click", () => {
  resetResult();
  setStatus("Nouvel essai : exporte une nouvelle version depuis ComfyUI puis sélectionne-la.");
  resultInput?.click();
});

validateButton?.addEventListener("click", async () => {
  if (!selectedGif || uploading) return;
  uploading = true;
  validateButton.disabled = true;
  retryButton.disabled = true;
  setStatus("Hébergement du GIF sur Catbox…");
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData?.session?.access_token) throw new Error("Connecte-toi pour héberger le GIF.");
    const body = new FormData();
    body.append("file", selectedGif, selectedGif.name || "avantgarde.gif");
    const { data, error } = await supabase.functions.invoke("host-inspiration-gif", { body });
    if (error) throw error;
    const url = String(data?.url || "");
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "files.catbox.moe" || !/\.gif$/i.test(parsed.pathname)) {
      throw new Error("Le service d’hébergement a renvoyé une adresse inattendue.");
    }
    if (photoInput) {
      photoInput.value = url;
      photoInput.dispatchEvent(new Event("input", { bubbles: true }));
      photoInput.dispatchEvent(new Event("change", { bubbles: true }));
    }
    setStatus("GIF hébergé. Son URL a été ajoutée au formulaire de ta carte.");
    closeModal();
  } catch (error) {
    console.error("Hébergement du GIF impossible :", error);
    setStatus(error?.message || "Échec de l’hébergement. Réessaie.", true);
    validateButton.disabled = false;
    retryButton.disabled = false;
  } finally {
    uploading = false;
  }
});

wanPrompt.value = wanInstructions;
