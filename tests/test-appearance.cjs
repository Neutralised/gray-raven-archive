const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {demo}=require('../tools/preview-community.cjs');
const port=18913, origin=`http://127.0.0.1:${port}`;
const server=demo(port);
const article=pathToFileURL(path.resolve(__dirname,'../design/site-preview.html')).href+'#post/layers';

// Check computed colours rather than asserting a particular palette.
async function contrast(locator,background=null){
  const value=await locator.first().evaluate((el,bg)=>{
    function luminance(rgb){
      const [r,g,b]=rgb.match(/[\d.]+/g).map(c=>Number(c)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
      return .2126*r+.7152*g+.0722*b;
    }
    const x=luminance(getComputedStyle(el).color);
    const y=luminance(getComputedStyle(bg?el.closest(bg):el).backgroundColor);
    return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
  },background);
  assert(value>=4.5,`${locator} contrast ${value}`);
}
async function run(){
  const browser=await chromium.launch({channel:'msedge'});
  const context=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'dark',reducedMotion:'reduce'});
  context.setDefaultTimeout(5500);
  const errors=[];
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  const page=await context.newPage();
  const q=s=>page.locator(s),mode=value=>page.selectOption('[data-appearance]',value);
  const palette=(value,p=page)=>p.waitForSelector(`html[data-palette=${value}]`);
  try{
    await page.goto(origin+'/posts/sample-wave/');
    await palette('light');await contrast(q('tbody td'));
    await page.emulateMedia({reducedMotion:'no-preference'});
    await mode('system');await palette('dark');
    assert.equal(await q('.ga-navigation a').first().evaluate(el=>el.getAnimations().some(a=>a.transitionProperty==='color')),false);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.emulateMedia({colorScheme:'light'});await palette('light');
    await mode('dark');await page.reload();await palette('dark');
    assert.equal(await q('[data-appearance]').inputValue(),'dark');
    await contrast(q('tbody td'));await contrast(q('.katex'),'.ga-reading-surface');

    const tab=await context.newPage();await tab.goto(origin);await palette('dark',tab);
    await mode('light');await palette('light',tab);await tab.close();await mode('dark');
    await page.getByRole('button',{name:'登录',exact:true}).click();await contrast(q('dialog[open] input'));
    await q('.gu-choices').getByText('站长',{exact:true}).click();await q('.gu-trigger').waitFor();
    await q('.gu-comments').scrollIntoViewIfNeeded();
    await contrast(q('.gu-compose textarea'));
    await page.goto(origin+'/studio/');await palette('dark');await q('#identity').waitFor();
    await contrast(q('#title'));await contrast(q('#body'));await contrast(q('#delete'));
    await q('.gu-trigger').click();await q('[data-action=manage]').click();await q('#manager:visible').waitFor();
    await contrast(q('.am-article button'),'.am-board');
    await page.goto(origin+'/posts/sample-maps/');await q('.ga-immerse').click();await q('[data-immersive]').waitFor();
    assert(!await q('[data-contents-toggle]').isVisible());await page.keyboard.press('Escape');
    assert(await q('.ga-masthead').isVisible());

    for(const width of [1440,940,736,390,320]){
      await page.setViewportSize({width,height:810});await page.goto(article);await mode('dark');
      await page.evaluate(()=>document.fonts.ready);
      await contrast(q('tbody td'));await contrast(q('thead th'));
      assert.deepEqual(await page.evaluate(()=>['.ga-facet','.ga-contour'].map(s=>getComputedStyle(document.querySelector(s)).animationDuration)),['6s','7s']);
      if(width<=870){
        const tops=await page.evaluate(()=>['.ga-immerse','[data-contents-toggle]','.gs-steps'].map(s=>document.querySelector(s).getBoundingClientRect().top));
        assert(Math.max(...tops)-Math.min(...tops)<2,`sticky bar wrapped at ${width}`);
      }
      const marker=q('.ga-chapter h2').nth(2);
      await marker.evaluate(h=>scrollBy(0,h.getBoundingClientRect().top-240));
      const before=await marker.evaluate(h=>h.getBoundingClientRect().top);
      await q('.ga-immerse').click();await q('[data-immersive]').waitFor();
      assert(!await q('.ga-masthead').isVisible());
      const offset=async()=>Math.abs(await marker.evaluate(h=>h.getBoundingClientRect().top)-before);
      assert(await offset()<45,`enter at ${width}, drift ${await offset()}`);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await q('[data-contents-toggle]').click();await q('#ga-contents').waitFor();
      await page.keyboard.press('Escape');assert(await q('[data-immersive]').count());
      await page.keyboard.press('Escape');assert(await q('.ga-masthead').isVisible());
      assert(await offset()<45,`exit at ${width}, drift ${await offset()}`);
    }
    await q('.ga-immerse').click();
    await page.keyboard.press('/');await q('.ga-search-dialog[open]').waitFor();
    await page.keyboard.press('Escape');await q('.ga-search-dialog[open]').waitFor({state:'hidden'});
    assert(await q('[data-immersive]').count());
    await q('.ga-immerse').click();await q('[data-back]').click();
    assert.equal(await q('[data-immersive]').count(),0);
    await page.addInitScript(()=>{Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}})});
    await page.reload();await palette('light');await mode('dark');await palette('dark');
    assert.deepEqual(errors,[]);
    console.log('Appearance, contrast, immersive positions, short articles, mobile and studio passed');
  }finally{await browser.close()}
}
server.listen(port,'127.0.0.1',()=>run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()));
