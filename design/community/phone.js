// Shared by invitation registration and account security.
export function signup({api,root,sheet,bind=false}){
  let delivery,busy=false;
  return sheet(root,{title:bind?'绑定手机':'受邀注册',confirm:bind?'确认绑定':'注册并登录',
    caption:bind?'请使用本人中国内地手机号。绑定不会改变当前登录方式。':'绑定中国内地手机号后，可发表评论、回复和点赞。',
    content:`<div class="gu-verify">
      ${bind?'':`<div class="gu-pair"><input name="handle" aria-label="账号" placeholder="账号 · 英文或数字" autocomplete="username" pattern="[a-zA-Z0-9_\\-]{3,32}" required maxlength="32" autofocus>
      <input name="name" aria-label="昵称" placeholder="公开昵称" required maxlength="16"></div>
      <input name="password" type="password" aria-label="密码" placeholder="密码 · 至少 12 位" autocomplete="new-password" minlength="12" maxlength="128" required>
      <input name="invite" aria-label="邀请码" placeholder="一次性邀请码" autocomplete="off" required maxlength="20">`}
      <details><summary>服务协议与手机号码处理说明</summary>
      <p>请尊重他人，不得发布违法、侵权或骚扰信息。昵称、头像和评论公开展示，发言经自动审核，点赞会通知对方。不得冒用身份、刷屏或操纵点赞。站长可拒绝发布、隐藏或删除违规内容，对重复违规账号限制互动，严重违规时停用账号并限制同一绑定号码重复注册。可通过页脚邮箱举报或申诉，站长将复核并反馈。删除的评论及处置记录按 190 天轮换。</p>
      <p>本站将手机号交给阿里云号码认证服务发送及核验短信。绑定号码加密保存至注销，用于账号去重与互动身份核验，不公开。轮换备份可能延迟清除。可通过页脚邮箱申请更正、撤回同意或注销。未验证仍可阅读公开文章，无法参与互动。</p></details>
      <label class="gu-agree"><input type="checkbox" name="consent" value="phone-v2" required>我已阅读并同意上述协议及号码处理说明</label>
      <div class="gu-destination"><input name="phone" aria-label="手机号" type="tel" autocomplete="tel-national" placeholder="手机号" pattern="1[3-9][0-9]{9}" maxlength="11" required>
      <button type="button" class="gu-send">获取验证码</button></div>
      <input name="code" aria-label="短信验证码" placeholder="6 位短信验证码" class="gu-code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>
      <div class="gu-dispatch"><span role="status"></span></div></div>`,
    setup(form){
      const dialog=form.closest('dialog');dialog.classList.add('gu-verify-sheet','gu-phone');
      const {invite,phone,code,consent}=form.elements,send=form.querySelector('.gu-send');
      const status=form.querySelector('[role=status]'),error=form.querySelector('.gs-error');

      let timer,retry=0;
      function tick(){
        clearTimeout(timer);
        const left=Math.ceil((retry-Date.now())/1000);
        send.disabled=busy||left>0;
        send.textContent=busy?'发送中…':left>0?left+' 秒后重发':delivery?'重新获取':'获取验证码';
        if(left>0&&dialog.open)timer=setTimeout(tick,1000);
      }
      dialog.addEventListener('close',()=>clearTimeout(timer),{once:true});
      for(const field of [invite,phone,consent].filter(Boolean))field.oninput=()=>{delivery=null;code.value=status.textContent=''};
      send.onclick=async()=>{
        if(busy||![invite,consent,phone].filter(Boolean).every(field=>field.reportValidity()))return;
        const data={invite:invite?.value,phone:phone.value,consent:consent.value};
        busy=true;error.textContent='';tick();
        try{
          const result=await api(bind?'bind-phone-code':'phone-code',data);retry=Date.now()+result.retryAfter*1000;
          if(data.phone!==phone.value||data.invite!==invite?.value||!consent.checked)return;
          delivery=result.challenge;code.value='';code.focus();
          status.textContent='发送请求已受理，验证码 5 分钟内有效。';
        }catch(e){error.textContent=e.message}finally{busy=false;tick()}
      };
    },
    submit(data){
      if(!delivery||busy)throw Error('请先获取短信验证码。');
      return api(bind?'bind-phone':'join',{...data,challenge:delivery});
    }
  });
}
