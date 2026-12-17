const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {demo}=require('../tools/preview-continuity.cjs');
const origin='http://127.0.0.1:18916',post='/posts/sample-wave/';
const server=demo(18916);
async function run(){
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'}),errors=[];
    p.setDefaultTimeout(4200);
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,180))});
    const shot=async name=>{if(process.argv.includes('--screenshots'))await p.screenshot({path:`.gray/${name}.png`})};
    const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await p.goto(origin+post);await p.waitForSelector('.gc-go');await shot('resume');
    await p.locator('.gu-login').first().click();await p.locator('.gu-choices').getByText('站长',{exact:true}).click();await p.waitForSelector('.gu-trigger');
    await p.click('.gc-save');await p.reload();await p.waitForSelector('.gc-save[aria-pressed=true]');
    await p.click('.gc-go');await p.waitForFunction(()=>scrollY>450);
    await p.waitForFunction(()=>JSON.parse(sessionStorage.getItem('gray.review.reading.1'))?.['sample-wave']?.time);
    await p.goto(origin+'/#me');await p.waitForSelector('.gc-row');await shot('shelf');
    assert.match(await p.locator('.gc-row span').innerText(),/叠加两段声音/);
    await p.locator('.gc-tabs button').last().click();assert.equal(await p.locator('.gc-row').count(),2);
    await p.locator('.gc-tabs button').first().click();await p.click('.gc-row a');await p.waitForFunction(()=>scrollY>450);
    await p.goto(origin+post+'#comment-1');await p.waitForSelector('.gc-save');assert(await p.isHidden('.gc-go'));
    await p.goto(origin+'/studio/');await p.click('.gc-recovery button');await p.waitForSelector('.gc-compare');await shot('compare');
    assert.doesNotMatch(await p.locator('.gc-compare p').first().innerText(),/灯塔/);
    assert.match(await p.locator('.gc-compare p').last().innerText(),/灯塔/);
    const accept='dialog[open] .gs-submit [type=submit]';await p.click(accept);await p.waitForSelector('[name=body]');
    assert.match(await p.inputValue('[name=body]'),/灯塔/);await p.click(accept);await p.waitForSelector('.gc-recovery strong:has-text("副本已同步")');
    await p.evaluate(()=>localStorage.setItem('gray-archive.appearance','dark'));
    for(const width of [390,320]){
      await p.setViewportSize({width,height:844});await p.goto(origin+post);await p.waitForSelector('.gc-save');await fit();
      if(width===390){await p.waitForSelector('.gc-go');await shot('resume-mobile')}
      if(width===390)await p.click('.gc-reset');await p.reload();await p.waitForSelector('.gc-save');assert(await p.isHidden('.gc-go'));
      await p.goto(origin+'/#me');await p.waitForSelector('.gc-tabs');await fit();
      await p.goto(origin+'/studio/');await p.click('.gc-recovery button');await p.waitForSelector('.gc-compare');await fit();
      if(width===390)await shot('compare-mobile');
      await p.click('.gc-discard');await p.waitForSelector('h2:has-text("舍弃本机版本")');await p.click(accept);await p.waitForSelector('.gc-recovery button',{state:'detached'});
    }
    assert.deepEqual(errors,[]);console.log('Continuity preview OK');
  }finally{await browser.close()}
}
server.listen(18916,'127.0.0.1',()=>run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()));
