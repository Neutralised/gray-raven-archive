// Observe Chromium's compositor and main-thread Paint events. No instrumentation ships with the theme.
const {once}=require('node:events');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=pathToFileURL(path.resolve(__dirname,'../design/site-preview.html')).href+'#post/layers';
async function measure(browser,width){
  const page=await browser.newPage({viewport:{width,height:860},hasTouch:width<500,isMobile:width<500});
  try{
    const session=await page.context().newCDPSession(page);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    let layers=0,peak=0,paints=[];
    session.on('LayerTree.layerTreeDidChange',event=>{
      layers=event.layers?.length||0;peak=Math.max(peak,layers);
    });
    session.on('Tracing.dataCollected',({value})=>{
      for(const x of value)if(x.name==='Paint'&&x.ph==='X')paints.push(x.dur/1000);
    });
    await page.goto(url);
    await session.send('LayerTree.enable');
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(750);
    const distance=await page.evaluate(()=>document.scrollingElement.scrollHeight-innerHeight);
    async function phase(stage){
      peak=layers;paints=[];
      await session.send('Tracing.start',{categories:'devtools.timeline'});
      const sample=await page.evaluate(async ({stage,distance})=>{
        const root=document.querySelector('#gray-archive-preview');
        const code=root.querySelector('.ga-code');
        const times=[];
        let peakTiles=0;
        for(let i=0;i<=60;i++){
          times.push(await new Promise(requestAnimationFrame));
          if(stage==='scroll'||stage==='extended')scrollTo(0,(stage==='extended'?30000:0)+distance*i/60);
          if(stage==='fold'&&i%10===0&&i<60)code.open=!code.open;
          peakTiles=Math.max(peakTiles,root.querySelectorAll('.ga-scene:not(:empty)').length);
        }
        const frames=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
        return {slots:root.querySelectorAll('.ga-scene').length,peakTiles,p95Ms:+frames[56].toFixed(2),longFrames:frames.filter(n=>n>34).length};
      },{stage,distance});
      const done=once(session,'Tracing.tracingComplete');
      await session.send('Tracing.end');await done;
      const paintMs=+paints.reduce((a,b)=>a+b,0).toFixed(2);
      console.log(JSON.stringify({width,stage,...sample,peakLayers:peak||null,paints:paints.length,paintMs}));
      assert(peak>0,'missing compositor layer data');
      assert(sample.peakTiles<=6,'too many backdrop segments');
    }
    await phase('idle');await phase('scroll');
    await page.locator('.ga-code').first().evaluate(el=>el.scrollIntoView({block:'center'}));
    await page.waitForTimeout(400);await phase('fold');
    // Repeat the same distance in the middle of a much taller document.
    await page.evaluate(()=>{
      const extra=document.createElement('div');extra.style.height='64000px';
      document.querySelector('[data-reading-prose]').append(extra);
      scrollTo(0,30000);
    });
    await page.waitForTimeout(500);await phase('extended');
    // Headless Edge can keep both tabs visible. Capture its real hidden event
    // during navigation, then check the visible page after going back.
    await page.evaluate(()=>{
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden)sessionStorage.setItem('test-held',String(document.querySelector('#gray-archive-preview').hasAttribute('data-hold')));
      });
    });
    await page.goto(url.split('#')[0]+'?away');
    await page.goBack();
    await page.waitForFunction(()=>!document.hidden && !document.querySelector('#gray-archive-preview').hasAttribute('data-hold'),null,{timeout:3000});
    const held=await page.evaluate(()=>sessionStorage.getItem('test-held'));
    assert.equal(held,'true');
    console.log(width,'navigation hide and visible return passed');
    assert.deepEqual(errors,[]);
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{console.log('Edge',browser.version());for(const width of [1440,390])await measure(browser,width)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
