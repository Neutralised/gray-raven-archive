// One form and one countdown per destination. Challenges never leave the open dialog.
const actions={
  reset:['找回密码','重置密码','填写站内账号和绑定手机号。重置后，所有设备都需要重新登录，GitHub 绑定保留。'],
  change:['换绑手机','确认换绑','请分别验证当前号码和新号码。旧号码已停用时，请通过页脚邮箱联系站长。'],
  close:['注销账号','永久注销','将永久删除个人资料、登录绑定、评论和点赞。未结举报保留至处理完毕。安全记录按 190 天轮换，备份可能延迟清除。输入“注销”确认。']
};
const destination=(second,change)=>{
  const label=second?'新手机号':change?'当前手机号':'手机号';
  return `<div class="gu-destination"><input name="${second?'newPhone':'phone'}" aria-label="${label}" type="tel" autocomplete="${second?'off':'tel-national'}" placeholder="${label}" pattern="1[3-9][0-9]{9}" maxlength="11" required>
    <button type="button" class="gu-send">获取验证码</button></div>
    <input name="${second?'newCode':'code'}" aria-label="${change?label:''}短信验证码" placeholder="${change?label:'6 位短信'}验证码" class="gu-code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>
    <div class="gu-dispatch"><span role="status"></span></div>`;
};
export function signup(options){return phoneAction(null,options)}
export function phoneAction(purpose,{api,root,sheet,bind=false,github}){
  const reset=purpose==='reset',change=purpose==='change';
  const [title,confirm,caption]=actions[purpose]|| (bind?['绑定手机','确认绑定','请使用本人中国内地手机号。绑定不会改变当前登录方式。']:
    github?['关联 GitHub 注册','注册并绑定',`授权的 GitHub 编号 ${github.subject} 尚未绑定。完成受邀注册后，将自动绑定此账号。已有账号请登录后在个人主页绑定。`]:
    ['受邀注册','注册并登录','绑定中国内地手机号后，可发表评论、回复和点赞。']);
  const registration=`      ${bind?'':`<div class="gu-pair"><input name="handle" aria-label="账号" placeholder="账号 · 英文或数字" autocomplete="username" pattern="[a-zA-Z0-9_\\-]{3,32}" required maxlength="32" autofocus>
      <input name="name" aria-label="昵称" placeholder="公开昵称" required maxlength="16"></div>
      <input name="password" type="password" aria-label="密码" placeholder="密码 · 至少 12 位" autocomplete="new-password" minlength="12" maxlength="128" required>
      <input name="invite" aria-label="邀请码" placeholder="一次性邀请码" autocomplete="off" required maxlength="20">`}
`;
  const auth=reset?'<input name="handle" aria-label="账号" placeholder="站内账号" required maxlength="32" autocomplete="username">':
    '<input type="password" name="password" aria-label="当前密码" placeholder="当前密码" autocomplete="current-password" minlength="12" maxlength="128" required>';
  const delivery={};
  return sheet(root,{title,confirm,caption,
    content:`<div class="gu-verify">${purpose?auth:registration}
      ${github?'<button class="gu-text" type="button" data-existing>已有账号，返回登录</button>':''}
      <details><summary>服务协议与手机号码处理说明</summary>
      <p>请尊重他人，不得发布违法、侵权或骚扰信息。昵称、头像和评论公开展示，发言经自动审核，点赞会通知对方。不得冒用身份、刷屏或操纵点赞。站长可拒绝发布、隐藏或删除违规内容，对重复违规账号限制互动，严重违规时停用账号并限制同一绑定号码重复注册。可通过页脚邮箱举报或申诉，站长将复核并反馈。删除的评论及处置记录按 190 天轮换。</p>
      <p>本站将手机号交给阿里云号码认证服务发送及核验短信。绑定号码加密保存至注销，用于账号去重、互动核验、找回密码、换绑和注销，不公开。轮换备份可能延迟清除。可通过页脚邮箱申请更正、撤回同意或注销。未验证仍可阅读公开文章，无法参与互动。</p></details>
      <label class="gu-agree"><input type="checkbox" name="consent" value="phone-v2" required>我已阅读并同意上述协议及号码处理说明</label>
      ${destination(false,change)}${change?destination(true,true):''}
      ${reset?'<input type="password" name="next" aria-label="新密码" placeholder="新密码 · 至少 12 位" autocomplete="new-password" minlength="12" maxlength="128" required><input type="password" name="repeat" aria-label="确认新密码" placeholder="再次输入新密码" autocomplete="new-password" required>':''}
      ${purpose==='close'?'<input name="confirm" aria-label="注销确认" placeholder="请输入注销" required pattern="注销" autocomplete="off">':''}</div>`,
    setup(form,finish){
      const dialog=form.closest('dialog');dialog.classList.add('gu-verify-sheet','gu-phone');
      if(github)form.querySelector('[data-existing]').onclick=()=>finish({login:true});
      const {invite,phone,consent,handle,password,newPhone}=form.elements,error=form.querySelector('.gs-error');
      form.querySelectorAll('.gu-send').forEach((send,i)=>{
        const code=form.elements[i?'newCode':'code'],key=i?'newChallenge':'challenge';
        const status=code.nextElementSibling.querySelector('[role=status]');
        const fields=[invite,phone,consent,reset&&handle,purpose&&!reset&&password,i&&newPhone].filter(Boolean);
        let timer,retry=0,busy=false,revision=0;
        function tick(){
          clearTimeout(timer);
          const left=Math.ceil((retry-Date.now())/1000);
          send.disabled=busy||left>0;
          send.textContent=busy?'发送中…':left>0?left+' 秒后重发':delivery[key]?'重新获取':'获取验证码';
          if(left>0&&dialog.open)timer=setTimeout(tick,1000);
        }
        dialog.addEventListener('close',()=>clearTimeout(timer),{once:true});
        function clear(){revision++;delete delivery[key];code.value=status.textContent=''}
        for(const field of fields)field.addEventListener('input',clear);
        send.onclick=async()=>{
          if(busy||!fields.every(field=>field.reportValidity()))return;
          clear();const ticket=revision;
          const data=Object.fromEntries(fields.map(field=>[field.name,field.value]));
          busy=true;error.textContent='';tick();
          try{
            const route=purpose?'phone-action-code':bind?'bind-phone-code':'phone-code';
            const result=await api(route,{...data,purpose,githubRef:github?.ref,destination:i?'new':'current'});
            retry=Date.now()+result.retryAfter*1000;
            if(ticket!==revision||!dialog.open)return;
            delivery[key]=result.challenge;code.focus();
            status.textContent=reset?'若账号与号码匹配，请在 5 分钟内输入验证码。':'发送请求已受理，验证码 5 分钟内有效。';
          }catch(e){error.textContent=e.message}finally{busy=false;tick()}
        };
      });
    },
    submit(data){
      if(!delivery.challenge||(change&&!delivery.newChallenge))throw Error('请先获取短信验证码。');
      if(reset&&data.next!==data.repeat)throw Error('两次输入的新密码不一致。');
      delete data.repeat;
      return api(purpose?'phone-action':bind?'bind-phone':'join',{...data,...delivery,purpose,githubRef:github?.ref});
    }
  });
}
