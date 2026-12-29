// Static hosts expose only the public catalog. There is no account API.
const root=document.getElementById('gray-archive-preview');
let version=0;
function bind(article){
  ++version;
  if(!article?.profile||article.locked)return;
  const link=root.querySelector('[data-byline]'),fallback=link.href;
  link.setAttribute('aria-haspopup','dialog');
  const icon=document.createElement('span');icon.setAttribute('aria-hidden','true');
  icon.textContent=Intl.Segmenter?new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(article.byline).containing(0)?.segment:Array.from(article.byline)[0];
  icon.style.cssText='display:inline-grid;place-items:center;width:28px;height:28px;background:#295b77;color:white;border-radius:50%;margin-right:8px';
  link.replaceChildren(icon,article.byline);
  link.onclick=async e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
    e.preventDefault();
    const current=++version,valid=()=>current===version;
    try{
      const {showCard}=await import('./card.js');
      const publishedCount=Object.values(GrayPublic.articles).filter(p=>!p.locked&&p.profile===article.profile).length;
      await showCard(root,{name:article.byline,publicId:article.profile,publishedCount},{valid});
    }catch{if(valid())location.assign(fallback)}
  };
}
root.addEventListener('ga:article',e=>bind(e.detail.article));
root.addEventListener('ga:view',()=>++version);
if(root.dataset.initial)bind(GrayPublic.articles[root.dataset.initial]);
