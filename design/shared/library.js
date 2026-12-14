// Only explicit preview updates change the snapshot read by the blog.
const GrayLibrary = (()=>{
  const key='gray-archive.library.2';
  const example={
    id:'sample-signal',tags:['信号处理','数学公式'],date:'2026-12-14',title:'听见一段波形的颜色',category:'信号处理',style:'auto',visible:true,
    description:'把声音拆成一组频率，再用线条和色彩把它们画出来。',
    body:'## 从一个纯音开始\n\n用 $f$ 表示频率，$A$ 表示振幅。最简单的正弦波可以写成\n\n$$\nx(t) = A \\sin(2\\pi f t + \\varphi)\n$$\n\n当我们把 **两种频率** 叠加，就会看到新的节奏。\n\n| 分量 | 频率 | 振幅 |\n| :--- | ---: | ---: |\n| 基频 | 220 Hz | 1.0 |\n| 泛音 | 440 Hz | 0.5 |\n\n> 画波形时，先确定横轴上的时间尺度。'
  };
  const keyOf=value=>value.normalize('NFKC').trim().toLowerCase();
  function tags(value) {
    const names=new Map();
    for(const name of (Array.isArray(value)?value:String(value||'').split(/[,，、;；\n]/))) {
      if(typeof name==='string' && name.trim() && !names.has(keyOf(name))) names.set(keyOf(name),name.trim());
    }
    return [...names.values()];
  }
  function today(){
    const now=new Date();
    return new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  }
  function clean(data){
    const image=data.image;
    return {
      id:data.id, title:String(data.title||''), description:String(data.description||''),
      category:String(data.category||'').trim(), tags:tags(data.tags),body:String(data.body||''),
      date:/^\d{4}-\d\d-\d\d$/.test(data.date)?data.date:today(),
      priority:Math.min(99,Math.max(0,Math.trunc(Number(data.priority)||0))),
      visible:data.visible!==false, style:[...GrayCovers.kinds,'custom','diagram'].includes(data.style)?data.style:'auto',
      image:image && /^data:image\/(png|jpeg|webp);base64,/.test(image.src) && /^(png|jpg|webp)$/.test(image.ext)?{src:image.src,ext:image.ext}:null,
      native:!!data.native
    };
  }
  function cover(row){
    return {cover_id:row.id,category:row.category,tags:row.tags,cover_type:row.style,
      cover:row.style==='diagram'?'art/diagram.webp':row.style==='custom'?row.image?.src:null};
  }
  function load(original='') {
    const rows=new Map();
    for(const [id,post] of Object.entries(sampleArticles())){
      const category={'开发笔记':'前端开发','写作笔记':'写作与排版'}[post.tag]||'视觉设计';
      const working=clean({id,title:post.title,description:post.lead,category,tags:[post.tag],date:post.date,
        style:id==='layers'?'diagram':GrayCovers.describe(post).kind,visible:post.show_cover,
        priority:id==='layers'?10:0,native:true,
        body:id==='layers'?original:post.body.map(([h,p])=>'## '+h+'\n\n'+p).join('\n\n')});
      rows.set(id,{working,preview:working});
    }
    const state={rows,active:example.id,raw:null,revision:0,terms:{category:[],tags:[]}};
    try {
      state.raw=localStorage.getItem(key);
      const data=JSON.parse(state.raw || localStorage.getItem('gray-archive.author.1'));
      if(state.raw && Array.isArray(data?.items))rows.clear();
      state.active=data?.active||example.id;
      state.revision=data?.revision||0;
      if(!state.raw)rows.set(example.id,{working:clean(example),preview:null});
      for(const field of ['category','tags'])state.terms[field]=tags(data?.terms?.[field]);
      for(const item of data?.items||[]){
        const draft=item.working||item;
        if(!/^[a-z0-9-]+$/.test(draft.id)||typeof draft.title!=='string')continue;
        const working=clean(draft);
        const preview=item.preview===true?working:item.preview?clean({...item.preview,id:working.id}):null;
        rows.set(working.id,{working,preview,deleted:!!item.deleted});
      }
    } catch {state.unavailable=true}
    return state;
  }
  // A single write commits a whole selection. Keep the previous map on quota errors.
  function commit(state,rows,active,changed=true){
    if(state.unavailable)throw Error('无法读取本地文章库，请先导出备份');
    if(localStorage.getItem(key)!==state.raw)throw Error('其他标签页已更新文章库，请导出当前修改后刷新');
    const terms={...state.terms};
    const items=[];
    for(const {working,preview,deleted} of rows.values()){
      items.push({working,preview:preview===working?true:preview,deleted});
    }
    for(const field of ['category','tags']){
      const names=items.filter(row=>!row.deleted).flatMap(row=>row.working[field]);
      terms[field]=tags([...names,...terms[field]]).slice(0,500);
    }
    const revision=state.revision+Number(changed);
    const raw=JSON.stringify({active,items,terms,revision});
    localStorage.setItem(key,raw);
    Object.assign(state,{raw,active,rows,terms,revision});
  }
  function published(state){
    const posts=Object.create(null),original=sampleArticles();
    for(const {preview:row,deleted} of state.rows.values()){
      if(!row || deleted)continue;
      const seed=Object.hasOwn(original,row.id) && row.native ? original[row.id] : null;
      const labels=row.tags.length?row.tags:['未标记'];
      posts[row.id]={...cover(row),slug:row.id,title:row.title,lead:row.description,date:row.date,
        category:row.category||'未分类',tag:labels[0],tags:labels,show_cover:row.visible,priority:row.priority,
        body:seed?seed.body:[],markdown:seed?null:row.body};
    }
    return posts;
  }
  return {key,load,clean,cover,commit,published,tags,keyOf,today};
})();
