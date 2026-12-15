// Run against an isolated browser profile. Never touch the author's actual drafts.
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const {chromium}=require('playwright');
const author=pathToFileURL(path.resolve(__dirname,'../design/author-preview.html')).href;
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const context=await browser.newContext();
    context.setDefaultTimeout(5000);
    const a=await context.newPage(),b=await context.newPage();
    await a.goto(author);
    await a.evaluate(()=>localStorage.setItem('gray-archive.author.1',JSON.stringify({active:'post-legacy',items:[{id:'post-legacy',title:'原来写的文章',body:'草稿 $a^2$',category:'图形学',style:'auto',visible:true}]})));
    await a.goto(author+'?migrated');assert.equal(await a.inputValue('#title'),'原来写的文章');
    await a.fill('#tags','等高线与符号');await a.press('#tags','Enter');await a.click('#save');
    await a.reload();assert.equal(await a.inputValue('#body'),'草稿 $a^2$');
    await a.click('#new');await a.fill('#tags','等符');
    await a.locator('#tags-options [role=option]').first().click();
    assert.match(await a.textContent('#chips'),/等高线与符号/);
    await a.fill('#title','新文章');await a.click('#save');
    await b.goto(author);await b.fill('#title','另一标签页已保存');await b.click('#save');
    await a.fill('#title','旧标签页修改');await a.click('#save');
    assert.match(await a.textContent('#status'),/其他标签页/);
    assert.equal(await a.inputValue('#title'),'旧标签页修改');
    await b.reload();assert.equal(await b.inputValue('#title'),'另一标签页已保存');
    await b.click('#manage-toggle');await b.click('#all');
    await b.click('#batch-actions [data-action=trash]');
    await b.evaluate(()=>{window.setItem=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new DOMException('quota','QuotaExceededError')}});
    await b.click('#apply');assert.match(await b.textContent('#validation'),/空间已满/);
    await b.evaluate(()=>Storage.prototype.setItem=window.setItem);
    await b.click('#cancel');assert.equal(await b.locator('.am-row').count(),20);
    await b.click('#batch-actions [data-action=trash]');await b.click('#apply');
    await b.reload();await b.click('[data-filter=trash]');assert.equal(await b.locator('.am-row').count(),20);
    await b.click('#all');await b.click('#batch-actions [data-action=purge]');await b.click('#apply');
    await b.reload();assert.equal(await b.locator('.am-row').count(),0);
    await b.click('#create');await b.fill('#title','重新开始');await b.click('#publish');await b.click('#back-blog');
    // The initial template still contains a sample title until the deferred scripts run.
    await b.waitForLoadState('domcontentloaded');
    assert.equal(await b.textContent('#ga-feature-title'),'重新开始');
    console.log('Legacy drafts, reused terms, stale tab, quota rollback, empty library and first article passed');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
