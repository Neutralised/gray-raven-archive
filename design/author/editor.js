(() => {
  const el=id=>document.getElementById(id);
  const root=el('gray-archive-preview');
  const body=el('body'), style=el('style'), drafts=el('drafts');
  const key='gray-archive.author.1';
  const textFields=['title','description','category','body'];
  const example={
    id:'sample-signal',title:'听见一段波形的颜色',category:'信号处理',style:'auto',visible:true,
    description:'把声音拆成一组频率，再用线条和色彩把它们画出来。',
    body:'## 从一个纯音开始\n\n用 $f$ 表示频率，$A$ 表示振幅。最简单的正弦波可以写成\n\n$$\nx(t) = A \\sin(2\\pi f t + \\varphi)\n$$\n\n当我们把 **两种频率** 叠加，就会看到新的节奏。\n\n| 分量 | 频率 | 振幅 |\n| :--- | ---: | ---: |\n| 基频 | 220 Hz | 1.0 |\n| 泛音 | 440 Hz | 0.5 |\n\n> 画波形时，先确定横轴上的时间尺度。'
  };
  const records = new Map();
  for (const kind of GrayCovers.kinds) {
    const label=GrayCovers.describe({cover_id:'label',cover_type:kind}).label;
    el('kinds').append(new Option(label,kind));
  }
  let active, image=null, timer, revision=0, lastCover='', dirty=false;
  const formats={'image/jpeg':'jpg','image/webp':'webp','image/png':'png'};
  function status(text,warning=false) {
    el('status').textContent=text;
    el('status').parentNode.toggleAttribute('data-warning',warning);
  }
  function collect() {
    const draft={id:active,style:style.value,visible:el('visible').checked,image};
    for (const key of textFields) draft[key]=el(key).value;
    return draft;
  }
  function refreshList() {
    drafts.replaceChildren();
    for (const data of records.values()) drafts.add(new Option(data.title.trim()||'未命名草稿',data.id));
    drafts.value=active;
  }
  function persist() {
    records.set(active,collect());
    refreshList();
    try {
      localStorage.setItem(key,JSON.stringify({active,items:[...records.values()]}));
      dirty=false;
      status('草稿已保存在本机');
    } catch {
      status('浏览器存储不可用或已满，请导出备份',true);
    }
  }
  function schedule() {
    dirty=true;
    status('正在编辑 · 仅本地');
    clearTimeout(timer);
    timer=setTimeout(persist,700);
  }
  function save() {clearTimeout(timer);persist()}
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
    const post={cover_id:active,category:data.category,cover_type:data.style};
    const custom=data.style==='custom' && image;
    const kind=GrayCovers.describe(post).kind;
    const signature=custom?custom.src:active+'-'+kind;
    if (lastCover===signature) return;
    lastCover=signature;
    el('cover').src=custom?custom.src:GrayCovers.source(post);
  }
  function updateBody() {
    el('count').textContent=body.value.replace(/\s/g,'').length+' 字符';
    renderDraft(body.value,el('rendered'),el('preview-state'));
  }
  let paint;
  function change(event) {
    if(event.isComposing) return;
    if(event.target===body) {
      cancelAnimationFrame(paint);
      paint=requestAnimationFrame(updateBody);
    } else updateHeader();
    schedule();
  }
  function open(data) {
    revision++;
    active=data.id;
    image=data.image||null;
    for (const field of textFields) el(field).value=data[field]||'';
    priorStyle=style.value=data.style;
    el('visible').checked=data.visible;
    body.scrollTop=0;
    refreshList();
    updateHeader();
    updateBody();
    showPane('edit');
  }
  for (const field of [...textFields,'visible']) {
    el(field).addEventListener('input',change);
    el(field).addEventListener('compositionend',change);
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
  el('new').onclick=()=>{
    if (dirty) save();
    const id='post-'+crypto.randomUUID().slice(0,12);
    const next={id,title:'',body:'',style:'auto',visible:true};
    records.set(id,next);
    open(next);
    schedule();
    el('title').focus();
  };
  drafts.onchange=()=>{
    const next=records.get(drafts.value);
    if (dirty) save();
    open(next);
    save();
  };
  el('save').onclick=save;
  const back=el('back-blog');
  const canReturn=location.hash==='#return' && history.length>1;
  if (canReturn) back.lastChild.textContent=' 返回原页';
  for (const link of [back,root.querySelector('.ga-brand')]) link.addEventListener('click',event=>{
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (dirty) save();
    if (dirty) {
      event.preventDefault();
      status('草稿未保存，请先导出后再离开',true);
      el('export').focus();
    } else if (link===back && canReturn) {
      event.preventDefault();
      history.back();
    }
  });
  window.addEventListener('pagehide',()=>{if(dirty) save()});
  document.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s') {event.preventDefault();save()}
  });
  for (const tab of document.querySelectorAll('[data-pane-to]')) tab.onclick=()=>{
    showPane(tab.dataset.paneTo);
    if (el('gray-archive-preview').getBoundingClientRect().top<-120) tab.parentNode.scrollIntoView();
  };
  const snippets={heading:['## ','小标题',''],bold:['**','重点','**'],quote:['> ','引用',''],
    code:['```js\n','const n = 1;','\n```'],inline:['$','x^2','$'],math:['$$\n','E = mc^2','\n$$'],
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
    if(data.category.trim()) meta.categories=[data.category.trim()];
    if(data.description.trim()) meta.description=data.description.trim();
    meta.cover_id=data.id;
    if(GrayCovers.kinds.includes(data.style)) meta.cover_type=data.style;
    if(asset) meta.cover='/images/articles/'+active+'.'+asset.ext;
    if(!data.visible) meta.show_cover=false;
    const header=Object.entries(meta).map(([k,v])=>k+': '+JSON.stringify(v)).join('\n');
    const source='---\n'+header+'\n---\n\n'+data.body;
    el('source').textContent=source;
    el('md-download').href=URL.createObjectURL(new Blob([source],{type:'text/markdown;charset=utf-8'}));
    el('md-download').download=active+'.md';
    el('asset-path').hidden=el('image-download').hidden=!asset;
    if(asset) {
      el('image-download').href=asset.src;
      el('image-download').download=active+'.'+asset.ext;
      el('asset-path').textContent='同时下载封面，保存为 source'+meta.cover;
    }
    dialog.showModal();
  };
  el('close').onclick=()=>dialog.close();
  dialog.onclose=()=>URL.revokeObjectURL(el('md-download').href);
  let selected;
  try {
    const stored=JSON.parse(localStorage.getItem(key));
    for(const data of stored?.items||[]) {
      if(!/^[a-z0-9-]+$/.test(data.id)||typeof data.title!=='string') continue;
      if(data.image && (!/^data:image\/(png|jpeg|webp);base64,/.test(data.image.src)||!/^(png|webp|jpg)$/.test(data.image.ext))) continue;
      records.set(data.id,data);
    }
    selected=stored?.active;
    if (records.size) status('已恢复本地草稿');
  } catch {status('无法读取草稿，请导出备份',true)}
  if (!records.size) records.set(example.id,example);
  open(records.get(selected)||records.values().next().value);
})();
