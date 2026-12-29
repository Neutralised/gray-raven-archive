function mountManager(library,editor){
  const el=id=>document.getElementById(id);
  const panel=el('manager'),root=el('gray-archive-preview'),dialog=el('operation');
  const list=el('list'),selectAll=el('all'),group=el('group'),value=el('value');
  const online=window.GrayStudio;
  const order=el('order'),regularOrder=[...order.options],tip=el('total').nextElementSibling,regularTip=tip.textContent;
  if(online&&library.admin){
    const tab=document.createElement('button');tab.dataset.filter='plans';tab.append('发布排期 ',document.createElement('b'));
    el('filters').querySelector('[data-filter=trash]').before(tab);
  }
  const tabs=[...el('filters').querySelectorAll('button')];
  let filter='all',operation='',targets=[],selected=new Set();
  const actions={priority:'设优先级',category:'更改分类',tags:'添加标签',publish:'更新博客预览',withdraw:'转为草稿',trash:'移入回收站',restore:'恢复文章',purge:'彻底删除'};
  const fields={priority:'输入 0 至 99 的整数，数值越大越靠前。',category:'设置同一个分类，原分类将被替换。',tags:'将新标签追加到已有标签，多个标签用逗号分隔。',
    publish:'将当前版本展示在本机博客预览，包括尚未同步的正文修改。',withdraw:'从博客预览中隐藏，仍可在草稿中编辑。',trash:'将从博客预览和编辑列表中移除。可以在回收站中恢复。',restore:'恢复文章和移入回收站之前的展示状态。',purge:'确认后将从本机文章库彻底删除，无法从回收站恢复。请先确认已备份。'};
  const make=(tag,text,cls)=>{const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node};
  function button(label,fn,action){
    const btn=make('button',label,'aw-link');btn.type='button';btn.onclick=fn;btn.dataset.action=action;return btn;
  }
  if(online){
    Object.assign(actions,{unschedule:'取消排期',publish:'发布文章',submit:'提交审核',return:'撤回或退回',withdraw:'撤下文章'});
    Object.assign(fields,{unschedule:'将取消所选文章的自动发布计划，工作稿与线上版本均保持不变。',publish:'按每篇工作稿的阅读权限发布。',submit:'提交当前工作稿给编辑和站长审核。',
      return:'结束审核，保留工作稿和原有公开版本。',withdraw:'从站点撤下，保留工作稿。',trash:'从站点撤下并放入回收站。',
      restore:'恢复工作稿以及删除前的公开状态。',purge:'永久删除文章和历史版本，此操作无法撤销。'});
  }
  function show(managing,initial=false){
    const changed=root.hasAttribute('data-manage')!==managing;
    panel.hidden=!managing;
    // Both tools share one history entry so that returning to the blog is one step.
    const url=new URL(location.href);
    url.hash=managing?'manage':'';
    try {history.replaceState({...history.state,managing,article:editor.active()},'',url)}catch { /* file preview */ }
    root.toggleAttribute('data-manage',managing);
    el('manage-toggle').textContent=managing?'写作台':'文章管理';
    el('manage-toggle').disabled=managing&&!editor.active();
    document.title=(managing?'文章管理':'写作台')+' · '+root.querySelector('.ga-wordmark span').textContent;
    if(managing)render();
    else if(!initial)editor.status(online?'工作稿自动保存':'本地编辑 · 修改后自动保存');
    if(changed||initial){
      if(!initial)window.scrollTo(0,0);
      root.dispatchEvent(new CustomEvent('ga:workspace',{detail:{managing,initial}}));
    }
  }
  function matches(row,tab){
    if(tab==='plans')return !!row.plan&&!row.deleted;
    if(tab==='review')return !!row.review;
    if(tab==='trash')return !!row.deleted;
    return !row.deleted && (tab==='all'||!!row.preview===(tab==='live'));
  }
  function choices(ids){
    const items=ids.map(id=>library.rows.get(id));
    if(filter==='plans')return ['unschedule'];
    if(filter==='trash')return ['restore','purge'];
    if(!online)return ['priority','category','tags','publish','withdraw','trash'];
    const own=items.every(row=>row.mine),review=items.every(row=>row.review);
    const options=[];
    if(library.admin)options.push('priority');
    if(library.admin||own)options.push('category','tags');
    if(!library.author)options.push('publish');
    if(library.author&&!review)options.push('submit');
    if(library.team&&review)options.push('return');
    if(library.admin)options.push('withdraw');
    if(library.admin||own&&items.every(row=>!row.preview))options.push('trash');
    return options;
  }
  function selection(){
    const count=selected.size;
    el('batch-actions').replaceChildren(...choices([...selected]).map(key=>button(actions[key],()=>ask(key,[...selected]),key)));
    selectAll.disabled=!list.querySelector('input');
    selectAll.checked=count>0 && count===list.children.length;
    selectAll.indeterminate=count>0&&!selectAll.checked;
    panel.querySelector('.am-batch').hidden=!count;
    el('selection').textContent='已选 '+count+' 篇';
    for(const check of list.querySelectorAll('input'))check.checked=selected.has(check.value);
  }
  // Keep private images only for the lifetime of this row in the current studio.
  // A version change replaces the row object. Failed images are retried on redraw.
  const thumbnails=new WeakMap();
  function thumbnail(w){
    const item=library.rows.get(w.id);
    if(thumbnails.has(item))return thumbnails.get(item);
    const img=new Image(100,46);img.alt='';img.loading='lazy';img.decoding='async';
    thumbnails.set(item,img);
    img.onerror=()=>thumbnails.delete(item);
    img.src=online&&w.style==='custom'?`/api/article-cover?id=${w.id}&v=${item.version}`:GrayCovers.source(GrayLibrary.cover(w),{compact:true});
    return img;
  }
  const searchText=new WeakMap();
  function matchesQuery(row,words){
    if(!words.length)return true;
    const w=row.working;
    if(!searchText.has(row))searchText.set(row,GrayLibrary.keyOf([w.title,w.category,...w.tags,row.byline||''].join(' ')));
    const text=searchText.get(row);
    return words.every(word=>text.includes(word));
  }
  function render(){
    selected.clear();
    const all=[...library.rows.values()];
    const counts={all:0,live:0,draft:0,trash:0,review:0,plans:0};
    for(const row of all){
      if(row.review)counts.review++;
      if(row.deleted){counts.trash++;continue}
      counts.all++;counts[row.preview?'live':'draft']++;
      if(row.plan)counts.plans++;
    }
    for(const tab of tabs){
      tab.setAttribute('aria-pressed',String(filter===tab.dataset.filter));
      const badge=tab.querySelector('b'),count=String(counts[tab.dataset.filter]);
      if(badge.textContent!==count)badge.textContent=count;
    }
    const planning=filter==='plans';
    tip.textContent=planning?'按北京时间显示。点击发布时间即可改期或取消，刷新页面可同步发布结果。':regularTip;
    const filtered=all.filter(row=>matches(row,filter)&&(order.value!=='failed'||row.plan?.failed));
    const categories=new Set(filtered.map(({working:w})=>w.category||'未分类'));
    const previous=group.value;
    group.replaceChildren(new Option('全部分类',''),...[...categories].map(c=>new Option(c,c)));
    if(categories.has(previous))group.value=previous;
    const words=GrayLibrary.keyOf(el('query').value).split(/\s+/).filter(Boolean);
    const rows=filtered.filter(row=>(!group.value||(row.working.category||'未分类')===group.value)&&matchesQuery(row,words));
    if(planning)rows.sort((a,b)=>(a.plan.due-b.plan.due)*(order.value==='latest'?-1:1));
    else rows.sort(({working:a},{working:b})=>{
      if(el('order').value==='name')return a.title.localeCompare(b.title,'zh');
      return (el('order').value==='priority'&&b.priority-a.priority)||b.date.localeCompare(a.date);
    });
    const fragment=document.createDocumentFragment();
    for(const {working:w,preview,deleted,review,byline,mine,plan} of rows){
      const title=w.title.trim()||'未命名草稿';
      const row=make('div','','am-grid am-row');row.dataset.id=w.id;
      const check=make('input','');check.type='checkbox';check.value=w.id;check.setAttribute('aria-label','选择 '+title);
      check.onchange=()=>{if(check.checked)selected.add(w.id);else selected.delete(w.id);selection()};
      const info=make('div','','am-article');
      const thumb=thumbnail(w);
      const copy=make('div','');
      const edit=async()=>{if(!online)editor.open(w);else if(!await editor.enter(w))return;show(false)};
      copy.append(deleted?make('strong',title):button(title,edit,'open'),make('small',(byline?byline+' · ':'')+(w.tags.join('   /   ')||'未添加标签')));
      if(online&&!deleted){
        const item=library.rows.get(w.id);
        const label=online.accessLabel(item);
        const access=button(label,()=>online.protection(w.id,editor,render).catch(error=>editor.status(error.message,true)),'protection');
        access.setAttribute('aria-label',title+' · 阅读权限 · '+label);
        access.toggleAttribute('data-locked',item.protected);
        access.disabled=!mine&&!library.admin;
        copy.lastChild.prepend(access);
        if(plan){
          const stamp=online.beijing(plan.due).replace('T',' ');
          const revise=button(stamp+' · '+(plan.failed?'重设':'改期'),()=>online.schedule(w.id,editor,render).catch(e=>editor.status(e.message,true)),'reschedule');
          revise.title='北京时间 · '+online.planLabel(plan);copy.append(revise);
        }
      }
      info.append(thumb,copy);
      const badge=make('span',deleted?'已删除':!preview?'草稿':preview===w?'已展示':'有修改','am-status');
      if(online){if(plan){badge.textContent=plan.failed?'排期失败':'已排期';badge.title=online.planLabel(plan)}else if(review)badge.textContent='待审核';else if(!deleted&&preview===w)badge.textContent='已发布'}
      badge.dataset.state=plan?(plan.failed?'trash':'pending'):review?'review':deleted?'trash':!preview?'draft':preview===w?'live':'pending';
      const priority=deleted||online&&!library.admin?make('span',w.priority):button(w.priority?String(w.priority).padStart(2,'0'):'普通',()=>ask('priority',[w.id]),'priority');
      priority.classList.add('am-rank');if(w.priority)priority.classList.add('raised');
      const actions=make('div','','am-actions');
      if(deleted)actions.append(button('恢复',()=>ask('restore',[w.id]),'restore'),button('彻底删除',()=>ask('purge',[w.id]),'purge'));
      else {
        actions.append(button(review&&!mine?'审阅':'编辑',edit,'edit'));
        if(planning)actions.append(button('取消',()=>ask('unschedule',[w.id]),'unschedule'));
        else if(choices([w.id]).includes('trash'))actions.append(button('删除',()=>ask('trash',[w.id]),'trash'));
        else if(review)actions.append(button(mine?'撤回':'退回',()=>ask('return',[w.id]),'return'));
      }
      row.append(check,info,make('span',w.category||'未分类','am-category'),badge,priority,make('time',w.date.replaceAll('-','.')),actions);
      fragment.append(row);
    }
    list.replaceChildren(fragment);
    if(!rows.length)list.append(make('p',filtered.length?'没有符合条件的文章，请调整搜索词或分类。':planning?(order.value==='failed'?'暂无失败的排期。':'暂无发布排期。'):filter==='trash'?'回收站为空。':'这里还没有文章。','am-empty'));
    el('total').textContent='共 '+rows.length+' 篇';

    selection();
  }
  function ask(action,ids){
    operation=action;targets=ids;
    const first=library.rows.get(ids[0]).working;
    el('operation-title').textContent=actions[action];
    const subject=ids.length===1?'《'+(first.title||'未命名草稿')+'》':'选中的 '+ids.length+' 篇文章';
    el('explain').textContent=subject+'。'+fields[action];
    const plans=online&&ids.filter(id=>library.rows.get(id).plan).length;
    if(plans&&action!=='unschedule')el('explain').textContent+=` 此操作将取消 ${plans} 篇文章的原排期。`;
    if(online&&action==='publish'){
      const rows=ids.map(id=>library.rows.get(id));
      const locked=rows.filter(r=>r.protected).length,release=rows.filter(r=>r.liveProtected&&!r.protected).length;
      el('explain').textContent+=' 公开 '+(rows.length-locked)+' 篇，密码保护 '+locked+' 篇。'+(release?'其中 '+release+' 篇将解除保护，正文、图片和讨论将公开。':'');
    }
    el('validation').textContent='';
    value.hidden=!['priority','category','tags'].includes(action);
    value.type=action==='priority'?'number':'text';value.min='0';value.max='99';
    value.placeholder={priority:'0 – 99',category:'输入新分类或选择已有分类',tags:'输入一个或多个标签'}[action]||'';
    value.value=ids.length===1&&action==='priority'?first.priority:'';
    el('apply').dataset.action=action;
    el('apply').textContent=actions[action];
    dialog.showModal();
    if(!value.hidden)value.focus();else el('cancel').focus();
  }
  attachSuggestions(value,library,()=>['category','tags'].includes(operation)?operation:null,choice=>{value.value=choice});
  async function apply(){
    const v=value.value.trim();
    const rows=new Map(library.rows);
    if(operation==='priority'&&!/^\d{1,2}$/.test(v))throw Error('请输入 0 至 99 的整数');
    if(operation==='category'&&!v)throw Error('请输入分类');
    if(operation==='tags'&&!GrayLibrary.tags(v).length)throw Error('请至少输入一个标签');
    if(online){
      el('apply').disabled=true;
      try{await online.change(operation,targets,operation==='priority'?Number(v):operation==='tags'?GrayLibrary.tags(v):v,undefined,{confirmPublic:operation==='publish'})}
      finally{el('apply').disabled=false}
      const current=library.rows.get(editor.active());
      const next=current&&!current.deleted?current:[...library.rows.values()].find(row=>!row.deleted);
      dialog.close();editor.select(next?.working);show(true);
      editor.status('已完成'+actions[operation]+' · '+targets.length+' 篇');return;
    }
    for(const id of targets){
      const row={...rows.get(id)};
      if(operation==='purge'){
        if(!row.deleted)throw Error('只能彻底删除回收站中的文章');
        rows.delete(id);continue;
      }
      if(operation==='publish'){
        if(!row.working.title.trim())throw Error('请先填写所有选中文章的标题');
        row.preview=row.working;
      }else if(operation==='withdraw')row.preview=null;
      else if(operation==='trash'||operation==='restore')row.deleted=operation==='trash';
      else {
        const applyField=data=>({...data,[operation]:operation==='priority'?Number(v):operation==='tags'?GrayLibrary.tags([...data.tags,...GrayLibrary.tags(v)]):v});
        // Update only the selected field on each version. Keep private edits private.
        const current=row.working;
        row.working=applyField(current);
        if(row.preview)row.preview=row.preview===current?row.working:applyField(row.preview);
      }
      rows.set(id,row);
    }
    const id=editor.active();
    const next=rows.has(id)&&!rows.get(id).deleted?id:[...rows].find(([,row])=>!row.deleted)?.[0];
    GrayLibrary.commit(library,rows,next);
    dialog.close();
    editor.open(next?rows.get(next).working:null);
    show(true);
    editor.status(`已完成${actions[operation]} · ${targets.length} 篇`);
  }
  el('apply').onclick=async()=>{try{await apply()}catch(e){el('validation').textContent=e.name==='QuotaExceededError'?'存储空间已满，操作未保存。':e.message}};
  value.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&!e.defaultPrevented)el('apply').click()});
  el('cancel').onclick=el('cancel-x').onclick=()=>dialog.close();
  for(const tab of tabs)tab.onclick=()=>{
    const direction=tabs.indexOf(tab)-tabs.findIndex(item=>item.dataset.filter===filter);
    if(tab.dataset.filter==='plans'&&filter!=='plans'){
      order.replaceChildren(new Option('最早发布优先','earliest'),new Option('最晚发布优先','latest'),new Option('仅排期失败','failed'));
      order.setAttribute('aria-label','排期排序与筛选');
    }else if(filter==='plans'&&tab.dataset.filter!=='plans'){
      order.replaceChildren(...regularOrder);order.setAttribute('aria-label','排序方式');
    }
    filter=tab.dataset.filter;group.value='';el('query').value='';render();
    if(direction)root.dispatchEvent(new CustomEvent('ga:filter',{detail:Math.sign(direction)}));
  };
  selectAll.onchange=()=>{selected=new Set(selectAll.checked?[...list.querySelectorAll('input')].map(c=>c.value):[]);selection()};
  el('unselect').onclick=()=>{selected.clear();selection()};
  el('query').oninput=group.onchange=el('order').onchange=render;
  el('manage-toggle').onclick=async()=>{
    if(online&&!panel.hidden){
      if(await editor.enter(library.rows.get(editor.active())?.working))show(false);
    }else if(online?await editor.flush():editor.flush())show(panel.hidden);
  };
  el('delete').onclick=async()=>{if(online?await editor.flush():editor.flush())ask('trash',[editor.active()])};
  el('create').onclick=()=>{show(false);el('new').click()};
  return {show};
}
