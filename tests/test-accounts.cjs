const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const fs=require('node:fs'),path=require('node:path');
const {request,chromium}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {preview}=require('../tools/preview-accounts.cjs');
const {demo}=require('../tools/preview-community.cjs');
const {limiter}=require('../server/identity.cjs');
const {openStore}=require('../server/store.cjs');
const {siteId}=require('../server/community.cjs');
const {backup}=require('../tools/backup-community.cjs');
const port=18807,origin='http://127.0.0.1:'+port;
const headers={'X-Gray-Studio':'1',Origin:origin};
const listen=async server=>{server.listen(port,'127.0.0.1');await once(server,'listening')};
const stop=async server=>{if(server?.listening){server.close();await once(server,'close')}};
async function api(ctx,key,data,status=200){
  const url=origin+(key.startsWith('/')?key:'/account/'+key);
  const res=data?await ctx.post(url,{data,headers}):await ctx.get(url,{maxRedirects:0});
  assert.equal(res.status(),status,key+' returned '+res.status());
  return res.headers()['content-type']?.includes('application/json')?res.json():res;
}
async function serverFlows(){
  let time=0;const limit=limiter(()=>time);limit('one',1);
  assert.throws(()=>limit('one',1),e=>e.status===429);time=60000;limit('one',1);
  const parent=path.resolve(__dirname,'../.gray');fs.mkdirSync(parent,{recursive:true});
  const dir=fs.mkdtempSync(path.join(parent,'account-test-'));
  const filename=path.join(dir,'site.sqlite');
  const options={origin,ownerGitHub:'2',filename};
  const provider={authorize:state=>origin+'/auth/callback?state='+state,identify:async code=>code};
  const contexts=await Promise.all(Array.from({length:5},()=>request.newContext()));
  const [owner,alice,other,bob,guest]=contexts;
  const password=randomUUID(),next=randomUUID(),user={handle:'cloud',name:'站长',password};
  const sign=async ctx=>(await api(ctx,'/auth/login',null,303)).headers().location;
  const finish=async(ctx,url,id,expected='/#me')=>{
    const r=await ctx.get(url+'&code='+id,{maxRedirects:0});assert.equal(r.status(),303);
    assert.equal(r.headers().location,expected);
  };
  let server;
  try{
    server=createSite(options,provider);await listen(server);
    const html=await (await api(guest,'/')).text();
    assert(html.includes('data-accounts'));assert(!/data-simulated|\/review\/|sample-wave|ridge-0617/.test(html));
    await api(guest,'/review/sample',{id:'1'},405);await api(guest,'sample',{id:'1'},404);
    await api(guest,'/account/community/samples.js',null,404);
    await api(guest,'security',null,401);await api(guest,'/api/library',null,401);
    await finish(guest,await sign(guest),'12','/?signin=unbound#login');assert.equal(await api(guest,'session'),null);
    await finish(owner,await sign(owner),'2');assert.equal((await api(owner,'/api/library')).user.role,'owner');
    assert.equal((await api(owner,'security')).handle,null);await api(owner,'unlink',{password},403);
    const a=await api(alice,'join',{...user,role:'owner',github:'2',id:'1'});assert.equal(a.id,'2');assert.equal(a.role,'reader');
    await api(alice,'/api/library',null,401);await api(alice,'link',{password:'incorrect password'},401);
    const reserved=await api(alice,'link',{password});await finish(alice,reserved.url,'2','/?signin=conflict#me');
    const linked=await api(alice,'link',{password});await finish(alice,linked.url,'93');
    await finish(alice,linked.url,'93','/?signin=expired#me');
    assert.equal((await api(alice,'security')).github,'93');
    await api(bob,'join',{...user,handle:'river'});
    const occupied=await api(bob,'link',{password});await finish(bob,occupied.url,'93','/?signin=conflict#me');
    const stale=await api(bob,'link',{password});await api(bob,'logout',{});
    await api(bob,'login',{...user,handle:'river'});await finish(bob,stale.url,'94','/?signin=expired#me');
    assert.equal((await api(bob,'security')).github,null);
    await finish(other,await sign(other),'93');assert.equal((await api(other,'session')).id,a.id);
    const security=await api(alice,'security');assert.equal(security.sessions.length,2);
    const peer=security.sessions.find(s=>!s.current);
    const cookie=(await other.storageState()).cookies.find(c=>c.name==='gray-local-'+port);
    assert(!JSON.stringify(security).includes(cookie.value));
    await api(bob,'sessions',{ref:peer.ref},404);await api(alice,'sessions',{ref:peer.ref});
    assert.equal(await api(other,'session'),null);
    await api(other,'login',user);await api(alice,'password',{password,next:password},400);
    await api(alice,'password',{password,next});assert.equal(await api(other,'session'),null);
    await api(other,'login',user,401);await api(other,'login',{...user,password:next});
    await api(alice,'apply',{text:'分享技术笔记'});await api(owner,'decide',{id:a.id,approve:true});
    assert.equal((await api(other,'/api/library')).user.role,'author');
    const snapshot=backup(filename,path.join(dir,'snapshots'),siteId);
    assert.throws(()=>backup(filename,path.join(dir,'wrong')),/仅可备份/);
    const copy=createSite({...options,filename:snapshot},provider);
    await new Promise(done=>copy.listen(0,'127.0.0.1',done));await stop(copy);
    await stop(server);
    assert.throws(()=>preview(port,filename),e=>e.status===409);
    assert.throws(()=>demo(port,filename),e=>e.status===409);
    assert.throws(()=>openStore({owner:'1',filename}),e=>e.status===409);
    assert.throws(()=>createSite({...options,ownerGitHub:'3'},provider),e=>e.status===409);
    server=createSite(options,provider);await listen(server);
    assert.equal(await api(alice,'session'),null);await finish(alice,await sign(alice),'93');
    assert.equal((await api(alice,'session')).role,'author');
    await api(other,'login',{...user,password:next});await api(alice,'unlink',{password:next});
    assert.equal(await api(other,'session'),null);assert.equal((await api(alice,'security')).github,null);
    await finish(guest,await sign(guest),'93','/?signin=unbound#login');
    for(let i=0;i<9;i++)await api(guest,'login',{handle:'missing',password},i<8?401:429);
    for(let i=0;i<6;i++)await api(guest,'join',{handle:'abc',password:'short',name:'测试'},i<5?400:429);
    console.log('Community site isolation, identity binding, session revocation, rate limits and restart passed');
  }finally{
    await Promise.all(contexts.map(ctx=>ctx.dispose()));await stop(server);
    const target=fs.realpathSync(dir);
    assert.equal(path.dirname(target),fs.realpathSync(parent));assert.match(path.basename(target),/^account-test-[a-zA-Z0-9]+$/);
    fs.rmSync(target,{recursive:true,maxRetries:3});
  }
}

async function browserFlows(){
  const browser=await chromium.launch({channel:'msedge'}),server=preview(port),errors=[];
  try{
    await listen(server);
    const p=await browser.newPage({viewport:{width:1440,height:920},reducedMotion:'reduce'});
    const phone=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',userAgent:'Android Chrome/123'});
    for(const page of [p,phone]){
      page.setDefaultTimeout(6500);page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
    }
    async function shot(name){
      if(!process.argv.includes('--screenshots'))return;
      await p.evaluate(()=>document.fonts.ready);
      await p.screenshot({path:path.resolve(__dirname,'../docs/screenshots/v0104-'+name+'.png'),fullPage:['security','mobile'].includes(name)});
    }
    const click=name=>p.getByRole('button',{name,exact:true}).click();
    const submit=()=>p.locator('dialog[open] [type=submit]').click();
    const pw=randomUUID(),updated=randomUUID();
    await p.goto(origin);await click('注册');
    assert(!await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('security.js'))));
    await p.fill('[name=handle]','mist');await p.fill('[name=name]','远岫');await p.fill('[name=password]',pw);await submit();
    await p.waitForSelector('.gu-current');assert.equal(await p.locator('[data-action=write]').count(),0);
    const login=()=>api(phone.request,'login',{handle:'mist',password:pw});
    await login();await p.reload();await p.waitForSelector('.gu-devices-head button');
    await shot('security');
    for(const width of [320,390,736,1024,1440]){
      await p.setViewportSize({width,height:width<500?844:920});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(width===390)await shot('mobile');
    }
    await click('退出其他设备');await submit();await p.waitForSelector('.gu-devices-head button',{state:'detached'});
    assert.equal(await api(phone.request,'session'),null);
    await login();await click('修改密码');await shot('password');await p.fill('[name=password]',pw);
    await p.fill('[name=next]',updated);await p.fill('[name=repeat]',pw);await submit();await p.getByText(/两次输入/).waitFor();
    await p.fill('[name=repeat]',updated);await submit();await p.getByText(/密码已更新/).waitFor();
    assert.equal(await api(phone.request,'session'),null);
    await click('绑定 GitHub');await p.fill('[name=password]',updated);await submit();
    await p.getByText(/已绑定 · 编号/).waitFor();
    await p.locator('.gu-trigger').click();await click('退出登录');await click('登录');
    assert.equal(await p.getByText('体验身份').count(),0);await shot('login');await click('模拟 GitHub 登录');
    await p.waitForSelector('.gu-current');assert.equal((await api(p.request,'session')).name,'远岫');
    await click('解除绑定');await p.fill('[name=password]',updated);await submit();await p.getByText(/已解除绑定/).waitFor();
    await p.locator('.gu-trigger').click();await click('退出登录');await click('登录');await click('模拟 GitHub 登录');
    await p.locator('.gs-error').getByText(/尚未绑定/).waitFor();assert.deepEqual(errors,[]);
    console.log('Account UI, two devices, password rotation, simulated binding and unlink passed');
  }finally{await browser.close();await stop(server)}
}
async function emptySite(){
  const server=createSite({origin,ownerGitHub:'456',filename:':memory:'},{
    authorize:state=>origin+'/auth/callback?state='+state+'&code=fixture',identify:async()=>'456'
  });
  const browser=await chromium.launch({channel:'msedge'});
  try{
    await listen(server);
    const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6500);
    await page.goto(origin);await page.getByRole('button',{name:'登录',exact:true}).click();
    assert.equal(await page.locator('dialog[open] .gu-choices button').count(),1);
    await page.getByRole('button',{name:'使用 GitHub 登录'}).click();await page.getByText('站长专用登录方式').waitFor();
    assert.equal(await page.getByText('解除绑定',{exact:true}).count(),0);
    await page.locator('.gu-trigger').click();await page.locator('[data-action=write]').click();
    await page.waitForSelector('#identity:has-text("站长")');await page.waitForSelector('#title:visible');
    assert.deepEqual(errors,[]);console.log('Empty site, GitHub-only owner and studio access passed');
  }finally{await browser.close();await stop(server)}
}
serverFlows().then(browserFlows).then(emptySite).catch(e=>{console.error(e);process.exitCode=1});
