// Use isolated storage for a legacy library, a real PNG, private revisions and a long mathematical draft.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const url=name=>pathToFileURL(path.resolve(__dirname,'../design/'+name+'-preview.html')).href;
const site=url('site'),author=url('author');
async function check(browser){
  const page=await browser.newPage({viewport:{width:1440,height:860},reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const session=await page.context().newCDPSession(page);
  async function heap(){
    await session.send('HeapProfiler.collectGarbage');
    return +((await session.send('Runtime.getHeapUsage')).usedSize/1048576).toFixed(2);
  }
  try{
    await page.goto(author);
    await page.evaluate(()=>{
      const post={id:'local',title:'公开标题',body:'这里是公开文章',date:'2026-12-13',category:'图形',tags:['新闻']};
      localStorage.setItem(GrayLibrary.key,JSON.stringify({revision:9,active:'local',items:[
        {working:{...post,title:'未发布版本',body:'待同步'},preview:post},
        {working:{...post,id:'gone',body:'回收站专有内容'},preview:true,deleted:true}
      ]}));
    });
    await page.goto(site);assert.equal(await page.innerText('#ga-feature-title'),'公开标题');
    await page.goto(author);assert.equal(await page.inputValue('#title'),'未发布版本');
    await page.click('#save');
    const sample=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
      const ctx=canvas.getContext('2d'),data=ctx.createImageData(canvas.width,canvas.height);
      let seed=1729;
      for(let i=0;i<data.data.length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        data.data[i]=i%4===3?255:seed>>>24;
      }
      ctx.putImageData(data,0,0);
      const state=GrayLibrary.load(),rows=state.rows;
      const image={src:canvas.toDataURL('image/png'),ext:'png'};
      const working=GrayLibrary.clean({id:'draft',title:'图文试验',body:'仅供编辑\n\n'+('$$\n'+Array.from({length:48},(_,i)=>'x_{'+i+'}').join('+')+'\n$$\n\n').repeat(12),style:'custom',image});
      rows.set('draft',{working,preview:null});
      GrayLibrary.commit(state,rows,working.id,false);
      return {coverChars:image.src.length,fullChars:state.raw.length,readingChars:state.raw.indexOf(',\n')+1,revision:state.revision};
    });
    assert(sample.coverChars>1e6&&sample.readingChars<1024&&sample.revision===9,JSON.stringify(sample));
    await page.addInitScript(()=>{
      if(!location.pathname.endsWith('site-preview.html'))return;
      const parse=JSON.parse;
      window.privateParsed=false;
      JSON.parse=function(raw,...args){
        if(typeof raw==='string'&&/仅供编辑|待同步|回收站专有内容/.test(raw))window.privateParsed=true;
        return parse.call(this,raw,...args);
      };
    });
    await page.goto(site);
    assert.equal(await page.evaluate(()=>window.privateParsed),false);
    assert.equal(await page.innerText('#ga-feature-title'),'公开标题');
    await page.click('[data-open-search]');
    for(const query of ['待同步','仅供编辑','回收站专有内容']){
      await page.fill('.ga-search-dialog input',query);
      assert.equal(await page.locator('[data-search-results] a').count(),0);
    }
    await page.goto(author);
    await page.waitForFunction(()=>document.querySelectorAll('#rendered .katex').length===12);
    assert(await page.locator('#cover').evaluate(i=>i.naturalWidth===640));
    const authorHeap=await heap();
    await page.fill('#title','图文试验新稿');
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已保存'));
    const savedHeap=await heap();
    await page.click('#export');
    assert.match(await page.textContent('#source'),/仅供编辑/);
    assert.equal(await page.locator('#image-download').getAttribute('download'),'draft.png');
    const exportedHeap=await heap();
    await page.click('#close');
    await page.waitForFunction(()=>!document.querySelector('#image-download').hasAttribute('href')&&!document.querySelector('#source').textContent);
    const closedHeap=await heap();
    await page.click('#publish');
    await page.fill('#title','再次修改，尚未展示');await page.click('#save');
    await page.reload();
    const result=await page.evaluate(()=>{
      const state=GrayLibrary.load(),row=state.rows.get('draft');
      return {working:row.working.title,preview:row.preview.title,shared:row.working.image.src===row.preview.image.src,
        copies:state.raw.split('data:image/png;base64,').length-1,trash:state.rows.get('gone').deleted};
    });
    assert.deepEqual(result,{working:'再次修改，尚未展示',preview:'图文试验新稿',shared:true,copies:1,trash:true});
    await page.goto(site+'#post/draft');
    await page.locator('.ga-reading-prose .katex').first().waitFor();
    assert.equal(await page.innerText('#ga-reading-title'),'图文试验新稿');
    assert.deepEqual(errors,[]);
    console.log('Legacy migration, isolated reader, math, PNG, autosave and export',JSON.stringify({...sample,authorHeap,savedHeap,exportedHeap,closedHeap}));
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{await check(browser)}finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
