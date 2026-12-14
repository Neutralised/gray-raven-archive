// Manual performance profile, separate from functional tests. Uses an empty browser profile.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {once}=require('node:events');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const site=pathToFileURL(path.resolve(__dirname,'../design/site-preview.html')).href;
const mobile=process.argv.includes('--mobile');
const reduced=process.argv.includes('--reduced');
const rounds=process.argv.includes('--long')?30:10;
const viewport=mobile?{width:390,height:844}:{width:1440,height:860};
const mib=bytes=>+(bytes/1048576).toFixed(2);

// Use a frame-specific trace marker. Edge may also have an idle spare renderer.
async function rendererId(page,session){
  if(process.platform!=='win32')return null;
  const mark='gray-archive-renderer';
  let pid;
  session.on('Tracing.dataCollected',({value})=>{
    const event=value.find(item=>item.name===mark);
    if(event)pid=event.pid;
  });
  await session.send('Tracing.start',{categories:'blink.user_timing'});
  await page.evaluate(name=>{performance.mark(name);performance.clearMarks(name)},mark);
  const done=once(session,'Tracing.tracingComplete');
  await session.send('Tracing.end');await done;
  assert(Number.isSafeInteger(pid)&&pid>0,'Cannot identify the page renderer');
  return pid;
}
function processMemory(pid){
  if(pid===null)return {};
  const raw=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    `Get-Process -Id ${pid} -ErrorAction Stop | Select-Object WorkingSet64,PrivateMemorySize64 | ConvertTo-Json -Compress`],{encoding:'utf8',windowsHide:true});
  const stats=JSON.parse(raw);
  return {workingMiB:mib(stats.WorkingSet64),privateMiB:mib(stats.PrivateMemorySize64)};
}
async function profile(run){
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const page=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,reducedMotion:reduced?'reduce':'no-preference'});
    const session=await page.context().newCDPSession(page);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(6000);
    if(run===1)console.log('Edge',browser.version(),viewport,'DPR 1, reduced motion',reduced);
    await page.goto(site);
    const pid=await rendererId(page,session);
    const results=[];
    async function sample(stage){
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(1000);
      const memory=processMemory(pid);
      const dom=await page.evaluate(()=>{
        const images=[...document.images].filter(i=>i.naturalWidth>0);
        const hidden=images.filter(i=>i.closest('[data-panel][hidden]'));
        const visibleSources=new Set(images.filter(i=>!i.closest('[data-panel][hidden]')).map(i=>i.currentSrc));
        return {elements:document.querySelectorAll('*').length,hiddenElements:document.querySelectorAll('[data-panel][hidden] *').length,
          images:images.length,hiddenImages:hidden.length,hiddenOnlyURLs:new Set(hidden.map(i=>i.currentSrc).filter(src=>!visibleSources.has(src))).size,
          cards:document.querySelectorAll('.ga-card').length,tiles:document.querySelectorAll('.ga-scene:not(:empty)').length};
      });
      // GC affects subsequent samples. The post-GC values help track retained state, not peak memory.
      await session.send('HeapProfiler.collectGarbage');
      const {usedSize}=await session.send('Runtime.getHeapUsage');
      const {nodes,jsEventListeners}=await session.send('Memory.getDOMCounters');
      results.push({run,stage,...memory,jsMiB:mib(usedSize),nodes,listeners:jsEventListeners,...dom});
    }
    await sample('home');
    const click=selector=>page.locator(selector).click();
    for(let i=1;i<=rounds;i++){
      await click('.ga-primary');
      await page.locator('[data-panel=reading]').waitFor();
      if(i===1)await sample('article');
      await click('[data-back]');
      await click('.ga-navigation [data-view=archive]');
      await click('[data-mode=timeline]');
      await click('[data-open-search]');
      await page.locator('.ga-search-dialog input').fill('地图');
      await click('.ga-dialog-close');
      await click('.ga-navigation [data-view=home]');
      await page.locator('[data-panel=home]').waitFor();
      if([1,5,10,20,30].includes(i))await sample('return-'+i);
    }
    assert.deepEqual(errors,[]);
    return results;
  }finally{await browser.close()}
}
(async()=>{
  const runs=[];
  for(let n=1;n<=3;n++){
    runs.push(await profile(n));
    console.log('Session',n,'working set (MiB)',runs.at(-1).map(r=>r.workingMiB).join(' / '));
  }
  console.log('Median of 3 independent sessions (MiB and counts)');
  const medians=runs[0].map(({stage,...row},index)=>{
    const result={stage};
    for(const key of Object.keys(row))if(key!=='run')result[key]=runs.map(run=>run[index][key]).sort((a,b)=>a-b)[1];
    return result;
  });
  for(const row of medians)console.log(JSON.stringify(row));
})().catch(error=>{console.error(error);process.exitCode=1});
