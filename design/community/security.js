// Only loaded from the signed-in user's profile.
const current='<input type="password" aria-label="当前密码" name="password" placeholder="当前密码" required maxlength="128" autocomplete="current-password" autofocus>';
const next='<input type="password" aria-label="新密码" name="next" placeholder="新密码 · 至少 12 位" required minlength="12" maxlength="128" autocomplete="new-password">'+
  '<input type="password" aria-label="再次输入新密码" name="repeat" placeholder="再次输入新密码" required minlength="12" maxlength="128" autocomplete="new-password">';
const date=new Intl.DateTimeFormat('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
export function render(target,data,{root,simulated,api,button,node,sheet,refresh,verify}){
  const {handle,github,sessions}=data;
  const heading=node('h2','账号安全');heading.prepend(node('i','','ga-section-glyph'));
  const list=node('div','','gu-devices'),status=node('p','','gu-security-status');
  status.setAttribute('role','status');target.replaceChildren(heading);
  function row(parent,label,description,action){
    const line=node('div','','gu-line'),copy=node('div');
    copy.append(node('strong',label),node('p',description));line.append(copy);
    if(action)line.append(action);parent.append(line);
  }
  async function update(action,title,caption,confirm){
    const result=await sheet(root,{title,caption,confirm,content:current+(action==='password'?next:''),
      submit:values=>{
        if(values.next!==values.repeat)throw Error('两次输入的新密码不一致。');
        return api(action,{password:values.password,next:values.next});
      }});
    if(!result)return;
    if(result.url){location.assign(result.url);return}
    await refresh();
    const feedback=target.querySelector('[role=status]');
    if(feedback)feedback.textContent=action==='password'?'密码已更新，其他设备已退出。':'已解除绑定，其他设备已退出。';
  }
  if(handle)row(target,'站内账号',handle,button('修改密码',()=>update('password','修改密码','保存后仅保留本次登录，其他设备需要重新登录。','保存密码')));
  if(handle&&data.email!==undefined){
    row(target,'找回邮箱',data.email||'验证邮箱后，忘记密码时可以自行重置。',data.email?node('span','已验证','gu-current'):
      button('绑定邮箱',async()=>{if(await verify('bind'))await refresh()}));
  }
  if(data.phoneVerified!==undefined){
    row(target,'手机验证',data.phoneVerified?'已完成短信验证，号码仅用于账号核验。':'请在登录后 15 分钟内绑定本人手机号。',
      data.phoneVerified?node('span','已验证','gu-current'):button('绑定手机',async()=>{
        const {signup}=await import('./phone.js');
        if(await signup({api,root,sheet,bind:true}))await refresh();
      }));
  }
  if(data.phoneActions){
    const action=async purpose=>{
      const {phoneAction}=await import('./phone.js');
      if(!await phoneAction(purpose,{api,root,sheet}))return;
      if(purpose==='close')return location.replace('/');
      await refresh();const feedback=target.querySelector('[role=status]');
      if(feedback)feedback.textContent='手机已更换，其他设备已退出。';
    };
    row(target,'更换手机','需要当前密码及新旧号码的验证码。',button('换绑手机',()=>action('change')));
    if(data.canClose)row(target,'注销账号','将删除个人资料和互动，操作不可撤销。',button('注销账号',()=>action('close')));
  }
  const provider=simulated?'GitHub · 模拟授权':'GitHub';
  const githubAction=github?button('解除绑定',()=>update('unlink','解除 GitHub 绑定？','解除后请使用站内账号和密码登录，其他设备将退出。','解除绑定')):
    button('绑定 GitHub',()=>update('link','绑定 GitHub',simulated?'输入站内密码后，将绑定当前浏览器的模拟身份。不会访问 GitHub。':'验证站内密码后将前往 GitHub，请确认所选账号属于你。','继续授权'));
  const restricted=root.dataset.github==='owner';
  row(target,provider,!handle?'站长专用登录方式':github?'已绑定 · 编号 '+github+(restricted?' · 登录已暂停':''):restricted?'暂停绑定，请使用站内密码登录':'未绑定，可使用站内密码登录',handle&&(github||!restricted)?githubAction:null);
  const others=sessions.filter(s=>!s.current);
  async function revoke(s){
    const result=await sheet(root,{title:s?'退出这台设备？':'退出其他设备？',
      caption:s?s.device+'，登录于 '+date.format(s.created):'保留当前登录，其余 '+others.length+' 个登录会话将失效。',
      confirm:'确认退出',submit:()=>api('sessions',{ref:s?.ref||'others'})});
    if(result)await refresh();
  }
  const bar=node('div','','gu-devices-head');bar.append(node('h3','登录设备'),node('span',String(sessions.length)));
  if(others.length)bar.append(button('退出其他设备',()=>revoke(),'gu-text'));
  target.append(status,bar,list);
  for(const s of [...sessions].sort((a,b)=>Number(b.current)-Number(a.current))){
    row(list,s.device,'登录于 '+date.format(s.created),s.current?node('span','当前设备','gu-current'):button('退出设备',()=>revoke(s)));
  }
}
