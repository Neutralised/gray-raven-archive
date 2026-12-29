const {randomBytes,createHash}=require('node:crypto');
const {check}=require('./store.cjs');
const token=()=>randomBytes(32).toString('base64url');
function github({clientId,secret,origin},request=fetch){
  check(clientId&&secret,'缺少 GitHub OAuth 配置',500);
  const redirect_uri=origin+'/auth/callback';
  return {
    authorize(state,verifier){
      const code_challenge=createHash('sha256').update(verifier).digest('base64url');
      return 'https://github.com/login/oauth/authorize?'+new URLSearchParams({client_id:clientId,redirect_uri,
        state,code_challenge,code_challenge_method:'S256',allow_signup:'false',prompt:'select_account'});
    },
    async identify(code,verifier){
      const headers={Accept:'application/json','User-Agent':'Gray-Archive'};
      const exchange=await request('https://github.com/login/oauth/access_token',{method:'POST',headers,
        body:new URLSearchParams({client_id:clientId,client_secret:secret,code,redirect_uri,code_verifier:verifier}),
        redirect:'error',signal:AbortSignal.timeout(10000)});
      check(exchange.ok,'GitHub 暂时不可用',502);
      const data=await exchange.json();
      check(data.access_token,'登录已失效，请重新登录',401);
      const profile=await request('https://api.github.com/user',{headers:{...headers,Authorization:'Bearer '+data.access_token},
        redirect:'error',signal:AbortSignal.timeout(10000)});
      check(profile.ok,'未能验证 GitHub 账号',401);
      const id=(await profile.json()).id;
      check(Number.isSafeInteger(id)&&id>0,'无法验证 GitHub 编号',502);
      return String(id);
    }
  };
}
function auth(origin,provider,store,{trustProxy=false,clock=Date.now}={}){
  const limit=require('./identity.cjs').limiter(clock);
  const {clientAddress}=require('./connection.cjs');
  const secure=origin.startsWith('https:');
  check(new URL(origin).origin===origin&&(secure||/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)),'仅支持 HTTPS 或本机回环地址',500);
  const sid=secure?'__Host-gray':'gray-local-'+new URL(origin).port,nonce=sid+'-login';
  const sessions=new Map(),pending=new Map(),guests=new Map(),reader=sid+'-reader';
  const cookie=(name,value,age)=>`${name}=${value}; Path=/; HttpOnly; SameSite=Lax${age===undefined?'':'; Max-Age='+age}${secure?'; Secure':''}`;
  const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(/;\s*/).map(c=>c.split('=')));
  function trim(map){for(const [key,item] of map)if(item.expires<=Date.now())map.delete(key);check(map.size<1024,'会话过多，稍后重试',429)}
  const blocked=(id,created)=>['blocked','closed','expired'].includes(store.extension?.readerState?.(id,created));
  function accountId(req){
    const key=cookies(req)[sid],entry=sessions.get(key);
    if(entry&&entry.expires>Date.now()&&!blocked(entry.id,entry.created))return entry.id;
    sessions.delete(key);
  }
  function device(req){
    const ua=req.headers['user-agent']||'';
    const browser=/Edg\//.test(ua)?'Edge':/Firefox\//.test(ua)?'Firefox':/Chrome\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'浏览器';
    const system=/Android/.test(ua)?'Android':/iPhone|iPad/.test(ua)?'iOS':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'';
    return [browser,system].filter(Boolean).join(' · ');
  }
  // Sessions identify accounts. The studio independently requires a live member record.
  const registrations=new Map();
  function registration(req,ref){
    const key=cookies(req)[nonce],entry=registrations.get(key);
    const policy=store.extension.accounts.policy.current();
    check(entry&&entry.expires>Date.now()&&!accountId(req)&&policy.github==='linked'&&policy.registration==='invite'&&!policy.maintenance&&
      (ref===undefined||entry.ref===ref),'GitHub 注册授权已失效，请重新授权。',409);
    return entry;
  }
  function issue(req,res,id){
    if(blocked(id))throw Object.assign(new Error('账号已停用，可通过页脚邮箱申诉。'),{status:403,blocked:true});
    registrations.delete(cookies(req)[nonce]);
    guests.delete(cookies(req)[reader]);
    sessions.delete(cookies(req)[sid]);trim(sessions);
    const key=token(),created=Date.now();
    if(req.audit)req.audit.actor=id;
    sessions.set(key,{id,created,device:device(req),ref:token(),expires:created+28800000});
    res.setHeader('Set-Cookie',[cookie(nonce,'',0),cookie(sid,key,28800)]);
  }
  return {accountId,issue,registration,
    // Members use their device session. Guest grants follow a browser session cookie.
    readings(req,res){
      const jar=cookies(req);
      const session=accountId(req)&&sessions.get(jar[sid]);
      if(session){
        if(res)session.grants??=new Map();
        return session.grants;
      }
      let key=jar[reader],grants=guests.get(key);
      if(grants){
        // Refresh insertion order so idle sessions are evicted first at capacity.
        guests.delete(key);
      }else{
        if(!res)return;
        key=token();grants=new Map();
        if(guests.size>=1024)guests.delete(guests.keys().next().value);
        res.setHeader('Set-Cookie',cookie(reader,key));
      }
      guests.set(key,grants);
      return grants;
    },
    current(req){const id=accountId(req);return id&&store.member(id)},
    // Public references are independent of the bearer cookies.
    list(req){
      const id=accountId(req),current=cookies(req)[sid];check(id,'请重新登录',401);
      return [...sessions].filter(([,s])=>s.id===id&&s.expires>Date.now())
        .map(([key,{created,device,ref}])=>({current:key===current,created,device,ref})).reverse();
    },
    endOthers(req,ref){
      const id=accountId(req),current=cookies(req)[sid];check(id,'请重新登录',401);
      check(ref==='others'||typeof ref==='string','请选择登录设备',400);
      let found=false;
      for(const [key,s] of sessions)if(key!==current&&s.id===id&&(ref==='others'||ref===s.ref)){
        sessions.delete(key);found=true;
      }
      check(found||ref==='others','该登录已失效',404);
    },
    start(res,req,link=false){
      limit('github:'+clientAddress(req,trustProxy),30);
      registrations.delete(cookies(req)[nonce]);trim(pending);
      const state=token(),verifier=token(),binding=token();
      const session=link&&sessions.get(cookies(req)[sid]);
      if(link)check(session&&accountId(req)&&store.extension?.identity,'请重新登录',401);
      pending.set(state,{binding,verifier,session,expires:Date.now()+600000});
      res.setHeader('Set-Cookie',cookie(nonce,binding,600));
      return provider.authorize(state,verifier,req,res);
    },
    async finish(req,res,params){
      const code=params.get('code'),state=params.get('state'),attempt=pending.get(state);
      check(code&&attempt&&attempt.expires>Date.now()&&attempt.binding===cookies(req)[nonce],'登录验证过期，请重新登录',401);
      pending.delete(state);
      const remote=await provider.identify(code,attempt.verifier);
      const identity=store.extension?.identity;
      const policy=store.extension?.accounts?.policy.current();
      if(identity&&policy&&(policy.github==='owner'||policy.maintenance)){
        check(!attempt.session&&identity.lookup(remote)==='1','当前仅允许站长通过 GitHub 登录。',403);
      }
      if(attempt.session){
        const id=accountId(req);
        check(identity&&id&&sessions.get(cookies(req)[sid])===attempt.session,'登录状态已变化，请重新绑定',401);
        identity.link(id,remote);
        issue(req,res,id);return;
      }
      const id=identity?identity.lookup(remote):remote;
      if(identity&&!id&&store.extension.phones&&policy.registration==='invite'&&!accountId(req)){
        trim(registrations);
        const key=token();
        registrations.set(key,{remote,ref:token(),expires:Date.now()+600000});
        res.setHeader('Set-Cookie',cookie(nonce,key,600));
        return 'register';
      }
      if(identity)check(id,'该 GitHub 账号尚未绑定，请先使用站内账号登录',403);
      else check(store.member(id),'当前账号未获邀请，请联系站长');
      issue(req,res,id);
    },
    logout(req,res){registrations.delete(cookies(req)[nonce]);guests.delete(cookies(req)[reader]);sessions.delete(cookies(req)[sid]);res.setHeader('Set-Cookie',cookie(sid,'',0))},
    revoke(id){for(const [key,entry] of sessions)if(entry.id===id)sessions.delete(key)}
  };
}
module.exports={auth,github};
