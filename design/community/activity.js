// Loaded only for inbox, personal history and report records.
export function render(list,view,data,{api,avatar,personButton,button,node,sheet,root,refresh,pager,turn}){
  const mine=view==='my-comments',inbox=view==='messages',reports=view==='moderation';
  const link=(label,view,cls='gu-text')=>{
    const a=node('a',label,cls);a.href='/#'+view;a.dataset.view=view;return a;
  };
  const target=(item,label,cls)=>{
    const a=node('a',label,cls);a.href='/posts/'+item.post+'/'+(item.no?'#comment-'+item.no:'');
    if(Object.hasOwn(GrayPublic.articles,item.post)){
      a.dataset.article=item.post;if(item.no)a.dataset.comment=item.no;
    }
    return a;
  };
  const date=at=>{
    const time=node('time',new Date(at).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}));
    time.dateTime=new Date(at).toISOString();return time;
  };
  const bar=node('div','','gu-tools'),feed=node('div','','gu-feed');
  list.replaceChildren(bar);
  const top=pager(data.page,turn);if(top)list.append(top);
  list.append(feed);
  if(top)list.append(pager(data.page,turn));
  if(inbox&&data.remaining)bar.append(node('span','还有 '+data.remaining+' 条未读通知','gu-remaining'));
  if(inbox&&data.user.role==='owner'){
    const review=link('举报记录','moderation','aw-btn');
    review.append(node('b',data.user.reviewCount));bar.append(review);
  }
  if(inbox)bar.append(link('我的评论','my-comments','aw-btn'));
  if(inbox){
    for(const r of data.requests){
      const line=node('div','','gu-line'),text=node('div','');text.append(node('strong',r.name+' 申请写作权限'),node('p',r.text));
      const actions=node('div','','gu-buttons');
      for(const approve of [false,true])actions.append(button(approve?'批准':'拒绝',async()=>{
        const done=await sheet(root,{title:approve?'批准写作申请？':'拒绝写作申请？',caption:r.name+'　·　'+r.text,confirm:approve?'批准':'拒绝',submit:()=>api('decide',{id:r.id,approve})});
        if(done)await refresh();
      }));
      line.append(avatar(r),text,actions);feed.append(line);
    }
  }
  function action(item,label,op){
    return button(label,async()=>{
      const done=await sheet(root,{title:label+'？',caption:item.text||'此操作将移除这条记录。',confirm:label,
        submit:()=>op==='remove'?api('remove',{no:item.no}):api('moderate',{no:item.no,action:op})});
      if(done)await refresh();
    },'gu-text');
  }
  function card(item){
    const row=node('article','','gu-event'),main=node('div','','gu-event-main'),head=node('div','','gu-event-head');
    const actions=node('div','','gu-event-actions');
    if(item.unread)head.append(node('span','新','gu-fresh'));
    const like=item.kind==='like',articleLike=like&&!item.no;
    if(!item.no&&!like){
      head.append(node('b','系统消息'),date(item.at));main.append(head,node('p',item.text));
      row.append(node('i','','gu-signal'),main);return row;
    }
    if(item.state==='locked'){
      row.dataset.record=item.no;
      head.append(node('b',articleLike?'受保护的文章':'受保护的讨论'),date(item.at));
      main.append(head,target(item,item.title,'gu-origin'),node('p',articleLike?'解锁后可查看文章。':'解锁文章后可查看讨论内容。'));
      actions.append(target(item,'解锁查看 ↗','gu-text gu-locate'));
      row.append(node('i','','gu-signal'),main,actions);return row;
    }
    const live=item.state==='published',reply=!!item.reply;
    row.dataset.record=item.no;
    if(inbox){
      const label=like?' 赞了你的'+(articleLike?'文章':reply?'回复':'评论'):(reply?' 回复了你的评论':' 评论了你的文章');
      if(item.publicId){row.classList.add('gu-with-person');head.append(personButton(item),node('b',label))}
      else{row.append(avatar(item));head.append(node('b',item.name+label))}
    }else if(reports){
      row.append(avatar(item));head.append(node('b',item.name),node('span',live?'收到举报':'已隐藏','gu-status'));
    }else{
      row.append(node('i','','gu-signal'));
      head.append(node('b',item.state==='unavailable'?'文章已下架':reply?'我的回复':'我的评论'));
      if(item.state==='hidden')head.append(node('span','已隐藏','gu-status'));
    }
    head.append(date(item.at));main.append(head);
    if(item.title)main.append(live?target(item,item.title,'gu-origin'):node('strong',item.title,'gu-origin'));
    if(item.text)main.append(node('p',item.text));
    if(reply&&!like&&item.state!=='unavailable')main.append(node('small',item.parent?'回复 '+item.parent.name+'　/　'+item.parent.text:'原评论已不可见','gu-quote'));
    if(live)actions.append(target(item,articleLike?'查看文章 ↗':reply?'定位回复 ↗':'定位评论 ↗','gu-text gu-locate'));
    if(mine)actions.append(action(item,'删除','remove'));
    if(reports){
      if(live){
        main.append(node('small',(item.reportCount??item.reports.length)+' 次举报　·　'+[...new Set(item.reports)].join('、'),'gu-quote'));
        actions.append(action(item,'保留','keep'),action(item,'隐藏','hide'));
      }else actions.append(action(item,'恢复','restore'));
    }
    row.append(main,actions);return row;
  }
  const items=inbox?data.notes:data.items;
  function show(filter){
    if(!inbox)feed.replaceChildren();
    for(const item of items)if(filter(item))feed.append(card(item));
    if(!feed.childElementCount)feed.append(node('p',inbox?'暂时没有新消息。':reports?'暂无相关评论举报。':'这里还没有评论。','gu-line'));
  }
  if(reports&&data.introductions?.length){
    const pending=node('section','');pending.append(node('h3','待审简介'));
    list.prepend(pending,node('h3','评论举报'));
    for(const intro of data.introductions){
      const line=node('div','','gu-line'),actions=node('div','','gu-buttons');
      line.append(node('b',intro.name+' · 简介举报'),node('p',intro.body),actions);
      for(const clear of [false,true])actions.append(button(clear?'清除简介':'保留',async()=>{
        const done=await sheet(root,{title:clear?'清除这段介绍？':'保留这段介绍？',caption:intro.body,submit:()=>api('decide-bio',{revision:intro.revision,clear})});
        if(done)await refresh();
      }));
      pending.append(line);
    }
  }
  if(inbox)show(()=>true);
  else{
    const filters=mine?[['全部',()=>true],['评论',item=>!item.reply],['回复',item=>item.reply]]:
      [['全部',()=>true],['已举报',item=>item.state==='published'],['已隐藏',item=>item.state==='hidden']];
    const active=Number(list.dataset.filter||0);
    const tabs=node('div','','gu-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','筛选记录');
    for(const [index,[label,filter]] of filters.entries()){
      const tab=node('button',label);tab.type='button';tab.setAttribute('aria-pressed',String(index===active));
      tab.append(node('b',data.page?.counts[index]??items.filter(filter).length));
      tab.onclick=()=>{
        if(data.page){if(active!==index)return turn({filter:String(index)});return}
        for(const el of tabs.children)el.setAttribute('aria-pressed',String(el===tab));
        list.dataset.filter=index;show(filter);
      };tabs.append(tab);
    }
    bar.append(tabs,link(mine?'返回个人主页':'返回消息通知',mine?'me':'messages'));
    show(data.page?()=>true:filters[active][1]);
  }
}
