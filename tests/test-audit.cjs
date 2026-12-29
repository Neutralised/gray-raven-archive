const assert=require('node:assert/strict');
const {once}=require('node:events');
const {randomUUID}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),path=require('node:path');
const {request,chromium}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');
const {openAudit,retention}=require('../server/audit.cjs');
const port=18929,origin='http://127.0.0.1:'+port,post=seed[0].id;
const provider={authorize:state=>origin+'/auth/callback?state='+state+'&code='+secret,identify:async()=> '22'};
const scratch=path.resolve(__dirname,'../.gray');fs.mkdirSync(scratch,{recursive:true});
const dir=fs.mkdtempSync(path.join(scratch,'audit-')),filename=path.join(dir,'test.sqlite');
const secret=randomUUID(),trace=randomUUID();
async function test(){
  const admin=await request.newContext(),user=await request.newContext();
  let db,server,browser;
  const stop=async()=>{const closed=once(server,'close');server.close();server.closeAllConnections();await closed};
  const start=async ownerOnly=>{
    server=createSite({origin,ownerGitHub:'22',filename,seed,ownerOnly,trustProxy:true,contact:'admin@example.org'},provider);
    server.listen(port,'127.0.0.1');await once(server,'listening');
  };
  const call=async(ctx,key,data,status=200)=>{
    const r=await ctx.post(origin+(key.startsWith('/')?key:'/account/'+key),{data,headers:{Origin:origin,'X-Gray-Studio':'1','X-Gray-Request':trace}});
    const result=await r.json();assert.equal(r.status(),status,key+': '+result?.error);return result;
  };
  const login=async()=>{
    const step=await admin.get(origin+'/auth/login',{maxRedirects:0});
    const r=await admin.get(step.headers().location,{maxRedirects:0});assert.equal(r.headers().location,'/#me');
  };
  try{
    await start(false);await login();db=new DatabaseSync(filename);
    const rows=table=>db.prepare('SELECT * FROM '+table).all();
    await call(user,'join',{handle:'fieldtest',password:secret,name:'山谷'});
    const c=await call(user,'comment',{post,text:'沿着山谷继续走。'});
    await call(admin,'like',{post,no:c.no,liked:true});
    await call(admin,'report',{no:c.no,reason:'其他'});
    await call(admin,'moderate',{no:c.no,action:'hide'});
    db.exec(`CREATE TRIGGER reject_archive BEFORE INSERT ON moderation_evidence BEGIN SELECT RAISE(ABORT,'storage test'); END`);
    await call(user,'remove',{no:c.no},500);assert.equal(rows('comments').length,1);
    db.exec('DROP TRIGGER reject_archive');await call(user,'remove',{no:c.no});
    assert.equal(rows('comments').length,0);assert.equal(rows('reports').length,0);
    const evidence=rows('moderation_evidence');assert.deepEqual(evidence.map(x=>x.action),['report','hide','remove']);
    assert.equal(evidence[2].body,'沿着山谷继续走。');assert.equal(JSON.parse(evidence[2].reports)[0].reason,'其他');
    const normal=await call(user,'comment',{post,text:'普通的记录。'});await call(user,'remove',{no:normal.no});
    assert.equal(rows('moderation_evidence').length,4);
    await call(user,'logout',{});await call(user,'login',{handle:'fieldtest',password:secret+'wrong'},401);
    await call(admin,'/api/change',{action:'save',targets:[{id:'new-note',version:0}],data:{...seed[1],id:'new-note',body:secret}});
    await call(admin,'/api/change',{action:'withdraw',targets:[{id:post,version:1}]});
    assert.equal(rows('publication_evidence')[0].body,seed[0].body);
    await stop();await start(true);await login();
    const {probe}=require('../tools/site-probe.cjs');
    await probe('health',{origin,port,ownerOnly:true});
    await assert.rejects(probe('health',{origin,port,ownerOnly:false}));
    for(const key of ['join','login','comment','like','apply','invite'])await call(admin,key,{},403);
    const policy=await (await admin.get(origin+'/account/settings')).json();assert.equal(policy.registration,'closed');assert.equal(policy.comments,'closed');
    await call(admin,'settings',{...policy,registration:'open'},403);
    await call(admin,'settings',{...policy,indexing:false});
    const events=rows('security_events');assert(!JSON.stringify(events).includes(secret));assert(events.every(e=>e.status!==0));
    for(const [op,id,status] of [['auth.callback',1,303],['account.join',2,200],['account.comment',2,200],['account.like',1,200],['account.login',null,401],['api.change.save',1,200]]){
      assert(events.some(e=>e.operation===op&&e.actor===id&&e.status===status&&(op.startsWith('auth.')||e.request===trace)),op);
    }
    browser=await chromium.launch({channel:'msedge'});const p=await browser.newPage({viewport:{width:320,height:740}});
    p.setDefaultTimeout(5000);await p.goto(origin+'/posts/'+seed[1].id+'/');await p.click('.gu-login');
    await p.waitForSelector('dialog[open]');assert.equal(await p.locator('dialog[open] input,.gu-like').count(),0);
    const github=p.getByRole('button',{name:'使用 GitHub 登录'});
    for(const width of [320,390,768,1440,1920]){
      await p.setViewportSize({width,height:740});
      assert(await github.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);return r.getClientRects().length===1&&el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth}));
      if(process.argv.includes('--screenshots'))await p.locator('dialog[open] .gs-submit').screenshot({path:`.gray/github-owner-${width}.png`});
    }
    await p.setViewportSize({width:320,height:740});
    await p.click('dialog[open] [type=submit]');await p.waitForSelector('.gu-trigger');
    await p.goto(origin+'/#settings');await p.waitForSelector('.gu-settings');assert(await p.locator('.gu-settings input:disabled').count()>=8);
    await stop();
    const audit=openAudit({db,run:(sql,...args)=>db.prepare(sql).run(...args)});
    const at=Date.now();audit.prune(at+retention-86400000);assert(rows('security_events').length>0);assert.equal(rows('moderation_evidence').length,4);
    audit.prune(at+retention+1);assert.equal(rows('security_events').length,0);assert.equal(rows('moderation_evidence').length,0);assert.equal(rows('publication_evidence').length,0);
    console.log('Audit, evidence rollback, expiry, access controls and owner sign-in passed');
  }finally{if(server?.listening)await stop();await browser?.close();db?.close();await admin.dispose();await user.dispose()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
