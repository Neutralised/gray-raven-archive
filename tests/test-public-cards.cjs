const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const {chromium,request}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');
const {buildPublic}=require('../theme/render.cjs');
const {introduction}=require('../server/public-cards.cjs');
const origin='http://127.0.0.1:18839',post=seed[0].id;
const headers={'X-Gray-Studio':'1',Origin:origin};
async function api(ctx,key,data,status=200){
  const url=origin+'/account/'+key;
  const res=data?await ctx.post(url,{headers,data}):await ctx.get(url);
  assert.equal(res.status(),status,key+' '+res.status());
  assert.match(res.headers()['cache-control'],/no-store/);return res.json();
}
async function run(){
  const emoji='👩‍🚀';assert.equal(introduction(emoji.repeat(32)),emoji.repeat(32));
  for(const value of ['文'.repeat(33),'加我微信','https://example.org','a\nb','<b>'])assert.throws(()=>introduction(value));
  const config={title:'剧场',author:'岑川',root:'/sub/'};
  const off=buildPublic(seed,config),on=buildPublic(seed,{...config,gray_user_cards:true});
  assert(!off.has('extensions/card.js'));assert(on.has('extensions/card.js'));
  assert(on.get('index.html').includes('/sub/extensions/static-card.js'));assert(on.get('catalog.js').includes('site-author'));
  const options={origin,filename:':memory:',ownerGitHub:'1',ownerName:'岑川',seed};
  const provider={authorize:state=>origin+'/auth/callback?state='+state,identify:async()=> '1'};
  const contexts=await Promise.all([1,2,3].map(()=>request.newContext()));
  const [owner,reader,guest]=contexts;let server,browser;
  async function start(extra){server=createSite({...options,...extra},provider);server.listen(18839,'127.0.0.1');await once(server,'listening')}
  async function stop(){if(server?.listening){server.close();await once(server,'close')}}
  try{
    await start({userCards:false});await api(guest,'comments?post='+post);assert(!(await (await guest.get(origin)).text()).includes('data-user-cards'));
    assert.equal((await guest.get(origin+'/account/extensions/card.js')).status(),404);await stop();
    await start({userCards:true,cardBio:true});
    const auth=await owner.get(origin+'/auth/login',{maxRedirects:0});await owner.get(auth.headers().location+'&code=owner');
    const host=await api(owner,'session');assert(host.publicId);
    const who=await api(reader,'join',{name:'林间来信',handle:'reader-test',password:randomUUID()});
    const card='card?id='+who.publicId,author='card?id='+host.publicId;
    await api(guest,card,null,404);
    const avatar=await require('sharp')({create:{width:256,height:256,channels:3,background:'#267493'}}).png().toBuffer();
    await api(owner,'avatar',{image:'data:image/png;base64,'+avatar.toString('base64')});
    const portrait=(await api(guest,author)).avatar;assert(portrait.startsWith('/account/portrait/'+host.publicId+'.png?v='));
    assert.equal((await guest.get(origin+portrait+'0')).status(),204);
    await api(owner,'bio',{bio:'切号测试',publicId:who.publicId},409);
    assert.equal((await guest.get(origin+portrait)).status(),200);await api(owner,'avatar',{image:null});
    assert.equal((await guest.get(origin+portrait)).status(),204);
    const recent=(await api(guest,author)).recent;assert(recent.length&&recent.length<=3&&recent.every(p=>p.date&&p.title&&p.id));
    const c=await api(reader,'comment',{post,text:'今天读到这里。'});
    const reply=await api(owner,'comment',{post,reply:c.no,text:'感谢来访！'});
    const [first,second]=await api(guest,'comments?post='+post);
    assert(!('id' in first));assert.equal(first.publicId,who.publicId);assert.equal(second.publicId,host.publicId);
    await api(reader,'like',{post,liked:true});await api(reader,'like',{post,no:reply.no,liked:true});
    await api(owner,'like',{post,no:c.no,liked:true});await api(reader,'like',{post,no:c.no,liked:true});
    assert.equal((await api(guest,author)).likesReceived,2);
    await api(reader,'like',{post,liked:false});assert.equal((await api(guest,author)).likesReceived,1);
    const body='把每一天过成一封信。';await api(reader,'bio',{bio:body});await api(reader,'bio',{bio:'https://example.com'},422);
    assert.deepEqual(await api(guest,card),{publicId:who.publicId,name:who.name,avatar:null,identity:'',publishedCount:0,recent:[],likesReceived:1,bio:body});
    await api(owner,'moderate',{no:c.no,action:'hide'});await api(guest,card,null,404);
    assert.equal((await api(reader,card)).likesReceived,0);
    await api(owner,'moderate',{no:c.no,action:'restore'});assert.equal((await api(guest,card)).likesReceived,1);
    await api(owner,'report-bio',{publicId:who.publicId,body});
    const [record]=(await api(owner,'moderation')).introductions;
    await api(reader,'bio',{bio:body});assert.deepEqual((await api(owner,'moderation')).introductions,[record]);
    await api(reader,'decide-bio',{revision:record.revision,clear:true},403);
    await api(reader,'bio',{bio:'换一句话'});await api(owner,'decide-bio',{revision:record.revision,clear:true},409);
    await api(owner,'report-bio',{publicId:who.publicId,body:'换一句话'});
    const again=(await api(owner,'moderation')).introductions[0];await api(owner,'decide-bio',{revision:again.revision,clear:true});
    assert.equal((await api(guest,card)).bio,'');
    const notes=(await api(owner,'seen',{})).notes.filter(n=>n.publicId);assert(notes.some(n=>n.publicId===who.publicId)&&notes.every(n=>!('id' in n)));
    browser=await chromium.launch({channel:'msedge'});
    // Render the actual static output under a non-root prefix with no community endpoints.
    const staticPage=await browser.newPage();staticPage.setDefaultTimeout(4500);
    await staticPage.route('**/*',route=>{
      const file=new URL(route.request().url()).pathname.slice(5).replace(/\/$/,'/index.html');
      const body=on.get(file);
      return route.fulfill({status:body?200:404,body:body||'',contentType:require('../theme/http-assets.cjs').mime(file)});
    });
    await staticPage.goto(origin+'/sub/posts/'+post+'/');assert.equal(await staticPage.innerText('[data-byline] span'),'岑');await staticPage.click('[data-byline]');
    assert.equal(await staticPage.innerText('#guc-name'),'岑川');await staticPage.close();
    const personal=await browser.newPage({storageState:await reader.storageState(),viewport:{width:390,height:844}});
    personal.setDefaultTimeout(4500);await personal.goto(origin+'/#me');
    const writes=[],reads=[];
    personal.on('request',r=>{if(r.url()===origin+'/account/bio')writes.push(r.postDataJSON());if(r.url().includes('/account/card?'))reads.push(r.url())});
    await personal.locator('[data-card-action]').evaluate(b=>{for(let i=0;i<6;i++)b.click()});
    await personal.waitForSelector('.guc-edit');assert.equal(reads.length,1);
    assert.equal(await personal.getByText('编辑资料',{exact:true}).count(),0);
    assert.equal(await personal.getByRole('button',{name:'一句话介绍',exact:true}).count(),0);
    const field=personal.locator('[name=bio]');
    await personal.click('.guc-edit');await field.fill('未提交');
    await field.dispatchEvent('keydown',{key:'Enter',isComposing:true});assert(await field.isVisible());
    await field.press('Escape');assert.equal(await personal.innerText('.guc-edit'),'请多多指教');
    await personal.click('.guc-edit');await field.fill('https://example.com');assert.equal(writes.length,0);
    await field.press('Enter');await personal.getByText(/回车重试/).waitFor();assert.equal(await field.inputValue(),'https://example.com');
    await field.fill('  新的开始  ');assert.equal(writes.length,1);
    if(process.argv.includes('--screenshots'))await personal.screenshot({path:'.gray/live-edit-390.png',animations:'disabled'});
    await personal.mouse.click(55,200);assert.equal(await personal.innerText('.guc-edit'),'新的开始');
    await personal.click('.guc-edit');await field.fill('新的开始　 ');await field.press('Enter');
    await personal.click('.gs-cross');await personal.waitForSelector('.guc-card',{state:'detached'});
    assert.deepEqual(writes[1],{bio:'新的开始',publicId:who.publicId});assert.equal(writes.length,2);
    if(process.argv.includes('--screenshots')){
      await personal.click('[data-card-action]');await personal.waitForSelector('.guc-edit');
      await personal.screenshot({path:'.gray/live-own-390.png',animations:'disabled'});
      await personal.click('.guc-card .gs-cross');await personal.waitForSelector('.guc-card',{state:'detached'});
    }
    await personal.click('[data-choose]');await personal.setInputFiles('.gu-crop input[type=file]',{name:'avatar.png',mimeType:'image/png',buffer:avatar});
    await personal.waitForSelector('.gu-crop canvas');await personal.click('.gs-submit [type=submit]');await personal.waitForSelector('[data-avatar] img');
    const photo=(await api(guest,card)).avatar;assert(photo);
    const images=[];personal.on('request',r=>{if(r.url()===origin+photo)images.push(r.url())});
    for(let n=0;n<2;n++){
      await personal.click('[data-card-action]');await personal.locator('.guc-avatar img').evaluate(img=>img.decode());
      await personal.click('.guc-card .gs-cross');await personal.waitForSelector('.guc-card',{state:'detached'});
    }
    assert.equal(images.length,1);await api(reader,'avatar',{image:null});
    await personal.getByRole('button',{name:'我的名片'}).click();assert.equal(await personal.innerText('.guc-bio'),'新的开始');
    assert.equal(await personal.locator('.guc-avatar img').count(),0);
    await personal.click('.guc-card .gs-cross');await personal.click('[data-rename]');await personal.waitForSelector('[name=name]');await personal.close();
    const admin=await browser.newPage({storageState:await owner.storageState()});admin.setDefaultTimeout(5000);
    await admin.goto(origin+'/#me');await admin.click('[data-card-action]');
    const ownBio=admin.locator('[name=bio]');
    await admin.click('.guc-edit');await ownBio.fill('https://example.com');await admin.click('.guc-card .gs-cross');
    await admin.getByText('放弃修改').click();assert.equal(await admin.innerText('.guc-edit'),'请多多指教');
    await admin.click('.guc-edit');await ownBio.fill('测试保存');await ownBio.press('Enter');
    assert.equal(await admin.innerText('.guc-edit'),'测试保存');
    await admin.click('.guc-edit');await ownBio.fill(' ');await admin.click('.guc-card .gs-cross');
    await admin.waitForSelector('.guc-card',{state:'detached'});assert.equal((await api(guest,author)).bio,'');
    await admin.goto(origin+'/#messages');await admin.locator('.gu-inbox .gu-person').first().click();
    assert.equal(await admin.innerText('#guc-name'),who.name);assert.equal(await admin.locator('.guc-edit').count(),0);await admin.click('.guc-card .gu-text');
    await admin.click('.gs-submit [type=submit]');await admin.waitForSelector('dialog[open]',{state:'hidden'});
    await admin.locator('.gu-tools [data-view=moderation]').click();
    const pending=admin.locator('[data-panel=moderation] section').filter({hasText:'待审简介'});
    await pending.getByRole('button',{name:'保留',exact:true}).click();await admin.click('.gs-submit [type=submit]');
    await pending.waitFor({state:'detached'});assert.equal((await api(owner,'moderation')).introductions.length,0);await admin.close();
    for(const width of [1366,390,320]){
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<500,reducedMotion:width===320?'reduce':'no-preference'});
      page.setDefaultTimeout(4500);const errors=[],calls=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>calls.push(r.url()));
      if(width===390)await page.addInitScript(()=>localStorage.setItem('gray-archive.appearance','dark'));
      await page.goto(origin+'/posts/'+post+'/');await page.waitForSelector('[data-byline] .gu-avatar');
      assert(!calls.some(url=>url.includes('/extensions/')||url.includes('/card?')));
      const shot=async name=>{assert(await page.evaluate(()=>{const el=document.querySelector('.guc-card .gs-panel');return el.scrollWidth<=el.clientWidth}));if(process.argv.includes('--screenshots'))await page.screenshot({path:`.gray/live-${name}-${width}.png`,animations:'disabled'})};
      if(width===1366){
        await page.evaluate(()=>{
          document.querySelector('[data-byline]').click();
          document.querySelector('#gray-archive-preview').dispatchEvent(new CustomEvent('ga:view',{detail:{view:'reading'}}));
        });
        await page.waitForFunction(()=>!!document.querySelector('link[href$="card.css"]')?.sheet);
        assert.equal(await page.locator('.guc-card').count(),0);assert.equal(page.url(),origin+'/posts/'+post+'/');
      }
      await page.click('[data-byline]');await page.waitForSelector('.guc-card[open]');assert.equal(await page.innerText('#guc-name'),'岑川');await shot('author');
      await page.keyboard.press('Escape');await page.waitForSelector('.guc-card',{state:'detached'});
      await page.locator('.gu-comments').scrollIntoViewIfNeeded();await page.locator('.gu-person').first().click();await page.waitForSelector('.guc-reader');await shot('reader');
      await page.click('.guc-card .gs-cross');await page.waitForSelector('.guc-card',{state:'detached'});
      await page.click('[data-byline]');await page.click('.guc-content .aw-btn');await page.waitForSelector('[data-panel=author]:visible');
      assert.deepEqual(errors,[]);await page.close();
    }
    const other=seed[1].id;
    await api(reader,'like',{post:other,liked:true});assert.equal((await api(guest,author)).likesReceived,2);
    const locked=await owner.post(origin+'/api/change',{headers,data:{action:'protection',value:'password',password:randomUUID(),targets:[{id:other,version:1}]}});
    assert.equal(locked.status(),200);assert.equal((await api(guest,author)).likesReceived,2);
    const publish=await owner.post(origin+'/api/change',{headers,data:{action:'publish',targets:[{id:other,version:2}]}});
    assert.equal(publish.status(),200);const updated=await api(guest,author);
    assert.equal(updated.likesReceived,1);assert(!updated.recent.some(p=>p.id===other));
    await api(reader,'remove',{no:c.no});await api(guest,card,null,404);
    const withdrawn=await owner.post(origin+'/api/change',{headers,data:{action:'withdraw',targets:[{id:post,version:1}]}});
    assert.equal(withdrawn.status(),200);assert(!(await api(guest,author)).recent.some(p=>p.id===post));assert.equal((await api(guest,author)).likesReceived,0);
    await stop();await start({userCards:true,cardBio:false});
    const catalog=await (await guest.get(origin+'/catalog.js')).text();const ref=JSON.parse(catalog.slice(catalog.indexOf('{'),-1)).articles[post].profile;
    assert(!('bio' in await api(guest,'card?id='+ref)));assert(!(await (await guest.get(origin)).text()).includes('data-card-bio'));
    console.log('Public cards passed');
  }finally{await browser?.close();await Promise.all(contexts.map(c=>c.dispose()));await stop()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
