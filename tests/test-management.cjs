const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const url=name=>pathToFileURL(path.resolve(__dirname,'../design/'+name+'-preview.html')).href;
const author=url('author'),site=url('site');
const capture=process.argv.includes('--screenshots');
async function test(browser,width){
  const page=await browser.newPage({viewport:{width,height:width<500?844:940},reducedMotion:'reduce',isMobile:width<500,hasTouch:width<500});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(4000);
  const q=s=>page.locator(s),click=s=>q(s).click();
  async function snap(name){
    await page.evaluate(()=>document.fonts.ready);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'overflow '+width+' '+name);
    if(capture && [390,1440].includes(width))await page.screenshot({path:path.resolve(__dirname,`../docs/screenshots/${name}-${width}.png`)});
  }
  async function batch(action,input){
    await click(`#batch-actions [data-action=${action}]`);
    if(input)await q('#value').fill(input);
    await click('#apply');await q('#operation').waitFor({state:'hidden'});
  }
  const row=id=>`.am-row[data-id="${id}"]`;
  try{
    await page.goto(author+'#manage');
    await q('#list .am-row').first().waitFor();
    assert.equal(await q('.am-row').count(),18);
    await snap('manager');
    await click(row('map')+' input');await click(row('writing')+' input');
    assert(await q('#all').evaluate(n=>n.indeterminate));
    await page.evaluate(()=>scrollTo(0,0));await snap('batch');
    await batch('tags','笔记, 读书记录, 读书记录');
    await q('#query').fill('读书记录');assert.equal(await q('.am-row').count(),2);
    await click('#all');await batch('category','读书随笔');
    await click('#all');await batch('priority','50');
    await click('#all');await batch('trash');
    assert.equal(await q('.am-row').count(),0);
    await click('[data-filter=trash]');assert.equal(await q('.am-row').count(),2);
    await click('#all');await batch('restore');
    await click('[data-filter=all]');await click(row('map')+' [data-action=edit]');
    assert.equal(await q('#category').inputValue(),'读书随笔');
    assert.equal(await q('#chips button').count(),3);
    await q('#title').fill('只存草稿');await click('#save');
    await click('#manage-toggle');await click(row('map')+' input');await batch('priority','95');
    await page.goto(site);
    assert.equal(await q('#ga-feature-title').innerText(),'从关卡地图到文章时间线');
    await click('.ga-primary');await click('[data-edit-post]');await q('#drafts option').first().waitFor({state:'attached'});
    assert.equal(await q('#title').inputValue(),'只存草稿');
    await q('#title').fill('管理测试 · 已同步');
    await q('#body').fill('## 标题一\n\n**请显示公式** $y^2$\n\n## 第二节\n\n<script>alert(1)</script>');
    await click('#publish');await click('#back-blog');
    await q('[data-reading-prose] .katex').waitFor();
    assert.equal(await q('#ga-reading-title').innerText(),'管理测试 · 已同步');
    assert.equal(await q('[data-reading-prose] script').count(),0);
    assert.equal(await q('[data-reading-prose] .ga-chapter').count(),2);
    await page.goto(author+'?edit=layers');
    const body=await q('#body').inputValue();
    assert(body.includes('把地图收起来')&&body.includes('```css')&&body.includes('$$H=')&&body.includes('| 节点 |'));
    if(width<=860)await click('[data-pane-to=preview]');
    await q('#rendered .katex-display').waitFor();
    await click('#new');await q('#title').fill('读书笔记与图形');
    await q('#category').fill('读笔');await q('#category').press('ArrowDown');await q('#category').press('Enter');
    assert.equal(await q('#category').inputValue(),'读书随笔');
    await q('#tags').fill('读记');await q('#tags').press('ArrowDown');await q('#tags').press('Enter');
    assert.match(await q('#chips').textContent(),/读书记录/);
    await q('#tags').fill('KaTeX，katex，数学');await q('#tags').press('Enter');
    assert.equal(await q('#chips button').count(),3);
    await q('#body').fill('## 怎样找到同类文章？\n\n复用标签，方便以后通过 **同一个关键词** 找回相关笔记。');
    await q('#tags').fill('笔');await snap('suggest');await q('#tags').fill('');
    await click('#export');assert.match(await q('#source').textContent(),/tags: \["读书记录","KaTeX","数学"\]/);await click('#close');
    await click('#delete');await click('#cancel');assert.equal(await q('#title').inputValue(),'读书笔记与图形');
    await click('#delete');await click('#apply');await click('[data-filter=trash]');assert.equal(await q('.am-row').count(),1);
    await click('#all');await batch('purge');await page.reload();await click('[data-filter=trash]');
    assert.equal(await q('.am-row').count(),0);
    await click('[data-filter=live]');await click('#all');await batch('withdraw');
    await page.goto(site+'?empty');await q('[data-panel=home] .am-no-posts').waitFor();
    await page.goto(author+'#manage');await click('[data-filter=draft]');await click('#all');await batch('publish');
    await page.goto(site+'?restored#tags');await click('[data-filter="读书记录"]');assert.equal(await q('[data-tag-list] a').count(),2);
    assert.deepEqual(errors,[]);console.log(width,'management, revisions, batch, recycle, suggestions, rich post and local reader passed');
  }finally{await page.close()}
}
(async()=>{const browser=await chromium.launch({channel:'msedge'});try{for(const width of [1440,390,320,736,1024])await test(browser,width)}finally{await browser.close()}})().catch(error=>{console.error(error);process.exitCode=1});
