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
const scenario=process.argv.find(arg=>arg.startsWith('--scenario='))?.slice(11)??'combined';
assert(['combined','reading','timeline','search','idle'].includes(scenario),'Unknown --scenario');
const firstOpen=process.argv.includes('--first-open');
const cooldown=process.argv.includes('--cooldown');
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
// Measure synchronous navigation work separately from the memory loop.
// Force layout once after dispatch. Animation duration and decoding are excluded.
async function measurePanels(page,run){
  await page.evaluate(()=>document.fonts.ready);
  const rows=[];
  for(const [stage,selector,ready] of [
    ['list','.ga-navigation [data-view=archive]','.gs-months button'],
    ['timeline','[data-mode=timeline]','[data-archive-window] .ga-card'],
    ['categories','.ga-navigation [data-view=categories]','.gs-branch'],
    ['tags','.ga-navigation [data-view=tags]','[data-tag-list] a'],
    ['about','.ga-navigation [data-view=about]','[data-start-list] a'],
    ['covers','.gs-links [data-view=covers]','.gc-family'],
    ['search','[data-open-search]','[data-search-results] a'],
    ['query','.ga-search-dialog input','[data-search-results] mark']
  ]){
    await page.waitForTimeout(450);
    const syncMs=await page.evaluate(({selector,ready,stage})=>{
      const target=document.querySelector(selector);
      if(!target.getClientRects().length)throw Error('Not visible: '+selector);
      const start=performance.now();
      if(stage==='query'){
        target.value='地图';
        target.dispatchEvent(new Event('input',{bubbles:true}));
      }else target.click();
      if(!document.querySelector(ready)?.getClientRects().length)throw Error('Not ready: '+stage);
      return +(performance.now()-start).toFixed(2);
    },{selector,ready,stage});
    rows.push({run,stage,syncMs});
  }
  return rows;
}
async function profile(run){
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const page=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,reducedMotion:reduced?'reduce':'no-preference'});
    const session=await page.context().newCDPSession(page);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(6000);
    if(run===1)console.log('Edge',browser.version(),viewport,'DPR 1, reduced motion',reduced,'scenario',firstOpen?'first-open':scenario,'rounds',firstOpen?1:rounds,'cooldown',!firstOpen&&cooldown);
    await page.goto(site);
    if(firstOpen){
      const results=await measurePanels(page,run);
      assert.deepEqual(errors,[]);
      return results;
    }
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
      if(scenario==='reading'||scenario==='combined'){
        await click('.ga-primary');
        await page.locator('[data-panel=reading]').waitFor();
        if(i===1)await sample('article');
        await click('[data-back]');
      }
      if(scenario==='timeline'||scenario==='combined'){
        await click('.ga-navigation [data-view=archive]');
        await click('[data-mode=timeline]');
      }
      if(scenario==='search'||scenario==='combined'){
        await click('[data-open-search]');
        await page.locator('.ga-search-dialog input').fill('地图');
        await click('.ga-dialog-close');
      }
      if(scenario==='timeline'||scenario==='combined')await click('.ga-navigation [data-view=home]');
      if(scenario==='idle')await page.waitForTimeout(500);
      await page.locator('[data-panel=home]').waitFor();
      if([1,5,10,20,30].includes(i))await sample('return-'+i);
    }
    if(cooldown){
      await page.waitForTimeout(60000);
      await sample('idle-60s');
    }
    assert.deepEqual(errors,[]);
    return results;
  }finally{await browser.close()}
}
(async()=>{
  const runs=[];
  for(let n=1;n<=3;n++){
    runs.push(await profile(n));
    if(!firstOpen)console.log('Session',n,'working set (MiB)',runs.at(-1).map(r=>r.workingMiB).join(' / '));
  }
  console.log('Median of 3 independent sessions',firstOpen?'(synchronous time in ms)':'(MiB and counts)');
  const medians=runs[0].map(({stage,...row},index)=>{
    const result={stage};
    for(const key of Object.keys(row))if(key!=='run')result[key]=runs.map(run=>run[index][key]).sort((a,b)=>a-b)[1];
    return result;
  });
  for(const row of medians)console.log(JSON.stringify(row));
})().catch(error=>{console.error(error);process.exitCode=1});
