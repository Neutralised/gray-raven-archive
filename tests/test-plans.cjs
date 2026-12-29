const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {once}=require('node:events');
const {createSite}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');
async function run(){
  const origin='http://127.0.0.1:18952';
  const image=require('../theme/content.cjs').imageData(require('node:fs').readFileSync('design/art/map.webp'));
  const posts=seed.map((p,i)=>i?p:{...p,style:'custom',image});
  const server=createSite({origin,seed:posts,ownerGitHub:'42',title:'灰羽档案',filename:':memory:'},{authorize:state=>origin+'/auth/callback?state='+state+'&code=ok',identify:async()=> '42'});
  const browser=await chromium.launch({channel:'msedge'});
  try{
    server.listen(18952,'127.0.0.1');await once(server,'listening');
    const p=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});p.setDefaultTimeout(5000);
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(origin+'/auth/login');
    const change=async(action,targets,value,status=200)=>{
      const r=await p.request.post(origin+'/api/change',{data:{targets,action,value},headers:{Origin:origin,'X-Gray-Studio':'1'}});
      assert.equal(r.status(),status);
    };
    for(const [i,hours] of [12,3,8].entries())await change('schedule',[{id:seed[i].id,version:1}],Date.now()+hours*3600000);
    await change('unschedule',[{id:seed[0].id,version:2},{id:seed[1].id,version:1}],null,409);
    const details=[];p.on('request',r=>{if(new URL(r.url()).pathname==='/api/article')details.push(r.url())});
    let covers=0;p.on('request',r=>{if(new URL(r.url()).pathname==='/api/article-cover')covers++});
    await p.goto(origin+'/studio/#manage');
    const thumb=p.locator('[data-id=sample-wave] img');
    await thumb.evaluate(img=>img.decode());
    await p.fill('#query','听见');await p.fill('#query','听见一段');await p.fill('#query','');
    await thumb.evaluate(img=>img.decode());assert.equal(covers,1);
    await p.click('[data-filter=plans]');
    const ids=()=>p.locator('#list [data-id]').evaluateAll(nodes=>nodes.map(x=>x.dataset.id));
    assert.deepEqual(await ids(),[seed[1].id,seed[2].id,seed[0].id]);
    await p.selectOption('#order','failed');assert.deepEqual(await ids(),[]);
    await p.selectOption('#order','latest');assert.equal((await ids())[0],seed[0].id);
    await p.locator('[data-action=reschedule]').first().click();await p.fill('[name=when]',new Date(Date.now()+9*3600000).toISOString().slice(0,16));await p.click('dialog[open] [type=submit]');
    await p.waitForFunction(id=>document.querySelector('#list [data-id]:last-child')?.dataset.id===id,seed[0].id);
    await p.selectOption('#order','earliest');
    for(const width of [1440,390,320]){
      await p.setViewportSize({width,height:900});await p.evaluate(()=>document.fonts.ready);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(process.argv.includes('--screenshots'))await p.screenshot({path:`.gray/plans-${width}.png`});
    }
    await p.check('#all');await p.click('#batch-actions [data-action=unschedule]');await p.click('#apply');await p.getByText('暂无发布排期。').waitFor();
    await p.click('[data-filter=all]');assert.equal((await ids()).length,seed.length);assert.deepEqual(errors,[]);
    assert.equal(details.length,0);
    const writes=[];p.on('request',r=>{if(new URL(r.url()).pathname==='/api/change')writes.push(r.url())});
    await p.keyboard.press('Control+s');
    await change('category',[{id:seed[3].id,version:1}],'新分类');
    await p.click(`[data-id=${seed[3].id}] [data-action=open]`);
    await p.getByText(/账号或文章版本已变化/).waitFor();assert.equal(details.length,1);
    await p.click(`[data-id=${seed[4].id}] [data-action=open]`);
    await p.waitForFunction(text=>document.querySelector('#body').value===text,seed[4].body);
    assert.equal(details.length,2);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
    console.log('Plan ordering, failure filter, reschedule, batch rollback, cancellation and narrow layouts passed');
  }finally{await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
