const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const preview=name=>pathToFileURL(path.resolve(__dirname,`../design/${name}-preview.html`)).href;
const site=preview('site'),author=preview('author');
const capture=process.argv.includes('--screenshots');

async function check(browser,width,reduced){
  const mobile=width<500;
  const page=await browser.newPage({viewport:{width,height:mobile?844:860},isMobile:mobile,hasTouch:mobile,reducedMotion:reduced?'reduce':'no-preference'});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(5000);
  // Observe actual WAAPI calls, including short transitions that can finish before a slow CI screenshot.
  await page.addInitScript(()=>{
    window.transitions=[];
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(frames,options){
      const animation=animate.call(this,frames,options);
      if(Number.isFinite(animation.effect.getComputedTiming().endTime)){
        window.transitions.push({el:this,delay:options.delay,from:frames[0].transform});
      }
      return animation;
    };
  });
  const q=selector=>page.locator(selector);
  const click=selector=>q(selector).click();
  const records=selector=>page.evaluate(s=>window.transitions.filter(t=>t.el.matches(s)).map(({delay,from})=>[delay,from]),selector);
  const assertStagger=async(selector,direction)=>assert.deepEqual(await records(selector),reduced?[]:[0,42,84].map(delay=>[delay,`translateX(${direction*13}px)`]));
  const reset=()=>page.evaluate(()=>window.transitions.length=0);
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  async function peers(selector,compareInk=true){
    await page.mouse.move(0,0);
    await settle();
    await q(selector).evaluateAll(buttons=>Promise.allSettled(buttons.flatMap(button=>button.getAnimations())
      .filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).map(a=>a.finished)));
    const styles=await q(selector).evaluateAll((buttons,ink)=>buttons.map(button=>{
      const style=getComputedStyle(button);
      const {x,right,height}=button.getBoundingClientRect();
      if(x<0||right>innerWidth||height<38)throw Error('Invalid bounds: '+button.textContent+' '+JSON.stringify({x,right,height,innerWidth}));
      return [height,style.backgroundColor,style.backgroundImage,style.boxShadow,style.clipPath,
        style.fontSize,style.fontWeight,style.paddingInline,ink&&style.color];
    }),compareInk);
    assert(styles.length>1,selector);
    for(const style of styles)assert.deepEqual(style,styles[0],selector);
    return styles[0];
  }
  async function snap(name){
    if(!capture||reduced)return;
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.allSettled(document.getAnimations().filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).map(a=>a.finished));
    });
    await page.screenshot({path:path.resolve(__dirname,`../docs/screenshots/workspace-${name}-${width}.png`)});
  }
  async function enter(selector='.ga-manage'){
    assert.equal(await q(selector).getAttribute('href'),'author-preview.html#manage');
    await click(selector);
    await q('#manager').waitFor();
    assert.equal(await q('#title').isVisible(),false);
    assert.match(await q('#back-blog').innerText(),/返回原页/);
    assert.equal(new URL(page.url()).hash,'#manage');
  }
  async function back(){
    await click('#back-blog');await q('.ga-manage').waitFor();await settle();
  }
  try{
    await page.goto(site);
    const header=await peers('.ga-workspace a');
    await snap('home');
    assert.equal(await q('.ga-manage').innerText(),'文章管理');
    assert.equal(await q('.ga-write').innerText(),'写作台');
    // Give the background a distinctive phase. A fresh animation would start near zero.
    await page.evaluate(()=>document.querySelector('.ga-facet').getAnimations()[0].currentTime=3800);
    await enter();
    const groups='.am-head,.am-toolbar,.am-board';
    await assertStagger(groups,1);
    await snap('manager');
    assert(await q('.ga-facet').first().evaluate(node=>node.getAnimations()[0].currentTime>=3790),'lost background phase');
    await click('[data-filter=live]');
    assert.equal((await records('#list')).length,reduced?0:1);
    await q('#query').fill('地图');
    await click('.am-row[data-id=map] [data-action=edit]');
    await assertStagger('.aw-top,.aw-publish,.aw-columns',1);
    assert.equal(new URL(page.url()).hash,'');
    const actions=await peers('.aw-actions .aw-btn');
    if(!mobile)assert.deepEqual(header,actions);
    await peers('.aw-drafts .aw-btn',false);
    await snap('editor');
    assert.equal(await q('#title').inputValue(),'从关卡地图到文章时间线');
    if(mobile){
      await click('[data-pane-to=preview]');
      assert.equal((await records('.aw-preview')).length,reduced?0:1);
      await click('[data-pane-to=edit]');
    }
    await reset();await click('#manage-toggle');
    await assertStagger(groups,-1);
    assert.equal(await q('#query').inputValue(),'地图');
    await click('.am-row[data-id=map] [data-action=priority]');
    assert.equal((await records('#operation')).length,reduced?0:1);
    // Sample final geometry, avoiding fractional coordinates during the dialog slide.
    await q('#operation').evaluate(dialog=>Promise.all(dialog.getAnimations().map(a=>a.finished)));
    await peers('#operation .aw-downloads .aw-btn');
    await click('#cancel');await back();
    assert.equal((await records('.ga-feature')).length,reduced?0:1);
    assert(await q('.ga-manage').evaluate(node=>node===document.activeElement));
    await click('.ga-navigation [data-view=archive]');await click('[data-mode=timeline]');
    await q('[data-archive-window]').evaluate(node=>node.scrollLeft=376);await settle();
    await enter();await back();
    assert(await q('[data-archive-route]').isVisible());
    assert(Math.abs(await q('[data-archive-window]').evaluate(node=>node.scrollLeft)-376)<2);
    await click('[data-open-search]');await q('.ga-search-dialog input').fill('地图');
    await snap('search');
    await enter('.gs-search-bottom [data-write=manage]');await back();
    assert.equal(await q('.ga-search-dialog input').inputValue(),'地图');
    await page.keyboard.press('Escape');
    await page.goto(site+'?reader#post/layers');
    await q('.ga-code').first().evaluate(node=>node.open=false);
    await page.evaluate(()=>scrollTo(0,980));await settle();
    if(mobile)await click('[data-contents-toggle]');
    assert(await q('#ga-contents [data-write=manage]').evaluate(a=>a.getBoundingClientRect().bottom<=a.closest('nav').getBoundingClientRect().bottom+1));
    await snap('contents');
    await enter('#ga-contents [data-write=manage]');await back();
    assert.equal(await q('.ga-code').first().evaluate(node=>node.open),false);
    if(!mobile)assert(Math.abs(await page.evaluate(()=>scrollY)-980)<4);
    if(!reduced){
      await click('[data-motion]');await enter();
      assert.equal(await q('[data-motion]').getAttribute('aria-pressed'),'false');
      assert.deepEqual(await records(groups),[]);
      await click('#manage-toggle');assert.deepEqual(await records('.aw-columns'),[]);
      await click('[data-motion]');await back();
      assert.equal(await q('[data-motion]').getAttribute('aria-pressed'),'true');
    }
    await page.goto(author+'#manage');await q('#manager').waitFor();
    assert.match(await q('#back-blog').innerText(),/返回博客/);
    assert.deepEqual(errors,[]);
    console.log(width,reduced?'reduced':'normal','direct management, transitions, filters, background phase and return passed');
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{for(const [width,reduced] of [[1440,false],[390,false],[320,true]])await check(browser,width,reduced)}
  finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
