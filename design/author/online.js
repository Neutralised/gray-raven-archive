// Loaded only by the authenticated studio. No private record is written to localStorage.
window.GrayStudio=(()=>{
  const el=id=>document.getElementById(id);
  const roles={owner:'站长',editor:'编辑',author:'作者'};
  const library={rows:new Map(),terms:{category:[],tags:[]}};
  let busy=false;
  async function api(route,input,signal){
    const response=await fetch('/api/'+route,input?{method:'POST',headers:{'Content-Type':'application/json','X-Gray-Studio':'1'},body:JSON.stringify({...input,studioUser:library.user?.id})}:{signal,credentials:'include'}).catch(()=>{throw Object.assign(Error('网络中断，请检查连接并重试。'),{network:true})});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'连接失败，请重试');
    return data;
  }
  function storage(info){
    if(!info||!el('storage'))return;
    const mib=n=>+(n/1048576).toFixed(2);
    el('storage').textContent='图片空间 '+(info.used&&mib(info.used)===0?'<0.01':mib(info.used))+' / '+mib(info.limit)+' MiB';
  }
  function normalize(row){
    row.preview=row.synced?row.working:row.preview||null;
    return row;
  }
  function release(id){
    const row=library.rows.get(id);
    if(!row||row.working.body===undefined)return;
    const {body,image,description,...summary}=row.working;
    row.working=summary;
    normalize(row);
  }
  async function detail(id){
    const row=library.rows.get(id);
    const item=await api('article?id='+encodeURIComponent(id),null,AbortSignal.timeout(15000));
    if(item.userId!==library.user.id||item.version!==row.version||row!==library.rows.get(id))
      throw Error('账号或文章版本已变化，请刷新后再打开。');
    if(row.preview===row.working)row.preview=item.working;
    return row.working=item.working;
  }
  function apply(payload){
    storage(payload.storage);
    const {user,team,members,items}=payload;
    Object.assign(library,{user,team,members,admin:user.role==='owner',author:user.role==='author'});
    library.rows=new Map(items.map(row=>[row.working.id,normalize(row)]));
  }
  let parser;
  function preview(){
    if(!parser)parser=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='author/preview.js';
      script.onload=()=>typeof renderDraft==='function'?resolve(renderDraft):script.onerror();
      script.onerror=()=>{parser=null;script.remove();reject(Error('预览资源未加载，编辑后重试'))};
      document.head.append(script);
    });
    return parser;
  }
  async function load(){
    const main=document.querySelector('.aw-main');main.inert=true;
    try{apply(await api('library'))}catch(e){el('identity').textContent=e.message;throw e}
    main.inert=false;
    el('scope').textContent=library.team?'TEAM  /  协作空间':'PRIVATE  /  私人空间';
    const role=roles[library.user.role];
    el('identity').textContent=library.user.name===role?role:library.user.name+' · '+role;
    el('members').hidden=!library.admin||!library.team;
    el('priority').disabled=!library.admin;
    document.querySelector('[data-filter=review]').hidden=!library.team;
    return library;
  }
  async function change(action,ids,value,data,options={}){
    if(busy)throw Error('正在保存，请稍后重试');
    const targets=ids.map(id=>({id,version:library.rows.get(id)?.version||0}));
    busy=true;
    try{
      // Only update records in this operation. Keep other local versions for conflict checks.
      const compact=action==='save'&&!!options.saveMode;
      const reuseCover=compact&&data.style==='custom'&&!!data.image&&
        data.image.src===library.rows.get(data.id)?.working.image?.src;
      const payload=reuseCover?{...data,image:null}:data;
      const {items,storage:usage}=await api('change',{action,targets,value,data:payload,...options,reuseCover});
      storage(usage);
      for(const id of ids)if(!items.some(row=>row.working.id===id))library.rows.delete(id);
      for(const row of items){
        const id=row.working.id,previous=library.rows.get(id);
        if(compact){
          row.working.body=data.body;
          if(reuseCover)row.working.image=data.image;
        }
        if(previous&&['schedule','unschedule','return','protection'].includes(action))row.working=previous.working;
        library.rows.set(id,normalize(row));
      }
    }finally{busy=false}
  }
  const beijing=at=>new Date(at+8*3600000).toISOString().slice(0,16);
  const planLabel=plan=>plan.failed?'排期失败，请重新设置':beijing(plan.due).replace('T',' ')+' 发布（北京时间）';
  function refresh(row,dirty){
    const control=el('protection');
    control.disabled=!!row&&!row.mine&&!library.admin;
    control.textContent='阅读权限 · '+(row?.protected?'密码保护':'公开');
    control.toggleAttribute('data-locked',!!row?.protected);
    el('versions').hidden=!row||(!row.mine&&!library.admin);
    el('delete').hidden=!library.admin&&!!row&&(!row.mine||!!row.preview);
    el('undo-review').hidden=!row?.review||dirty;
    el('undo-review').textContent=row?.mine?'撤回投稿':'退回工作稿';
    el('publish').hidden=!!(row?.review&&library.author&&!dirty);
    el('visibility').textContent=row?.review&&!dirty?'等待审核':!row?.preview?'私人草稿':row.preview===row.working&&!dirty?'公开版本已同步':'工作稿有修改，访客仍可阅读上次发布的版本';
    if(row?.accessChanged)el('visibility').textContent=accessLabel(row)+' · '+(row.review?'待审核':'发布后生效');
    else if(row?.liveProtected&&row.preview===row.working&&!dirty)el('visibility').textContent='已发布 · 需要阅读密码';
    el('schedule').hidden=!library.admin||!row||row.review||row.liveProtected&&!row.protected;
    el('schedule').textContent=row?.plan?'管理排期':'定时发布';
    if(row?.plan)el('visibility').textContent=dirty?'保存修改将取消原排期':planLabel(row.plan);
    el('publish').textContent=library.author?'提交审核':row?.review?'审核并发布':row?.preview?'更新发布':'发布文章';
  }
  async function confirmChange(title,confirmLabel){
    if(!document.querySelector('[data-account]'))return confirm(title);
    const {sheet}=await import('/shared/sheet.js');
    return sheet(document.getElementById('gray-archive-preview'),{title,confirm:confirmLabel,submit:()=>true});
  }
  function accessLabel(row){
    if(row.accessChanged)return row.liveProtected?(row.protected?'密码已修改':'将解除保护'):'将启用密码';
    return row.protected?'密码保护':'公开';
  }
  async function protection(id,editor,done){
    if(!id||!await editor.flush())return;
    const row=library.rows.get(id);
    if(!row||(!row.mine&&!library.admin))return;
    const {sheet}=await import('/shared/sheet.js');
    const locked=row.protected;
    const caption=(row.preview?'线上版本'+(row.liveProtected?'需要密码':'公开可读')+'。':'')+'保存后仅修改工作稿，发布后生效。'+(row.review?'本次修改将结束审核。':'')+(row.plan?'保存将取消原排期。':'');
    const completed=await sheet(el('gray-archive-preview'),{title:'阅读权限',caption,
      content:'<div class="gs-modes" role="group" aria-label="访问方式"><button type="button" data-mode="password">'+(locked?'修改密码':'密码保护')+'</button><button type="button" data-mode="public">'+(locked?'解除保护':'公开阅读')+'</button></div>'+
        '<input type="password" name="password" placeholder="新阅读密码 · 8 至 128 个字符" aria-label="新阅读密码" maxlength="128" autocomplete="new-password" required autofocus>'+
        '<input type="password" name="repeat" placeholder="再次输入阅读密码" aria-label="再次输入阅读密码" maxlength="128" autocomplete="new-password" required>'+
        '<p class="gs-advice"></p>',confirm:'保存设置',
      setup(form){
        const modes=form.querySelectorAll('[data-mode]');
        function select(mode){
          const open=mode==='public';form.dataset.mode=mode;
          for(const choice of modes)choice.setAttribute('aria-pressed',String(choice.dataset.mode===mode));
          for(const input of form.querySelectorAll('input'))input.disabled=input.hidden=open;
          form.querySelector('.gs-error').textContent='';
          form.querySelector('.gs-advice').textContent=open?'公开发布后，任何人都可以查看正文、图片和讨论。':'标题和日期仍会公开。请自行保管密码，保存后无法查看原文。';
          form.querySelector('[type=submit]').disabled=open&&!locked;
        }
        for(const choice of modes)choice.onclick=()=>select(choice.dataset.mode);
        select('password');
      },
      async submit({password,repeat},form){
        const mode=form.dataset.mode;
        if(mode==='password'&&password!==repeat)throw Error('两次输入的密码不同。');
        await change('protection',[id],mode,undefined,{password});
        return true;
      }});
    if(completed){
      refresh(library.rows.get(editor.active()),editor.dirty());done?.();
      editor.status('已保存阅读权限，发布后生效');
    }
  }
  async function schedule(id,editor,doneEditing){
      if(!await editor.flush())return;
      const row=library.rows.get(id);if(!row)return;
      const {sheet}=await import('/shared/sheet.js');
      const done=await sheet(el('gray-archive-preview'),{title:row.plan?'管理排期':'定时发布',
        caption:`《${row.working.title}》将按当前工作稿${row.protected?'加密发布':'公开发布'}。保存内容修改或调整阅读权限将取消排期。`,
        content:'<label>发布时间 · 北京时间（UTC+8）<input name="when" type="datetime-local" required></label>'+
          (row.plan?'<label class="gs-unschedule"><input type="checkbox" name="remove"> 取消此次排期，保留工作稿</label>':''),
        setup(form){
          const {when,remove}=form.elements;
          when.value=beijing(row.plan?.due||Date.now()+3600000);
          if(remove)remove.onchange=()=>{when.disabled=remove.checked};
        },confirm:'确认设置',async submit({when,remove}){
          await change(remove?'unschedule':'schedule',[id],remove?null:Date.parse(when+':00+08:00'));
          return remove?'已取消排期':'已设置定时发布';
        }});
      if(done){refresh(library.rows.get(editor.active()),false);doneEditing?.();editor.status(done)}
  }
  function setup(editor){
    const dialog=el('access'),list=el('access-list'),feedback=el('access-feedback');
    const attempt=fn=>async()=>{feedback.textContent='';try{await fn()}catch(e){feedback.textContent=e.message;editor.status(e.message,true)}};
    const button=(label,fn)=>{const b=document.createElement('button');b.className='aw-link';b.textContent=label;b.onclick=attempt(fn);return b};
    function line(text,...actions){
      const div=document.createElement('div'),span=document.createElement('span');div.className='gs-member';
      span.textContent=text;div.append(span,...actions);list.append(div);
    }
    let view=0;
    dialog.addEventListener('close',()=>{view++;list.replaceChildren()});
    const open=(name,invite)=>{view++;el('access-title').textContent=name;el('invite').hidden=!invite;list.replaceChildren();dialog.showModal()};
    function members(){
      list.replaceChildren();
      for(const {id,name,role} of library.members){
        line(`${name} · ${roles[role]}　#${id}`,button('调整',()=>{
          el('member-id').value=id;el('member-name').value=name;el('member-role').value=role;
        }),button('移除',async()=>{
          if(!await confirmChange(`移除 ${name} 的访问权限并结束会话？`,'移除'))return;
          await grant({id,role:'revoke'});
        }));
      }
      if(!list.childElementCount)line('尚未邀请其他成员。');
    }
    async function grant(input){
      const payload=await api('members',input);
      library.members=payload.members;members();
      el('member-id').value=el('member-name').value='';
    }
    el('schedule').onclick=attempt(()=>schedule(editor.active(),editor));
    el('protection').onclick=attempt(()=>protection(editor.active(),editor));
    el('grant').onclick=attempt(()=>grant({id:el('member-id').value.trim(),name:el('member-name').value.trim(),role:el('member-role').value}));
    el('members').onclick=attempt(()=>{open('成员管理',true);members()});
    el('close-access').onclick=()=>dialog.close();
    el('versions').onclick=attempt(async()=>{
      if(!await editor.flush())return;
      const id=editor.active();open('版本历史',false);
      const token=view,versions=await api('history?id='+id);
      if(!dialog.open||token!==view)return;
      const compareVersion=async entry=>{
        const ticket=++view;
        const [{compare},{previous,coverChanged,currentVersion}]=await Promise.all([
          import('./compare.js'),api('history?id='+id+'&version='+entry.version)]);
        if(!dialog.open||ticket!==view)return;
        const row=library.rows.get(id);
        if(currentVersion!==row.version)throw Error('工作稿已变化，请刷新页面。');
        list.replaceChildren();
        line(`V${entry.version} → V${row.version}`,button('返回列表',historyList),button('恢复到工作稿',async()=>{
          await change('rollback',[id],entry.version);editor.open(library.rows.get(id).working);dialog.close();editor.status('已恢复工作稿，公开内容未变');
        }));
        list.append(compare(previous,row.working,coverChanged));
        const note=document.createElement('p');note.textContent='恢复仅更新工作稿，保留优先级和阅读权限。'+(row.plan?'恢复将取消排期。':'');list.append(note);
      };
      function historyList(){
        list.replaceChildren();feedback.textContent='';
        for(const entry of versions)line('V'+entry.version+'　'+(entry.title||'未命名草稿'),button('对比工作稿',()=>compareVersion(entry)));
        if(!versions.length)line('还没有更早的版本。');
      }
      historyList();
    });
    el('undo-review').onclick=attempt(async()=>{
      const id=editor.active();
      if(!await confirmChange('结束本次审核并保留工作稿？','结束审核'))return;
      await change('return',[id]);editor.afterReview(id,'已结束审核');
    });
    el('logout').onclick=attempt(async()=>{if(await editor.flush()){await api('logout',{});location.replace('/')}});
    el('insert-image').onclick=()=>el('upload').click();
    el('upload').onchange=attempt(async()=>{
      const file=el('upload').files[0];el('upload').value='';if(!file)return;
      if(file.size>2097152)throw Error('请选择 2 MiB 以内的图片');
      const id=editor.active();
      const src=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)});
      const image=new Image();image.src=src;await image.decode();
      const {name,storage:usage}=await api('upload',{image:{src}});
      storage(usage);
      if(editor.active()!==id||el('gray-archive-preview').inert||el('gray-archive-preview').hasAttribute('data-manage'))return;
      insert(name);
    });
    function insert(name){
      const field=el('body');
      const cover=/^\s*<iframe\s+[^>]*music\.163\.com\/outchain\/player\?/i.test(field.value.slice(field.selectionEnd));
      const text=cover?'\n\n![专辑封面](/media/'+name+')\n\n':'\n![插图](/media/'+name+')\n';
      field.setRangeText(text,field.selectionStart,field.selectionEnd,'end');
      field.dispatchEvent(new Event('input'));field.focus();
    }
    el('media-library').onclick=attempt(async()=>{
      if(!await editor.flush())return;
      open('图片库',false);
      const pages=[''];
      async function browse(){
        const ticket=++view,{items,more}=await api('media?before='+pages.at(-1));
        if(!dialog.open||ticket!==view)return;
        list.replaceChildren();feedback.textContent='';
        const actions=[];
        if(pages.length>1)actions.push(button('上一页',()=>{pages.pop();return browse()}));
        if(more)actions.push(button('下一页',()=>{pages.push(items.at(-1).cursor);return browse()}));
        line('我的正文图片 · 第 '+pages.length+' 页',...actions);
        if(!items.length)line('本页暂无图片，请先在写作台上传。');
        const grid=document.createElement('div');grid.className='gs-gallery';list.append(grid);
        for(const {name,bytes} of items){
          const card=document.createElement('div'),img=new Image(),caption=document.createElement('small');
          img.src='/studio/media/'+name;img.alt=name.slice(0,8);img.loading='lazy';img.decoding='async';
          caption.textContent=name.split('.').at(-1).toUpperCase()+' · '+Math.ceil(bytes/1024)+' KiB';
          card.append(img,caption,button('插入',()=>{dialog.close();insert(name)}),button('删除',async()=>{
            if(!await confirmChange('永久删除这张图片？仍被文章或历史版本引用的图片会保留。','删除图片'))return;
            const result=await api('media',{name});storage(result.storage);
            if(view!==ticket)return;
            if(items.length===1&&pages.length>1)pages.pop();await browse();
          }));grid.append(card);
        }
      }
      await browse();
    });
    window.addEventListener('beforeunload',event=>{if(busy||editor.dirty()){event.preventDefault();event.returnValue=true}});
    window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  }
  return {load,preview,detail,release,setup,change,refresh,protection,accessLabel,confirmChange,planLabel,schedule,beijing};
})();
