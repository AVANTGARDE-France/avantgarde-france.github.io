import { supabase } from "./supabase.js";

const createButton = document.getElementById("inspirationCreateButton");
const notice = document.getElementById("inspirationCreateNotice");
const modal = document.getElementById("inspirationCreateModal");
const form = document.getElementById("inspirationCreateForm");
const parentSelect = document.getElementById("inspirationCreateParent");
const titleInput = document.getElementById("inspirationCreateTitle");
const photoInput = document.getElementById("inspirationCreatePhoto");
const quoteInput = document.getElementById("inspirationCreateQuote");
const editor = document.getElementById("inspirationCreateEditor");
const sourceEditor = document.getElementById("inspirationCreateSource");
const sourceButton = document.getElementById("inspirationCreateSourceButton");
const positionInput = document.getElementById("inspirationCreateQuotePosition");
const message = document.getElementById("inspirationCreateMessage");
const saveButton = document.getElementById("inspirationCreateSave");
const cancelButton = document.getElementById("inspirationCreateCancel");

let sourceMode = false;
let busy = false;
let editingId = null;

function setMessage(text, type) {
    if (!message) return;
    message.textContent = text || "";
    message.className = "inspiration-create-message" + (type ? " " + type : "");
}

function setNotice(visible) {
    if (!notice) return;
    notice.hidden = !visible;
    if (visible) {
        notice.setAttribute("role", "alert");
        notice.setAttribute("aria-live", "polite");
        requestAnimationFrame(() => notice.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    }
}

function openModal() {
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add("inspiration-create-open");
    setMessage("", "");
    if (saveButton) saveButton.textContent = editingId ? "ENREGISTRER ET SOUMETTRE À NOUVEAU" : "ENREGISTRER EN BROUILLON";
    const heading = document.getElementById("inspirationCreateHeading");
    if (heading) heading.textContent = editingId ? "Modifier ma carte" : "Crée ta propre carte";
    titleInput?.focus();
}

function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("inspiration-create-open");
}

async function currentAuthenticatedUser() {
    // Une session absente signifie simplement que le visiteur n'est pas connecté.
    // Lire d'abord la session locale évite de traiter l'absence de connexion
    // comme une erreur réseau lors de l'appel distant getUser().
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    const session = sessionData?.session;
    if (!session?.user) return null;

    // Une session existe : on vérifie alors réellement l'identité auprès de Supabase.
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    return data?.user || null;
}

async function loadParents() {
    const [menusResult, subsResult] = await Promise.all([
        supabase.from("inspiration_menus")
            .select("id,titre,position")
            .eq("valide", true)
            .order("position", { ascending: true }),
        supabase.from("inspiration_sous_menus")
            .select("id,menu_id,titre,position")
            .eq("valide", true)
            .order("position", { ascending: true })
    ]);

    if (menusResult.error) throw menusResult.error;
    if (subsResult.error) throw subsResult.error;

    const menus = menusResult.data || [];
    const submenus = subsResult.data || [];
    parentSelect.innerHTML = "";

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choisir une rubrique";
    parentSelect.appendChild(placeholder);

    menus.forEach(menu => {
        const children = submenus.filter(sub => String(sub.menu_id) === String(menu.id));
        if (!children.length) return;

        const group = document.createElement("optgroup");
        group.label = menu.titre || "Rubrique";

        children.forEach(sub => {
            const option = document.createElement("option");
            option.value = sub.id;
            option.textContent = sub.titre || "Sous-rubrique";
            group.appendChild(option);
        });

        parentSelect.appendChild(group);
    });

    if (parentSelect.options.length <= 1) {
        throw new Error("Aucune rubrique actuellement ouverte aux propositions.");
    }
}

function escapeAttribute(value) {
    return String(value || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function sanitizeSubmittedHtml(html) {
    const parsed = new DOMParser().parseFromString("<div>" + String(html || "") + "</div>", "text/html");
    const root = parsed.body.firstElementChild;
    const forbidden = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "SVG", "MATH", "META", "LINK"]);
    const allowed = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "H2", "H3", "UL", "OL", "LI", "A", "IMG", "BLOCKQUOTE", "VIDEO", "SOURCE", "HR"]);
    const attributes = new Set(["href", "src", "alt", "title", "width", "height", "controls", "poster", "target", "rel"]);

    Array.from(root.querySelectorAll("*")).forEach(element => {
        if (forbidden.has(element.tagName)) {
            element.remove();
            return;
        }

        if (!allowed.has(element.tagName)) {
            element.replaceWith(...Array.from(element.childNodes));
            return;
        }

        Array.from(element.attributes).forEach(attribute => {
            const name = attribute.name.toLowerCase();
            if (!attributes.has(name) || name.startsWith("on")) {
                element.removeAttribute(attribute.name);
                return;
            }

            if (name === "href" || name === "src" || name === "poster") {
                try {
                    const url = new URL(attribute.value, window.location.origin);
                    const allowedProtocol = url.protocol === "https:" || url.protocol === "http:";
                    if (!allowedProtocol) element.removeAttribute(attribute.name);
                } catch {
                    element.removeAttribute(attribute.name);
                }
            }
        });

        if (element.tagName === "A") {
            element.setAttribute("target", "_blank");
            element.setAttribute("rel", "noopener noreferrer");
        }
        if (element.tagName === "VIDEO") element.setAttribute("controls", "");
    });

    return root.innerHTML;
}

function setSourceMode(enabled) {
    sourceMode = Boolean(enabled);
    if (sourceMode) {
        sourceEditor.value = editor.innerHTML;
        editor.hidden = true;
        sourceEditor.hidden = false;
        sourceButton.textContent = "ÉDITEUR VISUEL";
    } else {
        editor.innerHTML = sourceEditor.value;
        editor.hidden = false;
        sourceEditor.hidden = true;
        sourceButton.textContent = "CODE HTML";
    }
}

function initEditor() {
    document.querySelectorAll("#inspirationCreateToolbar [data-command]").forEach(button => {
        button.addEventListener("click", () => {
            editor.focus();
            document.execCommand(button.dataset.command, false, null);
        });
    });

    document.querySelectorAll("#inspirationCreateToolbar [data-format]").forEach(button => {
        button.addEventListener("click", () => {
            editor.focus();
            document.execCommand("formatBlock", false, button.dataset.format);
        });
    });

    document.getElementById("inspirationCreateLinkButton")?.addEventListener("click", () => {
        const url = window.prompt("Adresse du lien :");
        if (!url) return;
        editor.focus();
        document.execCommand("createLink", false, url);
    });

    document.getElementById("inspirationCreateImageButton")?.addEventListener("click", () => {
        const url = window.prompt("URL de l'image :");
        if (!url) return;
        editor.focus();
        document.execCommand("insertImage", false, url);
    });

    document.getElementById("inspirationCreateVideoButton")?.addEventListener("click", () => {
        const url = window.prompt("URL directe de la vidéo :");
        if (!url) return;
        editor.focus();
        document.execCommand("insertHTML", false, '<p><video controls src="' + escapeAttribute(url) + '"></video></p>');
    });

    sourceButton?.addEventListener("click", () => setSourceMode(!sourceMode));
}

async function handleCreateClick() {
    setNotice(false);
    editingId = null;
    form?.reset();
    if (editor) editor.innerHTML = "";
    if (sourceEditor) sourceEditor.value = "";
    setSourceMode(false);

    let user = null;
    try {
        user = await currentAuthenticatedUser();
    } catch (error) {
        console.error("Vérification de la connexion impossible :", error);
        window.alert("Impossible de vérifier votre connexion. Réessayez dans quelques instants.");
        return;
    }

    if (!user) {
        setNotice(true);
        return;
    }

    try {
        await loadParents();
        openModal();
    } catch (error) {
        console.error("Ouverture du formulaire d'inspiration impossible :", error);
        window.alert(error?.message || "Impossible de charger le formulaire. Réessayez.");
    }
}

async function submitProposal(event) {
    event.preventDefault();
    if (busy) return;

    const title = String(titleInput?.value || "").trim();
    const submenuId = String(parentSelect?.value || "").trim();

    if (!title) {
        setMessage("Le titre de la carte est obligatoire.", "error");
        titleInput?.focus();
        return;
    }
    if (!submenuId) {
        setMessage("Choisissez la rubrique dans laquelle classer votre carte.", "error");
        parentSelect?.focus();
        return;
    }

    if (sourceMode) editor.innerHTML = sourceEditor.value;
    const html = sanitizeSubmittedHtml(editor?.innerHTML || "");
    const photo = String(photoInput?.value || "").trim();
    const quote = String(quoteInput?.value || "").trim();
    const quotePosition = ["top", "center", "bottom"].includes(positionInput?.value)
        ? positionInput.value
        : "center";

    busy = true;
    if (saveButton) {
        saveButton.disabled = true;
        saveButton.textContent = "ENVOI EN COURS…";
    }
    setMessage("Enregistrement de votre proposition…", "");

    try {
        const user = await currentAuthenticatedUser();
        if (!user) {
            setNotice(true);
            throw new Error("Votre session a expiré. Connectez-vous à nouveau.");
        }

        const payload = {
            sous_menu_id: submenuId,
            titre: title,
            html: html,
            valide: false,
            photo_url: photo || null,
            accroche: quote || null,
            accroche_position: quotePosition
        };

        let result;
        if (editingId) {
            const currentCard = await supabase
                .from("inspiration_contenus")
                .select("sous_menu_id,position")
                .eq("id", editingId)
                .eq("created_by", user.id)
                .maybeSingle();
            if (currentCard.error) throw currentCard.error;
            if (!currentCard.data) throw new Error("Cette carte n'existe plus ou ne vous appartient pas.");

            if (String(currentCard.data.sous_menu_id) !== submenuId) {
                const destination = await supabase
                    .from("inspiration_contenus")
                    .select("position")
                    .eq("sous_menu_id", submenuId)
                    .order("position", { ascending: false })
                    .limit(1)
                    .maybeSingle();
                if (destination.error) throw destination.error;
                payload.position = (Number(destination.data?.position) || 0) + 1;
            }

            result = await supabase
                .from("inspiration_contenus")
                .update(payload)
                .eq("id", editingId)
                .eq("created_by", user.id);
            if (!result.error && (!result.data || result.data.length === 0)) {
                // Supabase may return no representation for a successful update;
                // verify ownership and the new draft state explicitly.
                const verify = await supabase
                    .from("inspiration_contenus")
                    .select("id,valide")
                    .eq("id", editingId)
                    .eq("created_by", user.id)
                    .maybeSingle();
                if (verify.error || !verify.data || verify.data.valide !== false) {
                    throw verify.error || new Error("La modification n'a pas été confirmée.");
                }
            }
        } else {
            const positionResult = await supabase
                .from("inspiration_contenus")
                .select("position")
                .eq("sous_menu_id", submenuId)
                .order("position", { ascending: false })
                .limit(1)
                .maybeSingle();

            if (positionResult.error) throw positionResult.error;
            payload.position = (Number(positionResult.data?.position) || 0) + 1;
            payload.created_by = user.id;
            result = await supabase.from("inspiration_contenus").insert(payload);
        }

        if (result.error) throw result.error;

        form.reset();
        editor.innerHTML = "";
        sourceEditor.value = "";
        setSourceMode(false);
        closeModal();
        setNotice(false);
        const wasEditing = Boolean(editingId);
        editingId = null;
        const success = document.getElementById("inspirationCreateSuccess");
        if (success) {
            success.textContent = wasEditing
                ? "Votre carte a été modifiée et repasse en brouillon. Elle sera examinée avant une nouvelle publication."
                : "Votre proposition a bien été enregistrée en brouillon. Elle sera examinée avant publication.";
            success.hidden = false;
            window.setTimeout(() => { success.hidden = true; }, 7000);
        }
        window.dispatchEvent(new CustomEvent("avantgarde:inspiration-updated", { detail: { edited: wasEditing } }));
    } catch (error) {
        console.error("Envoi de la proposition d'inspiration impossible :", error);
        setMessage(error?.message || "Impossible d'enregistrer votre proposition. Réessayez.", "error");
    } finally {
        busy = false;
        if (saveButton) {
            saveButton.disabled = false;
            saveButton.textContent = "ENREGISTRER EN BROUILLON";
        }
    }
}


async function ouvrirModificationCarte(item) {
    if (!item || busy) return;
    try {
        const user = await currentAuthenticatedUser();
        if (!user || String(item.created_by) !== String(user.id)) {
            throw new Error("Vous ne pouvez modifier que vos propres cartes.");
        }
        await loadParents();
        editingId = item.id;
        form?.reset();
        titleInput.value = item.titre || "";
        parentSelect.value = item.sous_menu_id || "";
        photoInput.value = item.photo_url || "";
        quoteInput.value = item.accroche || "";
        positionInput.value = ["top", "center", "bottom"].includes(item.accroche_position) ? item.accroche_position : "center";
        sourceEditor.value = item.html || "";
        editor.innerHTML = item.html || "";
        setSourceMode(false);
        openModal();
    } catch (error) {
        console.error("Ouverture de la modification impossible :", error);
        window.alert(error?.message || "Impossible d'ouvrir cette carte.");
    }
}

window.addEventListener("avantgarde:edit-inspiration", event => {
    ouvrirModificationCarte(event.detail?.item);
});

createButton?.addEventListener("click", handleCreateClick);
form?.addEventListener("submit", submitProposal);
cancelButton?.addEventListener("click", closeModal);
document.getElementById("inspirationCreateCancelTop")?.addEventListener("click", closeModal);
modal?.addEventListener("click", event => {
    if (event.target === modal) closeModal();
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && modal && !modal.hidden) closeModal();
});

supabase.auth.getUser().then(({ data }) => {
    if (createButton) createButton.dataset.connected = data?.user ? "true" : "false";
}).catch(() => {});

supabase.auth.onAuthStateChange((_event, session) => {
    if (createButton) createButton.dataset.connected = session?.user ? "true" : "false";
});

initEditor();
