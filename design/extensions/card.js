// The dialog and its stylesheet are fetched only on first use.
let style;
function styles(){
  if(!style)style=new Promise((resolve,reject)=>{
    const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('card.css',import.meta.url);
    link.onload=resolve;link.onerror=()=>{link.remove();style=null;reject(Error('名片样式暂时无法加载。'))};
    document.head.append(link);
  });
  return style;
}
const text=(tag,value,cls)=>{const el=document.createElement(tag);el.textContent=value;if(cls)el.className=cls;return el};
export async function showCard(root,person,{valid,edit,report,color}={}){
  await styles();
  if(!valid()||document.querySelector('dialog[open]'))return;
  const posts=person.recent?.map(p=>({...p,url:GrayPublic.root+'posts/'+encodeURIComponent(p.id)+'/'}))??Object.values(GrayPublic.articles).filter(p=>!p.locked&&p.profile===person.publicId).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const dialog=document.createElement('dialog');dialog.className='guc-card';dialog.setAttribute('aria-labelledby','guc-name');
  dialog.innerHTML=`<button class="gs-cross" aria-label="关闭名片"></button><div class="guc-content"><div class="guc-head"><div class="guc-avatar" aria-hidden="true"></div><div class="guc-info"><div class="guc-meta"><h2 id="guc-name"></h2></div></div></div></div>`;
  const find=s=>dialog.querySelector(s),content=find('.guc-content'),meta=find('.guc-meta'),info=find('.guc-info'),icon=find('.guc-avatar');
  find('#guc-name').textContent=person.name;
  if(color)icon.style.backgroundColor=color;
  const initial=Intl.Segmenter?new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(person.name).containing(0)?.segment:Array.from(person.name)[0];
  icon.textContent=initial||'?';
  if(person.avatar){const img=new Image();img.alt='';img.onerror=()=>img.remove();img.src=person.avatar;icon.append(img)}
  if(person.identity)meta.append(text('span',person.identity,'guc-badge'));
  if(Number.isInteger(person.likesReceived)){
    const count=text('span','','guc-likes');count.setAttribute('role','img');count.setAttribute('aria-label',`累计获赞 ${person.likesReceived} 次`);
    count.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 10h4v12H2zm6 0 6-8c2-1 3 1 2 4l-.6 3H21q2 0 1 3l-2 8q-.5 2-3 2H8z"/></svg>';
    count.append(String(person.likesReceived));meta.append(count);
  }
  if(person.publishedCount){
    const number=text('div','公开文章　','guc-number');number.append(text('b',person.publishedCount),' 篇');info.append(number);
  }else dialog.classList.add('guc-reader');
  if(person.bio!==undefined)info.append(text('div',person.bio||'请多多指教','guc-bio'));
  else if(!person.publishedCount)dialog.classList.add('guc-compact');
  if(person.publishedCount&&posts.length){
    content.append(text('div','最近发表','guc-title'));
    for(const p of posts.slice(0,3)){
      const row=text('a','','guc-entry');row.href=p.url;row.append(text('span',p.title),text('time',String(p.date).slice(5,10).replace(/[-.]/,' / ')));content.append(row);
    }
    const all=text('a','查看全部文章','aw-btn');all.href=GrayPublic.root+'#author/'+person.publicId;all.append(text('span','▸▸'));content.append(all);
  }
  let after;
  if(edit||report){
    const action=text('button',edit?'编辑资料':'举报简介','gu-text');
    action.onclick=()=>{after=edit||report;dialog.close()};info.append(action);
  }
  find('.gs-cross').onclick=()=>dialog.close();
  root.append(dialog);decorateGrayDialog(dialog);
  const leave=()=>dialog.close();root.addEventListener('ga:view',leave);window.addEventListener('popstate',leave);
  dialog.onclose=()=>{root.removeEventListener('ga:view',leave);window.removeEventListener('popstate',leave);dialog.remove();after?.()};
  dialog.showModal();
}
