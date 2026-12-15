// Shared by the optional encrypted reader and the community review.
let styles;
export function loadSheet(){
  if(styles)return styles;
  const href=new URL('sheet.css',import.meta.url).href;
  if([...document.styleSheets].some(s=>s.href===href))return;
  styles=new Promise((resolve,reject)=>{
    const link=document.createElement('link');link.rel='stylesheet';
    link.href=new URL('sheet.css',import.meta.url);
    link.onload=resolve;link.onerror=()=>{styles=null;link.remove();reject(Error('无法载入对话框样式'))};
    document.head.append(link);
  });
  return styles;
}
export function decorate(dialog){
  if(dialog.classList.contains('ga-sheet'))return;
  const root=dialog.closest('#gray-archive-preview');
  const panel=document.createElement('div');panel.className='gs-panel';
  panel.append(...dialog.childNodes);
  dialog.append(panel);dialog.classList.add('ga-sheet');
  for(const side of ['nw','se'])for(const layer of ['far','near']){
    const facet=document.createElement('i');facet.className=`gs-plane ${side} ${layer}`;
    facet.setAttribute('aria-hidden','true');dialog.prepend(facet);
  }
  const change=()=>root.dispatchEvent(new Event('ga:modal'));
  const close=dialog.close.bind(dialog);
  // Keep the native top layer, focus trap and inert background until the last frame.
  dialog.close=async value=>{
    if(!dialog.open||dialog.hasAttribute('data-leaving'))return;
    dialog.setAttribute('data-leaving','');
    if(!root.hasAttribute('data-still')&&dialog.animate){
      const style=getComputedStyle(dialog),duration=Number(style.getPropertyValue('--gs-fade-ms'));
      const fade=dialog.animate([{opacity:style.opacity},{opacity:0}],{duration,easing:'ease-in-out'});
      await fade.finished.catch(()=>{});
    }
    dialog.removeAttribute('data-leaving');close(value);change();
  };
  dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close()});
  dialog.addEventListener('toggle',change);
  dialog.addEventListener('click',e=>{
    if(dialog.hasAttribute('data-leaving')){e.preventDefault();e.stopImmediatePropagation()}
  },true);
}
export async function sheet(root,{title,caption='',content='',confirm='确定',cancel='取消',submit,setup}){
  await loadSheet();
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','gs-modal-heading');
  // Only template strings enter the markup. Account and article values use textContent.
  dialog.innerHTML=`<button class="gs-cross" aria-label="关闭" type="button"></button>
    <form class="gs-form"><h2 id="gs-modal-heading"></h2><p class="gs-caption"></p>
      <div class="gs-fields">${content}</div><p class="gs-error" role="alert"></p>
      <div class="gs-submit"><button type="button"></button><button type="submit"></button></div>
    </form>`;
  root.append(dialog);decorate(dialog);
  const find=s=>dialog.querySelector(s),form=find('form'),feedback=find('.gs-error');
  find('h2').textContent=title;find('.gs-caption').textContent=caption;
  const dismiss=find('.gs-submit [type=button]'),accept=find('[type=submit]');
  dismiss.textContent=cancel;accept.textContent=confirm;accept.hidden=!submit;
  dismiss.onclick=find('.gs-cross').onclick=()=>dialog.close();
  let result;
  const done=new Promise(resolve=>dialog.addEventListener('close',()=>{
    form.reset();dialog.remove();resolve(result);
  },{once:true}));
  const finish=value=>{if(dialog.open&&!dialog.hasAttribute('data-leaving')){result=value;dialog.close()}};
  setup?.(form,finish);
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!submit||accept.disabled||dialog.hasAttribute('data-leaving'))return;
    feedback.textContent='';accept.disabled=true;accept.textContent='处理中…';
    try {finish(await submit(Object.fromEntries(new FormData(form)),form))}
    catch(error){feedback.textContent=error.message;accept.disabled=false;accept.textContent=confirm}
  };
  dialog.showModal();
  return done;
}
