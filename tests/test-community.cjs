const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {demo}=require('../tools/preview-community.cjs');
const origin='http://127.0.0.1:18802';
const server=demo(18802);
async function check(){
  const browser=await chromium.launch({channel:'msedge'}),errors=[];
  async function visit(width=1440,motion='reduce',url='/'){
    const page=await browser.newPage({viewport:{width,height:width<500?844:880},reducedMotion:motion});
    page.setDefaultTimeout(5500);page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    page.on('console',msg=>{if(msg.type()==='error'&&msg.text().includes('Failed to load'))errors.push(msg.location().url);if(msg.type()==='error')console.error(msg.location().url,msg.text().slice(0,130))});
    await page.goto(origin+url);await page.waitForSelector('.gu-login');return page;
  }
  async function shot(p,name){
    if(!process.argv.includes('--screenshots'))return;
    await p.screenshot({path:path.resolve(__dirname,'../docs/screenshots/v010-'+name+'.png')});
  }
  const hit=(p,s)=>p.locator(s).first().click();
  const submit=p=>hit(p,'[open] .gs-submit [type=submit]');
  async function sample(p,role){
    await hit(p,'.gu-login');await p.locator('.gu-choices').getByText(role,{exact:true}).click();await p.waitForSelector('.gu-trigger');
  }
  async function menu(p,action){await hit(p,'.gu-trigger');await hit(p,`[data-action=${action}]`)}
  try{
    const p=await visit(1440,'no-preference');
    assert.equal(await p.locator('[data-write]').count(),0);
    assert(!await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>/comments|\/sealed\//.test(r.name))));
    await hit(p,'.ga-primary');await p.waitForSelector('[name=key]');
    assert.equal(await p.locator('[open] .gs-plane').count(),4);
    const delays=await p.locator('[open] .gs-plane').evaluateAll(els=>els.map(e=>getComputedStyle(e).animationDelay));
    assert.deepEqual([...new Set(delays)].sort(),['0.3s','0.43s']);
    assert.equal(await p.locator('dialog[open]').evaluate(el=>getComputedStyle(el).animationDuration),'0.3s');
    await p.locator('dialog[open]').evaluate(e=>Promise.all(e.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith('gs-')).map(a=>a.finished)));
    await p.waitForFunction(()=>getComputedStyle(document.querySelector('dialog[open]')).opacity==='1');await shot(p,'unlock');
    await p.fill('[name=key]','wrong');await submit(p);await p.locator('.gs-error').getByText(/口令不正确/).waitFor();
    await p.fill('[name=key]','ridge-0617');await submit(p);
    await p.waitForSelector('[data-reading-prose] .katex');assert.equal(await p.locator('.gu-comments:visible').count(),0);
    assert.equal(await p.locator('[data-index-items] .ga-index-item').count(),2);
    await hit(p,'[data-back]');assert.equal(await p.locator('[data-reading-prose]').innerText(),'');
    await hit(p,'[data-open-search]');await p.fill('[type=search]','观测记录');
    await hit(p,'[data-search-results] [data-article=ridge]');await p.waitForSelector('[name=key]');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('dialog[data-leaving]').evaluate(e=>e.getAnimations().some(a=>a.effect.getTiming().duration===300)),true);
    await p.waitForSelector('dialog[open]',{state:'detached'});
    assert.equal(await p.locator('[data-panel=home]:visible').count(),1);
    const mobile=await visit(390,'reduce','/posts/ridge/');await mobile.waitForSelector('[name=key]');
    assert.equal(await mobile.locator('dialog[open]').evaluate(e=>e.getAnimations({subtree:true}).length),0);
    await shot(mobile,'unlock-mobile');await hit(mobile,'.gs-cross');await mobile.waitForURL(origin+'/');
    await sample(mobile,'读者');await hit(mobile,'.gu-trigger');
    assert.equal(await mobile.locator('[data-action=write], [data-action=manage]').count(),0);
    await hit(mobile,'[data-action=me]');await mobile.waitForSelector('[data-apply]');await shot(mobile,'profile-mobile');
    assert.equal((await mobile.request.get(origin+'/api/library')).status(),401);
    assert.equal((await mobile.request.get(origin+'/review/comments?post=ridge')).status(),404);
    await hit(mobile,'[data-rename]');await mobile.fill('dialog [name=name]','浅川');await submit(mobile);await mobile.locator('[data-name]').getByText('浅川').waitFor();
    await hit(mobile,'[data-choose]');await mobile.locator('.gu-picker label').nth(2).click();await submit(mobile);
    await mobile.waitForSelector('.gu-trigger [data-art="2"]');await hit(mobile,'[data-apply]');
    await mobile.fill('dialog textarea','想分享前端开发笔记');await submit(mobile);await mobile.getByText('撤回申请',{exact:true}).waitFor();
    const owner=await visit();await sample(owner,'站长');await hit(owner,'.gu-trigger');await shot(owner,'menu');
    await hit(owner,'[data-action=messages]');await owner.getByText('批准',{exact:true}).click();await submit(owner);
    await owner.getByText('暂时没有新消息。').waitFor();await menu(owner,'me');await owner.waitForSelector('.gu-profile');await shot(owner,'profile');
    await menu(owner,'write');await owner.waitForSelector('#identity:has-text("北辰")');
    for(const [button,dialog,close] of [['members','access','close-access'],['export','output','close'],['delete','operation','cancel']]){
      await hit(owner,'#'+button);await owner.waitForSelector('#'+dialog+'[open]');
      assert(await owner.locator('#'+dialog).evaluate(d=>d.offsetWidth>=innerWidth-20&&d.offsetHeight>=innerHeight-20));
      await hit(owner,'#'+close);
    }
    await mobile.reload();await mobile.waitForSelector('[data-action=write]',{state:'attached'});
    await menu(mobile,'messages');await mobile.getByText(/已批准写作申请/).waitFor();
    await menu(mobile,'manage');await mobile.waitForSelector('#identity:has-text("浅川")');await mobile.waitForSelector('#manager:visible');
    await menu(mobile,'write');await mobile.waitForSelector('#title:visible');await menu(mobile,'me');await mobile.waitForSelector('.gu-profile');
    await mobile.goto(origin+'/posts/sample-wave/');await mobile.locator('.gu-comments').scrollIntoViewIfNeeded();await mobile.waitForSelector('.gu-comment');
    await mobile.fill('.gu-compose textarea','听到了两个频率');await hit(mobile,'.gu-compose button');
    await mobile.getByText('听到了两个频率').waitFor();await mobile.locator('.gu-comments').scrollIntoViewIfNeeded();await shot(mobile,'comments');
    await mobile.locator('.gu-comment').last().getByText('删除').click();await submit(mobile);await mobile.getByText('听到了两个频率').waitFor({state:'detached'});
    await menu(mobile,'logout');await mobile.waitForSelector('.gu-login');assert.equal((await mobile.request.get(origin+'/api/library')).status(),401);
    const reg=await visit(320);await reg.getByText('注册',{exact:true}).click();
    await reg.fill('[name=handle]','demo88');await reg.fill('[name=name]','临时测试');await reg.fill('[name=password]','temporary-review');await submit(reg);
    await reg.waitForSelector('[data-apply]');assert(await reg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await menu(reg,'logout');await hit(reg,'.gu-login');await reg.fill('[name=handle]','demo88');await reg.fill('[name=password]','temporary-review');await submit(reg);
    await reg.waitForSelector('.gu-trigger');assert.equal(await reg.locator('[data-action=write]').count(),0);
    assert.deepEqual(errors,[]);console.log('Community roles, profile, comments, encryption, dialogs and mobile passed');
  }finally{await browser.close()}
}
server.listen(18802,'127.0.0.1',()=>check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()));
