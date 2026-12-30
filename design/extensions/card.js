// The dialog and its stylesheet are fetched only on first use.
let style;
export function styles(){
  if(!style)style=new Promise((resolve,reject)=>{
    const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('card.css',import.meta.url);
    link.onload=resolve;link.onerror=()=>{link.remove();style=null;reject(Error('名片样式暂时无法加载。'))};
    document.head.append(link);
  });
  return style;
}
const text=(tag,value,cls)=>{const el=document.createElement(tag);el.textContent=value;if(cls)el.className=cls;return el};
function editableBio(dialog,box,saved,save){
  const button=text('button','','guc-edit'),input=document.createElement('input'),hint=text('small','','guc-hint');
  button.type='button';
  input.name='bio';input.maxLength=512;input.placeholder='请多多指教';input.setAttribute('aria-label','一句话介绍');
  hint.id='guc-hint';hint.setAttribute('role','status');input.setAttribute('aria-describedby',hint.id);
  const instructions='最多 32 字，点空白处保存并公开';
  const discard=text('button','放弃修改','gu-text');discard.type='button';discard.onclick=()=>display(true);
  let saving,failed=false;
  function display(focus){
    input.onblur=null;button.textContent=saved||'请多多指教';button.setAttribute('aria-label','编辑一句话介绍，'+button.textContent);box.replaceChildren(button);
    if(focus)button.focus();
  }
  function finish(retry=false){
    if(saving)return saving;
    if(!box.contains(input))return true;
    const value=input.value.trim(),focus=document.activeElement===input;
    if(failed&&!retry)return false;
    if(value===saved){display(focus);return true}
    input.readOnly=true;hint.textContent='正在保存…';
    saving=save(value).then(()=>{
      saved=value;display(document.activeElement===input);return true;
    }).catch(error=>{
      const message=error.name==='TimeoutError'?'保存超时，请重新打开名片核对。':error.message;
      hint.textContent=message+' 回车重试。';hint.append(discard);input.readOnly=false;
      failed=true;
      input.oninput=()=>{failed=false;hint.textContent=instructions;input.oninput=null};
      if(dialog.open)input.focus();return false;
    }).finally(()=>{saving=null});
    return saving;
  }
  dialog.addEventListener('cancel',e=>{
    if(box.contains(input)){e.preventDefault();e.stopImmediatePropagation();if(!saving)display(true)}
  });
  button.onclick=()=>{
    input.value=saved;input.readOnly=false;input.onblur=()=>finish();
    failed=false;input.oninput=null;hint.textContent=instructions;
    box.replaceChildren(input,hint);input.focus();
  };
  input.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||!['Escape','Enter'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    if(!saving){if(e.key==='Escape')display(true);else finish(true)}
  };
  // A link click can follow blur before the server has accepted the change.
  dialog.addEventListener('click',async e=>{
    const link=e.target.closest('a');
    if(!link||(!saving&&!box.contains(input))||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    e.preventDefault();if(await finish()&&dialog.open)location.assign(link.href);
  });
  display(false);return finish;
}
export async function showCard(root,person,{valid,saveBio,report,color,portrait,posts}={}){
  await styles();
  if(!valid()||document.querySelector('dialog[open]'))return;
  posts??=person.recent.map(p=>({...p,url:GrayPublic.root+'posts/'+encodeURIComponent(p.id)+'/'}));
  const dialog=document.createElement('dialog');dialog.className='guc-card';dialog.setAttribute('aria-labelledby','guc-name');
  dialog.innerHTML=`<button class="gs-cross" aria-label="关闭名片"></button><div class="guc-content"><div class="guc-head"><div class="guc-avatar" aria-hidden="true"></div><div class="guc-info"><div class="guc-meta"><h2 id="guc-name"></h2></div></div></div></div>`;
  const find=s=>dialog.querySelector(s),content=find('.guc-content'),meta=find('.guc-meta'),info=find('.guc-info'),icon=find('.guc-avatar');
  find('#guc-name').textContent=person.name;
  if(color)icon.style.backgroundColor=color;
  const initial=Intl.Segmenter?new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(person.name).containing(0)?.segment:Array.from(person.name)[0];
  icon.textContent=initial||'?';
  if(portrait&&(!portrait.complete||portrait.naturalWidth))icon.append(portrait);
  if(person.identity)meta.append(text('span',person.identity,'guc-badge'));
  if(Number.isInteger(person.likesReceived)){
    const count=text('span','','guc-likes');count.setAttribute('role','img');count.setAttribute('aria-label',`累计获赞 ${person.likesReceived} 次`);
    count.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 10h4v12H2zm6 0 6-8c2-1 3 1 2 4l-.6 3H21q2 0 1 3l-2 8q-.5 2-3 2H8z"/></svg>';
    count.append(String(person.likesReceived));meta.append(count);
  }
  if(person.publishedCount){
    const number=text('div','公开文章　','guc-number');number.append(text('b',person.publishedCount),' 篇');info.append(number);
  }else dialog.classList.add('guc-reader');
  let finish;
  if(person.bio!==undefined){
    const box=text('div',person.bio||'请多多指教','guc-bio');info.append(box);
    if(saveBio)finish=editableBio(dialog,box,person.bio,saveBio);
  }
  else if(!person.publishedCount)dialog.classList.add('guc-compact');
  if(person.publishedCount&&posts.length){
    content.append(text('div','最近发表','guc-title'));
    for(const p of posts.slice(0,3)){
      const row=text('a','','guc-entry');row.href=p.url;row.append(text('span',p.title),text('time',String(p.date).slice(5,10).replace(/[-.]/,' / ')));content.append(row);
    }
    const all=text('a','查看全部文章','aw-btn');all.href=GrayPublic.root+'#author/'+person.publicId;all.append(text('span','▸▸'));content.append(all);
  }
  let after;
  if(report){
    const action=text('button','举报简介','gu-text');
    action.onclick=()=>{after=report;dialog.close()};info.append(action);
  }
  find('.gs-cross').onclick=()=>dialog.close();
  root.append(dialog);decorateGrayDialog(dialog);
  const close=dialog.close;
  if(finish)dialog.close=async()=>{if(await finish())close()};
  const leave=()=>dialog.close();root.addEventListener('ga:view',leave);window.addEventListener('popstate',leave);
  dialog.onclose=()=>{root.removeEventListener('ga:view',leave);window.removeEventListener('popstate',leave);portrait?.remove();dialog.remove();after?.()};
  dialog.showModal();
}
