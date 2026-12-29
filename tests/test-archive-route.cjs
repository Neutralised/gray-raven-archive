const assert=require('node:assert/strict');
const {once}=require('node:events');
const path=require('node:path');
const {chromium}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');
const port=18943,origin='http://127.0.0.1:'+port;
const headers={Origin:origin,'X-Gray-Studio':'1'};
async function run(){
  const posts=seed.map((post,i)=>i===2?{...post,body:'## A $\\delta$\n\n正文\n\n## B\n\n正文'}:post);
  const server=createSite({port,origin,filename:':memory:',ownerGitHub:'42',seed:posts,sitePreset:'dev',title:'灰羽档案'},
    {authorize:state=>origin+'/auth/callback?state='+state+'&code=42',identify:async code=>code});
  server.listen(port,'127.0.0.1');await once(server,'listening');
  let browser;
  try{
    browser=await chromium.launch({channel:'msedge'});
    const page=await browser.newPage({viewport:{width:1366,height:850}}),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});page.setDefaultTimeout(5000);
    const shot=async name=>{if(process.argv.includes('--screenshots')){
      await page.waitForTimeout(780);await page.screenshot({path:path.resolve(__dirname,'../.gray/rail-'+name+'.png')});
    }};
    const q=s=>page.locator(s),button=name=>page.getByRole('button',{name,exact:true});
    const card=q('[data-archive-window] .ga-card').first();
    const selected=i=>q(`[data-archive-window] [data-index="${i}"] [aria-expanded=true]`).waitFor();
    const settled=()=>page.waitForFunction(()=>!document.querySelector('[data-archive-window] ol').getAnimations().length);
    const post=(data)=>page.request.post(origin+'/account/background',{headers,data});
    assert.equal((await post({reset:true,version:''})).status(),401);
    await page.goto(origin);await q('[data-home-window] .ga-card').first().hover();await page.evaluate(()=>scrollBy(0,125));await shot('home');
    await q('[data-home-window] .ga-card').first().click();await q('[data-reading-prose]').waitFor();
    await page.goto(origin+'/?view=1#archive');await q('[data-archive-list] a').first().click();await q('[data-reading-prose]').waitFor();
    await page.goto(origin+'/?view=2#timeline');await card.waitFor();await shot('route');
    await card.click();await q('.gs-summary').waitFor();await shot('detail');
    assert(await page.evaluate(()=>document.querySelector('.ga-archive h1').getBoundingClientRect().top>=document.querySelector('.ga-masthead').getBoundingClientRect().bottom));
    assert.equal(await q('.gs-summary button').count(),2);
    assert.equal(await card.evaluate(el=>getComputedStyle(el,'::before').animationDuration),'1.333s, 1.333s');
    await button('下一篇').click();await selected(1);assert.equal(await q('.gs-summary button').count(),0);
    await button('下一篇').click();await selected(2);assert.match(await q('.gs-summary').textContent(),/A δ/);
    await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowLeft');await selected(0);await q('.gs-summary button').last().click();
    await page.waitForFunction(()=>document.activeElement.closest('.ga-chapter')?.querySelector('h2')?.textContent.includes('叠加'));
    await q('[data-back]:visible').first().click();await q('.gs-summary').waitFor();
    await page.keyboard.press('Escape');await q('.gs-summary').waitFor({state:'hidden'});
    // Burst inputs in the same task cannot accidentally wait for animations.
    const burst=()=>page.evaluate(()=>{
      const rail=document.querySelector('[data-archive-window] ol'),panel=document.querySelector('.gs-outline');
      const timing=()=>[rail,panel,panel.querySelector('.gs-summary')].map(el=>el.getAnimations()[0]?.effect.getTiming().duration);
      rail.querySelector('a').click();
      window.outlineTiming=timing;
      const heading=panel.querySelector('h2');
      for(const i of [1,2,3,0])rail.querySelector(`[data-index="${i}"] a`).click();
      return [timing(),heading===panel.querySelector('h2')];
    });
    const open=await burst();assert.deepEqual(open,[[240,240,160],true]);await settled();
    const centered=()=>page.evaluate(()=>{
      const box=document.querySelector('[data-archive-window] [aria-expanded=true]').getBoundingClientRect();
      const edge=document.querySelector('.gs-outline').getBoundingClientRect().left||innerWidth;
      return Math.abs(box.left+box.width/2-edge/2)<2;
    });
    assert(await centered());
    const shut=await page.evaluate(()=>{
      document.querySelector('.gs-outline-nav button:last-child').click();
      const durations=window.outlineTiming();
      for(const i of [1,3,2])document.querySelector(`[data-archive-window] [data-index="${i}"] a`).click();
      return durations;
    });
    assert.deepEqual(shut,open[0]);await selected(2);await settled();assert(await centered());
    await page.keyboard.press('Escape');await settled();
    await page.evaluate(()=>{
      const links=document.querySelectorAll('[data-archive-window] a');
      links[0].click();links[1].click();document.querySelector('.gs-outline .ga-primary').click();
    });await q('[data-reading-prose]').waitFor();
    await page.goBack();await q('.gs-outline').waitFor();assert.equal(await card.getAttribute('aria-expanded'),'true');
    await page.keyboard.press('Escape');
    await settled();await page.setViewportSize({width:390,height:844});
    assert.deepEqual(await burst(),open);await settled();assert(await centered());
    await page.keyboard.press('Escape');await settled();
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.deepEqual(await page.evaluate(()=>{
      const card=document.querySelector('[data-archive-window] a');card.click();
      const timing=window.outlineTiming();document.querySelector('.gs-outline-nav button:last-child').click();
      return [timing,document.querySelector('.gs-outline').hidden];
    }),[[undefined,undefined,undefined],true]);
    await page.setViewportSize({width:390,height:844});await card.click();await shot('mobile');
    assert.equal(await card.evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.setViewportSize({width:1366,height:850});await page.goto(origin+'/auth/login');
    await page.click('.gu-trigger');await page.click('[data-action=settings]');
    await button('更换背景').click();
    await q('.gu-crop input[type=file]').setInputFiles(path.resolve(__dirname,'../design/art/route-study.webp'));
    await q('.gu-crop canvas').waitFor();await q('.gu-crop input[type=range]').fill('145');
    await button('竖屏 9∶16').click();await q('.gu-crop canvas').press('ArrowRight');await shot('crop');
    await button('横屏 16∶9').click();assert.equal(await q('.gu-crop input[type=range]').inputValue(),'145');
    await button('保存背景').click();await page.waitForSelector('[data-background]:not([data-background=""])');
    const version=await q('[data-background]').getAttribute('data-background');
    assert.equal((await post({reset:true,version:''})).status(),409);
    assert.equal((await post({wide:'bad',version})).status(),400);
    await page.goto(origin+'/?photo=1');await q('[data-home-window] .ga-card').first().waitFor();
    assert(!await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('backgrounds/'))));
    await page.click('.ga-navigation [data-view=archive]');await button('时间线').click();
    await q('[data-photo]').waitFor();await shot('photo');
    assert.equal(await q('.gs-backdrop').evaluate(img=>img.naturalWidth),1600);
    await card.click();await shot('photo-detail');await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>document.querySelector('.gs-backdrop')?.naturalWidth===900);
    await card.click();await shot('portrait');
    assert(await page.evaluate(()=>{
      const r=document.querySelector('.gs-backdrop').getBoundingClientRect();
      return r.left===0&&r.top===0&&r.width===innerWidth&&r.height===innerHeight;
    }));
    await page.click('.gu-trigger');await page.click('[data-action=settings]');await button('更换背景').click();
    await button('恢复默认').click();await button('保存背景').click();await q('[data-background=""]').waitFor();
    assert.equal((await page.request.get(origin+'/account/backgrounds/'+version+'/tall.jpg')).status(),404);
    assert.deepEqual(errors,[]);console.log('Timeline, outline, direct links, crop, permissions and reset passed');
  }finally{await browser?.close();server.close();server.closeAllConnections()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
