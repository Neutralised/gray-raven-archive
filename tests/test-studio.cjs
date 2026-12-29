const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {demo}=require('../tools/preview-team.cjs');
const path=require('node:path');
const server=demo(18793),origin='http://127.0.0.1:18793';
async function check(){
  const browser=await chromium.launch({channel:'msedge'});
  const errors=[];
  async function visit(role,width=1366){
    const p=await browser.newPage({viewport:{width,height:880},reducedMotion:'reduce'});
    p.setDefaultTimeout(4500);p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    p.on('console',msg=>{if(msg.type()==='error')console.error(msg.location().url,msg.text().slice(0,160))});
    await p.goto(origin+'/');
    assert.equal(await p.locator('[data-write]').count(),0);
    if(role){
      await p.locator('.ga-footer a[href="/studio/"]').click();
      await p.locator('a').filter({hasText:role}).click();
      await p.locator('#identity').filter({hasText:role}).waitFor();
    }
    return p;
  }
  async function shot(p,name){if(process.argv.includes('--screenshots'))await p.screenshot({path:path.resolve(__dirname,'../docs/screenshots/'+name+'.png')})}
  try{
    const g=await visit(),o=await visit('站长'),a=await visit('作者',390),e=await visit('编辑');
    await shot(g,'v09-guest');
    await g.locator('.ga-primary').click();await g.waitForSelector('[data-reading-prose] .katex');
    await g.reload();await g.waitForSelector('[data-reading-prose] .katex');
    await g.locator('[data-byline]').click();await g.waitForSelector('[data-author-posts] a');
    await g.locator('[data-open-search]').click();await g.locator('.ga-search-field input').fill('琴弦');
    await g.locator('[data-search-results] mark').first().waitFor();
    assert.equal(await g.evaluate(()=>performance.getEntriesByType('resource').some(x=>x.name.includes('studio/')||x.name.includes('markdown-it'))),false);
    await o.click('#members');await o.waitForSelector('.gs-member');await shot(o,'v09-members');await o.click('#close-access');
    await o.click('#manage-toggle');await o.click('[data-filter=review]');await o.waitForSelector('[data-id=submission]');
    await shot(o,'v09-review');
    assert.equal(await a.locator('#drafts option').count(),1);
    assert.equal(await a.locator('#members').isVisible(),false);
    assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await shot(a,'v09-author');
    assert(await a.locator('#undo-review').isVisible());
    assert(await a.locator('#publish').isHidden());
    await a.click('#new');await a.fill('#title','雨后的地图');await a.fill('#body','## 河流\n\n新的内容 $x^2$');
    await a.click('#publish');await a.locator('#status').filter({hasText:'已提交审核'}).waitFor();
    await e.reload();await e.click('#manage-toggle');await e.click('[data-filter=review]');
    await e.locator('#list').getByText('雨后的地图',{exact:true}).click();await e.waitForSelector('#rendered .katex');
    await e.click('#publish');await e.locator('#status').filter({hasText:'已发布至本站'}).waitFor();
    await g.goto(origin+'/#archive');await g.locator('[data-archive-list]').getByText('雨后的地图').click();
    await g.waitForSelector('[data-reading-prose] .katex');
    await o.goto(origin+'/');await o.click('.ga-primary');await o.click('[data-edit-post]');
    await o.waitForFunction(()=>document.querySelector('#title')?.value==='听见一段波形的颜色');
    await o.setInputFiles('#upload',path.resolve(__dirname,'../design/art/map.webp'));
    await o.waitForSelector('#rendered img[src^="/studio/media/"]',{state:'attached'});
    await o.locator('#status').filter({hasText:'工作稿已保存'}).waitFor();
    await o.fill('#body','未公开的第二稿');await o.locator('#status').filter({hasText:'工作稿已保存'}).waitFor();
    await o.click('#versions');await o.locator('#access-list button').first().click();await o.waitForSelector('.gs-diff');await o.getByText('恢复到工作稿',{exact:true}).click();await o.waitForFunction(()=>document.querySelector('#body').value.includes('琴弦'));
    await o.click('#logout');await o.waitForURL(origin+'/');assert.equal(await o.locator('[data-write]').count(),0);
    assert.deepEqual(errors,[]);console.log('Guest, owner, author and editor browser flows passed');
  }finally{await browser.close()}
}
server.listen(18793,'127.0.0.1',()=>check().finally(()=>server.close()));
