// Only the owner's settings view loads this module and its stylesheet.
const style=document.createElement('link');
style.rel='stylesheet';style.href=new URL('./settings.css',import.meta.url);document.head.append(style);
const groups=[
  ['账号与登录',[
    ['registration','用户注册','离开邀请制后，未使用的邀请码将全部失效。',[['open','开放'],['invite','邀请制'],['closed','关闭']]],
    ['github','GitHub 登录','选择「仅站长」后，其他用户可用站内密码登录，暂时无法绑定 GitHub。',[['linked','已绑定账号'],['owner','仅站长']]]
  ]],
  ['互动与投稿',[
    ['comments','评论与回复','暂停后仍可查看、举报和删除已有评论。',[['members','登录用户'],['closed','暂停']]],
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
      busy=false;sync('已保存，设置已生效。');
    }catch(error){busy=false;sync(error.message);reload.hidden=false}
  });
  status.setAttribute('role','status');bar.append(status,reload,reset,save);
  const generate=button('生成邀请码',async()=>{
    busy=true;sync('正在生成…');
    try{
      const {code,expires}=await api('invite',{revision:saved.revision});
      const text=node('code',code),hint=node('small','有效至 '+new Date(expires).toLocaleString('zh-CN',{hour12:false}));
      const copy=button('复制',async()=>{
        try{await navigator.clipboard.writeText(code);hint.textContent='已复制，请单独发送给受邀者。'}
        catch{hint.textContent='请选中邀请码，手动复制。'}
      });
      result.replaceChildren(text,copy,hint);busy=false;sync('请在离开此页前复制邀请码。');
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
    panel.append(group);
  }
  sync();panel.append(bar);target.replaceChildren(panel);
}
