const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const file=s=>path.resolve(__dirname,'../design',s);
const site=pathToFileURL(file('site-preview.html')).href;
const snapshots=process.argv.includes('--screenshots');
assert.equal(fs.readFileSync(file('site-preview.html'),'utf8').replaceAll('\r\n','\n'),require('../tools/build-site.cjs').build());
async function check(browser,width){
  const errors=[],leaks=[];
  const mobile=width<500;
  const page=await browser.newPage({viewport:{width,height:mobile?844:860},isMobile:mobile,hasTouch:mobile,reducedMotion:width===1024?'no-preference':'reduce'});
  page.setDefaultTimeout(4300);
  const q=s=>page.locator(s);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{if ((r.url().includes('/author/')||r.url().includes('/shared/vendor/')||r.url().includes('/shared/markdown.js')) && r.frame().url().includes('site-preview'))leaks.push(r.url())});
  const snap=async name=>{if(snapshots){await page.waitForTimeout(330);await page.screenshot({path:file('../docs/screenshots/site-'+name+'.png')})}};
  const settled=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const panel=()=>q('[data-panel]:visible').getAttribute('data-panel');
  const bounds=async()=>{
    const issues=await page.evaluate(()=>{
      const inner=document.querySelector('.ga-header-inner').getBoundingClientRect();
      const tools=[...document.querySelectorAll('.ga-brand,.ga-header-inner a,.ga-tools button')];
      const faults=tools.filter(el=>{
        if(el.closest('[role=menu][hidden]'))return false;
        const r=el.getBoundingClientRect();
        return r.left<-1||r.right>inner.right+3||r.height<(el.matches('[role=menuitemradio]')?44:30);
      }).map(el=>el.className||el.value||el.textContent.trim());
      if(document.documentElement.scrollWidth>window.innerWidth)faults.push('overflow');
      return faults;
    });
    assert.deepEqual(issues,[],width+'px '+await panel()+' '+JSON.stringify(issues));
  };
  async function roundTrip(entry='.ga-write',edit=false){
    const start=await panel();
    const rail=await q('[data-archive-window]').evaluate(node=>node.scrollLeft);
    await q(entry).click();
    await q('#back-blog').waitFor();
    assert.equal(await q('#back-blog').innerText().then(t=>t.includes('返回原页')),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,'author overflow '+width);
    if(edit){
      await q('#new').click();
      await q('#title').fill('边读边写');
      await q('#body').fill('这是草稿 $x^2$');
    }
    await q('#back-blog').click();
    await q('.ga-write').waitFor();
    await settled();
    assert.equal(await panel(),start,'return '+start);
    assert.deepEqual(errors,[]);
    if(rail>0)assert(Math.abs(await q('[data-archive-window]').evaluate(node=>node.scrollLeft)-rail)<2,'restore timeline scroll');
    await bounds();
  }
  try {
    await page.goto(site);await bounds();
    await q('[data-appearance]').click();
    assert.equal(await q('#ga-appearance-menu [role=menuitemradio]:visible').count(),3);
    await bounds();
    await page.keyboard.press('Escape');assert(!await q('#ga-appearance-menu').isVisible());
    if([1440,390,320].includes(width))await snap(width);
    assert.equal(await panel(),'home');
    await roundTrip('.ga-write',true);
    await q('.ga-navigation [data-view=archive]').click();
    assert.equal(await q('.gs-months button').count(),6);
    await q('.gs-months button').last().click();
    assert(await q('.ga-period').last().evaluate(el=>document.activeElement===el));
    await q('[data-mode=timeline]').click();
    await q('[data-archive-window]').evaluate(node=>node.scrollLeft=448);
    await settled();
    await roundTrip();
    assert(await q('[data-archive-route]').isVisible());
    await q('.ga-navigation [data-view=categories]').click();
    await bounds();
    if(width===1440)await snap('categories');
    if(width===390)await snap('categories-mobile');
    let ids=[];
    for(const category of ['design','code','notes']){
      await q(`[data-category=${category}]`).click();
      ids.push(...await q('[data-category-list] a').evaluateAll(rows=>rows.map(a=>a.dataset.article)));
    }
    assert.equal(new Set(ids).size,17);assert.equal(ids.length,17);
    await roundTrip();
    assert.equal(await q('[data-category=notes]').getAttribute('aria-pressed'),'true');
    await q('[data-category-list] a').first().click();
    assert.equal(await q('[data-back]').innerText(),'返回分类');
    await q('[data-back]').click();
    await q('.ga-navigation [data-view=tags]').click();
    await q('[data-filter=开发笔记]').click();
    await roundTrip();
    assert.equal(await q('[data-filter=开发笔记]').getAttribute('aria-pressed'),'true');
    await q('.ga-navigation [data-view=about]').click();
    if(width===1440)await snap('about');
    await roundTrip();
    await q('.gs-links [data-view=covers]').click();
    await q('[data-kind=signal]').click();
    await q('[data-cover-next]').click();
    const selected=await q('[data-cover-open]').getAttribute('data-article');
    await roundTrip();
    assert.equal(await q('[data-cover-open]').getAttribute('data-article'),selected);
    await q('.ga-navigation [data-view=home]').click();
    await q('.ga-primary').click();
    const title=await q('#ga-reading-title').innerText();
    if(width===1440){
      await q('.ga-code').first().evaluate(node=>node.open=false);
      await page.evaluate(()=>scrollTo(0,1024));await settled();
      assert(await q('#ga-contents .gs-write-note').isVisible());
      await snap('reading');
      await roundTrip('#ga-contents .gs-write-note');
      assert.equal(await q('.ga-code').first().evaluate(node=>node.open),false);
      const y=await page.evaluate(()=>scrollY);
      assert(Math.abs(y-1024)<5,'article returned at '+y);
    }else await roundTrip();
    assert.equal(await q('#ga-reading-title').innerText(),title);
    await q('[data-back]').click();
    await q('[data-open-search]').click();
    const input=q('.ga-search-dialog input');
    await input.fill('不存在的关键词');
    assert(await q('.gs-empty').isVisible());
    await q('.gs-empty button').first().click();
    await input.fill('地图');
    if(width===1440)await snap('search');
    await roundTrip('.gs-search-bottom .gs-write-note');
    assert.equal(await input.inputValue(),'地图');
    await input.fill('CSS 网格');
    await input.press('ArrowDown');
    assert(await q('[data-search-results] a').first().evaluate(node=>node===document.activeElement));
    await page.keyboard.press('Enter');
    await q('.ga-search-dialog').waitFor({state:'hidden'});
    assert.equal(await q('#ga-reading-title').innerText(),'用 CSS 绘制细线地图');
    await page.goto(site+'?direct#missing');
    await q('[data-find]').waitFor();
    await bounds();await roundTrip();
    await q('[data-panel=missing] [data-view=home]').click();
    await q('.ga-write').click();
    // Deferred editor scripts populate the selection after the form is present.
    await q('#drafts option:checked').waitFor({state:'attached'});
    assert.equal(await q('#title').inputValue(),'边读边写');
    assert.equal(await q('#body').inputValue(),'这是草稿 $x^2$');
    // Standalone editor links must lead to the blog even with unrelated history.
    await page.goto(pathToFileURL(file('author-preview.html')).href);
    assert.match(await q('#back-blog').innerText(),/返回博客/);
    const original=await q('#body').inputValue();
    await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new DOMException('Storage full','QuotaExceededError')}});
    await q('#body').fill('未保存的公式 $x+y$');
    await q('#back-blog').click();
    assert.match(await q('#status').innerText(),/请先导出/);
    assert(await q('#export').evaluate(node=>node===document.activeElement));
    await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem});
    await q('#body').fill(original);
    await q('#back-blog').click();
    await q('.ga-write').waitFor();
    assert.equal(await panel(),'home');
    assert.deepEqual(errors,[]);assert.deepEqual(leaks,[]);
    console.log(width,'entry points, immediate save, history, search, category, timeline and 404 passed');
  } finally {await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try {for(const width of [1440,390,1024,736,320])await check(browser,width)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
