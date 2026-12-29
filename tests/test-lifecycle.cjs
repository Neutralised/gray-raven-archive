const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {chromium}=require('playwright');
const {once}=require('node:events');
const {createServer}=require('../server/app.cjs');
const {siteStore}=require('../server/community-site.cjs');
const {community}=require('../server/community-routes.cjs');
const port=18937,origin='http://127.0.0.1:'+port;
async function run(){
  let time=Date.now(),invite,policy,db,subject='42',sent=0;
  const options=siteStore({origin,ownerGitHub:'1',filename:':memory:',clock:()=>time,phone:{key:randomBytes(32),gateway:{
    async send(){sent++},async verify(p,id,c){return c==='123456'}
  }}});
  const open=options.addon.open;
  options.addon.open=(store,fresh)=>{db=store.db;return open(store,fresh)};
  const server=createServer(options,{authorize:state=>origin+'/auth/callback?state='+state+'&code=test',identify:async()=>subject},(store,login)=>{
    policy=store.extension.accounts.policy;
    const p=policy.save({...policy.current(),registration:'invite',applications:false});invite=policy.invite(p.revision).code;
    return community(store,login,{branding:options,flags:'data-accounts'});
  });
  const browser=await chromium.launch({channel:'msedge'});
  server.listen(port,'127.0.0.1');await once(server,'listening');
  try{
    const page=async()=>{const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});p.setDefaultTimeout(4500);p.on('pageerror',e=>console.error(e.message));return p};
    const p=await page(),other=await page();
    const api=async(ctx,key,data,status=200)=>{
      const r=await ctx.request.fetch(origin+'/account/'+key,{method:data?'POST':'GET',data,headers:{Origin:origin,'X-Gray-Studio':'1'}});
      const body=await r.json();assert.equal(r.status(),status,key+' '+body?.error);return body;
    };
    const count=table=>db.prepare('SELECT count(*) n FROM '+table).get().n;
    const shot=async(name)=>{if(process.argv.includes('--screenshots'))await p.screenshot({path:'.gray/life-'+name+'.png'})};
    const fill=async fields=>{for(const [k,v] of Object.entries(fields))await p.fill(`dialog[open] [name=${k}]`,v)};
    const click=name=>p.getByRole('button',{name,exact:true}).click();
    const send=async(i=0)=>{if(!i)await p.check('dialog[open] [name=consent]');await p.locator('.gu-send').nth(i).click();await p.locator('.gu-dispatch span').nth(i).waitFor({state:'visible'})};
    const submit=()=>p.click('dialog[open] [type=submit]');
    const password=randomUUID(),next=randomUUID(),phone='13800000000',newPhone='13900000000',handle='field',code='123456';
    await p.goto(origin+'/auth/login');await p.getByText('关联 GitHub 注册',{exact:true}).waitFor();await shot('github');
    const {ref}=await api(p,'github-registration');assert.equal(count('accounts'),1);
    await api(other,'github-registration',null,409);await api(other,'phone-code',{invite,phone,githubRef:ref,consent:'phone-v2'},409);
    await fill({handle,name:'山谷',password,invite,phone});const issued=p.waitForResponse(r=>r.url().endsWith('/phone-code'));
    await send();const {challenge}=await (await issued).json();
    await api(p,'join',{handle,name:'山谷',password,invite,phone,challenge,code,consent:'phone-v2'},400);
    assert.equal(count('accounts'),1);
    await fill({code});await submit();await p.waitForURL('**/#me');
    assert.equal((await api(p,'security')).github,'42');await api(p,'github-registration',null,409);
    await other.goto(origin+'/auth/login');assert.equal((await api(other,'session')).id,'2');assert.equal(count('accounts'),2);
    db.exec("INSERT INTO reader_controls VALUES(2,'limited',0,'spam')");
    await api(p,'phone-action-code',{purpose:'change',password,phone,consent:'phone-v2'},403);
    db.exec("UPDATE reader_controls SET state='blocked' WHERE account=2");
    await other.goto(origin+'/auth/login');await other.getByText('账号已停用，可通过页脚邮箱申诉。').waitFor();
    db.exec('DELETE FROM reader_controls WHERE account=2');await other.goto(origin+'/auth/login');
    await api(p,'logout',{});await p.goto(origin+'/#login');await click('忘记密码');await p.waitForSelector('[name=next]');await shot('reset');
    time+=61000;
    await fill({handle,phone});await send();await fill({code,next,repeat:next});await submit();await p.waitForSelector('dialog[open] [name=password]');
    assert.equal(await api(other,'session'),null);await api(other,'login',{handle,password},401);
    await fill({handle,password:next});await submit();await p.waitForSelector('.gu-trigger');await p.goto(origin+'/#me');await click('换绑手机');await shot('change');time+=61000;
    await fill({phone,newPhone,password:next});await send();await send(1);await fill({code,newCode:'000000'});await submit();
    await p.getByText('验证码无效或已过期，请重新获取。').waitFor();await fill({newCode:code});await submit();await p.getByText('手机已更换，其他设备已退出。').waitFor();
    time+=61000;await api(p,'logout',{});const n=sent;await api(p,'phone-action-code',{purpose:'reset',handle,phone,consent:'phone-v2'});assert.equal(sent,n);
    await api(p,'login',{handle,password:next});await p.reload();await click('注销账号');await shot('close');
    db.exec(`INSERT INTO comments(account,post,generation,at,text,state) VALUES(2,'sample',1,1,'example','published');
      INSERT INTO reports VALUES(1,1,'其他',1,NULL)`);
    await fill({phone:newPhone,password:next,confirm:'注销'});await send();await fill({code});await submit();await p.waitForURL(origin+'/');
    assert.equal(await api(p,'session'),null);assert.equal(count('verified_phones'),0);assert.equal(count('github_accounts'),1);
    const evidence=db.prepare("SELECT actor,reports FROM moderation_evidence WHERE action='close'").get();
    assert.equal(evidence.actor,2);assert.equal(JSON.parse(evidence.reports)[0].account,1);
    assert.equal(db.prepare("SELECT count(*) n FROM security_events WHERE operation='operator.closed.request'").get().n,0);
    assert.equal(db.prepare("SELECT actor FROM security_events WHERE operation='account.phone-action.close' AND status=200").get().actor,2);
    policy.save({...policy.current(),registration:'closed'});await other.goto(origin+'/auth/login');assert.equal(await api(other,'session'),null);
    console.log('OAuth enrollment, browser binding, recovery, rotation, closure and session revocation passed');
  }finally{await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
