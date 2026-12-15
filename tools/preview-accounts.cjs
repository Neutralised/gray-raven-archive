// Loopback fixture with a browser-specific simulated provider. No real GitHub requests or role picker.
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes,createHash}=require('node:crypto');
const {createSite}=require('../server/community-site.cjs');
const {accountPreviewId}=require('../server/community.cjs');
const {check}=require('../server/store.cjs');
const {seed}=require('./preview-team.cjs');
function preview(port,filename=':memory:'){
  const origin='http://127.0.0.1:'+port,providerCookie='gray-sim-'+port+'=',codes=new Map();
  const random=()=>randomBytes(32).toString('hex');
  return createSite({origin,filename,ownerGitHub:'1',ownerName:'北辰',seed,
    databaseId:accountPreviewId,flags:'data-simulated'}, {
    authorize(state,verifier,req,res){
      let key=(req.headers.cookie||'').split(/;\s*/).find(item=>item.startsWith(providerCookie))?.slice(providerCookie.length);
      if(!key||!/^[a-f0-9]{64}$/.test(key)){
        key=random();res.appendHeader('Set-Cookie',providerCookie+key+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000');
      }
      const id=String(100000000000000+createHash('sha256').update(key).digest().readUIntBE(0,6));
      for(const [k,v] of codes)if(v.expires<Date.now())codes.delete(k);
      const code=random();codes.set(code,{verifier,id,expires:Date.now()+60000});
      return origin+'/auth/callback?state='+state+'&code='+code;
    },
    async identify(code,verifier){
      const data=codes.get(code);codes.delete(code);
      check(data&&data.verifier===verifier&&data.expires>Date.now(),'模拟授权已过期',401);return data.id;
    }
  });
}
if(require.main===module){
  const port=Number(process.argv[2]||8796);
  const folder=path.resolve(__dirname,'../.gray/account-preview');fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const server=preview(port,path.join(folder,'community.sqlite'));
  server.listen(port,'127.0.0.1',()=>console.log('本机账号审阅 · 模拟 GitHub http://127.0.0.1:'+port+'/'));
  process.once('SIGINT',()=>server.close());process.once('SIGTERM',()=>server.close());
}
module.exports={preview};
