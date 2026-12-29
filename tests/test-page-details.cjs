const assert=require('node:assert/strict');
const {once}=require('node:events');
const {chromium}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {buildPublic}=require('../theme/render.cjs');
const {seed}=require('../tools/preview-team.cjs');

(async()=>{
  const origin='http://127.0.0.1:18965';
  const pages=buildPublic([seed[0],{...seed[1],protected:true}],{origin,root:'/blog/'});
  assert.match(pages.get('sitemap.xml'),/\/blog\/posts\/sample-wave\//);
  assert(!pages.get('sitemap.xml').includes(seed[1].id));
  assert(!pages.get('posts/sample-maps/index.html').includes(seed[1].description));
  assert.match(pages.get('index.html'),/href="\/blog\/art\/favicon.svg"/);
  assert(!buildPublic([]).has('sitemap.xml'));
  const description='data-site data-public " <example>';
  const server=createSite({origin,filename:':memory:',seed:[{...seed[0],description}],title:'灰羽档案',ownerGitHub:'42'},
    {authorize:s=>origin+'/auth/callback?state='+s+'&code=test',identify:async()=> '42'});
  const browser=await chromium.launch({channel:'msedge'});
  try{
    server.listen(18965,'127.0.0.1');await once(server,'listening');
    const p=await browser.newPage({reducedMotion:'reduce'});
    p.setDefaultTimeout(6000);
    await p.addInitScript(()=>{navigator.clipboard.writeText=async text=>{window.copied=text}});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    const shot=async name=>{if(process.argv.includes('--screenshots'))await p.screenshot({path:'.gray/details-'+name+'.png'})};
    const icon=await p.request.get(origin+'/favicon.ico');assert.equal(icon.status(),200);assert.match(icon.headers()['content-type'],/image\/x-icon/);
    assert.equal((await p.goto(origin+'/missing/path')).status(),404);await shot('404');
    await p.evaluate(()=>localStorage.setItem('gray-archive.appearance','dark'));
    await p.setViewportSize({width:390,height:844});await p.reload();await shot('mobile');
    assert.equal(await p.locator('meta[name=theme-color]').getAttribute('content'),'#101923');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const url=origin+'/posts/sample-wave/';await p.goto(url);
    assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'),url);
    assert.equal(await p.locator('meta[name=description]').getAttribute('content'),description);
    assert.equal(await p.locator('[data-site][data-community]').count(),1);
    await p.locator('.ga-skip').focus();await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'ga-reading-title');
    const copy=p.locator('.ga-copy-section').first();await copy.click();
    assert.equal(await p.evaluate(()=>window.copied),url+'#'+await copy.evaluate(b=>b.parentElement.id));
    const shared=await p.evaluate(()=>window.copied);
    await p.goto(origin);await p.goto(shared);await copy.waitFor();
    assert.equal(await p.url(),shared);
    await p.emulateMedia({media:'print'});assert(!await copy.isVisible());
    assert(await p.locator('.ga-reading-prose').isVisible());
    await p.emulateMedia({media:'screen'});await p.setViewportSize({width:1280,height:800});
    await p.goto(origin+'/auth/login');await p.goto(origin+'/studio/?edit=sample-wave');
    await p.waitForSelector('#rendered .katex');await p.fill('#title','测试标题');
    await p.waitForFunction(()=>document.title.startsWith('● 测试标题'));
    await p.keyboard.press('Control+s');await p.waitForFunction(()=>document.title.startsWith('测试标题'));
    assert.deepEqual(errors,[]);console.log('Metadata, private exclusions, icons, 404, chapter links, print and dirty titles passed');
  }finally{await browser.close();server.close()}
})();
