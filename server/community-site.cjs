// Opt-in B+ site. Never mount the role selector or import the review fixtures here.
const fs=require('node:fs');
const path=require('node:path');
const {createServer}=require('./app.cjs');
const {openCommunity,siteId}=require('./community.cjs');
const {openRecovery,mailGateway}=require('./recovery.cjs');
const {openIdentity,validSubject}=require('./identity.cjs');
const {community}=require('./community-routes.cjs');
const {discussion}=require('../tools/review-comments.cjs');
const {check}=require('./store.cjs');
// Keep the internal owner and the external GitHub subject separate, including at import time.
function siteStore(options){
  const {ownerGitHub,ownerName='站长'}=options;
  const addon={id:options.databaseId||siteId,open(store,fresh){
    const accounts=openCommunity(store,fresh,options.sitePreset);
    if(options.phone&&!options.ownerOnly){
      const policy=accounts.policy;
      accounts.policy={...policy,current(){
        const p=policy.current();
        return p.registration==='open'?{...p,registration:'closed'}:p;
      }};
    }
    // Keep existing preferences intact while the public rollout is restricted.
    if(options.ownerOnly){
      const policy=accounts.policy;
      const limits={registration:'closed',applications:false,comments:'closed',github:'owner'};
      accounts.policy={...policy,current:()=>({...policy.current(),...limits}),save(input){
        check(Object.keys(limits).every(k=>input[k]===limits[k]),'当前部署仅允许站长管理。');
        const prior=policy.current();
        const next=policy.save({...input,...Object.fromEntries(Object.keys(limits).map(k=>[k,prior[k]]))});
        return {...next,...limits};
      }};
    }
    const identity=openIdentity(store,accounts,fresh,ownerGitHub,ownerName);
    const recovery=openRecovery(store,accounts,options.mailer,options.clock);
    check(!options.phone||!recovery,'手机注册与邮箱注册不可同时启用。',400);
    const phones=require('./phone.cjs').openPhones(store,options.phone,options.clock);
    const audit=require('./audit.cjs').openAudit(store,options.trustProxy);
    const readers=phones&&require('./reader-controls.cjs').dashboard(store,phones);
    return {accounts,identity,recovery,phones,audit,readers,operations:require('./operations.cjs').operations(store,options,phones),readerState:require('./reader-controls.cjs').controls(store),comments:discussion(store,accounts,'1',audit),
      onMemberChange:accounts.onMemberChange,ownerName:()=>accounts.account('1').name};
  }};
  return {...options,owner:'1',ownerName,team:true,addon};
}
function createSite(options,provider){
  const {trustProxy=false}=options;
  return createServer(siteStore(options),provider,
    (store,login)=>community(store,login,{branding:options,trustProxy,previewMail:options.previewMail,flags:'data-accounts '+(options.flags||'')}));
}
// The CLI and the listening server must agree on the data location and configuration.
// Parsing never starts a listener, opens a database or contacts a provider.
function deployment(env){
  const origin=env.GRAY_ORIGIN,port=Number(env.PORT||8788);
  check(Number.isInteger(port)&&port>0&&port<=65535,'PORT 需要是 1 至 65535 之间的整数',400);
  check(origin&&URL.canParse(origin)&&new URL(origin).origin===origin&&
    (origin.startsWith('https://')||origin==='http://127.0.0.1:'+port),'GRAY_ORIGIN 需要 HTTPS 根地址或匹配端口的本机地址，末尾不加斜线',400);
  check(validSubject(env.GRAY_OWNER),'GRAY_OWNER 需要站长的 GitHub 数字 ID',400);
  for(const key of ['GITHUB_CLIENT_ID','GITHUB_CLIENT_SECRET']){
    check(env[key]&&!/^YOUR_|\s/.test(env[key]),'请配置 '+key,400);
  }
  check(['0','1',undefined].includes(env.GRAY_TRUST_PROXY),'GRAY_TRUST_PROXY 仅接受 0 或 1',400);
  const imageQuotaBytes=Number(env.GRAY_IMAGE_QUOTA_MIB??100)*1048576;
  check(Number.isSafeInteger(imageQuotaBytes)&&imageQuotaBytes>0,'GRAY_IMAGE_QUOTA_MIB 需要有效的正数',400);
  const host=env.GRAY_LISTEN||'127.0.0.1';
  check(['127.0.0.1','0.0.0.0'].includes(host),'GRAY_LISTEN 仅支持本机回环或容器监听地址',400);
  check(host==='127.0.0.1'||env.GRAY_TRUST_PROXY!=='1','容器监听时请关闭本机反代信任',400);
  check(['0','1',undefined].includes(env.GRAY_OWNER_ONLY),'GRAY_OWNER_ONLY 仅接受 0 或 1',400);
  const sitePreset=env.GRAY_SITE_PRESET||'default';
  check(['default','dev'].includes(sitePreset),'GRAY_SITE_PRESET 仅支持 default 或 dev',400);
  const filename=path.resolve(env.GRAY_DATA||'.gray','community-site','community.sqlite');
  return {port,host,filename,sitePreset,backups:require('../tools/rotate-backups.cjs').settings(env),phone:require('./phone.cjs').configuration(env),ownerOnly:env.GRAY_OWNER_ONLY==='1',origin,imageQuotaBytes,mailer:mailGateway(env),ownerGitHub:env.GRAY_OWNER,ownerName:env.GRAY_NAME,
    title:env.GRAY_TITLE,icp:env.GRAY_ICP,contact:env.GRAY_PUBLIC_EMAIL,police:env.GRAY_POLICE,clientId:env.GITHUB_CLIENT_ID,secret:env.GITHUB_CLIENT_SECRET,trustProxy:env.GRAY_TRUST_PROXY==='1'};
}
if(require.main===module){
  const options=deployment(process.env);
  fs.mkdirSync(path.dirname(options.filename),{recursive:true,mode:0o700});
  const server=createSite(options);
  server.listen(options.port,options.host,()=>console.log((options.title||'灰域档案')+' · 社区 '+options.origin));
  process.once('SIGINT',()=>server.close());process.once('SIGTERM',()=>server.close());
}
module.exports={createSite,siteStore,deployment};
