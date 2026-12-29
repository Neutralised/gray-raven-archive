const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {chromium}=require('playwright');
const {createServer}=require('../server/app.cjs');
const {siteStore}=require('../server/community-site.cjs');
const {community}=require('../server/community-routes.cjs');
const {seed}=require('../tools/preview-team.cjs');
const {operate}=require('../server/reader-controls.cjs');
const fs=require('node:fs'),path=require('node:path');
const {rotate,settings}=require('../tools/rotate-backups.cjs');
let dbReader,policyReader;
function fixture(port,ownerOnly=false,backups){
  const number='13800000000',code='482615';
  const phone={key:randomBytes(32),gateway:{
    async send(value){if(value!==number)throw Error('模拟号码不匹配')},
    async verify(value,id,input){return value===number&&input===code}
  }};
  const options=siteStore({origin:'http://127.0.0.1:'+port,ownerGitHub:'2',title:'灰羽档案',ownerOnly,backups,filename:backups?.source||':memory:',seed,phone});
  const open=options.addon.open;
  options.addon.open=(store,fresh)=>{if(!ownerOnly)dbReader=store.db;return open(store,fresh)};
  return createServer(options,{authorize:state=>options.origin+'/auth/callback?state='+state+'&code=test',identify:async()=> '2'},(store,login)=>{
    const {policy}=store.extension.accounts;
    if(!ownerOnly){
      policyReader=policy;
      const p=policy.save({...policy.current(),registration:'invite',applications:false});
      invite=policy.invite(p.revision).code;
    }
    return community(store,login,{branding:options,flags:'data-accounts'});
  });
}
let invite;
const {openPhones,configuration}=require('../server/phone.cjs');
const {pnvs}=require('../server/pnvs.cjs');
const {DatabaseSync}=require('node:sqlite');
async function offline(){
  assert.equal(configuration({}),undefined);assert.throws(()=>configuration({GRAY_PHONE_SIGNUP:'1'}));
  const env={GRAY_SMS_SIGN:'模拟签名',GRAY_SMS_TEMPLATE:'100001'};
  const number='13800000000',id=randomUUID();let result='UNKNOWN',outId=id;
  const client={sendSmsVerifyCode(r){r.validate();assert.equal(r.codeLength,6);assert.equal(r.returnVerifyCode,false);assert.equal(r.autoRetry,0);return {body:{success:true,code:'OK'}}},
    checkSmsVerifyCode(r){r.validate();return {body:{success:true,code:'OK',model:{outId,verifyResult:result}}}}};
  const api=pnvs(env,client);await api.send(number,id);
  assert(!await api.verify(number,id,'123456'));result='PASS';assert(await api.verify(number,id,'123456'));
  outId='other';assert(!await api.verify(number,id,'123456'));
  client.sendSmsVerifyCode=()=>{throw Error(number)};await assert.rejects(api.send(number,id),e=>e.status===503&&!e.message.includes(number));
  const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT);CREATE TABLE accounts(id INTEGER PRIMARY KEY);INSERT INTO accounts VALUES(2)');
  const store={db,atomic:fn=>{db.exec('BEGIN');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}},one:(s,...args)=>db.prepare(s).get(...args),run:(s,...args)=>db.prepare(s).run(...args)};
  let now=0,fail=true;const opts={key:randomBytes(32),gateway:{async send(){if(fail)throw Error('offline')},async verify(p,id,c){return c==='654321'}}};
  const start=()=>openPhones(store,opts,()=>now),a=start(),data={phone:number,invite:'abc',consent:'phone-v2',code:'654321'};
  await assert.rejects(a.issue({...data,consent:''},'ip'));await assert.rejects(a.issue(data,'ip'),/offline/);
  fail=false;const b=start();await assert.rejects(b.issue(data,'ip'),e=>e.status===429);
  assert.throws(()=>openPhones(store));assert.throws(()=>openPhones(store,{...opts,key:randomBytes(32)}));
  now+=60000;Object.assign(data,await b.issue(data,'ip'));await assert.rejects(b.verify({...data,invite:'other'}));
  now+=300000;await assert.rejects(b.verify(data));Object.assign(data,await b.issue(data,'ip'));
  for(let i=0;i<5;i++)await assert.rejects(b.verify({...data,code:'000000'}));await assert.rejects(b.verify(data));
  now+=60000;await assert.rejects(b.issue(data,'ip'),e=>e.status===429);
  now+=86400000;Object.assign(data,await b.issue(data,'ip'));const attach=await b.verify(data);attach('2');assert(b.linked('2'));assert.throws(()=>attach('2'));
  assert(!Buffer.from(store.one('SELECT sealed FROM verified_phones').sealed).includes(number));
  now+=86400000;
  for(let i=0;i<20;i++)await b.issue({...data,phone:String(13900000000+i),invite:'sample'+i},'ip'+i);
  await assert.rejects(start().issue(data,'other'),e=>e.status===429);
  now+=86400000;Object.assign(data,await b.issue(data,'ip'));
  const duplicate=await b.verify(data);assert.throws(()=>duplicate('3'),e=>e.status===409);
  db.exec('INSERT INTO accounts VALUES(3)');now+=86400000;
  const old={...data,phone:'13700000000'};
  Object.assign(old,await b.issue(old,'ip','3'));b.bind('3',await b.verify(old,'3'));
  now+=61000;Object.assign(old,await b.issue(old,'ip','3','change'));
  for(let i=0;i<4;i++)await assert.rejects(b.verify({...old,code:'000000'},'3','change',true));
  const proof=await b.verify(old,'3','change',true);
  Object.assign(data,await b.issue(data,'ip','3','new'));
  const taken=await b.verify(data,'3','new');
  assert.throws(()=>b.replace('3',taken,()=>proof('3','proof')),e=>e.status===409);
  assert(b.matches('3',old.phone));
  for(let i=0;i<6;i++)await b.verify(old,'3','change',true);
  proof('3','proof');await assert.rejects(b.verify(old,'3','change',true));db.close();
}
async function browserFlow(){
  const parent=path.resolve(__dirname,'../.gray');fs.mkdirSync(parent,{recursive:true});
  const dir=fs.mkdtempSync(path.join(parent,'phone-test-')),backups=settings({GRAY_DATA:dir});
  fs.mkdirSync(path.dirname(backups.source));
  const port=18931,origin=`http://127.0.0.1:${port}`,server=fixture(port,false,backups),browser=await chromium.launch({channel:'msedge'});
  try{
    await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
    const p=await browser.newPage({viewport:{width:1366,height:860},reducedMotion:'reduce'});p.setDefaultTimeout(4500);
    p.on('pageerror',e=>console.error(e.message));
    const post=async(key,data,status=200)=>{
      const r=await p.request.post(origin+'/account/'+key,{headers:{Origin:origin,'X-Gray-Studio':'1'},data});
      const body=await r.json();assert.equal(r.status(),status,key+' '+(body.error||''));return body;
    };
    await post('phone-code',{invite:'bad'},400);
    await p.goto(origin);await p.getByRole('button',{name:'注册',exact:true}).click();
    await p.fill('[name=invite]',invite);await p.fill('[name=phone]','13800000000');
    await p.check('[name=consent]');await p.click('.gu-send');await p.waitForSelector('.gu-dispatch span:not(:empty)');
    for(const [width,height] of [[1366,860],[390,844]]){
      await p.setViewportSize({width,height});await p.waitForTimeout(320);
      if(process.argv.includes('--screenshots'))await p.screenshot({path:`.gray/phone-${width}.png`});
      assert(await p.locator('dialog[open]').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }

    for(const [key,value] of Object.entries({handle:'reader',name:'小羽',password:randomUUID(),code:'482615'}))await p.fill(`.gu-phone [name=${key}]`,value);
    await p.click('.gu-phone button[type=submit]');await p.waitForURL('**/#me');await p.waitForSelector('.gu-trigger');
    await post('phone-code',{invite},400);
    const article={post:'sample-wave'};await post('comment',{...article,text:'很喜欢这篇文章'});await post('comment',{...article,text:'补充一点想法',reply:1});
    for(const no of [0,1,2])assert((await post('like',{...article,no,liked:true})).liked);
    const control=(state,reason='abuse',confirm)=>operate(dbReader,'2',state,reason,confirm);
    const setting=comments=>policyReader.save({...policyReader.current(),comments});
    setting('closed');await post('like',{...article,liked:true},403);setting('members');
    assert.throws(()=>operate(dbReader,'1','blocked','spam'));
    await post('readers',{id:'2',state:'blocked',reason:'spam',changed:0},403);
    rotate(backups,'once');
    const admin=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});admin.setDefaultTimeout(5000);
    await admin.goto(origin+'/auth/login');await admin.goto(origin+'/#settings');
    await admin.getByText('小羽　#2',{exact:true}).waitFor();
    const ops=async()=>{const r=await admin.request.get(origin+'/account/operations');assert.equal(r.status(),200);return r.json()};
    assert.equal((await p.request.get(origin+'/account/operations')).status(),403);
    await post('operations',{},403);
    const first=await ops();assert.equal(first.backup.state,'ok');assert(first.views>=2);assert.equal(first.invites[0].status,'used');
    const extra=policyReader.invite(policyReader.current().revision);
    const info=await ops();assert(!JSON.stringify(info).includes(extra.code));assert.equal(info.invites[0].ref,extra.ref);
    await admin.getByRole('button',{name:'刷新概览'}).click();
    await admin.getByText('邀请记录　1 个可用',{exact:true}).click();
    for(const width of [390,320,1366]){
      await admin.setViewportSize({width,height:900});
      assert(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(process.argv.includes('--screenshots'))await admin.screenshot({path:`.gray/operations-${width}.png`});
    }
    await admin.click('[data-appearance]');await admin.click('[role=menuitemradio][value=dark]');
    if(process.argv.includes('--screenshots'))await admin.screenshot({path:'.gray/operations-dark.png'});
    // Seed only aggregate counters in the disposable test database.
    const now=Date.now();
    for(let i=0;i<5;i++)dbReader.prepare("INSERT INTO security_events(at,request,operation,status) VALUES(?,?,'account.login',401)").run(now,randomUUID());
    for(let i=0;i<15;i++)dbReader.prepare("INSERT INTO phone_budget VALUES(?,'test','test','test')").run(now);
    await admin.getByRole('button',{name:'刷新概览'}).click();
    await admin.getByText('近 15 分钟失败较多，请核查').waitFor();assert.equal(await admin.locator('.gu-tiles [data-warn]').count(),2);
    dbReader.exec("DELETE FROM phone_budget WHERE source='test'");
    await admin.getByRole('button',{name:'撤销邀请'}).click();await admin.getByRole('button',{name:'确认撤销'}).click();
    await admin.getByText('已撤销',{exact:true}).waitFor();
    assert.throws(()=>policyReader.checkJoin(extra.code));assert.throws(()=>policyReader.revoke(extra.ref,policyReader.current().revision));
    await admin.setViewportSize({width:390,height:844});
    const summary=await (await admin.request.get(origin+'/account/readers')).json();
    assert.deepEqual(summary.budget,{used:1,cap:20});assert.deepEqual(Object.keys(summary.items[0]).sort(),['changed','id','name','state','verified']);
    const change=async data=>(await admin.request.post(origin+'/account/readers',{headers:{Origin:origin,'X-Gray-Studio':'1'},data})).status();
    assert.equal(await change({id:'2',state:'closed',reason:'request',changed:0}),400);
    if(process.argv.includes('--screenshots'))await admin.locator('.gu-policy-group').last().screenshot({path:'.gray/readers.png'});
    await admin.getByRole('button',{name:'限制互动',exact:true}).click();await admin.selectOption('[name=reason]','spam');
    await admin.getByRole('button',{name:'确认限制互动'}).click();await admin.getByText('限制互动 · 手机已验证').waitFor();
    assert.equal(await change({id:'2',state:'blocked',reason:'spam',changed:0}),409);
    await post('comment',{...article,text:'测试'},403);await post('like',{...article,liked:true},403);
    await admin.getByRole('button',{name:'停用',exact:true}).click();await admin.selectOption('[name=reason]','abuse');
    await admin.getByRole('button',{name:'确认停用'}).click();await admin.getByText('停用 · 手机已验证').waitFor();
    assert.equal(await (await p.request.get(origin+'/account/session')).json(),null);
    assert.throws(()=>control('unbind','request','confirm-2'));
    await admin.getByRole('button',{name:'恢复',exact:true}).click();await admin.getByRole('button',{name:'确认恢复'}).click();
    await admin.getByText('正常 · 手机已验证').waitFor();
    assert.throws(()=>control('closed','request','confirm-3'));
    control('unbind','request','confirm-2');control('closed','request','confirm-2');
    for(const table of ['verified_phones','comments','likes'])assert.equal(dbReader.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
    assert.equal(dbReader.prepare('SELECT digest FROM accounts WHERE id=2').get().digest,null);
    assert.equal(dbReader.prepare('SELECT count(*) AS n FROM moderation_evidence').get().n,2);
    assert.throws(()=>control('normal','appeal'));
    const owner=fixture(port+1,true),url='http://127.0.0.1:'+(port+1);
    await new Promise(resolve=>owner.listen(port+1,'127.0.0.1',resolve));
    try{
      const page=await browser.newPage({reducedMotion:'reduce'});page.setDefaultTimeout(5000);
      const call=key=>page.request.post(url+'/account/'+key,{headers:{Origin:url,'X-Gray-Studio':'1'},data:{}});
      assert.equal((await call('bind-phone-code')).status(),401);
      await page.goto(url+'/auth/login');await page.getByText('绑定手机',{exact:true}).click();
      await page.fill('[name=phone]','13800000000');await page.check('[name=consent]');await page.click('.gu-send');
      await page.waitForSelector('.gu-dispatch span:not(:empty)');await page.fill('[name=code]','482615');
      await page.click('.gu-phone button[type=submit]');await page.getByText('已验证',{exact:true}).waitFor();
      assert.equal((await call('bind-phone-code')).status(),409);
      assert.equal((await call('comment')).status(),403);
    }finally{owner.close()}
  }finally{
    await browser.close();await new Promise(resolve=>server.close(resolve));
    assert.equal(path.dirname(fs.realpathSync(dir)),fs.realpathSync(parent));assert.match(path.basename(dir),/^phone-test-[A-Za-z0-9]+$/);
    fs.rmSync(dir,{recursive:true,maxRetries:3});
  }
}
offline().then(browserFlow).then(()=>console.log('phone: offline + mobile registration + interactions OK')).catch(e=>{console.error(e);process.exitCode=1});
