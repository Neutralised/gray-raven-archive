// Online access is verified by this service. Static Hexo envelopes use a separate offline reader.
const {randomBytes,scrypt,timingSafeEqual}=require('node:crypto');
const derive=require('node:util').promisify(scrypt);
const {isIP}=require('node:net');
const {check}=require('./store.cjs');
const {limiter}=require('./identity.cjs');
const {validId}=require('../theme/content.cjs');
const ttl=15*60*1000;
let active=0;
async function digest(password,salt){
  check(typeof password==='string'&&password.trim().length>=8&&password.length<=128,'阅读密码需要 8 至 128 个字符。',400);
  check(active<4,'当前解锁请求较多，请稍后重试。',429);
  active++;
  try{return await derive(password,salt,32,{N:32768,r:8,p:2,maxmem:64*1024*1024})}finally{active--}
}
async function credential(password){
  const salt=randomBytes(16);
  return JSON.stringify({salt:salt.toString('base64'),hash:(await digest(password,salt)).toString('base64')});
}
function reading(store,login,{trustProxy=false,clock=Date.now}){
  const limit=limiter(clock);
  function allowed(req,{id,stamp}){
    if(!stamp)return true;
    const entry=login.readings(req)?.get(id);
    return entry?.stamp===stamp&&entry.expires>clock();
  }
  async function handle({req,res,route,post,input,json,send}){
    const match=/^\/api\/read\/([a-z0-9-]+)(?:\/(?:media\/([a-f0-9]{64}\.(?:png|webp|jpg))|(cover)))?$/.exec(route);
    check(match&&validId(match[1]),'找不到该文章',404);
    const id=match[1],file=match[2]||match[3];
    if(post&&!file&&input.lock===true){
      login.readings(req)?.delete(id);return json({locked:true});
    }
    const {live,stamp}=store.readingKey(id);
    let grants;
    if(post){
      check(!file,'请求方法不正确',405);
      const peer=req.socket.remoteAddress,real=req.headers['x-real-ip'];
      const ip=trustProxy&&peer==='127.0.0.1'&&typeof real==='string'&&isIP(real)?real:peer;
      limit('read:'+ip,24);limit('post:'+ip+':'+id,8);
      const session=login.accountId(req);
      const {salt,hash}=JSON.parse(live);
      const key=await digest(input.password,Buffer.from(salt,'base64'));
      check(timingSafeEqual(key,Buffer.from(hash,'base64')),'阅读密码不正确，请重试。',403);
      check(session===login.accountId(req)&&store.readingKey(id).stamp===stamp,'文章或登录状态已变更，请重试。',409);
      grants=login.readings(req,res);
      grants.delete(id);
      if(grants.size>=16)grants.delete(grants.keys().next().value);
      grants.set(id,{stamp,expires:clock()+ttl});
    }else grants=login.readings(req);
    const grant=grants?.get(id);
    if(grant?.stamp!==stamp||grant.expires<=clock()){
      if(!file&&!post)return json({locked:true});
      check(false,'请先解锁文章。',403);
    }
    const result=store.protectedPost(id,stamp,file);
    if(file)return send(result.file,result.bytes);
    return json({...result,remaining:grant.expires-clock()});
  }
  return {allowed,handle};
}
module.exports={reading,credential};
