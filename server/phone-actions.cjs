// Reuse the registration gateway and its persistent budget. Each proof is scoped
// to a purpose, the account, its current phone and password version, and (when signed in) a session.
const {randomBytes}=require('node:crypto');
const {check}=require('./store.cjs');
function lifecycle({accounts,identity,phones,readers,readerState},login,auth,limit){
  function allowed(id){
    return !!id&&id!=='1'&&readerState(id)==='normal'&&phones.linked(id);
  }
  async function handle({req,res,input,a,send,ip}){
    const {purpose,handle,phone}=input,reset=purpose==='reset',change=purpose==='change';
    check(reset||change||purpose==='close','请选择操作。',400);
    limit('phone-action:'+ip,10);
    if(send)limit('phone:'+ip,4);
    if(reset){
      check(!a,'请先退出登录。',409);
      phones.fields(input,'reset');
      if(!send)check(typeof input.next==='string'&&input.next.length>=12&&input.next.length<=128,'新密码需要 12 至 128 个字符。',400);
    }
    const user=reset?typeof handle==='string'&&handle.length<=32&&accounts.credentials(handle.trim().toLowerCase()):a;
    const id=user?.id;
    if(reset){
      const match=user?.digest&&allowed(id)&&phones.matches(id,phone);
      if(!match){
        if(send)return {challenge:randomBytes(18).toString('hex'),retryAfter:60};
        check(false,'验证码无效或已过期，请重新获取。',400);
      }
    }else{
      check(a&&allowed(id),'仅限正常状态的已验证读者，请联系站长。');
      await auth.confirm(id,input,false,()=>login.accountId(req)===id&&allowed(id));
      if(purpose==='close')check(readers.eligible(id),'有创作记录的账号请联系站长处理。');
      check(phones.matches(id,phone),'请填写当前绑定的手机号。',400);
      if(!send&&purpose==='close')check(input.confirm==='注销','请输入“注销”确认。',400);
    }
    const session=reset?'':login.list(req).find(s=>s.current)?.ref;
    const fingerprint=phones.fingerprint(id),saved=accounts.credentials(identity.info(id).handle);
    const scope=[purpose,id,session,fingerprint,Buffer.from(saved.salt).toString('hex')].join(':');
    const current=()=>allowed(id)&&phones.fingerprint(id)===fingerprint&&
      Buffer.from(accounts.credentials(saved.handle)?.salt||[]).equals(saved.salt)&&
      (reset||login.accountId(req)===id)&&!accounts.policy.current().maintenance;
    const fresh=()=>check(current(),'账号状态已变化，请重新验证。',409);
    const next={...input,phone:input.newPhone,code:input.newCode,challenge:input.newChallenge};
    if(send){
      if(change&&input.destination==='new'){
        check(input.newPhone!==phone,'请填写不同的新号码。',400);
        return phones.issue(next,ip,id,scope+':new');
      }
      return phones.issue(input,ip,id,scope);
    }
    const proof=await phones.verify(input,id,scope,change||reset);fresh();
    if(change){
      check(input.newPhone!==phone,'请填写不同的新号码。',400);
      const attach=await phones.verify(next,id,scope+':new');fresh();
      phones.replace(id,attach,()=>{
        accounts.notify(id,'绑定手机已更换，其他设备已退出。如非本人操作，请立即联系站长。');
        proof(id,'proof');
      });
    }else if(reset){
      await auth.reset({saved,apply(salt,digest){fresh();proof(id,'proof');identity.changePassword(id,saved.digest,salt,digest)}},input.next);
    }else{
      proof(id,'proof');readers.close(id);
    }
    if(req.audit)req.audit.actor=id;
    login.revoke(id);
    if(change)login.issue(req,res,id);
    if(purpose==='close')login.logout(req,res);
    return {ok:true};
  }
  async function dispatch(args){
    if(args.input.purpose!=='reset'||!args.send)return handle(args);
    // Keep delivery status private even when PNVS or a per-recipient budget rejects a send.
    const floor=require('node:timers/promises').setTimeout(1000+randomBytes(1)[0]);
    try{return await handle(args)}catch(e){
      if(e.status!==503&&!e.phoneBudget)throw e;
      if(args.req.audit)args.req.audit.failure=e.status;
      return {challenge:randomBytes(18).toString('hex'),retryAfter:60};
    }finally{await floor}
  }
  return {handle:dispatch,allowed};
}
module.exports={lifecycle};
