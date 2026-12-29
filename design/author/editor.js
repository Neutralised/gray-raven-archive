(async () => {
  const online=window.GrayStudio;
  const el=id=>document.getElementById(id);
  const root=el('gray-archive-preview');
  const body=el('body'), style=el('style'), drafts=el('drafts');
  const textFields=['title','description','category','body','priority'];
  const original=online?'':featuredMarkdown(el('ga-entry-layers').content);
  const library=online?await online.load():GrayLibrary.load(original);
  const labels=tagEditor(library,()=>{updateHeader();schedule()});
  attachSuggestions(el('category'),library,()=>'category',value=>{
    el('category').value=value;updateHeader();schedule();
  });
  for (const kind of GrayCovers.kinds) {
    const label=GrayCovers.describe({cover_id:'label',cover_type:kind}).label;
    el('kinds').append(new Option(label,kind));
  }
  let active, image=null, timer, revision=0, lastCover='', dirty=false;
  const formats={'image/jpeg':'jpg','image/webp':'webp','image/png':'png'};
  function tabTitle(){
    if(root.hasAttribute('data-manage'))return;
    const row=library.rows.get(active);
    const title=row?.protected||row?.liveProtected?'加密文章':el('title').value.trim()||'未命名草稿';
    document.title=(dirty?'● ':'')+title+' · 写作台 · '+root.querySelector('.ga-wordmark span').textContent;
  }
  root.addEventListener('ga:workspace',tabTitle);
  function status(text,warning=false) {
    tabTitle();
    el('status').textContent=text;
    el('status').parentNode.toggleAttribute('data-warning',warning);
  }
  function collect() {
    const old=library.rows.get(active)?.working;
    const draft={id:active,style:style.value,visible:el('visible').checked,image,tags:labels.get(),date:old?.date};
    for (const key of textFields) draft[key]=el(key).value;
    draft.native=active==='layers'?draft.body===original:old?.native && old.body===draft.body;
    return GrayLibrary.clean(draft);
  }
  function refreshList() {
    drafts.replaceChildren();
    for (const {working:data,deleted} of library.rows.values())if(!deleted)drafts.add(new Option(data.title.trim()||'未命名草稿',data.id));
    if(active&&!library.rows.has(active))drafts.add(new Option(el('title').value.trim()||'未命名草稿',active));
    drafts.value=active;
    const row=library.rows.get(active);
    if(online){online.refresh(row,dirty);return}
    el('visibility').textContent=!row?.preview?'本地草稿 · 尚未加入博客预览':row.preview===row.working&&!dirty?'博客预览已同步':'修改仅保存在草稿，预览仍展示上次版本';
    el('publish').textContent=row?.preview?'更新博客预览':'加入博客预览';
  }
  const settings=el('toggle-fields');
  const positions={edit:0,preview:0,inside:0};
  function expandFields(open){
    settings.setAttribute('aria-expanded',String(open));
    settings.textContent=open?'收起设置':'展开设置';
  }
  settings.onclick=()=>expandFields(settings.getAttribute('aria-expanded')!=='true');
  function revealField(field){
    showPane('edit');expandFields(true);
    field.focus();
  }
  let edits=0,pending=Promise.resolve(),retry=0,retryTimer,retryMode;
  let deadline,queued=0,trailing=false,composing=null;
  const normalizedCovers=new WeakMap();
  function cancelAuto(){
    clearTimeout(timer);clearTimeout(deadline);deadline=undefined;trailing=false;
  }
  function autosave(){
    if(!dirty)return;
    if(composing){trailing=true;return}
    cancelAuto();
    // Hold only an intent, never a queue of obsolete full documents.
    if(queued){trailing=true;return}
    persist();
  }
  function resumeDraft(){
    if(!retry||!dirty||queued)return;
    if(composing){trailing=true;return}
    persist(false,retryMode);
  }
  if(online)window.addEventListener('online',resumeDraft);
  function persist(publish=false,saveMode='auto') {
    if(!active||composing||online&&(root.inert||root.hasAttribute('data-manage')))return false;
    const working=collect();
    if(!el('priority').validity.valid || el('priority').value===''){
      status('优先级应为 0 至 99 的整数',true);
      if(publish)revealField(el('priority'));
      return false;
    }
    if(publish&&!working.title.trim()){status('请先填写文章标题',true);revealField(el('title'));return false}
    cancelAuto();
    if(online){
      clearTimeout(retryTimer);
      const selected=image,stamp=edits,action=publish?(library.author?'submit':'publish'):'save';
      status(publish?'正在提交…':'正在保存…');
      queued++;
      pending=pending.then(async()=>{
        try {
          const row=library.rows.get(working.id);
          const confirmPublic=action==='publish'&&row?.liveProtected&&!row.protected;
          if(confirmPublic&&!await online.confirmChange('解除保护并公开正文、图片和讨论？','公开发布')){
            if(dirty){trailing=true;retry=0}
            status('已取消发布');return false;
          }
          // A previous queued request may have normalized this exact selection.
          if(working.style==='custom'&&normalizedCovers.has(selected))working.image=normalizedCovers.get(selected);
          await online.change(action,[working.id],null,working,{confirmPublic,saveMode:publish?undefined:saveMode});
          const stored=library.rows.get(working.id)?.working.image;
          if(selected&&stored&&selected.src!==stored.src){
            normalizedCovers.set(selected,stored);
            if(active===working.id&&image===selected)image=stored;
          }
          if(active===working.id&&edits===stamp){
            dirty=false;retry=0;clearTimeout(retryTimer);
            if(!library.rows.has(active)){
              afterReview(active,'已发布至本站');return true;
            }
            if(!publish&&row)online.refresh(library.rows.get(active),false);
            else refreshList();
            status(publish?(library.author?'已提交审核':'已发布至本站'):'工作稿已保存');
          }
          return true;
        }catch(e){
          if(active!==working.id||edits!==stamp)return false;
          dirty=true;
          if(e.network&&!publish){
            retryMode=saveMode;
            const seconds=Math.min(60,3*2**Math.min(5,retry++));
            status(`连接中断 · 请勿关闭页面，${seconds} 秒后重试保存`,true);
            clearTimeout(retryTimer);retryTimer=setTimeout(resumeDraft,seconds*1000);
          }else{retry=0;status(e.message,true)}
          return false;
        }
      }).finally(()=>{
        queued--;
        if(!queued&&trailing&&dirty&&!retry)autosave();
      });
      return pending;
    }
    const rows=new Map(library.rows),previous=rows.get(active)?.preview;
    const same=previous && Object.keys(working).every(field=>field==='tags'?JSON.stringify(previous.tags)===JSON.stringify(working.tags):field==='image'?working.image?.src===previous.image?.src:working[field]===previous[field]);
    const preview=publish||same?working:previous||null;
    rows.set(active,{working,preview});
    try {
      GrayLibrary.commit(library,rows,active,publish);
      dirty=false;refreshList();
      status(publish?'已更新本机博客预览':'草稿已保存在本机');
      return true;
    } catch(error) {
      status(error.name==='Error'?error.message:'浏览器存储不可用或已满，请导出备份',true);
      return false;
    }
  }
  function flush(){
    labels.flush();
    if(!online)return !dirty||save();
    return (async()=>{
      cancelAuto();
      while(queued)await pending;
      if(dirty&&!await persist())return false;
      return !dirty&&!queued&&!composing;
    })();
  }
  function schedule() {
    const notify=!dirty||retry||queued;
    dirty=true;edits++;retry=0;clearTimeout(retryTimer);
    if(notify&&online)online.refresh(library.rows.get(active),dirty);
    if(!online&&library.rows.get(active)?.preview)el('visibility').textContent='正在修改，预览仍展示上次版本';
    const message=online?'正在编辑 · 稍后自动保存':'正在编辑 · 仅本地';
    if(el('status').textContent!==message)status(message);else if(document.activeElement===el('title'))tabTitle();
    clearTimeout(timer);
    timer=setTimeout(autosave,trailing&&!queued?0:online?3000:700);
    if(online)deadline??=setTimeout(autosave,15000);
  }
  function save() {return persist(false,'manual')}
  function showPane(pane) {
    root.dataset.pane=pane;
    for(const button of document.querySelectorAll('[data-pane-to]')) {
      button.setAttribute('aria-pressed',String(button.dataset.paneTo===pane));
    }
  }
  function updateHeader() {
    const data=collect();
    el('preview-category').textContent=data.category.trim()||'未分类';
    el('preview-title').textContent=data.title.trim()||'未命名文章';
    el('preview-lead').textContent=data.description.trim();
    el('preview-lead').hidden=!data.description.trim();
    el('cover').hidden=!data.visible;
    if (!data.visible) return;
    const post=GrayLibrary.cover(data);
    const custom=data.style==='custom' && image;
    const kind=GrayCovers.describe(post).kind;
    const signature=post.cover||active+'-'+kind;
    if (lastCover===signature) return;
    lastCover=signature;
    el('cover').src=custom?custom.src:GrayCovers.source(post);
  }
  let paint,previewTimer,generation=0,deferredPreview=false;
  const single=matchMedia('(max-width:860px)');
  const output=el('rendered'),indicator=el('preview-state');
  async function updateBody(){
    const ticket=++generation;
    clearTimeout(previewTimer);cancelAnimationFrame(paint);
    el('count').textContent=body.value.replace(/\s/g,'').length+' 字符';
    deferredPreview=!!online&&single.matches&&root.dataset.pane==='edit';
    if(deferredPreview)return;
    const row=online&&library.rows.get(active);
    try{
      const render=online?await online.preview():renderDraft;
      if(ticket===generation)await render(body.value,output,indicator,!row?.protected&&!row?.liveProtected,()=>ticket===generation);
    }catch(error){if(ticket===generation)indicator.textContent=error.message}
  }
  function resumePreview(){
    if(deferredPreview&&!root.hasAttribute('data-manage'))updateBody();
  }
  single.addEventListener('change',resumePreview);
  root.addEventListener('ga:workspace',resumePreview);
  function queuePreview(){
    deferredPreview=true;
    ++generation;cancelAnimationFrame(paint);clearTimeout(previewTimer);
    const length=body.value.length;
    const dense=output.hasAttribute('data-dense');
    const delay=length>20000||dense?500:length>4000?350:length>1000?150:0;
    if(delay){
      previewTimer=setTimeout(()=>{paint=requestAnimationFrame(updateBody)},delay);
    }else paint=requestAnimationFrame(updateBody);
  }
  function change(event) {
    if(composing||event.isComposing) return;
    if(event.target===el('title')&&drafts.selectedOptions.length)drafts.selectedOptions[0].textContent=el('title').value.trim()||'未命名草稿';
    if(event.target===body)queuePreview();else updateHeader();
    schedule();
  }
  // A manager selection is just an id. Never put a list projection into the form.
  function select(data){
    revision++;online.release(active);active=data?.id;refreshList();
  }
  async function enter(data){
    if(!online||!data){open(data);return true}
    if(root.inert)return false;
    root.inert=true;revision++;
    try{
      const full=await online.detail(data.id);
      open(full);return true;
    }catch(error){
      drafts.value=active;status(error.message,true);return false;
    }finally{root.inert=false}
  }
  function open(data) {
    revision++;generation++;deferredPreview=false;composing=null;
    clearTimeout(previewTimer);cancelAnimationFrame(paint);
    if(typeof renderDraft==='function')renderDraft.reset();
    output.replaceChildren();output.removeAttribute('data-dense');indicator.textContent='等待预览';
    cancelAuto();clearTimeout(retryTimer);retry=0;dirty=false;
    if(active!==data?.id)online?.release(active);
    active=data?.id;
    try {history.replaceState({...history.state,article:active},'')}catch { /* file preview */ }
    if(!data){refreshList();return}
    labels.set(data.tags);
    style.querySelector('[value=diagram]').hidden=active!=='layers';
    image=data.image||null;
    for (const field of textFields) el(field).value=data[field]??'';
    priorStyle=style.value=data.style;
    el('visible').checked=data.visible;
    body.scrollTop=0;
    positions.edit=positions.preview=positions.inside=0;
    expandFields(true);
    refreshList();
    updateHeader();
    showPane('edit');tabTitle();
    updateBody();
  }
  for (const field of [...textFields,'visible']) {
    el(field).addEventListener('input',change);
    el(field).addEventListener('compositionstart',event=>{
      composing={field,value:event.target.value};
      if(field==='body'){
        generation++;clearTimeout(previewTimer);cancelAnimationFrame(paint);
      }
    });
    const finishComposition=event=>{
      if(composing?.field!==field)return;
      const changed=event.target.value!==composing.value;
      composing=null;
      if(changed)change(event);
      else{
        if(field==='body'&&deferredPreview)queuePreview();
        if(trailing&&!queued)(retry?resumeDraft:autosave)();
      }
    };
    el(field).addEventListener('compositionend',finishComposition);
    el(field).addEventListener('blur',finishComposition);
  }
  let priorStyle;
  style.addEventListener('change',()=>{
    if (style.value==='custom' && !image) {
      style.value=priorStyle||'auto';
      el('file').click();
      return;
    }
    revision++;
    priorStyle=style.value;
    updateHeader();
    schedule();
  });
  el('replace').onclick=()=>el('file').click();
  el('file').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if(!file) return;
    if (!formats[file.type] || file.size>2*1024*1024) return status('请选择 2 MiB 以内的 PNG、JPEG 或 WebP',true);
    const request=++revision;
    try {
      const src=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=reject;
        reader.readAsDataURL(file);
      });
      const check=new Image();
      check.src=src;
      await check.decode();
      if(request!==revision) return;
      image={src,ext:formats[file.type]};
      priorStyle=style.value='custom';
      updateHeader();
      schedule();
    } catch {
      if (request===revision) status('图片无法读取，已保留原封面',true);
    }
  };
  el('new').onclick=async()=>{
    if (!(online?await flush():flush())) return;
    const id='post-'+crypto.randomUUID().slice(0,12);
    const next=GrayLibrary.clean({id});
    open(next);schedule();el('title').focus();
  };
  drafts.onchange=async()=>{
    const id=drafts.value;
    if(!(online?await flush():flush())){drafts.value=active;return}
    if(!library.rows.has(id)){refreshList();return}
    if(online){if(!await enter(library.rows.get(id).working))return}
    else open(library.rows.get(id).working);
    if(!online)save();else status('已打开工作稿');
  };
  el('save').onclick=()=>{labels.flush();save()};
  el('publish').onclick=()=>{labels.flush();persist(true)};
  const back=el('back-blog');
  const params=new URLSearchParams(location.search);
  const canReturn=(params.get('from')==='blog'||location.hash==='#return') && history.length>1;
  if (canReturn) back.lastChild.textContent=' 返回原页';
  if(online)root.querySelector('.ga-brand').addEventListener('ga:leave',async event=>{
    if(await flush())location.assign(event.detail);
  });
  for (const link of [back,root.querySelector('.ga-brand')]) link.addEventListener('click',event=>{
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if(online){
      event.preventDefault();
      flush().then(ok=>{if(ok){if(link===back&&canReturn)history.back();else location.assign(link.href)}});
      return;
    }
    if (!flush()) {
      event.preventDefault();
      status('草稿未保存，请先导出后再离开',true);
      el('export').focus();
    } else if (link===back && canReturn) {
      event.preventDefault();
      history.back();
    }
  });
  if(!online)window.addEventListener('pagehide',flush);
  document.addEventListener('keydown',event=>{
    if(!event.isComposing&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s') {event.preventDefault();if(root.inert||root.hasAttribute('data-manage'))return;labels.flush();if(active)save()}
  });
  for (const tab of document.querySelectorAll('[data-pane-to]')) tab.onclick=()=>{
    if (tab.dataset.paneTo===root.dataset.pane) return;
    // The sticky tabs do not reflect their document position. Restore each pane
    // relative to the start of its content, even if the other pane is much shorter.
    const columns=root.querySelector('.aw-columns');
    const top=columns.getBoundingClientRect().top+scrollY-tab.parentNode.offsetHeight-8;
    positions[root.dataset.pane]=Math.max(0,scrollY-top);
    const atTop=scrollY<top;
    if(root.dataset.pane==='edit')positions.inside=body.scrollTop;
    showPane(tab.dataset.paneTo);
    // A deliberate preview switch must not wait for the typing debounce. If
    // assets are loading, restore the offset once the new content has height.
    const ready=root.dataset.pane==='preview'&&deferredPreview&&updateBody();
    const ticket=generation,y=positions[root.dataset.pane];
    if(!atTop||y>0)window.scrollTo(0,top+y);
    if(ready&&y>0){
      const initial=scrollY;
      ready.then(()=>{
        if(ticket===generation&&root.dataset.pane==='preview'&&scrollY===initial)window.scrollTo(0,top+y);
      });
    }
    if(root.dataset.pane==='edit')body.scrollTop=positions.inside;
    root.dispatchEvent(new CustomEvent('ga:pane',{detail:root.dataset.pane}));
  };
  const snippets={heading:['## ','小标题',''],bold:['**','重点','**'],quote:['> ','引用',''],
    code:['```js\n','const n = 1;','\n```'],inline:['$','x^2','$'],math:['$$\n','E = mc^2','\n$$'],
    music:['### 歌曲名 - 艺人\n\nAlbum: 专辑名\n\n<iframe src="https://music.163.com/outchain/player?type=2&id=','单曲编号','"></iframe>'],
    table:['| 项目 | 数值 |\n| --- | ---: |\n| ','示例',' | 1 |']};
  for(const tool of document.querySelectorAll('[data-insert]')) tool.onclick=()=>{
    const name=tool.dataset.insert;
    const [start,placeholder,end]=snippets[name];
    const a=body.selectionStart,b=body.selectionEnd;
    const text=body.value.slice(a,b)||placeholder;
    const prefix=['bold','inline'].includes(name)||!a||body.value[a-1]==='\n'?'':'\n\n';
    const suffix=['bold','inline'].includes(name)||b===body.value.length?'':'\n\n';
    body.setRangeText(prefix+start+text+end+suffix,a,b,'end');
    const offset=a+prefix.length+start.length;
    body.focus();
    body.setSelectionRange(offset,offset+text.length);
    change({target:body});
  };
  const dialog=el('output');
  el('export').onclick=()=>{
    const data=collect();
    const asset=data.style==='custom' && image;
    const meta={title:data.title.trim()||'未命名文章'};
    const row=online&&library.rows.get(data.id);
    const guarded=row?.protected||row?.liveProtected;
    if(guarded)meta.published=false;
    if(data.category.trim()) meta.categories=[data.category.trim()];
    if(data.description.trim()) meta.description=data.description.trim();
    if(data.tags.length)meta.tags=data.tags;
    meta.priority=data.priority;
    meta.date=data.date;
    meta.cover_id=data.id;
    if(data.style==='diagram')meta.cover='art/diagram.webp';
    if(GrayCovers.kinds.includes(data.style)) meta.cover_type=data.style;
    if(asset) meta.cover='/images/articles/'+active+'.'+asset.ext;
    if(!data.visible) meta.show_cover=false;
    const header=Object.entries(meta).map(([k,v])=>k+': '+JSON.stringify(v)).join('\n');
    const source='---\n'+header+'\n---\n\n'+data.body;
    el('source').textContent=source;
    el('md-download').href=URL.createObjectURL(new Blob([source],{type:'text/markdown;charset=utf-8'}));
    el('md-download').download=active+'.md';
    el('image-download').hidden=!asset;
    el('asset-path').hidden=!asset&&!guarded;
    if(asset) {
      el('image-download').href=asset.src;
      el('image-download').download=active+'.'+asset.ext;
      el('asset-path').textContent='同时下载封面，保存为 source'+meta.cover;
    }
    if(guarded)el('asset-path').textContent='导出文件含明文，请妥善保存。已标记为未发布，阅读密码不会导出。';
    dialog.showModal();
  };
  el('close').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    URL.revokeObjectURL(el('md-download').href);
    for(const link of ['md-download','image-download'])el(link).removeAttribute('href');
    el('source').textContent='';
  };
  function afterReview(id,message){
    const item=library.rows.get(id);
    if(item)open(item.working);
    else {select([...library.rows.values()].find(row=>!row.deleted)?.working);manager.show(true)}
    status(message);
  }
  const editor={active:()=>active,open,select,enter,flush,status,afterReview,dirty:()=>dirty};
  online?.setup(editor);
  const manager=mountManager(library,editor);
  const requested=history.state?.article||params.get('edit')||library.active;
  const current=library.rows.get(requested);
  const start=current&&!current.deleted?current:[...library.rows.values()].find(row=>!row.deleted);
  const managing=history.state?.managing??(location.hash==='#manage');
  if(online&&managing)select(start?.working);
  else if(online&&start){
    if(!await enter(start.working)){select(start.working);manager.show(true,true);return}
  }else open(start?.working);
  if(online)status(params.has('edit')&&!current?'没有此文章的编辑权限':start?'已连接 · 工作稿自动保存':'新建文章，开始写作');
  else if(library.unavailable)status('无法读取文章库，请先导出备份',true);
  else status(library.raw?'已恢复本机文章库':'示例文章 · 仅本地');
  const compose=online&&!start&&root.querySelector('[data-account]')&&location.hash!=='#manage';
  manager.show(!compose&&(!start||managing),true);
  if(compose)el('new').click();
})();
