const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const url=page=>pathToFileURL(path.resolve(__dirname,`../design/${page}-preview.html`)).href;
const snapshot=process.argv.includes('--screenshots');
async function check(browser,width){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',locale:'zh-CN'});
  page.setDefaultTimeout(6000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const q=s=>page.locator(s),tap=s=>q(s).tap();
  const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  async function shot(name){
    await page.evaluate(()=>document.fonts.ready);await frames();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow '+width);
    if(snapshot&&width===390)await page.screenshot({path:path.resolve(__dirname,'../docs/screenshots/v08-'+name+'.png')});
  }
  try{
    await page.goto(url('site')+'#post/layers');
    await q('.gs-steps').waitFor();
    assert(await q('[data-chapter="-1"]').isDisabled());
    await tap('[data-size="18"]');
    const size=()=>q('[data-reading-prose]').evaluate(el=>getComputedStyle(el).fontSize);
    assert.equal(await size(),'18px');
    await shot('reading');
    await page.reload();await q('.gs-steps').waitFor();
    assert.equal(await size(),'18px');
    await tap('[data-chapter="1"]');
    await page.waitForFunction(()=>document.querySelector('[data-current-label]').textContent.includes('让底图'));
    await shot('chapter');
    assert(await q('[data-contents-toggle]').evaluate(button=>{
      const range=document.createRange();
      range.selectNodeContents([...button.childNodes].find(n=>n.nodeType===3 && n.data.includes('目录')));
      return range.getClientRects().length===1;
    }),'wrapped directory label');
    await tap('[data-chapter="-1"]');
    await page.waitForFunction(()=>document.querySelector('[data-current-label]').textContent.includes('读图'));
    await tap('[data-contents-toggle]');await shot('contents');
    await tap('#ga-contents [href="#ga-check"]');
    await page.waitForFunction(()=>document.querySelector('[data-chapter="1"]').disabled);
    assert.equal(await q('[data-contents-toggle]').getAttribute('aria-expanded'),'false');
    await page.goto(url('author'));
    const body=q('#body');
    await tap('#toggle-fields');
    assert(!await q('#article-fields').isVisible());
    await shot('writing');
    await tap('[data-pane-to=preview]');await q('#rendered .katex').first().waitFor();
    await shot('preview');
    await tap('[data-pane-to=edit]');
    const text=Array.from({length:36},(_,n)=>`## 小节 ${n}\n\n行内公式 $x_${n}$ 与一段中文。`).join('\n\n');
    await body.fill(text);await frames();
    const inside=await body.evaluate(el=>{el.setSelectionRange(105,118);el.scrollTop=230;return el.scrollTop});
    await tap('[data-pane-to=preview]');
    await page.evaluate(()=>scrollTo(0,1200));await frames();
    await tap('[data-pane-to=edit]');
    assert.deepEqual(await body.evaluate(el=>[el.selectionStart,el.selectionEnd,el.scrollTop]),[105,118,inside]);
    assert.equal(await q('#toggle-fields').getAttribute('aria-expanded'),'false');
    await tap('[data-pane-to=preview]');await frames();
    assert(Math.abs(await page.evaluate(()=>scrollY)-1200)<5,'preview position');
    await tap('[data-pane-to=edit]');
    await tap('#toggle-fields');await q('#title').fill('');await tap('#toggle-fields');
    await tap('#publish');
    assert(await q('#title').isVisible());assert(await q('#title').evaluate(n=>n===document.activeElement));
    await page.setViewportSize({width:1024,height:844});
    assert(await q('#article-fields').isVisible());assert(await q('.aw-preview').isVisible());
    assert.deepEqual(errors,[]);
    console.log(width,'mobile type, navigation, settings, text selection, pane position and validation passed');
  }finally{await page.close()}
}
async function review(browser){
  const page=await browser.newPage({viewport:{width:1360,height:930},reducedMotion:'reduce'});
  try{
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(path.resolve(__dirname,'../docs/review-v08.html')).href);
    const frame=page.frameLocator('iframe');
    await frame.locator('.gs-steps').waitFor();
    for(const [index,target,width] of [[1,'#toggle-fields',320],[2,'[data-archive-window]',736],[0,'.gs-type',390]]){
      await page.locator('.sizes button').filter({hasText:String(width)}).click();
      await page.locator('nav a').nth(index).click();
      await frame.locator(target).waitFor();
      assert.equal(await frame.locator('body').evaluate(()=>innerWidth),width);
    }
    await page.locator('.sizes button').last().click();
    await frame.locator('.ga-file').waitFor();
    await page.setViewportSize({width:390,height:844});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    console.log('Review navigation and widths passed');
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{for(const width of [390,320,736])await check(browser,width);await review(browser)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
