// Manual profile. Use the same browser, viewport and workload for both revisions.
const {chromium}=require('playwright');
const {once}=require('node:events');
const {seed}=require('../tools/preview-team.cjs');
const {createSite}=require('../server/community-site.cjs');
const port=18947,origin='http://127.0.0.1:'+port;
const small=!process.argv.includes('--windowed');
async function exercise([phase,small]){
  const rail=document.querySelector('[data-archive-window]');
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const frames=[];
  let prev,raf;
  function frame(t){
    if(prev)frames.push(t-prev);
    prev=t;raf=requestAnimationFrame(frame);
  }
  raf=requestAnimationFrame(frame);
  for(let i=0;i<12;i++){
    const direction=small&&i%2?-1:1;
    if(phase==='wheel')rail.dispatchEvent(new WheelEvent('wheel',{deltaY:direction*120,cancelable:true}));
    else if(phase==='step')document.querySelector(`[data-by="${direction}"]`).click();
    else if(i%2)document.querySelector('.gs-outline-nav button:last-child').click();
    else rail.querySelector(`[data-index="${small?0:12}"] a`).click();
    await wait(130);
  }
  await wait(350);
  for(let n=0;n<60&&rail.querySelector('ol').getAnimations().length;n++)await wait(16);
  if(rail.querySelector('ol').getAnimations().length)throw Error('outline did not settle');
  cancelAnimationFrame(raf);
  return {frames:frames.length,over25ms:frames.filter(n=>n>25).length,maxMs:Math.round(Math.max(...frames))};
}
async function run(){
  const posts=Array.from({length:small?6:60},(_,i)=>({...seed[i%6],id:'p'+i}));
  const server=createSite({origin,port,ownerGitHub:'42',filename:':memory:',seed:posts},{});
  let browser;
  try{
    server.listen(port,'127.0.0.1');await once(server,'listening');
    browser=await chromium.launch({channel:'msedge'});
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const session=await page.context().newCDPSession(page);
    await session.send('Performance.enable');
    const stats=async()=>Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
    await page.goto(origin+'/#timeline');await page.waitForTimeout(600);await page.mouse.move(580,410);
    for(const phase of ['wheel','select','select-warm','step']){
      if(phase==='step'){
        await page.evaluate(i=>document.querySelector(`[data-archive-window] [data-index="${i}"] a`).click(),small?0:12);
        await page.waitForTimeout(400);
      }
      const base=await stats();
      const frames=await page.evaluate(exercise,[phase,small]);
      const end=await stats();
      console.log({posts:posts.length,phase,...frames,layouts:end.LayoutCount-base.LayoutCount,taskMs:Math.round(1000*(end.TaskDuration-base.TaskDuration))});
    }
  }finally{await browser?.close();server.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
