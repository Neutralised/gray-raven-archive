const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const fs=require('node:fs'),path=require('node:path');
const {chromium,request}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {preview}=require('../tools/preview-accounts.cjs');
const {mailGateway}=require('../server/recovery.cjs');
const port=18810,origin='http://127.0.0.1:'+port;
const listen=async server=>{server.listen(port,'127.0.0.1');await once(server,'listening')};
const stop=async server=>{if(server?.listening){server.close();await once(server,'close')}};
async function api(ctx,key,data,status=200){
  const url=origin+'/account/'+key,headers={Origin:origin,'X-Gray-Studio':'1'};
  const res=data?await ctx.post(url,{data,headers}):await ctx.get(url);
  const result=await res.json();assert.equal(res.status(),status,key+' '+(result?.error||''));return result;
}
async function serverChecks(){
  assert.equal(mailGateway({}),undefined);
  assert.throws(()=>mailGateway({GRAY_MAIL_FROM:'sender@example.test'}));
  assert.throws(()=>mailGateway({GRAY_MAIL_FROM:'sender@example.test',GRAY_MAIL_TOKEN:'token',GRAY_MAIL_URL:'http://example.test/'}));
  let sent;
  const gateway=mailGateway({GRAY_MAIL_FROM:'sender@example.test',GRAY_MAIL_TOKEN:'test-token',GRAY_MAIL_URL:'https://example.test/send'},async(url,opts)=>{
    assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer test-token');
    sent=JSON.parse(opts.body);return new Response(null,{status:202});
  });
  await gateway.send({email:'test@example.test',purpose:'reset',code:'000456'});
  assert.deepEqual(sent.to,['test@example.test']);assert(sent.text.includes('000456'));
  const parent=path.resolve(__dirname,'../.gray');fs.mkdirSync(parent,{recursive:true});
  const folder=fs.mkdtempSync(path.join(parent,'recovery-')),filename=path.join(folder,'archive.sqlite');
  const [user,peer,guest]=await Promise.all([request.newContext(),request.newContext(),request.newContext()]);
  const messages=new Map(),mailer={send:letter=>messages.set(letter.challenge,letter)};
  const provider={},handle='mist',password=randomUUID(),next=randomUUID(),email='mist@example.test';
  let time=Date.now(),server;
  const options={ownerGitHub:'999',filename,origin,clock:()=>time};
  const issue=async(purpose,target=email,ctx=guest)=>{
    const result=await api(ctx,'mail-code',{purpose,email:target});
    assert.deepEqual(Object.keys(result).sort(),['challenge','retryAfter']);
    await new Promise(r=>setImmediate(r));
    const message=messages.get(result.challenge);
    assert(message);assert.equal(message.email,target.toLowerCase());assert.equal(message.purpose,purpose);
    assert.match(message.code,/^\d{6}$/);return {challenge:result.challenge,code:message.code,email:target};
  };
  try{
    server=createSite(options,provider);await listen(server);
    await api(user,'join',{handle:'prior',password,name:'早期用户'});
    await api(user,'mail-code',{purpose:'bind',email},404);await stop(server);
    server=createSite({...options,mailer},provider);await listen(server);
    const html=await (await guest.get(origin)).text();assert(html.includes('data-verification'));assert(!html.includes('data-mail-preview'));
    await api(guest,'preview-inbox',{},401);await api(guest,'mail-code',{purpose:'bind',email},403);
    await api(guest,'mail-code',{purpose:'reset',email:'not-an-address'},400);
    const registration={handle,password,name:'远岫'};
    await api(guest,'join',registration,400);assert.equal(await api(guest,'session'),null);
    const code=await issue('join','Mist@example.test');
    await api(guest,'mail-code',{purpose:'join',email},429);
    await api(guest,'reset',{...code,next},400);
    await api(guest,'join',{...registration,...code,email:'other@example.test'},400);
    const wrong=code.code==='000000'?'999999':'000000';
    for(let i=0;i<5;i++)await api(guest,'join',{...registration,...code,code:wrong},400);
    await api(guest,'join',{...registration,...code},400);
    time+=61000;const second=await issue('join');time+=600001;
    await api(user,'join',{...registration,...second},400);
    const valid=await issue('join');
    const signed=await api(user,'join',{...registration,...valid,role:'owner'});
    assert.equal(signed.role,'reader');assert(!JSON.stringify(signed).includes(email));
    assert.equal((await api(user,'security')).email,'m***@example.test');
    await api(guest,'join',{...registration,...valid,handle:'dupe'},400);
    await api(peer,'login',{handle,password});
    const unknown=await api(guest,'mail-code',{purpose:'reset',email:'unknown@example.test'});
    assert.deepEqual(Object.keys(unknown).sort(),['challenge','retryAfter']);assert(!messages.has(unknown.challenge));
    const earlier=await issue('reset');time+=61000;
    // Start a new process to exercise persistence, aborted proofs and the anti-downgrade guard.
    await stop(server);assert.throws(()=>createSite(options,provider),e=>e.status===409);
    server=createSite({...options,mailer},provider);await listen(server);
    await api(guest,'reset',{...earlier,next},400);
    await api(user,'login',{handle,password});await api(peer,'login',{handle,password});
    const old=await issue('reset');time+=61000;const reset=await issue('reset');
    await api(guest,'reset',{...old,next},400);await api(guest,'reset',{...reset,next:password},400);
    const race=await Promise.all([next,next].map(next=>guest.post(origin+'/account/reset',{data:{...reset,next},headers:{Origin:origin,'X-Gray-Studio':'1'}})));
    assert.deepEqual(race.map(res=>res.status()).sort(),[200,400]);
    for(const ctx of [guest,user,peer])assert.equal(await api(ctx,'session'),null);
    await api(guest,'reset',{...reset,next:password},400);await api(user,'login',{handle,password},401);
    assert.equal((await api(user,'login',{handle,password:next})).id,signed.id);
    assert((await api(user,'seen',{})).notes.some(m=>m.text.includes('重置密码')));
    time+=61000;const stale=await issue('reset');
    await api(user,'password',{password:next,next:password});await api(guest,'reset',{...stale,next},400);
    await api(peer,'login',{handle:'prior',password});assert.equal((await api(peer,'security')).email,null);
    const taken=await issue('bind',email,peer);await api(peer,'bind-email',{...taken,password},409);
    const bind=await issue('bind','old@example.test',peer);
    await api(user,'bind-email',{...bind,password},400);
    await api(peer,'bind-email',{...bind,password:next},401);await api(peer,'bind-email',{...bind,password});
    assert.equal((await api(peer,'security')).email,'o***@example.test');
    await api(peer,'mail-code',{purpose:'bind',email:'other@example.test'},403);
    await api(peer,'preview-inbox',{},404);
    await stop(server);server=createSite({...options,mailer},provider);await listen(server);
    for(let n=0;n<5;n++){
      time+=61000;await issue(n%2?'join':'reset');
    }
    time+=61000;await api(guest,'mail-code',{purpose:'join',email},429);
    time+=3600000;await issue('reset');
    console.log('Verified signup, stale/expired/replayed codes, recovery race, session revocation and legacy binding passed');
  }finally{
    await stop(server);await Promise.all([user.dispose(),peer.dispose(),guest.dispose()]);
    const target=fs.realpathSync(folder);assert.equal(path.dirname(target),fs.realpathSync(parent));
    assert.match(path.basename(target),/^recovery-[A-Za-z0-9]+$/);fs.rmSync(target,{recursive:true,maxRetries:3});
  }
}

async function browserChecks(){
  const server=preview(port,':memory:',true),browser=await chromium.launch({channel:'msedge'});
  try{
    await listen(server);
    const p=await browser.newPage({viewport:{width:1440,height:920},reducedMotion:'reduce'}),errors=[];
    const other=await browser.newPage({reducedMotion:'reduce'});
    p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6500);
    const click=text=>p.getByRole('button',{name:text,exact:true}).click();
    const submit=()=>p.locator('dialog[open] [type=submit]').click();
    const input=(key,value)=>p.fill('dialog[open] [name='+key+']',value);
    const shot=async name=>{
      if(!process.argv.includes('--screenshots'))return;
      await p.evaluate(()=>document.fonts.ready);
      await p.screenshot({path:path.resolve(__dirname,'../docs/screenshots/v0106-'+name+'.png')});
    };
    const fits=async()=>assert(await p.evaluate(()=>{
      const panel=document.querySelector('dialog[open] .gs-panel');return panel.scrollWidth<=panel.clientWidth&&document.documentElement.scrollWidth<=innerWidth;
    }));
    const handle='cirrus',password=randomUUID(),next=randomUUID();
    await p.goto(origin);await p.waitForSelector('.gu-login');
    assert(!await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('verification.js'))));
    await click('注册');await p.waitForSelector('.gu-send');
    for(const width of [320,390,1440]){
      await p.setViewportSize({width,height:width<500?844:920});await fits();
      assert(await p.locator('dialog[open] [name=handle]').evaluate(field=>{
        const style=getComputedStyle(field,'::placeholder'),ctx=document.createElement('canvas').getContext('2d');
        ctx.font=style.font;
        const padding=getComputedStyle(field);
        return ctx.measureText(field.placeholder).width<=field.getBoundingClientRect().width-parseFloat(padding.paddingLeft)-parseFloat(padding.paddingRight);
      }),'账号格式提示被裁切');
      assert(await p.locator('dialog[open] [type=submit]').evaluate(button=>{
        const range=document.createRange();range.selectNodeContents(button);
        return range.getClientRects().length===1;
      }),'注册按钮文字换行');
    }
    await input('handle',handle);await input('name','远岫');await fits();await shot('join');
    const email=await p.inputValue('[name=email]');assert(email.endsWith('@example.test'));
    const response=p.waitForResponse(r=>r.url().endsWith('/account/mail-code'));
    await click('获取验证码');const {challenge}=await (await response).json();
    await p.getByText('查看模拟邮件').waitFor();await shot('mail');
    const foreign=await api(other.request,'preview-inbox',{challenge});assert.notEqual(foreign.email,email);assert(!foreign.code);
    await api(other.request,'mail-code',{purpose:'reset',email},400);
    await click('查看模拟邮件');await p.getByText('重新填入',{exact:true}).waitFor();assert.match(await p.inputValue('[name=code]'),/^\d{6}$/);
    await input('password',password);await submit();await p.getByText('已验证',{exact:true}).waitFor();
    await p.locator('[data-security]').scrollIntoViewIfNeeded();await shot('security');
    assert.equal((await api(p.request,'security')).email,'d***@example.test');
    await api(other.request,'login',{handle,password});
    await p.locator('.gu-trigger').click();await click('退出登录');await click('登录');
    await shot('login');await click('忘记密码');await p.waitForSelector('.gu-send');
    assert.equal(await p.inputValue('[name=email]'),email);await click('获取验证码');await p.getByText('查看模拟邮件').waitFor();
    for(const width of [1440,736,390,320]){
      await p.setViewportSize({width,height:width<500?844:920});await fits();
      if(width===390)await shot('mobile');if(width===1440)await shot('reset');
    }
    await click('查看模拟邮件');await p.getByText('重新填入',{exact:true}).waitFor();await input('next',next);await input('repeat',password);await submit();
    await p.getByText(/两次输入/).waitFor();await input('repeat',next);await submit();
    await p.getByText(/密码已重置/).waitFor();assert.equal(await api(other.request,'session'),null);
    await input('handle',handle);await input('password',next);await submit();await p.waitForSelector('.gu-trigger');
    assert.deepEqual(errors,[]);console.log('Browser-isolated mail, verified profile, mobile reset, forced logout and new sign-in passed');
  }finally{await browser.close();await stop(server)}
}
serverChecks().then(browserChecks).catch(e=>{console.error(e);process.exitCode=1});
