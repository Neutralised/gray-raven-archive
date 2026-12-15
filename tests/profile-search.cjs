// Separate browser input behavior from the site's own result rendering. Run manually.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const site=pathToFileURL(path.resolve(__dirname,'../design/site-preview.html')).href;
const control=`<button data-open-search>Open</button><dialog><input type="search" autocomplete="off"><button class="ga-dialog-close">Close</button></dialog>
<script>
  const dialog=document.querySelector('dialog');
  document.querySelector('[data-open-search]').onclick=()=>{dialog.querySelector('input').value='';dialog.showModal()};
  dialog.querySelector('button').onclick=()=>dialog.close();
</script>`;

async function sample(browser,target,method){
  const page=await browser.newPage({viewport:{width:1440,height:860}});
  try{
    const session=await page.context().newCDPSession(page);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    if(target==='blog')await page.goto(site);
    else await page.setContent(control);
    const input=page.locator('input[type=search]');
    for(let round=1;round<=30;round++){
      await page.locator('[data-open-search]').click();
      if(method==='fill')await input.fill('地图');
      if(method==='dispatch')await input.evaluate(el=>{
        el.value='地图';el.dispatchEvent(new Event('input',{bubbles:true}));
      });
      if(target==='blog'&&round===1){
        assert.equal(await page.locator('[data-search-results] a').count(),method==='empty'?5:3);
      }
      await page.locator('.ga-dialog-close').click();
      if([1,10,30].includes(round)){
        await page.waitForTimeout(500);
        await session.send('HeapProfiler.collectGarbage');
        const {nodes,jsEventListeners}=await session.send('Memory.getDOMCounters');
        console.log(JSON.stringify({target,method,round,nodes,jsEventListeners}));
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    console.log('Edge',browser.version());
    for(const target of ['control','blog'])for(const method of ['empty','fill','dispatch'])await sample(browser,target,method);
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
