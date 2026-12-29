// Local account numbers and external subjects belong to different namespaces.
const {randomBytes,scrypt,timingSafeEqual}=require('node:crypto');
const derive=require('node:util').promisify(scrypt);
const {check}=require('./store.cjs');
const validSubject=id=>typeof id==='string'&&/^[1-9]\d{0,15}$/.test(id);
function openIdentity({db,one,run,atomic},accounts,fresh,ownerGitHub,ownerName){
  check(validSubject(ownerGitHub),'请指定站长的 GitHub 数字 ID',400);
  if(fresh){
    db.exec('CREATE TABLE github_accounts(subject TEXT PRIMARY KEY NOT NULL, account INTEGER NOT NULL UNIQUE REFERENCES accounts(id))');
    // This reserved account has no password. Only the configured GitHub identity can sign in.
    run("INSERT INTO accounts(id,handle,name) VALUES(1,'@owner',?)",ownerName);
    run('INSERT INTO github_accounts VALUES(?,1)',ownerGitHub);
  }
  const lookup=remote=>one('SELECT CAST(account AS TEXT) AS id FROM github_accounts WHERE subject=?',remote)?.id;
  check(lookup(ownerGitHub)==='1','社区库的站长与配置不匹配',409);
  const info=id=>one('SELECT handle,digest IS NOT NULL AS local,subject FROM accounts LEFT JOIN github_accounts ON account=id WHERE id=?',id);
  // Registration already owns a transaction. Never open a second one here.
  function attach(id,remote){
    check(validSubject(remote)&&id!=='1'&&!info(id)?.subject&&!lookup(remote),'该账号已绑定其他身份',409);
    run('INSERT INTO github_accounts VALUES(?,?)',remote,id);
    accounts.notify(id,'已绑定 GitHub 登录。如非本人操作，请立即修改密码并解除绑定。');
  }
  function link(id,remote){
    check(validSubject(remote)&&id!=='1','无法绑定该身份',403);
    atomic(()=>{
      const current=info(id);check(current?.local,'请先使用站内账号登录',403);
      attach(id,remote);
    });
  }
  function unlink(id){
    atomic(()=>{
      check(id!=='1'&&info(id)?.local,'此账号必须通过 GitHub 登录',403);
      check(run('DELETE FROM github_accounts WHERE account=?',id).changes,'尚未绑定 GitHub',409);
      accounts.notify(id,'已解除 GitHub 绑定，并退出其他设备。');
    });
  }
  function changePassword(id,prior,salt,digest){
    atomic(()=>{
      check(run('UPDATE accounts SET salt=?,digest=? WHERE id=? AND digest=?',salt,digest,id,prior).changes,'密码已发生变化，请重新登录',409);
      accounts.notify(id,'密码已更新，其他设备已退出。');
    });
  }
  return {lookup,info,link,attach,unlink,changePassword};
}

// Bounded sliding windows per single service process. Never trust arbitrary forwarded addresses.
function limiter(clock=Date.now){
  const buckets=new Map();
  return (key,max)=>{
    const now=clock(),cutoff=now-60000;
    for(const [k,times] of buckets){if(times.at(-1)>cutoff)break;buckets.delete(k)}
    const recent=(buckets.get(key)||[]).filter(t=>t>cutoff);
    check(recent.length<max&&(buckets.has(key)||buckets.size<4096),'操作过于频繁，请一分钟后再试。',429);
    recent.push(now);buckets.delete(key);buckets.set(key,recent);
  };
}
function passwords(accounts,identity,limit){
  let active=0;
  async function hash(password,salt){
    check(active<4,'登录请求较多，请稍后再试。',429);
    active++;
    try{return await derive(password,salt,32)}finally{active--}
  }
  function valid(password){
    const min=identity?12:8;
    check(typeof password==='string'&&password.length>=min&&password.length<=128,'密码需要 '+min+' 至 128 个字符',400);
  }
  function matches(saved,digest){
    check(saved?.digest&&timingSafeEqual(saved.digest,digest),'账号或密码不正确',401);
    const live=accounts.credentials(saved.handle);
    check(live?.digest&&timingSafeEqual(live.digest,digest),'密码已更新，请重新登录',401);
  }
  async function sign(address,join,{handle,password},name,onCreated,beforeCreate){
    limit((join?'join:':'login:')+address,join?5:30);
    check(typeof handle==='string'&&/^[a-zA-Z0-9_-]{3,32}$/.test(handle.trim()),'账号请用 3 至 32 位字母、数字、下划线或短横线',400);
    handle=handle.trim().toLowerCase();valid(password);
    if(!join)limit('handle:'+handle,8);
    const saved=accounts.credentials(handle);
    const salt=saved?.salt||randomBytes(16),digest=await hash(password,salt);
    if(join&&beforeCreate){
      check(!saved,'该账号已被使用，请换一个账号。',409);
      onCreated=await beforeCreate();
    }
    if(join)return accounts.register(handle,name,salt,digest,onCreated);
    matches(saved,digest);return accounts.account(saved.id);
  }
  async function confirm(id,input,changing,stillCurrent){
    limit('sensitive:'+id,8);
    const info=identity.info(id);check(info?.local,'此账号必须通过 GitHub 登录',403);
    const saved=accounts.credentials(info.handle);valid(input.password);
    matches(saved,await hash(input.password,saved.salt));
    if(changing){
      valid(input.next);check(input.password!==input.next,'新密码不能和当前密码相同',400);
      const salt=randomBytes(16),digest=await hash(input.next,salt);
      check(stillCurrent(),'登录已失效，请重试',401);
      identity.changePassword(id,saved.digest,salt,digest);
    }else check(stillCurrent(),'登录已失效，请重试',401);
  }
  async function reset({saved,apply},next){
    valid(next);
    check(!timingSafeEqual(saved.digest,await hash(next,saved.salt)),'请设置与原密码不同的新密码。',400);
    const salt=randomBytes(16);
    apply(salt,await hash(next,salt));
    return saved.id;
  }
  return {sign,confirm,reset};
}
module.exports={openIdentity,limiter,passwords,validSubject};
