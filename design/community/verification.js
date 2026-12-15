// Imported only when a verification form is requested. Keep delivery references in this page's memory.
const flows={
  join:['注册账号','注册并登录','验证邮箱后即可注册，日后可用它找回密码。'],
  reset:['找回密码','重置密码','输入已验证的邮箱。重置后所有设备将退出，请使用新密码重新登录。'],
  bind:['绑定找回邮箱','确认绑定','验证邮箱并确认当前密码，之后可用这个邮箱找回密码。']
};
const pending=new Map();
const identity='<input aria-label="账号" name="handle" aria-description="3 至 32 位英文字母、数字、下划线或短横线" placeholder="账号 · 3–32 位字母、数字、_、-" autocomplete="username" required maxlength="32" autofocus>'+
  '<input aria-label="昵称" name="name" placeholder="公开昵称" required maxlength="16">';
const password=(name,label,current=false)=>'<input type="password" aria-label="'+label+'" name="'+name+'" placeholder="'+label+(current||name==='repeat'?'':' · 至少 12 位')+'" required minlength="12" maxlength="128" autocomplete="'+(current?'current':'new')+'-password">';
export async function verify(purpose,{api,root,sheet,inviteField}){
  const [title,confirm,description]=flows[purpose],demo=root.hasAttribute('data-mail-preview');
  const join=purpose==='join',reset=purpose==='reset';
  const inbox=demo?await api('preview-inbox',{}):null;
  const fields='<div class="gu-verify"><div class="gu-destination"><input type="email" aria-label="邮箱" name="email" autocomplete="email" placeholder="邮箱地址" required maxlength="254" '+(demo?'readonly':'')+'>'+
    '<button type="button" class="gu-send">获取验证码</button></div>'+
    '<input class="gu-code" aria-label="邮箱验证码" name="code" placeholder="6 位邮箱验证码" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required maxlength="6">'+
    '<div class="gu-dispatch"><span role="status"></span><button type="button" hidden class="gu-text">查看模拟邮件</button></div></div>';
  let delivery,usedKey;
  const key=email=>purpose+':'+email.trim().toLowerCase();
  return sheet(root,{title,confirm,cancel:reset?'返回登录':'取消',caption:description+(demo?' 本机模拟邮箱仅供测试，不会发送真实邮件。':''),
    content:(join?identity+inviteField():'')+fields+(join?password('password',demo?'测试密码':'密码'):reset?password('next','新密码')+password('repeat','再次输入新密码'):password('password','当前密码',true)),
    setup(form){
      form.closest('dialog').classList.add('gu-verify-sheet');
      const {email,code}=form.elements,send=form.querySelector('.gu-send'),open=form.querySelector('.gu-dispatch button');
      const status=form.querySelector('[role=status]'),error=form.querySelector('.gs-error');
      if(inbox)email.value=inbox.email;
      if(!join)(demo?send:email).autofocus=true;
      let timer,busy=false;
      function tick(){
        clearTimeout(timer);
        const left=Math.ceil(((delivery?.retry||0)-Date.now())/1000);
        send.disabled=busy||left>0;
        send.textContent=busy?'发送中…':left>0?left+' 秒后重发':delivery?'重新获取':'获取验证码';
        if(left>0&&form.isConnected)timer=setTimeout(tick,1000);
      }
      function restore(){
        usedKey=key(email.value);delivery=pending.get(usedKey);
        if(delivery?.expires<=Date.now()){pending.delete(usedKey);delivery=null}
        code.value='';open.hidden=!delivery||!demo;open.textContent='查看模拟邮件';
        status.textContent=delivery?(reset?'若邮箱已绑定，请查收验证码，10 分钟内有效。':'请查收验证码，10 分钟内有效。'):'';
        error.textContent='';tick();
      }
      form.closest('dialog').addEventListener('close',()=>clearTimeout(timer),{once:true});
      email.addEventListener('input',restore);restore();
      send.onclick=async()=>{
        if(!email.reportValidity()||form.elements.invite?.reportValidity()===false||busy)return;
        const requestKey=key(email.value);busy=true;error.textContent='';tick();
        try{
          const result=await api('mail-code',{email:email.value,purpose,invite:form.elements.invite?.value});
          pending.set(requestKey,{challenge:result.challenge,retry:Date.now()+result.retryAfter*1000,expires:Date.now()+600000});
          if(form.isConnected&&requestKey===key(email.value)){restore();code.focus()}
        }catch(e){error.textContent=e.message}
        finally{busy=false;if(form.isConnected)tick()}
      };
      open.onclick=async()=>{
        open.disabled=true;
        try{
          const letter=await api('preview-inbox',{challenge:delivery.challenge});
          if(!letter.code)throw Error('模拟邮箱暂无邮件。请确认已在当前浏览器注册。');
          status.textContent='模拟邮件　验证码 '+letter.code;
          code.value=letter.code;code.focus();open.textContent='重新填入';error.textContent='';
        }catch(e){error.textContent=e.message}
        finally{open.disabled=false}
      };
    },
    async submit(values){
      if(!delivery||key(values.email)!==usedKey)throw Error('请先获取邮箱验证码。');
      if(reset&&values.next!==values.repeat)throw Error('两次输入的新密码不一致。');
      const {repeat,...input}=values;
      const result=await api(purpose==='bind'?'bind-email':purpose,{...input,challenge:delivery.challenge});
      pending.delete(usedKey);return result;
    }});
}
