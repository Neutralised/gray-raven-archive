// Loaded only by the authenticated studio. No private record is written to localStorage.
window.GrayStudio=(()=>{
  const el=id=>document.getElementById(id);
  const roles={owner:'站长',editor:'编辑',author:'作者'};
  const library={rows:new Map(),terms:{category:[],tags:[]}};
  let busy=false;
  async function api(route,input){
    const response=await fetch('/api/'+route,input?{method:'POST',headers:{'Content-Type':'application/json','X-Gray-Studio':'1'},body:JSON.stringify(input)}:{});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'连接失败，请重试');
    return data;
  }
  function storage(info){
    if(!info||!el('storage'))return;
    const mib=n=>+(n/1048576).toFixed(2);
    el('storage').textContent='图片空间 '+(info.used&&mib(info.used)===0?'<0.01':mib(info.used))+' / '+mib(info.limit)+' MiB';
  }
  function apply(payload){
    storage(payload.storage);
    const {user,team,members,items}=payload;
    Object.assign(library,{user,team,members,admin:user.role==='owner',author:user.role==='author'});
    library.rows=new Map(items.map(row=>{
      if(!row.accessChanged&&JSON.stringify(row.preview)===JSON.stringify(row.working))row.preview=row.working;
      return [row.working.id,row];
    }));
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
      const {items,storage:usage}=await api('change',{action,targets,value,data,...options});
      storage(usage);
      for(const id of ids)if(!items.some(row=>row.working.id===id))library.rows.delete(id);
      for(const row of items){
        if(!row.accessChanged&&JSON.stringify(row.preview)===JSON.stringify(row.working))row.preview=row.working;
        library.rows.set(row.working.id,row);
      }
    }finally{busy=false}
  }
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
    const caption=(row.preview?'线上版本'+(row.liveProtected?'需要密码':'公开可读')+'。':'')+'保存后仅修改工作稿，发布后生效。'+(row.review?'本次修改将结束审核。':'');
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
  function setup(editor){
    const dialog=el('access'),list=el('access-list'),feedback=el('access-feedback');
    const attempt=fn=>async()=>{feedback.textContent='';try{await fn()}catch(e){feedback.textContent=e.message;editor.status(e.message,true)}};
    const button=(label,fn)=>{const b=document.createElement('button');b.className='aw-link';b.textContent=label;b.onclick=attempt(fn);return b};
    function line(text,...actions){
      const div=document.createElement('div'),span=document.createElement('span');div.className='gs-member';
      span.textContent=text;div.append(span,...actions);list.append(div);
    }
    const open=(name,invite)=>{el('access-title').textContent=name;el('invite').hidden=!invite;list.replaceChildren();dialog.showModal()};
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
    el('protection').onclick=attempt(()=>protection(editor.active(),editor));
    el('grant').onclick=attempt(()=>grant({id:el('member-id').value.trim(),name:el('member-name').value.trim(),role:el('member-role').value}));
    el('members').onclick=attempt(()=>{open('成员管理',true);members()});
    el('close-access').onclick=()=>dialog.close();
    el('versions').onclick=attempt(async()=>{
      if(!await editor.flush())return;
      const id=editor.active();open('版本历史',false);
      const versions=await api('history?id='+id);
      for(const entry of versions)line('V'+entry.version+'　'+(entry.title||'未命名草稿'),button('恢复到工作稿',async()=>{
        await change('rollback',[id],entry.version);editor.open(library.rows.get(id).working);dialog.close();editor.status('已恢复工作稿，公开内容未变');
      }));
      if(!versions.length)line('还没有更早的版本。');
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
      if(editor.active()!==id)return;
      const field=el('body');
      const cover=/^\s*<iframe\s+[^>]*music\.163\.com\/outchain\/player\?/i.test(field.value.slice(field.selectionEnd));
      const text=cover?'\n\n![专辑封面](/media/'+name+')\n\n':'\n![插图](/media/'+name+')\n';
      field.setRangeText(text,field.selectionStart,field.selectionEnd,'end');
      field.dispatchEvent(new Event('input'));field.focus();
    });
    window.addEventListener('beforeunload',event=>{if(busy||editor.dirty()){event.preventDefault();event.returnValue=true}});
    window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  }
  return {load,setup,change,refresh,protection,accessLabel,confirmChange};
})();
