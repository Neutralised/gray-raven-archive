// Exercise cold routes separately. Changing just a hash can reuse a warm document.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const site=pathToFileURL(path.resolve(__dirname,'../design/site-preview.html')).href;

async function check(browser,width){
  const mobile=width<500;
  const page=await browser.newPage({viewport:{width,height:mobile?844:860},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(5000);
  const q=selector=>page.locator(selector);
  const click=selector=>q(selector).click();
  const visit=async(hash,panel=hash)=>{
    await page.goto(site+'?cold='+encodeURIComponent(hash)+'#'+hash);
    assert.equal(await q('[data-panel]:visible').getAttribute('data-panel'),panel);
  };
  const counts=()=>page.evaluate(()=>['[data-home-window] .ga-card','[data-archive-window] .ga-card',
    '[data-archive-list] a','.gs-months button','.gs-branch','.gc-family','[data-start-list] a']
    .map(selector=>document.querySelectorAll(selector).length));
  try{
    await visit('home');
    assert.deepEqual(await counts(),[16,0,0,0,0,0,0]);
    assert(await q('[data-panel][hidden] *').count()<=300);
    assert.equal(await q('[data-panel][hidden] img[src]').count(),0);
    assert.equal(await q('[data-tag-list] a').count(),0);
    await click('.ga-navigation [data-view=archive]');
    assert.deepEqual(await counts(),[16,0,17,6,0,0,0]);
    await click('[data-mode=timeline]');
    await q('[data-archive-window]').evaluate(el=>el.scrollLeft=360);
    for(let i=0;i<3;i++){
      await click('[data-mode=list]');
      await click('[data-mode=timeline]');
      await click('.ga-navigation [data-view=home]');
      await click('.ga-navigation [data-view=archive]');
    }
    assert.equal(await q('[data-archive-window]').evaluate(el=>el.scrollLeft),360);
    assert.equal(await q('[data-archive-route] .ga-transport').count(),1);
    assert.deepEqual(await counts(),[16,17,17,6,0,0,0]);
    await visit('timeline','archive');
    assert.deepEqual(await counts(),[0,17,0,0,0,0,0]);
    await click('[data-mode=list]');
    assert.deepEqual(await counts(),[0,17,17,6,0,0,0]);
    await visit('categories');
    assert.deepEqual(await counts(),[0,0,0,0,3,0,0]);
    await click('[data-category=code]');
    await click('.ga-navigation [data-view=about]');
    assert.deepEqual(await counts(),[0,0,0,0,3,0,3]);
    await click('.ga-navigation [data-view=categories]');
    assert.equal(await q('[data-category=code]').getAttribute('aria-pressed'),'true');
    await visit('covers');
    assert.deepEqual(await counts(),[0,0,0,0,0,3,0]);
    await click('[data-kind=signal]');
    await click('[data-cover-next]');
    const selected=await q('[data-cover-open]').getAttribute('data-article');
    await click('.ga-covers [data-route]');
    assert.equal(await q('.ga-card[data-located]:focus').getAttribute('data-article'),selected);
    assert.deepEqual(await counts(),[0,17,0,0,0,3,0]);
    // Cold search must not deep-copy the reader template or index hidden math source.
    const original=await page.evaluate(()=>{
      const template=document.querySelector('#ga-entry-layers');
      const content=template.content;
      const clone=content.cloneNode;
      window.templateCopies=0;
      content.cloneNode=function(deep){if(deep)window.templateCopies++;return clone.call(this,deep)};
      return template.innerHTML;
    });
    const search=q('.ga-search-dialog input');
    const excerpts=()=>q('[data-search-results] a p').allTextContents();
    await click('[data-open-search]');
    const recent=await excerpts();
    assert.equal(recent.length,5);
    assert.equal(recent[0].length,66);
    assert.ok(recent[0].endsWith('…'));
    await click('.ga-dialog-close');
    await click('[data-open-search]');
    assert.deepEqual(await excerpts(),recent);
    await search.fill('把地图收起来');
    assert.equal(await q('[data-search-results] a').count(),1);
    assert.equal(await q('[data-search-results] p mark').textContent(),'把地图收起来');
    await search.dispatchEvent('keydown',{key:'Enter',isComposing:true});
    assert(await search.isVisible());
    await search.fill('\\bigl');
    assert(await q('.gs-empty').isVisible());
    await click('[data-reset-search]');
    assert.deepEqual(await excerpts(),recent);
    assert.equal(await page.evaluate(()=>window.templateCopies),0);
    assert.equal(await q('#ga-entry-layers').innerHTML(),original);
    await visit('search','home');
    assert.equal(await q('.ga-search-dialog.ga-sheet[open] .gs-plane').count(),4);
    assert.equal(await q('[data-search-results] a').count(),5);
    const input=q('.ga-search-dialog input');
    await input.fill('不存在的搜索词');
    await q('.gs-empty button').first().click();
    assert(await q('[data-search-results] a').count()>0);
    assert.equal(await q('[data-tag-list] a').count(),0);
    await input.fill('CSS 网格');
    await input.press('Enter');
    assert.equal(await q('#ga-reading-title').innerText(),'用 CSS 绘制细线地图');
    await visit('post/layers','reading');
    assert.deepEqual(await counts(),[0,0,0,0,0,0,0]);
    await click('[data-reading-meta]');
    assert.equal(await q('[data-filter][aria-pressed=true]').getAttribute('data-filter'),'界面设计');
    assert(await q('[data-tag-list] a').count()>0);
    await click('.ga-navigation [data-view=home]');
    assert.deepEqual(await counts(),[16,0,0,0,0,0,0]);
    assert.deepEqual(errors,[]);
    console.log(width,'cold routes, lazy panels, restored timeline, gallery focus, search and tags passed');
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{for(const width of [1440,390])await check(browser,width)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
