/* Aide au score VIP — composant partagé entre le profil et les fiches publiques. */
(() => {
  const contenu = `
    <h2 id="vipScoreHelpTitle">Comment est calculé le score ?</h2>
    <div class="vip-score-formula">
      <div><strong>Audience maximale ÷ 100</strong><span>Votre audience de référence, divisée par 100.</span></div>
      <b>+</b>
      <div><strong>Parrainages</strong><span>Le nombre de membres que vous avez parrainés.</span></div>
      <b>×</b>
      <div><strong>Dons cumulés</strong><span>Le facteur associé aux dons. Il vaut actuellement 1, le suivi des dons n’étant pas encore activé.</span></div>
      <b>×</b>
      <div><strong>Évaluations positives du projet</strong><span>Le nombre de propositions auxquelles vous avez attribué un pouce vert.</span></div>
      <b>+</b>
      <div><strong>Likes de vos cartes d’inspiration ÷ 100</strong><span>Le cumul des pouces positifs reçus sur toutes les cartes que vous avez créées, divisé par 100.</span></div>
    </div>
    <p class="vip-score-note">La mise à jour de l’audience de vos réseaux peut prendre plusieurs jours.</p>`;
  const style = document.createElement("style");
  style.textContent = `
    .vip-score-help-modal{display:none;position:fixed;inset:0;z-index:10030;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:rgba(0,0,0,.78)}
    .vip-score-help-modal.is-open{display:flex}
    .vip-score-help-modal .modal-box{position:relative;width:100%;max-width:560px;max-height:min(82vh,760px);overflow-y:auto;padding:28px;background:#07152d;border:1px solid rgba(214,173,85,.55);border-radius:12px;box-shadow:0 18px 54px #000b}
    .vip-score-help-modal h2{margin:0 34px 18px 0;color:var(--gold-light,#f0d58a);font-size:20px}
    .vip-score-help-modal p{color:var(--white,#f5f3ed);font-size:13px;line-height:1.65}
    .vip-score-formula{display:grid;grid-template-columns:1fr;gap:7px;margin:18px 0}
    .vip-score-formula>div{padding:12px 14px;border:1px solid var(--border,rgba(214,173,85,.3));background:rgba(255,255,255,.035)}
    .vip-score-formula>div strong,.vip-score-formula>div span{display:block}
    .vip-score-formula>div strong{color:var(--gold-light,#f0d58a);font-size:12px;margin-bottom:4px}
    .vip-score-formula>div span{color:var(--white,#f5f3ed);font-size:12px;line-height:1.45}
    .vip-score-formula>b{text-align:center;color:var(--gold,#d6ad55);font-size:15px;line-height:1}
    .vip-score-rule{padding:12px 14px;border-left:3px solid var(--gold,#d6ad55);background:rgba(214,173,85,.08)}
    .vip-score-note{color:#c5d0df!important;font-size:12px!important}
    #profileModalPoints{cursor:help}
    .vip-score-hover-help{position:fixed;z-index:10020;width:min(560px,calc(100vw - 36px));max-height:64vh;overflow:auto;box-sizing:border-box;padding:18px;border:1px solid rgba(214,173,85,.55);border-radius:10px;background:#07152d;color:#f5f3ed;box-shadow:0 12px 36px #0009;text-align:left;white-space:normal;cursor:auto}
    .vip-score-hover-help h2{font-size:17px}
    .vip-score-hover-help p{margin:8px 0}
    @media(max-width:520px){.vip-score-hover-help{max-height:60vh;padding:14px}.vip-score-help-modal h2{font-size:18px}}
  `;
  document.head.appendChild(style);

  const bouton = document.getElementById("vipScoreHelpButton");
  if (bouton) {
    const modal = document.createElement("div");
    modal.id = "vipScoreHelpModal";
    modal.className = "modal vip-score-help-modal";
    modal.setAttribute("role","dialog");
    modal.setAttribute("aria-modal","true");
    modal.setAttribute("aria-labelledby","vipScoreHelpTitle");
    modal.innerHTML = '<div class="modal-box"><button type="button" class="modal-close" id="vipScoreHelpClose" aria-label="Fermer">×</button>' + contenu + '</div>';
    document.body.appendChild(modal);
    const ouvrir = () => {
      modal.classList.add("is-open");
      bouton.setAttribute("aria-expanded","true");
      document.getElementById("vipScoreHelpClose")?.focus();
    };
    const fermer = () => {
      modal.classList.remove("is-open");
      bouton.setAttribute("aria-expanded","false");
      bouton.focus();
    };
    bouton.setAttribute("aria-expanded","false");
    bouton.addEventListener("click",ouvrir);
    document.getElementById("vipScoreHelpClose")?.addEventListener("click",fermer);
    modal.addEventListener("click",event=>{if(event.target===modal)fermer()});
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&modal.classList.contains("is-open"))fermer()});
  }

  const points = document.getElementById("profileModalPoints");
  if (points) {
    let aide = null;
    let fermeture = null;
    const annulerFermeture = () => {
      if (fermeture) clearTimeout(fermeture);
      fermeture = null;
    };
    const fermer = () => {
      annulerFermeture();
      aide?.remove();
      aide = null;
    };
    const programmerFermeture = () => {
      annulerFermeture();
      fermeture = setTimeout(fermer, 180);
    };
    const afficher = () => {
      annulerFermeture();
      if (aide) return;
      aide = document.createElement("div");
      aide.className = "vip-score-hover-help";
      aide.innerHTML = contenu;
      aide.addEventListener("pointerenter", annulerFermeture);
      aide.addEventListener("pointerleave", programmerFermeture);
      document.body.appendChild(aide);
      const rect = points.getBoundingClientRect();
      const marge = 18;
      const largeur = Math.min(560, window.innerWidth - marge * 2);
      aide.style.width = largeur + "px";
      const hauteur = Math.min(aide.offsetHeight, window.innerHeight * 0.64);
      const gauche = Math.max(marge, Math.min(rect.left, window.innerWidth - largeur - marge));
      const haut = rect.bottom + 9 + hauteur <= window.innerHeight - marge
        ? rect.bottom + 9
        : Math.max(marge, rect.top - hauteur - 9);
      aide.style.left = gauche + "px";
      aide.style.top = haut + "px";
    };
    points.addEventListener("pointerenter", afficher);
    points.addEventListener("pointerleave", programmerFermeture);
    points.addEventListener("focus", afficher);
    points.addEventListener("blur", programmerFermeture);
  }
})();