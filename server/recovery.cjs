// Verification codes live only in the issuing service process. A restart invalidates all outstanding codes.
const {randomBytes,randomInt,createHmac,timingSafeEqual}=require('node:crypto');
const {check}=require('./store.cjs');
const purposes={join:'注册账号',bind:'绑定找回邮箱',reset:'重置密码'};
const invalid='验证码有误或已失效，请检查邮箱或重新获取。';
function address(value){
  check(typeof value==='string'&&value.length<=254,'请输入有效的邮箱地址。',400);
  const email=value.trim().toLowerCase();
  check(/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(email)&&email.indexOf('@')<=64,
    '请输入有效的邮箱地址。',400);
  return email;
}
function mailGateway(env,request=fetch){
  const {GRAY_MAIL_URL:custom,GRAY_MAIL_FROM:from,GRAY_MAIL_TOKEN:token,GRAY_MAIL_PROVIDER:provider}=env;
  if(!provider&&!custom&&!from&&!token)return;
  const resend=provider==='resend';
  check(!provider||provider==='custom'||resend,'GRAY_MAIL_PROVIDER 仅支持 custom 或 resend',400);
  check(!resend||!custom,'使用 Resend 时请移除 GRAY_MAIL_URL',400);
  const url=resend?'https://api.resend.com/emails':custom;
  const endpoint=URL.canParse(url)?new URL(url):null;
  check(endpoint?.protocol==='https:'&&!endpoint.username&&!endpoint.password&&!endpoint.hash&&
    from?.trim()&&token?.trim()&&!/[\r\n]/.test(from+token)&&!/^YOUR_/.test(from)&&!/^YOUR_/.test(token),
    '请完整配置 HTTPS 邮件网关、发件人和访问令牌',400);
  if(resend)address(from.match(/<([^<>]+)>$/)?.[1]||from);
  let active=0;
  async function deliver(email,subject,text){
    check(active<16,'邮件服务繁忙',429);
    active++;
    try{
      const res=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({from,to:[email],subject,text})});
      if(resend&&res.ok){
        const result=await res.json();
        if(typeof result?.id==='string'&&result.id)return;
        throw Error('未取得投递编号');
      }
      await res.body?.cancel();
      if(!res.ok)throw Error('邮件网关未接受请求');
    }finally{active--}
  }
  return {provider:resend?'Resend':'HTTPS',
    test:email=>deliver(address(email),(env.GRAY_TITLE||'灰域档案')+' · 邮件配置测试','这是一封站长主动发出的配置测试邮件，无需回复。'),
    send({email,code,purpose}){
      return deliver(email,(env.GRAY_TITLE||'灰域档案')+' · '+purposes[purpose],
        '你正在'+purposes[purpose]+'。验证码为 '+code+'，10 分钟内有效。请勿转发或向他人提供验证码。如非本人操作，请忽略本邮件。');
    }};
}
function openRecovery({db,run,one,atomic},accounts,mailer,clock=Date.now){
  if(!mailer){
    check(!one("SELECT 1 FROM settings WHERE key='verified_registration'"),'此站点已启用邮箱验证，请恢复邮件配置后再启动。',409);
    return;
  }
  db.exec('CREATE TABLE IF NOT EXISTS verified_emails(account INTEGER PRIMARY KEY REFERENCES accounts(id),address TEXT NOT NULL UNIQUE,verified_at INTEGER NOT NULL)');
  run("INSERT OR IGNORE INTO settings VALUES('verified_registration','1')");
  const lookup=email=>one('SELECT CAST(a.id AS TEXT) AS id,a.digest,a.salt FROM verified_emails e JOIN accounts a ON a.id=e.account WHERE e.address=? AND a.id<>1 AND a.digest IS NOT NULL',email);
  const linked=id=>one('SELECT address FROM verified_emails WHERE account=?',id)?.address;
  const secret=randomBytes(32),pending=new Map(),recipients=new Map();
  const mac=(challenge,code)=>createHmac('sha256',secret).update(challenge+':'+code).digest();
  const slot=(purpose,email)=>purpose+':'+email;
  function issue(input,actor){
    const {purpose}=input,email=address(input.email),now=clock();
    check(typeof purpose==='string'&&Object.hasOwn(purposes,purpose),'无法识别邮件用途。',400);
    if(purpose==='bind')check(actor&&actor!=='1'&&!linked(actor),'请先登录尚未绑定邮箱的站内账号。',403);
    for(const [key,value] of pending)if(value.expires<=now)pending.delete(key);
    const key=slot(purpose,email),prior=pending.get(key);
    check(!prior||now>=prior.retry,'验证码已发送，请稍后再试。',429);
    check(prior||pending.size<2048,'验证请求较多，请稍后再试。',429);
    // Share the recipient budget across purposes and source addresses, including unknown accounts.
    for(const [recipient,times] of recipients){
      if(times.at(-1)>now-3600000)break;
      recipients.delete(recipient);
    }
    const recent=(recipients.get(email)||[]).filter(time=>time>now-3600000);
    check(recent.length<5&&(recent.length||recipients.size<4096),'该邮箱的验证请求较多，请稍后重试。',429);
    recent.push(now);recipients.delete(email);recipients.set(email,recent);
    const challenge=randomBytes(24).toString('base64url'),code=String(randomInt(1000000)).padStart(6,'0');
    const saved=purpose==='reset'?lookup(email):null;
    const entry={challenge,proof:mac(challenge,code),attempts:5,expires:now+600000,retry:now+60000,
      actor:purpose==='bind'?actor:null,saved};
    pending.set(key,entry);
    // Queue delivery after the same reply for known and unknown reset addresses. Never log the payload.
    if(purpose!=='reset'||saved)setImmediate(async()=>{
      if(pending.get(key)!==entry||entry.expires<=clock())return;
      try{await mailer.send({purpose,email,code,challenge})}
      catch{entry.attempts=0;console.warn('验证码邮件投递失败，请检查邮件网关。')}
    });
    return {challenge,retryAfter:60};
  }
  function verify(purpose,input,actor){
    const email=address(input.email),key=slot(purpose,email),entry=pending.get(key);
    const valid=()=>entry&&pending.get(key)===entry&&clock()<entry.expires&&entry.attempts>0&&
      input.challenge===entry.challenge&&entry.actor===(actor??null);
    check(valid(),invalid,400);
    if(typeof input.code!=='string'||!/^\d{6}$/.test(input.code)||!timingSafeEqual(entry.proof,mac(entry.challenge,input.code))){
      entry.attempts--;check(false,invalid,400);
    }
    // Recheck after password derivation. At most one concurrent request can consume the proof.
    const consume=()=>{check(valid(),invalid,400);entry.attempts=0};
    if(purpose==='reset'){
      const saved=entry.saved,live=lookup(email);
      check(saved&&live?.id===saved.id&&timingSafeEqual(saved.digest,live.digest),invalid,400);
      return {saved,apply(salt,digest){
        atomic(()=>{
          consume();
          check(run('UPDATE accounts SET salt=?,digest=? WHERE id=? AND digest=? AND id<>1',salt,digest,saved.id,saved.digest).changes,invalid,400);
          accounts.notify(saved.id,'已通过验证邮箱重置密码，所有设备已退出。如非本人操作，请立即联系站长。');
        });
      }};
    }
    const attach=id=>{
      check(id!=='1'&&(!actor||id===actor));
      check(!linked(id)&&!lookup(email),'该账号或邮箱已绑定，请使用已有账号登录。',409);
      consume();run('INSERT INTO verified_emails VALUES(?,?,?)',id,email,clock());
    };
    if(purpose==='join')return attach;
    return ()=>atomic(()=>{attach(actor);accounts.notify(actor,'找回邮箱已验证。如非本人操作，请立即联系站长。')});
  }
  function masked(id){
    const email=linked(id);if(!email)return null;
    return email[0]+'***'+email.slice(email.indexOf('@'));
  }
  return {issue,verify,masked};
}
module.exports={openRecovery,mailGateway};
