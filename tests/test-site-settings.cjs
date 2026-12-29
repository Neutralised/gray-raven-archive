const assert=require('node:assert/strict');
const {once}=require('node:events');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');
const {probe}=require('../tools/site-probe.cjs');
const port=18827,origin='http://127.0.0.1:'+port;
const headers={Origin:origin,'X-Gray-Studio':'1'};
const parent=path.resolve(__dirname,'../.gray');
const provider={authorize:state=>origin+'/auth/callback?state='+state+'&code=42',identify:async code=>code};
async function api(page,key,data,status=200){
  const url=origin+'/account/'+key;
  const r=data?await page.request.post(url,{data,headers}):await page.request.get(url);
  assert.equal(r.status(),status,key+' returned '+r.status());return r.json();
}
async function run(){
  const browser=await chromium.launch({channel:'msedge'});
  fs.mkdirSync(parent,{recursive:true});const dir=fs.mkdtempSync(path.join(parent,'settings-test-'));
  const options={origin,port,ownerGitHub:'42',filename:path.join(dir,'site.sqlite'),seed,sitePreset:'dev'};
  const errors=[],screens=process.argv.includes('--screenshots');
  let server;
  async function start(opts,auth=provider){
    server=createSite(opts,auth);server.listen(port,'127.0.0.1');await once(server,'listening');
  }
  async function stop(){if(server?.listening){const closed=once(server,'close');server.close();server.closeAllConnections();await closed}}
  async function visit(){
    const p=await browser.newPage({viewport:{width:1440,height:1020},reducedMotion:'reduce'});
    p.setDefaultTimeout(5500);p.on('pageerror',err=>errors.push(err.message));return p;
  }
  async function ownerLogin(p){
    await p.goto(origin+'/auth/login');await p.waitForSelector('.gu-trigger');
  }
  try{
    await start(options);
    const owner=await visit(),visitor=await visit(),reader=await visit();
    const home=await visitor.goto(origin+'/');await visitor.waitForSelector('.gu-login');
    assert.equal(home.headers()['x-robots-tag'],'noindex, nofollow');
    assert.match(await (await visitor.request.get(origin+'/robots.txt')).text(),/Disallow: \/\n/);
    assert.equal(await visitor.locator('.gu-login').count(),1);
    assert(!await visitor.evaluate(()=>performance.getEntriesByType('resource').some(r=>/settings\.(js|css)/.test(r.name))));
    await api(visitor,'operations',null,401);await api(visitor,'settings',null,401);await api(visitor,'join',{},403);
    await ownerLogin(owner);await owner.click('.gu-trigger');await owner.click('[data-action=settings]');
    await owner.waitForFunction(()=>getComputedStyle(document.querySelector('.gu-settings')||document.body).display==='grid'&&!!document.querySelector('.gu-settings'));
    const initial=await api(owner,'settings');assert.equal(initial.registration,'closed');assert.equal(initial.applications,false);
    await api(owner,'settings',{...initial,indexing:'no'},400);await api(owner,'settings',{...initial,unknown:1},400);
    const pick=(name,value)=>owner.locator(`.gu-settings [name="${name}"][value="${value}"]`).check();
    const click=text=>owner.getByRole('button',{name:text,exact:true}).click();
    await pick('registration','invite');await click('撤销更改');assert(await owner.locator('[name=registration][value=closed]').isChecked());
    if(screens)await owner.screenshot({path:path.join(parent,'v14-desktop.png')});
    await owner.click('[data-appearance]');await owner.click('[role=menuitemradio][value=dark]');
    for(const width of [960,720,390,320]){
      await owner.setViewportSize({width,height:820});
      assert(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.gu-policy-options')].every(e=>e.getBoundingClientRect().right<=innerWidth)),String(width));
      if(screens&&width===390)await owner.screenshot({path:path.join(parent,'v14-mobile.png'),fullPage:true});
    }
    await pick('registration','invite');await pick('applications',true);await click('保存设置');
    await owner.getByText('已保存，设置已生效。').waitFor();await api(owner,'settings',initial,409);
    await click('生成邀请码');const invite=await owner.locator('.gu-code-result code').innerText();assert.equal(invite.length,20);
    await owner.click('.gu-trigger');await owner.click('[data-action=me]');await owner.waitForSelector('.gu-profile');
    assert.equal(await owner.locator('.gu-code-result code').count(),0);
    await reader.goto(origin+'/');await reader.getByRole('button',{name:'注册',exact:true}).click();
    await reader.fill('[name=handle]','reader1');await reader.fill('[name=name]','小溪');await reader.fill('[name=password]',randomUUID());
    await reader.fill('[name=invite]',invite);await reader.click('[open] .gs-submit [type=submit]');await reader.waitForSelector('[data-apply]');
    assert.equal(await reader.locator('[data-action=settings]').count(),0);
    await api(reader,'settings',null,403);await api(reader,'settings',initial,403);await api(reader,'invite',{},403);
    await api(visitor,'join',{invite,handle:'reader2',password:randomUUID(),name:'小河'},400);
    const post=seed[0].id,comment=await api(reader,'comment',{post,text:'这是一段测试留言。'});
    await api(reader,'apply',{text:'记录读书笔记'});
    const current=await api(owner,'settings');
    const unused=await api(owner,'invite',{revision:current.revision});
    const paused=await api(owner,'settings',{...current,applications:false,comments:'closed',registration:'closed',indexing:true,github:'owner'});
    assert.equal((await visitor.request.get(origin+'/')).headers()['x-robots-tag'],undefined);
    assert.match(await (await visitor.request.get(origin+'/sitemap.xml')).text(),/<urlset/);
    await api(reader,'apply',{withdraw:true});await api(reader,'apply',{text:'测试'},403);
    await api(reader,'comment',{post,reply:comment.no,text:'暂停后回复'},403);
    await reader.goto(origin+'/posts/'+post+'/#comment-'+comment.no);await reader.waitForSelector('#comment-'+comment.no);
    assert.equal(await reader.locator('.gu-compose textarea').count(),0);assert.equal(await reader.locator('.gu-comment').getByText('回复',{exact:true}).count(),0);
    await reader.goto(origin+'/#me');await reader.waitForSelector('[data-security] .gu-line');assert(!await reader.locator('[data-apply]').isVisible());
    assert.equal(await reader.getByRole('button',{name:'绑定 GitHub'}).count(),0);
    const locked=await api(owner,'settings',{...paused,maintenance:true});
    const maintenance=await visitor.goto(origin+'/');assert.equal(maintenance.status(),503);
    assert.equal((await visitor.request.get(origin+'/sitemap.xml')).status(),404);assert.equal(maintenance.headers()['retry-after'],'300');
    assert.match(maintenance.headers()['content-type'],/text\/html/);await visitor.waitForSelector('[data-community-maintenance]');
    if(screens)await visitor.screenshot({path:path.join(parent,'v14-maintenance.png')});
    await probe('health',options,null,()=>{});await api(reader,'me',null,503);
    assert.equal((await reader.request.get(origin+'/catalog.js')).status(),503);
    assert.equal((await owner.request.get(origin+'/')).status(),200);
    await stop();await start({...options,sitePreset:'default'});
    await ownerLogin(owner);assert.deepEqual(await api(owner,'settings'),locked);
    const overview=await api(owner,'operations');assert(overview.views>0);
    assert(overview.invites.some(i=>i.ref===unused.ref&&i.status==='revoked'));
    await api(owner,'settings',{...locked,maintenance:false,registration:'invite'});
    await api(visitor,'join',{invite:unused.code},400);await stop();
    const mail=[];await start({...options,filename:':memory:',mailer:{send:async message=>mail.push(message)}});
    await ownerLogin(owner);const before=await api(owner,'settings');
    const request={email:'reader@example.test',purpose:'join'};await api(visitor,'mail-code',request,403);
    const state=await api(owner,'settings',{...before,registration:'invite'});
    const issued=await api(owner,'invite',{revision:state.revision});await api(visitor,'mail-code',request,400);
    const delivery=await api(visitor,'mail-code',{...request,invite:issued.code});
    await new Promise(resolve=>setImmediate(resolve));assert.equal(mail.length,1);
    await api(visitor,'join',{...request,invite:issued.code,code:mail[0].code,challenge:delivery.challenge,handle:'verified',name:'小雨',password:randomUUID()});
    await stop();
    const config={...options,filename:':memory:',host:'127.0.0.1',origin:'https://dev.example.test',clientId:randomUUID(),secret:randomUUID()};
    await start(config,require('../server/auth.cjs').github(config));
    await probe('dev',config,null,()=>{});await assert.rejects(probe('dev',{...config,trustProxy:true},null,()=>{}));
    assert.deepEqual(errors,[]);console.log('Owner settings, invite and email registration, discussion controls, maintenance recovery, dark mobile layout and local dev probe passed');
  }finally{
    await browser.close();await stop();
    const target=fs.realpathSync(dir);assert.equal(path.dirname(target),fs.realpathSync(parent));assert.match(path.basename(target),/^settings-test-[A-Za-z0-9]+$/);
    fs.rmSync(target,{recursive:true,maxRetries:3});
  }
}
run().catch(error=>{console.error(error);process.exitCode=1});
