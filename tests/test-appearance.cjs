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
  const q=s=>page.locator(s),picker=q('[data-appearance]'),menu=q('#ga-appearance-menu');
  const option=value=>menu.locator('[value='+value+']');
  async function openMenu(){
    await picker.click();await menu.waitFor();
    assert.equal(await picker.getAttribute('aria-expanded'),'true');
    assert.equal(await menu.locator('[aria-checked=true]').count(),1);
    assert(await menu.evaluate(el=>{
      const rect=el.getBoundingClientRect(),width=document.documentElement.clientWidth;
      return rect.left>=0&&rect.right<=width+1&&rect.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1&&
        el.contains(document.elementFromPoint(rect.left+25,rect.bottom-18));
    }),'Appearance menu clipped or covered');
  }
  async function mode(value){
    await openMenu();await option(value).click();
    assert.equal(await option(value).getAttribute('aria-checked'),'true');
    assert.equal(await picker.getAttribute('aria-expanded'),'false');
    assert(await picker.evaluate(el=>el===document.activeElement));
  }
  async function shot(name){
    if(!process.argv.includes('--screenshots'))return;
    await page.mouse.move(1,1);
    await page.screenshot({path:path.resolve(__dirname,'../.gray/v14-menu-'+name+'.png'),animations:'disabled'});
  }
  const palette=(value,p=page)=>p.waitForSelector(`html[data-palette=${value}]`);
  try{
    await page.goto(origin+'/posts/sample-wave/');
    await palette('light');await contrast(q('tbody td'));
    await openMenu();await shot('light');await contrast(option('light'));
    assert.equal(await menu.evaluate(el=>el.getAnimations().length),0);
    await page.keyboard.press('End');assert(await option('system').evaluate(el=>el===document.activeElement));
    await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
    assert(await option('dark').evaluate(el=>el===document.activeElement));
    await page.keyboard.press('Escape');assert(await picker.evaluate(el=>el===document.activeElement));
    await palette('light');await page.keyboard.press('ArrowUp');await page.keyboard.press('Enter');
    await palette('dark');assert.equal(await option('system').getAttribute('aria-checked'),'true');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await openMenu();assert.equal(await menu.evaluate(el=>getComputedStyle(el).animationDuration),'0.185s');
    await page.keyboard.press('Tab');assert(!await menu.isVisible());assert(await q('[data-open-search]:focus').count());
    await mode('system');await palette('dark');
    assert.equal(await q('.ga-navigation a').first().evaluate(el=>el.getAnimations().some(a=>a.transitionProperty==='color')),false);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.emulateMedia({colorScheme:'light'});await palette('light');
    await mode('dark');await page.reload();await palette('dark');
    assert.equal(await option('dark').getAttribute('aria-checked'),'true');
    await openMenu();await contrast(option('dark'));await shot('dark');
    await page.mouse.click(3,4);assert(!await menu.isVisible());
    await contrast(q('tbody td'));await contrast(q('.katex'),'.ga-reading-surface');

    const tab=await context.newPage();await tab.goto(origin);await palette('dark',tab);
    await mode('light');await palette('light',tab);await tab.close();await mode('dark');
    await page.getByRole('button',{name:'登录',exact:true}).click();await contrast(q('dialog[open] input'));
    await q('.gu-choices').getByText('站长',{exact:true}).click();await q('.gu-trigger').waitFor();
    await q('.gu-trigger').click();await openMenu();assert(!await q('.gu-menu').isVisible());
    await q('.gu-trigger').click();assert(!await menu.isVisible());await q('.gu-trigger').click();
    await q('.gu-comments').scrollIntoViewIfNeeded();
    await contrast(q('.gu-compose textarea'));
    await page.goto(origin+'/studio/');await palette('dark');await q('#identity').waitFor();
    await mode('light');await palette('light');await mode('dark');await palette('dark');
    await contrast(q('#title'));await contrast(q('#body'));await contrast(q('#delete'));
    await q('.gu-trigger').click();await q('[data-action=manage]').click();await q('#manager:visible').waitFor();
    await contrast(q('.am-article button'),'.am-board');
    await page.setViewportSize({width:320,height:780});
    assert(await q('#manage-title').evaluate(h=>h.offsetHeight<=Math.ceil(parseFloat(getComputedStyle(h).lineHeight))&&document.documentElement.scrollWidth<=innerWidth));
    await openMenu();await shot('manage');await page.keyboard.press('Escape');
    await page.setViewportSize({width:1440,height:900});
    await page.goto(origin+'/posts/sample-maps/');await q('.ga-immerse').click();await q('[data-immersive]').waitFor();
    assert(!await q('[data-contents-toggle]').isVisible());await page.keyboard.press('Escape');
    assert(await q('.ga-masthead').isVisible());

    const measure=()=>page.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect();
      const root=rect('#gray-archive-preview'),spread=rect('.ga-spread');
      return {marginDelta:Math.abs((spread.left-root.left)-(root.right-spread.right)),
        fraction:spread.width/root.width,prose:rect('.ga-reader .ga-reading-prose').width};
    });
    for(const width of [1690,1440,940,736,390,320]){
      await page.setViewportSize({width,height:810});await page.goto(article);await mode('dark');
      await page.evaluate(()=>document.fonts.ready);
      if(width===390){await openMenu();await shot('mobile');await page.keyboard.press('Escape')}
      await contrast(q('tbody td'));await contrast(q('thead th'));
      assert.deepEqual(await page.evaluate(()=>['.ga-facet','.ga-contour'].map(s=>getComputedStyle(document.querySelector(s)).animationDuration)),['6s','7s']);
      if(width<=870){
        const tops=await page.evaluate(()=>['.ga-immerse','[data-contents-toggle]','.gs-steps'].map(s=>document.querySelector(s).getBoundingClientRect().top));
        assert(Math.max(...tops)-Math.min(...tops)<2,`sticky bar wrapped at ${width}`);
      }
      const standard=await measure();assert(standard.marginDelta<1);
      if(width===1690)assert(Math.abs(standard.fraction-.86)<.01);
      const marker=q('.ga-chapter h2').nth(2);
      await marker.evaluate(h=>scrollBy(0,h.getBoundingClientRect().top-240));
      const before=await marker.evaluate(h=>h.getBoundingClientRect().top);
      await q('.ga-immerse').click();await q('[data-immersive]').waitFor();
      assert(!await q('.ga-masthead').isVisible());
      const immersive=await measure();assert(immersive.marginDelta<1);
      if(width===1690)assert(Math.abs(immersive.fraction-.80)<.01&&immersive.prose>standard.prose);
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
