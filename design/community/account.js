import {sheet} from '/shared/sheet.js';
const root=document.getElementById('gray-archive-preview');
const one=s=>root.querySelector(s),account=one('[data-account]');
const studio=root.hasAttribute('data-author');
const brand=one('.ga-wordmark span').textContent;
const notice=one('[data-notice]');
if(notice)notice.onclick=()=>sheet(root,{title:'使用与隐私说明',caption:brand+' · 个人博客',cancel:'关闭',
  content:`<div class="gu-notice">
    <h3>阅读与使用</h3><p>公开文章可直接阅读。请尊重作者署名和版权。请勿发布违法、侵权、骚扰信息或他人隐私。${root.hasAttribute('data-owner-only')?'当前仅站长发布文章，公众注册、投稿、评论、回复和点赞暂未开放。':'评论和回复会自动审核，站长可隐藏违规内容。'}</p>
    ${root.hasAttribute('data-phone-signup')&&root.dataset.registration==='invite'?'<p>注册需一次性邀请码及本人手机短信验证。验证后可在开放互动的文章下评论、回复或点赞。请勿冒用身份、刷屏或操纵点赞。违规内容可被拒发或删除，重复或严重违规可被限制互动或停用账号。可通过下方邮箱提出申诉。</p>':''}
    <h3>账号与互动</h3><p>登录使用会话 Cookie。站点保存账号资料、密码校验信息或已绑定的 GitHub 标识，以及评论、点赞和举报记录。昵称、头像与发言会向有阅读权限的人展示，点赞会通知对方。${root.hasAttribute('data-user-cards')?'公开名片展示昵称、头像、公开身份、公开文章和获赞总数。'+(root.hasAttribute('data-card-bio')?'一句话介绍会自动审核，提交后公开，可随时清空或举报。':''):''}</p>
    ${root.hasAttribute('data-phone-enabled')?'<h3>手机验证</h3><p>绑定时通过阿里云号码认证服务发送、核验短信。本站加密保存绑定号码，用于账号去重、互动核验、找回密码、换绑和注销。换绑或注销后删除旧号码，轮换备份可能延迟清除。号码不会公开。可通过下方邮箱申请撤回同意。</p>':''}
    <h3>访问与保存</h3><p>服务器使用 IP 地址限制请求频率。为保障安全，本站记录访问时间、网络地址和端口、请求标识、操作类型、结果及相关账号编号。被替换、撤回或彻底删除的已发布文章及删除的评论不再以原版本公开展示，安全记录中保留相关文本和处置记录。上述安全记录按 190 天轮换，备份可能延后清除。安全日志不记录密码、登录凭据或完整查询参数。浏览器会记住外观和动效设置。使用 GitHub 登录或加载第三方媒体时，对应服务会收到访问请求。站内数据保存在阿里云，站长另存加密备份。删除后的数据可能延后从备份清除。</p>
    <h3>联系与举报</h3><p>如需投诉、举报或申诉，请提供页面链接、发生时间和事由。站长登记后会核查、处置并向可联系的提交人反馈。请勿发送密码、短信验证码或无关身份证件。如需查询、更正、删除个人信息或注销账号，请联系站长核实处理。</p><a></a>
  </div>`,setup:form=>{const a=form.querySelector('.gu-notice a');a.textContent=notice.dataset.notice;a.href='mailto:'+a.textContent}});
const accounts=root.hasAttribute('data-accounts'),simulated=root.hasAttribute('data-simulated');
const endpoint=new URL('../',import.meta.url);
const signinFeedback={blocked:'账号已停用，可通过页脚邮箱申诉。',restricted:'当前仅站长可使用 GitHub 登录，其他账号请使用站内密码。',unbound:'这个 GitHub 账号尚未绑定。请先登录站内账号，再从个人主页绑定。',conflict:'该身份已绑定其他账号，原有绑定保持不变。',expired:'授权已取消或失效，请重试。'};
const reason=new URL(location.href).searchParams.get('signin');
let signinError=Object.hasOwn(signinFeedback,reason)?signinFeedback[reason]:null;
const roles={owner:'站长',editor:'编辑',author:'作者',reader:'读者'};
const colors=['#265b83','#21645f','#674c77','#3f5884','#85503d','#405f70'];
const graphemes=Intl.Segmenter&&new Intl.Segmenter('zh',{granularity:'grapheme'});
let user,revision=0,cropping=false;
const node=(tag,text,cls)=>{
  const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;
};
function avatarColor({id,publicId}){
  return colors[publicId?parseInt(publicId.slice(0,6),16)%colors.length:(Number(id||1)-1)%colors.length];
}
function avatar({id,publicId,name,avatar:src}){
  const el=node('i','','gu-avatar');el.setAttribute('aria-hidden','true');
  const text=name.trim();
  el.textContent=graphemes?.segment(text).containing(0)?.segment||Array.from(text)[0]||'?';
  el.style.backgroundColor=avatarColor({id,publicId});
  if(typeof src==='string'&&src){
    const img=new Image();img.alt='';img.onerror=()=>img.remove();img.src=src;el.append(img);
  }
  return el;
}
async function api(path,input,signal){
  const r=await fetch(new URL(path,endpoint),input?{signal,method:'POST',headers:{'Content-Type':'application/json','X-Gray-Studio':'1'},body:JSON.stringify(input)}:{signal});
  const result=await r.json();if(!r.ok)throw Error(result.error||'请稍后重试');return result;
}
function report(error){
  let status=one('.gu-error');
  if(!status){status=node('p','','gu-error');status.setAttribute('role','alert');root.append(status)}
  status.textContent=error.message;setTimeout(()=>status.remove(),4500);
}
const safe=fn=>e=>Promise.resolve().then(()=>fn(e)).catch(report);
function button(text,click,cls='aw-btn'){
  const el=node('button',text,cls);el.type='button';el.onclick=safe(click);return el;
}
if(studio)for(const dialog of root.querySelectorAll('#operation,#output,#access'))decorateGrayDialog(dialog);
const hasCards=!studio&&root.hasAttribute('data-user-cards');
let pendingCard,lastPortrait,bylineId;
function cardPortrait(person){
  if(!person.avatar)return null;
  if(lastPortrait?.getAttribute('src')===person.avatar&&(!lastPortrait.complete||lastPortrait.naturalWidth))return lastPortrait;
  const image=new Image();image.alt='';image.onerror=()=>image.remove();image.src=person.avatar;return image;
}
function cancelCard(){
  pendingCard?.controller.abort();pendingCard=null;
}
async function openCard(publicId,link){
  if(pendingCard?.publicId===publicId||document.querySelector('dialog[open]'))return;
  cancelCard();
  const controller=new AbortController(),valid=()=>pendingCard?.controller===controller;
  pendingCard={publicId,controller};
  try{
    const module=import('../extensions/card.js').then(async mod=>{await mod.styles();return mod});
    const details=api('card?id='+encodeURIComponent(publicId),null,controller.signal).then(person=>{
      if(valid())lastPortrait=cardPortrait(person);
      return person;
    });
    const [mod,person]=await Promise.all([module,details,ready]);
    if(!valid())return;
    const own=user?.publicId===publicId;
    const saveBio=own?bio=>api('bio',{bio,publicId},AbortSignal.timeout(12000)):null;
    if(publicId===bylineId){
      const byline=one('[data-byline] .gu-avatar');
      if(byline&&(byline.querySelector('img')?.getAttribute('src')||null)!==person.avatar)byline.replaceWith(avatar(person));
    }
    const flag=!own&&user&&person.bio?safe(async()=>{
      const result=await sheet(root,{title:'举报这段介绍？',caption:person.bio,confirm:'举报',submit:()=>api('report-bio',{publicId,body:person.bio})});
      if(result)report(Error('已提交站长核查。'));
    }):null;
    await mod.showCard(root,person,{valid,saveBio,report:flag,color:avatarColor(person),portrait:lastPortrait});
  }catch(error){if(valid()){lastPortrait=null;if(link)location.assign(link);else report(error)}}
  finally{if(valid())cancelCard()}
}
function personButton(person){
  const el=button('',()=>openCard(person.publicId),'gu-person');
  el.setAttribute('aria-haspopup','dialog');el.append(avatar(person),node('strong',person.name));return el;
}
function hideMenu(){
  const trigger=one('.gu-trigger');if(!trigger)return;
  trigger.setAttribute('aria-expanded','false');one('.gu-menu').hidden=true;
}
document.addEventListener('pointerdown',e=>{if(!account.contains(e.target))hideMenu()});
document.addEventListener('focusin',e=>{if(!account.contains(e.target))hideMenu()});
account.addEventListener('keydown',e=>{
  const menu=one('.gu-menu');if(!menu)return;
  if(e.key==='Escape'){hideMenu();one('.gu-trigger').focus()}
  if(['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();if(menu.hidden)one('.gu-trigger').click();
    const items=[...menu.querySelectorAll('a,button')];const i=items.indexOf(document.activeElement);
    items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
  }
});
const icons={settings:'M3 6h5m4 0h9M3 12h12m4 0h2M3 18h3m4 0h11 M8 4h4v4H8z M15 10h4v4h-4z M6 16h4v4H6z',me:'M4 4h16v16H4z M8 9h8 M8 14h5',messages:'M3 5h18v14H3z M3 6l9 7 9-7',
  write:'M5 15l12-12 4 4L9 19l-6 2z M15 5l4 4',manage:'M3 5h4v4H3z M3 15h4v4H3z M11 7h10 M11 17h10',logout:'M12 4H4v16h8 M10 12h11 M16 7l5 5-5 5'};
function header(next){
  if(user?.publicId!==next?.publicId||user?.avatar!==next?.avatar){
    lastPortrait=null;if(user)cancelCard();
  }
  user=next;account.replaceChildren();
  if(!user){
    account.append(button('登录',()=>sign(false),'gu-login'));
    if(root.dataset.registration!=='closed')account.append(node('span','/'),button('注册',()=>sign(true),'gu-login'));
    return;
  }
  const trigger=node('button','','gu-trigger');
  trigger.setAttribute('aria-controls','gu-menu');trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-label',user.name+'，账号菜单');trigger.append(avatar(user),node('span',user.name),node('i','','gu-chevron'));
  if(user.unread)trigger.classList.add('gu-unread');
  const menu=node('div','','gu-menu');menu.id='gu-menu';menu.hidden=true;
  const label=node('div','','gu-menu-title');label.append(node('strong',user.name),node('span',roles[user.role]));menu.append(label);
  function item(id,title,href){
    const el=document.createElement(href?'a':'button');
    el.innerHTML=`<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65"><path d="${icons[id]}"/></svg>`;
    el.append(title);el.dataset.action=id;
    if(href)el.href=href;
    if(!studio&&['me','messages','settings'].includes(id))el.dataset.view=id;
    if(!studio&&['manage','write'].includes(id))el.dataset.write=id==='manage'?'manage':'';
    if(id==='messages'&&user.unread)el.append(node('b',user.unread));
    el.onclick=e=>{
      hideMenu();
      if(id==='logout'){
        if(studio)one('#logout').click();
        else api('logout',{}).then(()=>location.replace('/')).catch(report);
      }else if(studio){
        if(e.ctrlKey||e.metaKey||e.shiftKey)return;
        e.preventDefault();
        if(id==='manage'||id==='write'){
          if((id==='manage')!==root.hasAttribute('data-manage')){
            const toggle=one('#manage-toggle');if(toggle.disabled)one('#create').click();else toggle.click();
          }
        }else one('.ga-brand').dispatchEvent(new CustomEvent('ga:leave',{detail:href}))
      }
    };
    menu.append(el);
  }
  item('me','个人主页','/#me');item('messages','消息通知','/#messages');
  if(user.role!=='reader'){item('write','写作台','/studio/');item('manage','管理文章','/studio/#manage')}
  if(user.role==='owner')item('settings','站点设置','/#settings');
  item('logout','退出登录');account.append(trigger,menu);
  trigger.onclick=()=>{
    menu.hidden=!menu.hidden;trigger.setAttribute('aria-expanded',String(!menu.hidden));
    if(!menu.hidden&&!root.hasAttribute('data-still'))menu.animate([{opacity:0,transform:'translateY(-7px)'},{opacity:1,transform:'none'}],{duration:185,easing:'ease-out'});
  };
}
const verified=root.hasAttribute('data-verification');
async function verify(purpose){
  const mod=await import('./verification.js');
  return mod.verify(purpose,{api,root,sheet,inviteField});
}
function inviteField(){
  return root.dataset.registration==='invite'?'<input aria-label="邀请码" name="invite" placeholder="一次性邀请码" required maxlength="20" autocomplete="off">':'';
}
async function sign(join,returnView,resetDone=false,github){
  if(root.hasAttribute('data-owner-only')){
    const confirmed=await sheet(root,{title:'登录'+brand,caption:signinError||'当前仅限站长通过 GitHub 登录。',
      confirm:'使用 GitHub 登录',setup:form=>form.classList.add('gu-signin'),submit:()=>true});
    if(confirmed)location.assign('/auth/login');
    else if(returnView)one('.ga-brand').click();
    return;
  }
  if(join&&root.hasAttribute('data-phone-signup')){
    const {signup}=await import('./phone.js');
    const result=await signup({api,root,sheet,github});
    if(result?.login)return sign(false);
    if(result)location.replace('/#me');
    return;
  }
  if(join&&verified){
    if(await verify('join'))location.replace('/#me');
    return;
  }
  const min=accounts?12:8;
  let caption=root.hasAttribute('data-persistent')?'资料和发言保存在本机，重启后请重新登录。请使用专用测试密码。':'本机审阅，重启后数据清空。请使用临时账号和密码。';
  if(accounts)caption=simulated?'仅供本机体验。请使用测试密码，GitHub 授权由当前浏览器模拟。':
    join?'创建站内账号，注册后可在个人主页完善资料。':'使用站内账号或已绑定的 GitHub 账号登录。';
  if(accounts&&!join&&root.dataset.github==='owner')caption='请使用站内账号和密码登录。GitHub 登录暂时仅对站长开放。';
  if(resetDone)caption='密码已重置，所有设备已退出。请使用站内账号和新密码登录。';
  const result=await sheet(root,{title:join?'注册账号':'登录'+brand,caption,
    content:`<input aria-label="账号" name="handle" aria-description="3 至 32 位英文字母、数字、下划线或短横线" placeholder="账号 · 3–32 位字母、数字、_、-" autocomplete="username" required maxlength="32" autofocus>
    ${join?'<input aria-label="昵称" name="name" placeholder="公开昵称" required maxlength="16">'+inviteField():''}
    <input type="password" aria-label="密码" name="password" autocomplete="${join?'new-password':'current-password'}" placeholder="${accounts&&!simulated?'密码':'测试密码'} · 至少 ${min} 位" required minlength="${min}" maxlength="128">
    ${join?'':'<div class="gu-choices"></div>'}`,
    setup(form,finish){
      if(join)return;
      form.classList.add('gu-signin');
      const choices=form.querySelector('.gu-choices');
      if(accounts)choices.append(button(simulated?'模拟 GitHub 登录':'使用 GitHub 登录',()=>location.assign('/auth/login')));
      else{
        choices.append(node('span','体验身份'));
        for(const [id,label] of [['4','读者'],['2','作者'],['3','编辑'],['1','站长']]){
          choices.append(button(label,async()=>finish(await api('sample',{id}))));
        }
      }
      if(verified||root.hasAttribute('data-phone-signup'))choices.append(button('忘记密码',()=>finish({forgot:true})));
      if(signinError){form.querySelector('.gs-error').textContent=signinError;signinError=null}
    },confirm:join?'注册并登录':'登录',submit:values=>api(join?'join':'login',values)});
  if(result?.forgot){
    const done=verified?await verify('reset'):await (await import('./phone.js')).phoneAction('reset',{api,root,sheet});
    return sign(false,returnView,!!done);
  }
  if(!result){if(returnView)one('.ga-brand').click();return}
  if(join||location.hash==='#login'){location.replace('/#me');return}
  location.reload();
}
function pager(page,go,thread=false){
  if(!page||(!page.first||page.start===1&&page.end===page.total))return;
  const nav=node('nav','','gu-pager');nav.setAttribute('aria-label',thread?'评论翻页':'记录翻页');
  const {start,end,total,first,last}=page;
  const range=node('span',start+'–'+end+' / '+total);range.setAttribute('aria-live','polite');
  const step=(label,position,disabled)=>{
    const el=button(label,()=>go(position),'gu-step');el.disabled=disabled;return el;
  };
  nav.append(range,step('上一页',{before:first},start===1),step('下一页',{after:last},end===total),
    step('最新',thread?{tail:1}:{},thread?end===total:start===1));
  return nav;
}
function showStorage(info){
  const panel=one('.gu-storage');if(!panel||!info)return;
  const size=n=>n>=1048576?+(n/1048576).toFixed(2)+' MiB':n>=1024?+(n/1024).toFixed(1)+' KiB':n+' B';
  panel.hidden=false;
  panel.querySelector('[data-capacity]').textContent=size(info.used)+' / '+size(info.limit);
  const meter=panel.querySelector('meter');meter.max=info.limit;meter.value=info.used;
  const details=panel.querySelector('[data-breakdown]');details.replaceChildren();
  for(const [label,key] of [['头像','avatar'],['正文插图','media'],['文章封面','cover']])details.append(node('span',label+'　'+size(info[key])));
}
function showProfile(data){
  showStorage(data.storage);
  const {user:u,request}=data;
  one('.gu-profile').hidden=one('.gu-rights').hidden=false;
  one('[data-avatar]').replaceChildren(avatar(u));
  one('[data-name]').textContent=u.name;one('[data-role]').textContent=roles[u.role]+'　·　站内编号 '+u.id;
  for(const key of ['published','drafts','comments'])one('.gu-stats [data-'+key+']').textContent=data[key];
  one('[data-permission]').textContent=u.role==='reader'?(request?'已提交申请，等待站长审核':'尚未开通写作权限'):'已开通写作权限';
  one('[data-help]').textContent={owner:'你可以管理站点文章，在消息通知中审核写作申请。',editor:'你可以撰写文章、审阅投稿和发布文章。',author:'你可以撰写并提交文章，审核通过后公开。',reader:request||'告诉站长你想写的内容。申请通过后即可提交稿件。'}[u.role];
  const edit=options=>safe(async()=>{const result=await sheet(root,options);if(result){header(result.user);showProfile(result)}});
  if(hasCards){
    const actions=one('.gu-profile .gu-buttons');
    actions.querySelector('[data-card-action]')?.remove();
    const card=button('我的名片',()=>openCard(u.publicId));card.dataset.cardAction='';actions.append(card);
  }
  const apply=one('[data-apply]');apply.hidden=u.role!=='reader';apply.textContent=request?'撤回申请':'申请写作权限';
  if(u.role==='reader'&&!request&&root.dataset.applications==='false'){
    apply.hidden=true;one('[data-help]').textContent='站长暂时关闭了写作申请。';
  }
  apply.onclick=edit(request?{title:'撤回写作申请？',caption:request,confirm:'撤回',submit:()=>api('apply',{withdraw:true})}:
    {title:'申请写作权限',caption:'站长审核后，结果会出现在消息通知中。',content:'<textarea aria-label="写作方向" name="text" placeholder="想分享的主题或写作计划" rows="4" maxlength="240" required autofocus></textarea>',confirm:'提交申请',submit:v=>api('apply',v)});
  one('[data-rename]').onclick=edit({title:'请输入昵称',caption:'1 至 16 个字符，评论中会显示这个名字。',
    content:'<input name="name" aria-label="昵称" placeholder="请输入新昵称" maxlength="16" required autofocus>',
    setup:f=>{f.elements.name.value=u.name;f.elements.name.select()},submit:v=>api('profile',v)});
  one('[data-choose]').onclick=one('[data-avatar]').onclick=safe(async()=>{
    if(cropping)return;
    cropping=true;
    try{
      const {cropAvatar}=await import('./crop.js');
      if(one('[data-panel=me]').hidden||user!==u)return;
      const result=await cropAvatar(root,u,{sheet,api,avatar});
      if(result){header(result.user);showProfile(result)}
    }finally{cropping=false}
  });
}
const views={settings:'站点设置',me:'个人主页',messages:'消息通知','my-comments':'我的评论',moderation:'举报记录'};
async function refresh(position,move=false){
  if(studio)return;
  const panel=one('[data-panel]:not([hidden])'),view=panel.dataset.panel;
  const ticket=++revision;
  for(const prior of root.querySelectorAll('[data-panel][hidden] .gu-activity'))prior.replaceChildren();
  const settings=one('[data-site-settings]');
  settings.replaceChildren();
  if(!Object.hasOwn(views,view))return;
  if(!user)return sign(false,view);
  const list=view==='settings'?settings:panel.querySelector('.gu-activity');
  const returning=position?.detail?.previous==='reading';
  const saved=returning?list?.dataset.at:history.state?.activity?.view===view?history.state.activity.at:null;
  if(!position||position instanceof Event)position=saved?{at:saved,filter:list?.dataset.filter||history.state?.activity?.filter||'0'}:{};
  if(list&&!list.childElementCount)list.textContent='正在读取…';
  if(view==='moderation'&&user.role!=='owner'){list.textContent='仅站长可查看举报记录。';return}
  document.title=views[view]+' · '+brand;
  try{
    if(view==='settings'){
      if(user.role!=='owner'){settings.textContent='仅站长可以管理站点设置。';return}
      const [data,mod]=await Promise.all([api('settings'),import('./settings.js')]);
      if(ticket===revision)mod.render(settings,data,{api,root,sheet,button,node,refresh});
      return;
    }
    const params=new URLSearchParams(position);
    const [data,activity]=await Promise.all([view==='messages'?api('seen',position):api(view+(params.size?'?'+params:'')),list&&import('./activity.js')]);
    if(ticket!==revision)return;
    header(data.user);
    if(view==='me'){
      showProfile(data);
      if(accounts){
        const target=one('[data-security]');target.hidden=false;
        try{
          const [mod,security]=await Promise.all([import('./security.js'),api('security')]);
          if(ticket!==revision)return;
          mod.render(target,security,{root,simulated,api,button,node,sheet,refresh,verify});
        }catch(e){if(ticket===revision)target.replaceChildren(node('p',e.message,'gu-line'),button('重试',refresh))}
      }
    }
    else{
      const filter=String(data.page?.filter||0),at=data.page?.first;
      if(data.page){
        list.dataset.filter=filter;list.dataset.at=at||'';
        history.replaceState({...history.state,activity:{view,filter,at}},'');
      }
      const turn=next=>{if(!panel.hidden)return refresh({filter,...next},true)};
      activity.render(list,view,data,{api,avatar,personButton,button,node,sheet,root,pager,turn,refresh:()=>turn(at?{at}:{})});
      if(move){
        list.tabIndex=-1;list.focus({preventScroll:true});list.scrollIntoView({block:'start',behavior:'instant'});
      }
    }
  }catch(error){
    if(ticket!==revision)return;
    if(!list)throw error;
    list.replaceChildren(node('p',error.message,'gu-line'),button('重试',()=>refresh(position,move)));
  }
}
const ready=api('session').then(header);
ready.then(async()=>{
  root.addEventListener('ga:view',safe(refresh));
  if(signinError||reason==='register'){
    history.replaceState(history.state,'',location.pathname+location.hash);
    if(user&&signinError)report(Error(signinError));
  }
  if(location.hash==='#login'&&!user){
    one('.ga-brand').click();
    if(reason==='register'&&root.hasAttribute('data-phone-signup')){
      try{return sign(true,null,false,await api('github-registration'))}
      catch(e){signinError=e.message}
    }
    return sign(false);
  }
  return refresh();
}).catch(report);
if(!studio){
  function likeButton(post,state,no=0){
    const control=button('',async()=>{
      if(!user)return sign(false);
      control.disabled=true;
      try{paint(await api('like',{post,no,liked:control.getAttribute('aria-pressed')!=='true'}))}
      finally{control.disabled=false}
    },'gu-like');
    control.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3 12C-2 5 6 0 12 6 18 0 26 5 21 12Z"/></svg><span></span>';
    function paint({liked,likes}){
      control.setAttribute('aria-pressed',String(liked));
      control.lastChild.textContent=(liked?'已赞':'赞')+' '+likes;
      control.title=user?(liked?'取消点赞':'点赞'):'登录后点赞';
    }
    paint(state);return control;
  }
  const box=one('.gu-comments');let observer,serial=0;
  function watch(article,comment){
    bylineId=null;observer?.disconnect();const version=++serial;box.hidden=true;box.replaceChildren();
    one('.ga-metadata .gu-like')?.remove();
    if(!article||(article.locked&&!article.unlocked))return;
    bylineId=article.profile;
    if(hasCards&&article.profile&&article.byline){
      const link=one('[data-byline]'),url=link.href;
      link.setAttribute('aria-haspopup','dialog');
      link.replaceChildren(avatar({publicId:article.profile,name:article.byline,avatar:'/account/portrait/'+article.profile+'.png'}),article.byline);
      link.onclick=e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();openCard(article.profile,url)}};
    }
    if(root.dataset.discussion!=='closed'&&!root.hasAttribute('data-owner-only'))Promise.all([ready,api('likes?post='+encodeURIComponent(article.slug))]).then(([,state])=>{
      if(version===serial)one('.ga-metadata').append(likeButton(article.slug,state));
    }).catch(e=>{if(version===serial&&!article.locked)report(e)});
    box.hidden=false;
    async function load(){
      if(version!==serial)return;
      observer?.disconnect();
      try{
        const [mod]=await Promise.all([import('./comments.js'),ready]);
        if(version===serial)await mod.mount(box,article.slug,{api,user,sign,avatar,personButton,button,node,sheet,root,pager,likeButton},comment);
      }catch(e){if(version===serial)box.textContent=e.message}
    }
    // Deep links must mount the thread even when the reader starts several screens above it.
    if(comment)return load();
    observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))load()},{rootMargin:'240px'});
    observer.observe(box);
  }
  const fragment=()=>/^#comment-(\d+)$/.exec(location.hash)?.[1];
  if(hasCards)for(const event of ['ga:article','ga:view','ga:relock'])root.addEventListener(event,cancelCard);
  root.addEventListener('ga:relock',()=>watch());
  root.addEventListener('ga:article',({detail})=>watch(detail.article,detail.comment||(detail.initial&&fragment())));
  root.addEventListener('ga:view',e=>{if(e.detail.view!=='reading')watch()});
  if(!one('.ga-reader').hidden)watch(GrayPublic.articles[root.dataset.initial],fragment());
}
