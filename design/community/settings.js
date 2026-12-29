// Only the owner's settings view loads this module and its stylesheet.
const style=document.createElement('link');
style.rel='stylesheet';style.href=new URL('./settings.css',import.meta.url);document.head.append(style);
const groups=[
  ['账号与登录',[
    ['registration','用户注册','离开邀请制后，未使用的邀请码将全部失效。',[['open','开放'],['invite','邀请制'],['closed','关闭']]],
    ['github','GitHub 登录','选择「仅站长」后，其他用户可用站内密码登录，暂时无法绑定 GitHub。',[['linked','已绑定账号'],['owner','仅站长']]]
  ]],
  ['互动与投稿',[
    ['comments','评论、回复与点赞','暂停后仍可查看、举报和删除已有评论。',[['members','登录用户'],['closed','暂停']]],
    ['applications','写作权限申请','暂停后仍可审核或撤回已提交的申请。',[[true,'开放'],[false,'暂停']]]
  ]],
  ['站点访问',[
    ['indexing','搜索引擎收录','禁止收录会向搜索引擎发送 noindex 指令。公开文章仍可通过链接访问。',[[true,'允许'],[false,'禁止']]],
    ['maintenance','维护模式','开启后仅站长可以访问，其他访客将看到维护公告。',[[false,'关闭'],[true,'开启']]]
  ]]
];
export function render(target,saved,{api,root,sheet,button,node,refresh}){
  let draft={...saved},busy=false;
  const panel=node('div','','gu-settings'),bar=node('div','','gu-policy-bar');
  const status=node('span'),invite=node('div','','gu-invite'),result=node('div','','gu-code-result');
  const demo=!root.hasAttribute('data-accounts')||root.hasAttribute('data-simulated');
  const controls=[];
  const operations=root.hasAttribute('data-operations');
  const header=node('section','','gu-ops'),tiles=node('div','','gu-tiles'),stamp=node('p','正在读取…');
  const log=node('details','','gu-log'),summary=node('summary','邀请记录'),list=node('div');
  let ticket=0,shown;
  const date=at=>new Date(at).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  function tile(label,value,hint,warn=false){
    const el=node('div');el.toggleAttribute('data-warn',warn);
    el.append(node('span',label),node('strong',value),node('p',hint));return el;
  }
  async function overview(){
    if(!operations)return;
    const version=++ticket;
    try{
      const {views,failures,budget,backup,now,invites}=await api('operations');
      if(version!==ticket)return;
      stamp.textContent=date(now)+' 更新';
      const warnings=failures>=5;
      tiles.replaceChildren(tile('页面请求',views.toLocaleString(),'近 24 小时 · 含重复访问'),
        tile('登录失败',String(failures),warnings?'近 15 分钟失败较多，请核查':'近 15 分钟 · 含授权失败',warnings));
      if(budget){
        const left=budget.cap-budget.used;
        tiles.append(tile('短信预算',budget.used+' / '+budget.cap,left===0?'已达限额，暂停发送':left<=budget.cap*.2?'余量不足 · 还可请求 '+left+' 次':'近 24 小时 · 含失败请求',left<=budget.cap*.2));
      }
      const state=backup?.state;
      tiles.append(tile('服务器快照',({ok:'正常',missing:'暂无',stale:'已逾期',error:'读取失败'})[state]||'未接入',
        backup?.last?date(backup.last)+' · 共 '+backup.count+' 份':'仅检查服务器自动备份',!!backup&&state!=='ok'));
      const active=invites.filter(i=>i.status==='active');
      if(shown&&!active.some(i=>i.ref===shown))result.replaceChildren();
      summary.textContent=`邀请记录　${active.length} 个可用`;
      list.replaceChildren(node('p','显示可用邀请及近期记录，最多 120 条。原码仅在生成时显示。'));
      for(const item of invites){
        const row=node('div','','gu-log-row'),state=({active:'可用',used:'已使用',expired:'已过期',revoked:'已撤销',inactive:'已失效'})[item.status];
        const number='#'+item.ref.slice(-8).toUpperCase();
        row.append(node('code',number),node('span',state),node('p',date(item.expires-86400000)+' 生成 · '+date(item.expires)+' 到期'));
        if(item.status==='active')row.append(button('撤销邀请',async()=>{
          const done=await sheet(root,{title:'撤销邀请？',caption:`${number} 将立即失效，受邀者即使已收到短信也无法用此邀请注册。`,confirm:'确认撤销',submit:()=>api('operations',{ref:item.ref,revision:saved.revision})});
          if(done&&shown===item.ref)result.replaceChildren();
          await overview();
        }));
        list.append(row);
      }
    }catch(e){if(version===ticket)stamp.textContent='更新失败 · '+e.message}
  }
  if(operations){
    const top=node('div','','gu-policy-row');
    top.append(node('strong','运营概览'),stamp,button('刷新概览',overview));
    log.append(summary,list);header.append(top,tiles,log);panel.append(header);overview();
  }
  const reset=button('撤销更改',()=>{draft={...saved};sync()});
  const reload=button('重新读取',()=>refresh());reload.hidden=true;
  const save=button('保存设置',async()=>{
    if(busy)return;
    const maintenance=draft.maintenance&&!saved.maintenance;
    const revoke=saved.registration==='invite'&&draft.registration!=='invite';
    if(maintenance||revoke){
      const caption=(maintenance?'其他访客将看到维护公告，只有站长能继续访问。':'')+(revoke?'所有未使用的邀请码都会失效。':'');
      if(!await sheet(root,{title:maintenance?'开启维护模式？':'停用邀请制？',caption,confirm:'确认保存',submit:()=>true}))return;
    }
    busy=true;sync('正在保存…');
    try{
      saved=await api('settings',draft);draft={...saved};
      if(saved.registration!=='invite')result.replaceChildren();
      root.dataset.discussion=saved.comments;
      for(const key of ['registration','applications','github'])root.dataset[key]=saved[key];
      busy=false;sync('已保存，设置已生效。');overview();
    }catch(error){busy=false;sync(error.message);reload.hidden=false}
  });
  status.setAttribute('role','status');bar.append(status,reload,reset,save);
  const generate=button('生成邀请码',async()=>{
    busy=true;sync('正在生成…');
    try{
      const {code,expires,ref}=await api('invite',{revision:saved.revision});
      const text=node('code',code),hint=node('small','有效至 '+new Date(expires).toLocaleString('zh-CN',{hour12:false}));
      const copy=button('复制',async()=>{
        try{await navigator.clipboard.writeText(code);hint.textContent='已复制，请单独发送给受邀者。'}
        catch{hint.textContent='请选中邀请码，手动复制。'}
      });
      shown=ref;result.replaceChildren(text,copy,hint);if(ref)result.prepend(node('small','#'+ref.slice(-8).toUpperCase()));overview();busy=false;sync('请在离开此页前复制邀请码。');
    }catch(error){busy=false;sync(error.message)}
  });
  invite.append(node('p','每个邀请码限用一次，24 小时内有效。保存邀请制后即可生成。'),generate,result);
  function sync(message){
    const changes=Object.keys(saved).filter(k=>draft[k]!==saved[k]).length;
    status.textContent=message||(changes?changes+' 项更改尚未保存':saved.maintenance?'维护中 · 仅站长可访问':'设置已同步');
    bar.toggleAttribute('data-dirty',!!changes);
    reset.disabled=save.disabled=busy||!changes;
    generate.disabled=busy||!!changes;invite.hidden=draft.registration!=='invite';
    for(const {input,key,value,disabled} of controls){
      input.checked=draft[key]===value;input.disabled=busy||disabled;
    }
  }
  for(const [i,[title,rows]] of groups.entries()){
    const group=node('section','','gu-policy-group'),heading=node('h2',title),body=node('div');
    heading.prepend(node('small','0'+(i+1)));group.append(heading,body);
    for(const [key,label,description,choices] of rows){
      const row=node('div','','gu-policy-row'),text=node('div'),options=node('div','','gu-policy-options');
      const restricted=root.hasAttribute('data-owner-only')&&['registration','applications','comments','github'].includes(key);
      const disabled=restricted||demo&&key==='maintenance';
      text.append(node('strong',label),node('p',restricted?'当前部署仅允许站长管理，公众互动暂未开放。':disabled?'体验站保留身份切换入口，维护模式仅在正式服务可用。':description));
      options.setAttribute('role','radiogroup');options.setAttribute('aria-label',label);
      for(const [value,name] of choices){
        if(key==='registration'&&value==='open'&&root.hasAttribute('data-phone-signup'))continue;
        const item=node('label'),input=node('input');input.type='radio';input.name=key;input.value=String(value);
        input.onchange=()=>{draft[key]=value;sync()};
        controls.push({input,key,value,disabled});item.append(input,node('span',name));options.append(item);
      }
      row.append(text,options);body.append(row);if(key==='registration')body.append(invite);
    }
    if(title==='站点访问'){
      const row=node('div','','gu-policy-row'),text=node('div'),description=node('p');
      const describe=()=>description.textContent=(root.dataset.background?'自选图片':'默认渐变与等高线')+' · 仅归档时间线使用，单独保存。';
      describe();text.append(node('strong','时间线背景'),description);
      row.append(text,button('更换背景',async()=>{
        const {cropBackground}=await import('./crop.js');
        const result=await cropBackground(root,{sheet,api});
        if(result){root.dataset.background=result.version;describe()}
      }));
      body.append(row);
    }
    panel.append(group);
  }
  if(root.hasAttribute('data-phone-enabled')){
    const section=node('section','','gu-policy-group'),title=node('h2','读者管理'),body=node('div');
    title.prepend(node('small','04'));section.append(title,body);panel.append(section);
    const names={normal:'正常',limited:'限制互动',blocked:'停用'};
    let cursor='',history=[],version=0;
    async function load(){
      const ticket=++version;
      const {budget,items,more}=await api('readers?before='+cursor);
      if(version!==ticket)return;
      const top=node('div','','gu-policy-row'),summary=node('div');
      summary.append(node('strong',`短信请求　${budget.used} / ${budget.cap}`),
        node('p',`近 24 小时，含失败请求。按每条 0.06 元估算，全部送达约 ¥${(budget.used*.06).toFixed(2)}，以云端账单为准。`));
      top.append(summary,button('刷新',load));body.replaceChildren(top);
      if(!items.length)body.append(node('p','暂无普通读者。','gu-policy-row'));
      for(const item of items){
        const row=node('div','','gu-policy-row'),text=node('div'),actions=node('div','','gu-reader-actions');
        text.append(node('strong',item.name+'　#'+item.id),node('p',names[item.state]+' · '+(item.verified?'手机已验证':'未验证手机')));
        for(const state of ['limited','blocked','normal']){
          if(state===item.state||item.state==='blocked'&&state==='limited')continue;
          const label=state==='normal'?'恢复':names[state];
          actions.append(button(label,async()=>{
            const restore=state==='normal';
            const done=await sheet(root,{title:({normal:'恢复读者权限',blocked:'停用读者账号',limited:'限制读者互动'})[state],caption:`${item.name}（#${item.id}） · `+({normal:'申诉复核通过后恢复权限，需要重新登录。',limited:'将暂停发言、点赞及资料修改。',blocked:'将退出所有设备并禁止登录，保留号码绑定。'})[state],
              content:restore?'':'<select name="reason" aria-label="处置事由" required><option value="">请选择处置事由</option><option value="spam">垃圾信息</option><option value="abuse">攻击或骚扰</option><option value="privacy">泄露隐私</option><option value="danger">危险内容</option></select>',
              confirm:'确认'+label,submit:({reason})=>api('readers',{id:item.id,state,reason:restore?'appeal':reason,changed:item.changed})});
            if(done)await load();
          }));
        }
        row.append(text,actions);body.append(row);
      }
      const pager=node('div','','gu-policy-row');
      if(history.length)pager.append(button('上一页',()=>{cursor=history.pop();return load()}));
      if(more)pager.append(button('下一页',()=>{history.push(cursor);cursor=items.at(-1).id;return load()}));
      if(pager.childElementCount)body.append(pager);
    }
    load().catch(e=>body.append(node('p',e.message,'gu-policy-row'),button('重试',load)));
  }
  sync();panel.append(bar);target.replaceChildren(panel);
}
