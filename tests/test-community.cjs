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
  async function layout(page,body){
    const metrics=await page.locator('dialog[open]').evaluate((d,body)=>{
      const rect=el=>el.getBoundingClientRect();
      const frame=rect(d),heading=rect(d.querySelector('h2')),next=rect(d.querySelector(body)),panel=d.querySelector('.gs-panel');
      return {width:frame.width,height:frame.height,screen:[document.documentElement.clientWidth,innerHeight],
        offset:Math.abs(next.left+next.width/2-frame.width/2),gap:next.top-heading.bottom,overflow:panel.scrollWidth-panel.clientWidth};
    },body);
    const detail=JSON.stringify(metrics);
    assert(Math.abs(metrics.width-metrics.screen[0])<=1&&Math.abs(metrics.height-metrics.screen[1])<=1,detail);
    assert(metrics.gap>=12&&metrics.offset<=10&&metrics.overflow<=1,detail);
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
    assert(!await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>/comments|activity\.js|\/sealed\//.test(r.name))));
    await hit(p,'.ga-primary');await p.waitForSelector('[name=key]');
    assert.equal(await p.locator('[open] .gs-plane').count(),4);
    const delays=await p.locator('[open] .gs-plane').evaluateAll(els=>els.map(e=>getComputedStyle(e).animationDelay));
    assert.deepEqual([...new Set(delays)].sort(),['0.2s','0.33s']);
    assert.equal(await p.locator('dialog[open]').evaluate(el=>getComputedStyle(el).animationDuration),'0.2s');
    assert.equal(await p.locator('dialog[open] .gs-plane').first().evaluate(el=>getComputedStyle(el).animationDuration),'0.45s');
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
    assert.equal(await p.locator('dialog[data-leaving]').evaluate(e=>e.getAnimations().some(a=>a.effect.getTiming().duration===200)),true);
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
    assert.match(await mobile.locator('[data-role]').textContent(),/站内编号 4/);
    assert.equal(await mobile.locator('[data-avatar] .gu-avatar').textContent(),'栖');
    assert(!await mobile.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('/crop.js'))));
    await hit(mobile,'[data-rename]');await mobile.fill('dialog [name=name]','浅川');await submit(mobile);await mobile.locator('[data-name]').getByText('浅川').waitFor();
    assert.equal(await mobile.locator('.gu-trigger .gu-avatar').textContent(),'浅');
    await hit(mobile,'[data-choose]');
    const file='dialog[open] input[type=file]',canvas=mobile.locator('dialog[open] canvas');
    await mobile.setInputFiles(file,{name:'broken.png',mimeType:'image/png',buffer:Buffer.from('invalid')});
    await mobile.getByText(/图片无法读取/).waitFor();
    await mobile.setInputFiles(file,path.resolve(__dirname,'../design/art/map.webp'));
    await canvas.waitFor();
    for(const [width,height] of [[320,620],[844,390],[390,844]]){
      await mobile.setViewportSize({width,height});await layout(mobile,'.gu-crop');
    }
    const pixels=()=>canvas.evaluate(el=>el.toDataURL());
    const initial=await pixels();
    await mobile.locator('.gu-crop input[type=range]').fill('168');
    const zoomed=await pixels();assert(zoomed!==initial);
    await canvas.press('ArrowDown');assert(zoomed!==await pixels());
    const area=await canvas.boundingBox();
    await mobile.mouse.move(area.x+40,area.y+40);await mobile.mouse.down();
    await mobile.mouse.move(area.x+85,area.y+65,{steps:4});await mobile.mouse.up();
    const cropped=await pixels();assert(cropped!==zoomed);await shot(mobile,'crop');
    // The last selection failed. The previous crop should still be usable, even after a slower decode finishes.
    await mobile.locator(file).evaluate(async input=>{
      const blob=await new Promise(resolve=>document.querySelector('dialog[open] canvas').toBlob(resolve));
      function choose(data){
        const selection=new DataTransfer();selection.items.add(new File([data],'next.png',{type:'image/png'}));
        input.files=selection.files;return input.onchange();
      }
      await Promise.all([choose(blob),choose('damaged')]);
    });
    await mobile.getByText(/图片无法读取/).waitFor();assert.equal(await pixels(),cropped);
    let resume;
    const held=new Promise(resolve=>{resume=resolve});
    await mobile.route('**/review/avatar',async route=>{await held;await route.continue()},{times:1});
    await submit(mobile);
    try{
      await mobile.keyboard.press('Escape');await mobile.waitForSelector('dialog[open] .gs-panel[inert]');
    }finally{resume()}
    const photo=mobile.locator('.gu-trigger .gu-avatar img');await photo.waitFor();
    const url=await photo.getAttribute('src');assert.match(url,/^\/review\/avatars\/4\//);
    const saved=await mobile.request.get(origin+url);
    const sharp=require('../server/node_modules/sharp');
    const rgba=b=>sharp(b).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    assert.deepEqual(await rgba(await saved.body()),await rgba(Buffer.from(cropped.split(',')[1],'base64')));
    await mobile.reload();await mobile.waitForSelector('[data-avatar] img');
    assert.equal(await photo.getAttribute('src'),url);
    await hit(mobile,'[data-avatar]');await hit(mobile,'[data-default]');await mobile.keyboard.press('Escape');
    assert.equal(await photo.getAttribute('src'),url);
    await hit(mobile,'[data-apply]');
    await mobile.fill('dialog textarea','想分享前端开发笔记');await submit(mobile);await mobile.getByText('撤回申请',{exact:true}).waitFor();
    const owner=await visit();await sample(owner,'站长');await hit(owner,'.gu-trigger');await shot(owner,'menu');
    await hit(owner,'[data-action=messages]');await owner.waitForSelector('.gu-inbox .gu-avatar img');await owner.getByText('批准',{exact:true}).click();await submit(owner);
    await owner.getByText('批准',{exact:true}).waitFor({state:'detached'});await owner.waitForSelector('.gu-inbox [data-record]');await menu(owner,'me');await owner.waitForSelector('.gu-profile');await shot(owner,'profile');
    for(const width of [320,390,1686,1440]){
      await owner.setViewportSize({width,height:width===320?620:880});
      await hit(owner,'[data-open-search]');await layout(owner,'.ga-search-field');
      if(width===1440)await shot(owner,'search');
      await owner.keyboard.press('Escape');
    }
    await menu(owner,'write');await owner.waitForSelector('#identity:has-text("北辰")');
    for(const [button,dialog,close] of [['members','access','close-access'],['export','output','close'],['delete','operation','cancel']]){
      await hit(owner,'#'+button);await owner.waitForSelector('#'+dialog+'[open]');
      const body={access:'.gs-access-body',operation:'.am-confirm',output:'.aw-export'}[dialog];
      await layout(owner,body);
      if(dialog==='access'){
        assert.match(await owner.locator('#invite').innerText(),/站内编号/);
        await shot(owner,'members');
        for(const width of [320,390,1686,1440]){
          await owner.setViewportSize({width,height:width===320?620:880});await layout(owner,body);
        }
      }
      await hit(owner,'#'+close);
    }
    await mobile.reload();await mobile.waitForSelector('[data-action=write]',{state:'attached'});
    await menu(mobile,'messages');await mobile.getByText(/已批准写作申请/).waitFor();
    await menu(mobile,'manage');await mobile.waitForSelector('#identity:has-text("浅川")');await mobile.waitForSelector('#manager:visible');
    await menu(mobile,'write');await mobile.waitForSelector('#title:visible');await menu(mobile,'me');await mobile.waitForSelector('.gu-profile');
    await mobile.goto(origin+'/posts/sample-wave/');await mobile.locator('.gu-comments').scrollIntoViewIfNeeded();await mobile.waitForSelector('.gu-comment');
    await mobile.fill('.gu-compose textarea','听到了两个频率');await hit(mobile,'.gu-compose button');
    await mobile.getByText('听到了两个频率').waitFor();await mobile.locator('.gu-comments').scrollIntoViewIfNeeded();await shot(mobile,'comments');
    await mobile.locator('.gu-comment').last().getByText('删除').click();await submit(mobile);await mobile.locator('.gu-thread').getByText('听到了两个频率').waitFor({state:'detached'});
    assert.equal(await mobile.locator('.gu-comment .gu-avatar img').first().getAttribute('src'),url);
    await menu(mobile,'me');await mobile.waitForSelector('.gu-profile:visible');
    await hit(mobile,'[data-choose]');await hit(mobile,'[data-default]');await submit(mobile);
    await photo.waitFor({state:'detached'});assert.equal(await mobile.locator('.gu-trigger .gu-avatar').textContent(),'浅');
    assert.equal((await mobile.request.get(origin+url)).status(),404);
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
