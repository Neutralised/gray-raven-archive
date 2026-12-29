const {randomBytes,hkdfSync,createCipheriv,createHmac}=require('node:crypto');
const {check}=require('./store.cjs');
const consent='phone-v2';
function configuration(env){
  check([undefined,'0','1'].includes(env.GRAY_PHONE_SIGNUP),'GRAY_PHONE_SIGNUP 仅支持 0 或 1',400);
  if(env.GRAY_PHONE_SIGNUP!=='1')return;
  check(!env.GRAY_MAIL_PROVIDER&&!env.GRAY_MAIL_URL,'短信注册试点与邮箱注册不能同时启用。',400);
  check(env.GRAY_ORIGIN?.startsWith('https://')&&env.GRAY_TRUST_PROXY==='1','短信注册需要 HTTPS 和受信任的本机网关。',400);
  const key=env.GRAY_PHONE_KEY;
  check(/^[0-9a-f]{64}$/i.test(key||''),'请配置独立的 32 字节号码保护密钥。',400);
  return {gateway:require('./pnvs.cjs').pnvs(env),key:Buffer.from(key,'hex')};
}
function openPhones({db,one,run,atomic},options,clock=Date.now){
  const saved=one("SELECT value FROM settings WHERE key='phone_registration'");
  if(!options){check(!saved,'此数据库已启用手机验证，请恢复号码认证配置。',409);return}
  const {key,gateway}=options;
  const encryptionKey=hkdfSync('sha256',key,'','gray-phone-seal-v1',32);
  const tag=value=>createHmac('sha256',key).update(value).digest('hex');
  const marker=tag('gray-phone-key-v1');
  check(!saved||marker===saved.value,'号码保护密钥与数据库不匹配。',409);
  run("INSERT OR IGNORE INTO settings VALUES('phone_registration',?)",marker);
  db.exec(`CREATE TABLE IF NOT EXISTS verified_phones(
    account INTEGER PRIMARY KEY REFERENCES accounts(id), fingerprint TEXT UNIQUE NOT NULL,
    sealed BLOB NOT NULL, verified_at INTEGER NOT NULL, agreement TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS phone_budget(at INTEGER NOT NULL,recipient TEXT NOT NULL,source TEXT NOT NULL,invitation TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS phone_window ON phone_budget(at)`);
  const pending=new Map(),day=86400000,cap=20;
  const linked=id=>!!one('SELECT 1 FROM verified_phones WHERE account=?',id);
  function clean(now){run('DELETE FROM phone_budget WHERE at<=?',now-day)}
  clean(clock());
  function fields(input,account){
    check(input.consent===consent,'请阅读并同意服务协议和手机号码处理说明。',400);
    check(typeof input.phone==='string'&&/^1[3-9]\d{9}$/.test(input.phone),'请填写中国内地手机号码。',400);
    if(account)return {recipient:tag('phone:'+input.phone),invitation:tag('bind:'+account)};
    check(typeof input.invite==='string'&&input.invite,'试点仅限受邀用户。',403);
    return {recipient:tag('phone:'+input.phone),invitation:tag('invite:'+input.invite.trim())};
  }
  async function issue(input,ip,account,scope=account){
    const {recipient,invitation}=fields(input,scope),source=tag('ip:'+ip),now=clock();
    // Count attempts before delivery, including timeouts, and retain the cap across restarts.
    atomic(()=>{
      clean(now);
      const usage=one(`SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE source=?) AS ip,
        COUNT(*) FILTER(WHERE invitation=?) AS invites,COUNT(*) FILTER(WHERE recipient=?) AS sent,
        MAX(at) FILTER(WHERE recipient=?) AS last FROM phone_budget`,source,invitation,recipient,recipient);
      if(usage.total>=cap||usage.ip>=6||usage.invites>=3||usage.sent>=3||(usage.last!==null&&now-usage.last<60000))
        throw Object.assign(new Error('已达到发送限制，请稍后再试。'),{status:429,phoneBudget:true});
      run('INSERT INTO phone_budget VALUES(?,?,?,?)',now,recipient,source,invitation);
    });
    for(const [k,p] of pending)if(p.expires<=now)pending.delete(k);
    const challenge=randomBytes(18).toString('hex'),entry={challenge,githubRef:input.githubRef,invitation,expires:now+300000,left:5,busy:true};
    pending.set(recipient,entry);
    try{await gateway.send(input.phone,challenge);entry.busy=false}
    catch(e){if(pending.get(recipient)===entry)pending.delete(recipient);throw e}
    return {challenge,retryAfter:60};
  }
  async function verify(input,account,scope=account,retryProof=false){
    const {recipient,invitation}=fields(input,scope),entry=pending.get(recipient);
    const invalid='验证码无效或已过期，请重新获取。';
    const current=()=>entry&&pending.get(recipient)===entry&&entry.expires>clock();
    check(current()&&entry.githubRef===input.githubRef&&entry.invitation===invitation&&entry.challenge===input.challenge&&!entry.busy,invalid,400);
    check(typeof input.code==='string'&&/^\d{6}$/.test(input.code),invalid,400);
    // PNVS consumes a correct code. Allow a second field to be corrected within this challenge only.
    const signature=retryProof&&tag('proof:'+entry.challenge+':'+input.code);
    check(entry.left>0,invalid,400);
    if(!entry.proof||entry.proof!==signature){
      entry.left--;
      check(!entry.proof,invalid,400);
      entry.busy=true;
      let ok;
      try{ok=await gateway.verify(input.phone,entry.challenge,input.code)}finally{entry.busy=false}
      check(ok===true&&current(),invalid,400);
      if(retryProof){entry.proof=signature;entry.left=5}else entry.busy=true;
    }
    return (id,mode)=>{
      check(current()&&(account?id===account:id!=='1'),invalid,400);pending.delete(recipient);
      if(mode==='proof')return;
      if(mode==='replace')run('DELETE FROM verified_phones WHERE account=?',id);
      check(!linked(id),'此账号已完成绑定。',409);
      check(!one('SELECT 1 FROM verified_phones WHERE fingerprint=?',recipient),'此号码已绑定账号，请登录。',409);
      const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey,iv);
      cipher.setAAD(Buffer.from('phone:'+id));
      const bytes=Buffer.concat([iv,cipher.update(input.phone,'utf8'),cipher.final(),cipher.getAuthTag()]);
      run('INSERT INTO verified_phones VALUES(?,?,?,?,?)',id,recipient,bytes,clock(),consent);
    };
  }
  function budget(){
    const {used}=one('SELECT COUNT(*) AS used FROM phone_budget WHERE at>?',clock()-day);
    return {used,cap};
  }
  const fingerprint=id=>one('SELECT fingerprint FROM verified_phones WHERE account=?',id)?.fingerprint;
  const matches=(id,phone)=>!!id&&typeof phone==='string'&&fingerprint(id)===tag('phone:'+phone);
  return {fields,issue,verify,linked,budget,fingerprint,matches,replace:(id,attach,finish)=>atomic(()=>{attach(id,'replace');finish()}),bind:(id,attach)=>atomic(()=>attach(id)),prune:()=>{const now=clock();clean(now);for(const [k,p] of pending)if(p.expires<=now)pending.delete(k)}};
}
module.exports={openPhones,configuration};
