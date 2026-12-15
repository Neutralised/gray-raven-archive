// Opt-in B+ site. Never mount the role selector or import the review fixtures here.
const fs=require('node:fs');
const path=require('node:path');
const {createServer}=require('./app.cjs');
const {openCommunity,siteId}=require('./community.cjs');
const {openRecovery,mailGateway}=require('./recovery.cjs');
const {openIdentity}=require('./identity.cjs');
const {community}=require('./community-routes.cjs');
const {discussion}=require('../tools/review-comments.cjs');
const {check}=require('./store.cjs');
function createSite(options,provider){
  const {ownerGitHub,ownerName='站长',trustProxy=false}=options;
  const addon={id:options.databaseId||siteId,open(store,fresh){
    const accounts=openCommunity(store,fresh);
    const identity=openIdentity(store,accounts,fresh,ownerGitHub,ownerName);
    const recovery=openRecovery(store,accounts,options.mailer,options.clock);
    return {accounts,identity,recovery,comments:discussion(store,accounts,'1'),
      onMemberChange:accounts.onMemberChange,ownerName:()=>accounts.account('1').name};
  }};
  return createServer({...options,owner:'1',ownerName,team:true,addon},provider,
    (store,login)=>community(store,login,{trustProxy,previewMail:options.previewMail,flags:'data-accounts '+(options.flags||'')}));
}
if(require.main===module){
  const env=process.env,origin=env.GRAY_ORIGIN,port=Number(env.PORT||8788);
  check(origin&&env.GRAY_OWNER&&env.GITHUB_CLIENT_ID&&env.GITHUB_CLIENT_SECRET,'请先配置社区站长、站点和 GitHub OAuth',400);
  check(new URL(origin).origin===origin&&(origin.startsWith('https://')||origin==='http://127.0.0.1:'+port),'请使用 HTTPS 域名或匹配端口的本机地址',400);
  const folder=path.resolve(env.GRAY_DATA||'.gray','community-site');fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const server=createSite({filename:path.join(folder,'community.sqlite'),origin,mailer:mailGateway(env),ownerGitHub:env.GRAY_OWNER,ownerName:env.GRAY_NAME,
    title:env.GRAY_TITLE,clientId:env.GITHUB_CLIENT_ID,secret:env.GITHUB_CLIENT_SECRET,trustProxy:env.GRAY_TRUST_PROXY==='1'});
  server.listen(port,'127.0.0.1',()=>console.log('灰域档案 · 社区 '+origin));
  process.once('SIGINT',()=>server.close());process.once('SIGTERM',()=>server.close());
}
module.exports={createSite};
