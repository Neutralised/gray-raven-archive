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
        state,code_challenge,code_challenge_method:'S256',allow_signup:'false'});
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
      return String((await profile.json()).id);
    }
  };
}
function auth(origin,provider,store){
  const secure=origin.startsWith('https:');
  check(new URL(origin).origin===origin&&(secure||/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)),'仅支持 HTTPS 或本机回环地址',500);
  const sid=secure?'__Host-gray':'gray-local-'+new URL(origin).port,nonce=sid+'-login';
  const sessions=new Map(),pending=new Map();
  const cookie=(name,value,age)=>`${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure?'; Secure':''}`;
  const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(/;\s*/).map(c=>c.split('=')));
  function trim(map){for(const [key,item] of map)if(item.expires<=Date.now())map.delete(key);check(map.size<1024,'会话过多，稍后重试',429)}
  function accountId(req){
    const key=cookies(req)[sid],entry=sessions.get(key);
    if(entry&&entry.expires>Date.now())return entry.id;
    sessions.delete(key);
  }
  // Sessions identify accounts. The studio independently requires a live member record.
  function issue(req,res,id){
    trim(sessions);sessions.delete(cookies(req)[sid]);
    const key=token();sessions.set(key,{id,expires:Date.now()+28800000});
    res.setHeader('Set-Cookie',[cookie(nonce,'',0),cookie(sid,key,28800)]);
  }
  return {accountId,issue,
    current(req){const id=accountId(req);return id&&store.member(id)},
    start(res){
      trim(pending);
      const state=token(),verifier=token(),binding=token();
      pending.set(state,{binding,verifier,expires:Date.now()+600000});
      res.setHeader('Set-Cookie',cookie(nonce,binding,600));
      return provider.authorize(state,verifier);
    },
    async finish(req,res,params){
      const code=params.get('code'),state=params.get('state'),attempt=pending.get(state);
      check(code&&attempt&&attempt.expires>Date.now()&&attempt.binding===cookies(req)[nonce],'登录验证过期，请重新登录',401);
      pending.delete(state);
      const id=await provider.identify(code,attempt.verifier);
      check(store.member(id),'当前账号未获邀请，请联系站长');
      issue(req,res,id);
    },
    logout(req,res){sessions.delete(cookies(req)[sid]);res.setHeader('Set-Cookie',cookie(sid,'',0))},
    revoke(id){for(const [key,entry] of sessions)if(entry.id===id)sessions.delete(key)}
  };
}
module.exports={auth,github};
