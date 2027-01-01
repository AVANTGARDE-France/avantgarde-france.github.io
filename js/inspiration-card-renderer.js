const esc=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const styleUppercase=value=>esc(value).replace(/\p{Lu}{2,}/gu,run=>'<span class="inspiration-cap">'+run+'</span>');
const isVideoUrl=url=>/(?:youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|dai\.ly)|\.(?:mp4|m4v|webm|ogv|ogg|mov|m3u8)(?:[?#]|$)/i.test(String(url||""));

/* Source de vérité du recto Inspirations, partagé entre les deux pages. */
export function buildInspirationCardMarkup(item,{menuName="",subName="",interactive=true}={}){
 const mediaUrl=String(item?.photo_url||"");
 const video=isVideoUrl(mediaUrl);
 const photo=mediaUrl&&!video?'<img class="project-card-image" src="'+esc(mediaUrl)+'" alt="" aria-hidden="true" loading="lazy" decoding="async" referrerpolicy="no-referrer">':"";
 const taxonomy=[menuName,subName].filter(Boolean).join(" · ");
 const attrs=interactive?' tabindex="0" role="button" aria-label="Ouvrir l’inspiration : '+esc(item?.titre)+'" data-id="'+esc(item?.id)+'"':"";
 return '<article class="project-card" data-accroche-position="'+esc(item?.accroche_position||"center")+'"'+attrs+'>'+
  '<div class="project-card-image-wrap"'+(video?' data-inspiration-media-url="'+esc(mediaUrl)+'"':"")+' aria-hidden="true">'+photo+'</div>'+
  '<span class="project-card-finish" aria-hidden="true"></span>'+
  (!item?.valide?'<span class="project-draft-watermark" aria-hidden="true">BROUILLON</span>':"")+
  '<div class="project-card-top"><h2 class="project-card-title">'+esc(item?.titre)+'</h2></div>'+
  '<div class="project-card-taxonomy" aria-label="Rubrique">'+esc(taxonomy)+'</div>'+
  '<div class="project-card-center"><p class="project-card-tagline">'+styleUppercase(item?.accroche||"")+'</p></div>'+
  '<footer class="inspiration-card-brand" aria-label="Avant-gardE"><span class="brand-name"><span class="brand-a">A</span><span class="brand-middle">vant-gard</span><span class="brand-e">E</span></span><span class="brand-principles">PATRIE · SOUVERAINETÉ · JUSTICE · LIBERTÉ</span></footer>'+
  '</article>';
}
