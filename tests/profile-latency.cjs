// Run separately from the suites to avoid competing with other browser processes.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {chromium}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');
const origin='http://127.0.0.1:18973';
const baseline=process.argv.includes('--baseline');
const long={...seed[1],id:'long',body:Array.from({length:160},(_,i)=>
  `## 章节 ${i}\n\n${'段落内容。'.repeat(35)}\n\n### 小节\n\n${'阅读体验。'.repeat(35)}`).join('\n\n')};

async function startup(page,path){
  const manage=path.endsWith('#manage');
  await page.goto(origin+path,{waitUntil:'commit'});
  await page.waitForFunction(manage=>manage?document.querySelector('#list [data-id]'):
    document.querySelector('#body')?.value.includes('琴弦')&&!document.querySelector('[data-author]').inert,manage);
  const ready=await page.evaluate(()=>Math.round(performance.now()));
  if(!manage)await page.waitForSelector('#rendered .katex');
  await page.waitForLoadState();
  const rendered=await page.evaluate(async()=>{await document.fonts.ready;return Math.round(performance.now())});
  const stats=await page.evaluate(()=>{
    const entries=[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
      .filter(r=>r.name.startsWith(location.origin+'/'));
    return {
      bytes:entries.reduce((n,r)=>n+r.transferSize,0),requests:entries.filter(r=>r.transferSize).length,
      library:entries.filter(r=>r.name.endsWith('/api/library')).map(r=>Math.round(r.startTime)),
      parser:entries.filter(r=>/markdown|katex\.min|author\/preview\.js/.test(r.name)).length
    };
  });
  console.log(path,{ready,rendered,...stats});
  assert.equal(stats.library.length,1);
  if(manage&&!baseline)assert.equal(stats.parser,0);
  return stats.bytes;
}
async function scrollSample(page,cdp,step){
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  const before=await metrics();
  const frame=await page.evaluate(async step=>{
    const original=Element.prototype.getBoundingClientRect,times=[],start=scrollY;
    let reads=0;
    Element.prototype.getBoundingClientRect=function(){
      if(/^H[234]$/.test(this.tagName))reads++;
      return original.call(this);
    };
    try{
      for(let i=0;i<=120;i++){
        times.push(await new Promise(requestAnimationFrame));
        if(i<120)scrollBy(0,step);
      }
    }finally{Element.prototype.getBoundingClientRect=original}
    const dt=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
    return {reads,p95:+dt[113].toFixed(1),slow:dt.filter(x=>x>25).length,distance:scrollY-start,
      headings:document.querySelectorAll('.ga-index-item a').length};
  },step);
  const after=await metrics();
  console.log(step,frame,Object.fromEntries(['ScriptDuration','LayoutDuration','RecalcStyleDuration','TaskDuration']
    .map(k=>[k,Math.round((after[k]-before[k])*1000)])));
  assert.equal(frame.distance,step*120);assert.equal(frame.headings,320);
  if(!baseline)assert(frame.reads>0&&frame.reads<=1200);
  // Compare the bisection result against a linear scan outside the timed region.
  assert(await page.evaluate(()=>{
    const headings=[...document.querySelectorAll('.ga-chapter :is(h2,h3,h4)')];
    const expected=headings.findLast(h=>h.getBoundingClientRect().top<=145)||headings[0];
    const current=document.querySelectorAll('.ga-index-item [aria-current=location]');
    return current.length===1&&current[0].getAttribute('href')==='#'+expected.id;
  }));
}
async function run(){
  const server=createSite({origin,filename:':memory:',seed:[...seed,long],ownerGitHub:'42'},
    {authorize:s=>origin+'/auth/callback?state='+s+'&code=test',identify:async()=> '42'});
  const browser=await chromium.launch({channel:'msedge'});
  try{
    server.listen(18973,'127.0.0.1');await once(server,'listening');
    const page=await browser.newPage({viewport:{width:1440,height:860}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Network.enable');await cdp.send('Performance.enable');
    await page.goto(origin+'/auth/login');await page.waitForSelector('[data-account]');
    await cdp.send('Network.clearBrowserCache');
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:90,downloadThroughput:625000,uploadThroughput:250000});
    const cold=await startup(page,'/studio/?edit=sample-wave');
    const warm=await startup(page,'/studio/?edit=sample-wave');
    if(!baseline)assert(warm<cold/2);
    await startup(page,'/studio/#manage');
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await page.goto(origin+'/posts/long/');await page.waitForSelector('.ga-index-item');await page.waitForTimeout(800);
    for(const step of [120,-120])await scrollSample(page,cdp,step);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
