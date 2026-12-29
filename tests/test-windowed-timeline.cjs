// The integrated timeline uses different loading rules than the standalone design study.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const site=pathToFileURL(path.resolve(__dirname,'../design/site-preview.html')).href;
const frame=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));

async function sample(browser,width,count){
  const mobile=width<500;
  const page=await browser.newPage({viewport:{width,height:844},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6000);
  const home=page.locator('[data-home-window]'),archive=page.locator('[data-archive-window]');
  async function survey(rail,total){
    await frame(page);
    const state=await rail.evaluate(async el=>{
      const list=[...el.querySelectorAll('li')];
      const pictures=[...el.querySelectorAll('img[src]')];
      await Promise.all(pictures.map(i=>i.decode()));
      const rect=el.getBoundingClientRect();
      const shown=list.filter(li=>{const r=li.getBoundingClientRect();return r.left<rect.right-1&&r.right>rect.left+1});
      return {cards:list.length,thumbs:pictures.length,width:el.scrollWidth,view:el.clientWidth,left:el.scrollLeft,
        visible:shown.map(li=>Number(li.dataset.index)),height:rect.height,
        complete:shown.every(li=>li.querySelector('img').naturalWidth>0),
        links:list.every(li=>Number(li.dataset.index)+1===Number(li.getAttribute('aria-setsize'))||li.querySelectorAll('.ga-signal').length===1),
        geometry:shown.every((li,i)=>{
          if(!i)return true;
          const a=shown[i-1],path=a.querySelector('.ga-trace').getBoundingClientRect();
          const prev=a.querySelector('img').getBoundingClientRect(),next=li.querySelector('img').getBoundingClientRect();
          return Math.abs(path.left-prev.right)<2&&Math.abs(path.right-next.left)<2&&Math.abs(next.top-prev.top)>1;
        })};
    });
    assert(state.visible.length && state.complete && state.links && state.geometry,JSON.stringify(state));
    assert(state.thumbs<=10,JSON.stringify(state));
    if(total>32)assert(state.cards<=10,JSON.stringify(state));
    else assert.equal(state.cards,total);
    return state;
  }
  try{
    await page.goto(site);
    // One deliberately rare cover family at the very end forces a cold gallery locate.
    await page.evaluate(n=>{
      const state=GrayLibrary.load(),rows=new Map();
      for(let index=0;index<n;index++){
        const id='example-'+index;
        const date=new Date(Date.UTC(2026,11,12-index)).toISOString().slice(0,10);
        const working=GrayLibrary.clean({id,date,style:index===n-1?'signal':'terrain',title:'灰域手记 '+(index+1),
          tags:['视觉设计'],category:'设计',priority:index===0?10:0,body:'## 正文\n\n文章 '+index});
        rows.set(id,{working,preview:working});
      }
      GrayLibrary.commit(state,rows,'example-0');
    },count);
    await page.reload();
    const start=await survey(home,count-1);
    assert.equal(start.visible[0],0);
    assert.equal(await home.locator('.ga-card').first().getAttribute('data-article'),'example-1');
    assert.equal(await archive.locator('li').count(),0);
    await home.scrollIntoViewIfNeeded();
    if(mobile){
      const session=await page.context().newCDPSession(page);
      const box=await home.boundingBox();
      const touch=(type,offset)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:offset?[{x:box.x+box.width*offset,y:box.y+box.height/2}]:[]});
      await touch('touchStart',.85);
      for(const x of [.7,.5,.35,.2,.1]){await touch('touchMove',x);await page.waitForTimeout(38)}
      await page.waitForTimeout(150);await touch('touchEnd');
    }else{
      await home.hover();await page.mouse.wheel(0,120);
    }
    await page.waitForFunction(()=>document.querySelector('[data-home-window]').scrollLeft>25);
    await home.evaluate(el=>el.scrollLeft=el.scrollWidth/2);
    const mid=await survey(home,count-1);
    assert.equal(mid.width,start.width);
    assert.equal(mid.height,start.height);
    const anchor=home.locator(`[data-index="${mid.visible[0]}"] a`);
    await anchor.focus();await page.keyboard.press('ArrowRight');await frame(page);
    assert.equal(await home.locator('a:focus').getAttribute('data-article'),'example-'+(mid.visible[0]+2));
    await page.keyboard.press('End');
    const last=await survey(home,count-1);
    assert(Math.abs(last.left+last.view-last.width)<2);
    assert.equal(last.visible.at(-1),count-2);
    const ruler=home.locator('..').locator('.ga-ruler');
    assert(await ruler.evaluate(el=>Math.abs(el.getBoundingClientRect().right-el.firstElementChild.getBoundingClientRect().right)<1),'thumb reaches the end even at minimum width');
    assert(await home.evaluate(el=>el.dispatchEvent(new WheelEvent('wheel',{deltaY:99,cancelable:true}))));
    await page.keyboard.press('Enter');
    await page.locator('[data-back]').click();
    assert.equal((await survey(home,count-1)).left,last.left);
    assert.equal(await home.locator('a:focus').getAttribute('data-article'),'example-'+(count-1));
    await page.keyboard.press('Home');await frame(page);
    assert.equal(await home.evaluate(el=>el.scrollLeft),0);
    await page.locator('.ga-navigation [data-view=about]').click();
    await page.locator('.gs-links [data-view=covers]').click();
    await page.locator('[data-kind=signal]').click();
    await page.locator('.ga-covers [data-route]').click();
    const tail=await survey(archive,count);
    assert.equal(tail.visible.at(-1),count-1);
    assert.equal(await archive.locator('[data-located]:focus').getAttribute('data-article'),'example-'+(count-1));
    if(count===1000){
      await page.locator('.ga-write').click();await page.locator('#back-blog').click();
      await archive.waitFor();assert.equal((await survey(archive,count)).left,tail.left);
      await page.setViewportSize({width:mobile?736:1024,height:844});
      await survey(archive,count);
      const tailLink=archive.locator('[data-index="999"] a');
      await tailLink.click();await page.locator('.gs-outline').waitFor();
      assert.equal(await tailLink.getAttribute('aria-expanded'),'true');
      await page.keyboard.press('ArrowLeft');await frame(page);
      assert.equal(await archive.locator('[aria-expanded=true]').getAttribute('data-article'),'example-998');
      await page.keyboard.press('Escape');await frame(page);
      assert.equal(await archive.locator('a:focus').getAttribute('data-article'),'example-998');
    }
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,count,homeCards:start.cards,homeThumbs:start.thumbs,midCards:mid.cards,midThumbs:mid.thumbs,archiveEnd:tail.visible.at(-1)+1}));
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{for(const width of [1440,390])for(const count of [17,100,1000])await sample(browser,width,count)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
