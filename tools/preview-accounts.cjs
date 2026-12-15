// Loopback fixture with a browser-specific simulated provider. No real GitHub requests or role picker.
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes,createHash}=require('node:crypto');
const {createSite}=require('../server/community-site.cjs');
const {accountPreviewId}=require('../server/community.cjs');
const {check}=require('../server/store.cjs');
const {seed}=require('./preview-team.cjs');
// A synthetic address belongs to a single browser cookie. Only the loopback preview has an inbox.
function mailbox(port){
  const cookie='gray-mail-'+port+'=',letters=new Map();
  return {mailer:{send({email,challenge,code}){
    const now=Date.now();
    for(const [id,m] of letters)if(m.expires<=now)letters.delete(id);
    letters.set(challenge,{email,code,expires:now+600000});
  }},previewMail(req,res,challenge){
    let key=(req.headers.cookie||'').split(/;\s*/).find(v=>v.startsWith(cookie))?.slice(cookie.length);
    if(!key||!/^[a-f0-9]{64}$/.test(key)){
      key=randomBytes(32).toString('hex');
      res.appendHeader('Set-Cookie',cookie+key+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000');
    }
    const email='demo-'+createHash('sha256').update(key).digest('hex').slice(0,12)+'@example.test';
    const mail=letters.get(challenge);
    return {email,code:mail?.email===email&&mail.expires>Date.now()?mail.code:undefined};
  }};
}
function preview(port,filename=':memory:',verify=false,migration){
  const origin='http://127.0.0.1:'+port,providerCookie='gray-sim-'+port+'=',codes=new Map();
  const random=()=>randomBytes(32).toString('hex');
  const databaseId=migration?'hexo-accounts-preview-v1':verify?'verification-preview-v1':accountPreviewId;
  return createSite({origin,filename,ownerGitHub:'1',ownerName:migration?.ownerName||'北辰',title:migration?.title,
    seed:migration?migration.posts:seed,databaseId,flags:'data-simulated',...(verify?mailbox(port):{})}, {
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
  const verify=process.argv.includes('--verify');
  const port=Number(process.argv.slice(2).find(arg=>arg!=='--verify')||(verify?8798:8796));
  check(Number.isInteger(port)&&port>0&&port<=65535,'请输入有效端口',400);
  const folder=path.resolve(__dirname,'../.gray',verify?'verification-preview':'account-preview');fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const server=preview(port,path.join(folder,'community.sqlite'),verify);
  server.listen(port,'127.0.0.1',()=>console.log('本机账号审阅 · 模拟 GitHub http://127.0.0.1:'+port+'/'));
  process.once('SIGINT',()=>server.close());process.once('SIGTERM',()=>server.close());
}
module.exports={preview};
