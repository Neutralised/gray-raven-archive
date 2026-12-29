const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),zlib=require('node:zlib');
const {once}=require('node:events');
const {createSite,siteStore}=require('../server/community-site.cjs');
const {openStore}=require('../server/store.cjs');
const {publish,preview,verify}=require('../tools/publish-static.cjs');
const {hash}=require('../theme/content.cjs');
const {chromium}=require('playwright');
const port=18816,origin='http://127.0.0.1:'+port;
const start=async server=>{server.listen(port,'127.0.0.1');await once(server,'listening')};
const stop=async server=>{if(server?.listening){server.close();await once(server,'close')}};
function get(url,encoding='identity',tag,method='GET'){
  const headers={'Accept-Encoding':encoding};if(tag)headers['If-None-Match']=tag;
  return new Promise((resolve,reject)=>{
    http.get(origin+url,{method,headers,agent:false},res=>{
      const bytes=[];res.on('data',chunk=>bytes.push(chunk));res.on('error',reject);
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(bytes)}));
    }).on('error',reject);
  });
}
async function transport(url){
  const plain=await get(url),br=await get(url,'gzip, br'),gz=await get(url,'br;q=0, gzip');
  assert.equal(plain.status,200);assert(plain.body.length>1024);
  assert.equal(br.headers.vary,'Accept-Encoding');assert.equal(br.headers['content-encoding'],'br');
  assert.equal(gz.headers['content-encoding'],'gzip');assert.deepEqual(zlib.gunzipSync(gz.body),plain.body);
  assert.deepEqual(zlib.brotliDecompressSync(br.body),plain.body);assert(br.body.length<plain.body.length);
  assert(plain.headers.etag);assert.equal(br.headers.etag,plain.headers.etag);
  const refreshed=await get(url,'br',plain.headers.etag);
  assert.equal(refreshed.status,304);assert.equal(refreshed.body.length,0);
  assert.equal((await get(url,'identity','"other"')).status,200);
  assert.equal((await get(url,'*;q=0')).status,406);
  assert.equal((await get(url,'gzip;q=0, br;q=0')).headers['content-encoding'],undefined);
  const head=await get(url,'br',null,'HEAD');assert.equal(head.body.length,0);assert.equal(+head.headers['content-length'],br.body.length);
}
// Compare the search UI on both servers using the same article and browser settings.
async function searchPreview(browser,community){
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  page.setDefaultTimeout(5500);
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>requests.push(new URL(r.url()).pathname));
  const dialog=page.locator('.ga-search-dialog.ga-sheet[open]');
  async function inspect(){
    await dialog.locator('input:focus').waitFor();
    assert.equal(await dialog.locator('.gs-panel').count(),1);
    assert.equal(await dialog.locator('.gs-plane:visible').count(),4);
    return dialog.evaluate(d=>{
      const rect=d.getBoundingClientRect(),panel=d.querySelector('.gs-panel');
      const field=d.querySelector('.ga-search-field').getBoundingClientRect();
      if(Math.abs(rect.width-document.documentElement.clientWidth)>1||Math.abs(rect.height-innerHeight)>1||
        Math.abs(field.left+field.width/2-rect.width/2)>1||panel.scrollWidth>panel.clientWidth+1)throw Error('Search layout');
      return {veil:getComputedStyle(d).backgroundImage,shadow:getComputedStyle(d.querySelector('h2')).textShadow,
        fade:getComputedStyle(d).animationDuration,delay:getComputedStyle(d.querySelector('.gs-plane.near')).animationDelay};
    });
  }
  try{
    await page.goto(origin+'/#search');
    const light=await inspect();
    assert.match(light.veil,/radial-gradient/);assert.notEqual(light.shadow,'none');assert.equal(light.fade,'0s');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    await page.setViewportSize({width:1440,height:900});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.click('[data-appearance]');await page.click('[role=menuitemradio][value=dark]');
    await page.locator('[data-open-search]').click();
    const dark=await inspect();
    assert.notEqual(dark.veil,light.veil);assert.equal(dark.fade,'0.2s');assert.equal(dark.delay,'0.33s');
    await dialog.locator('.ga-dialog-close').click();await dialog.waitFor({state:'hidden'});
    assert(await page.locator('[data-open-search]:focus').count());
    assert(!requests.includes('/search.json'));
    await page.keyboard.press('/');await dialog.locator('input').fill('公开内容');
    await dialog.locator('[data-search-results] mark').first().waitFor();
    await page.keyboard.press('Enter');await page.waitForURL(origin+'/posts/public/');
    await page.locator('[data-reading-prose] .katex').first().waitFor();
    assert.equal(requests.filter(p=>community?/^\/shared\/reader\.[a-f0-9]{24}\.css$/.test(p):p==='/shared/sheet.css').length,1);
    assert.equal(requests.some(p=>p.includes('/community/account.js')),community);
    if(!community)assert(!requests.some(p=>/^\/(account|studio|api|community)\/|\/shared\/sheet\.js/.test(p)));
    assert.deepEqual(errors,[]);
    return {light,dark};
  }finally{await page.close()}
}
async function readerCache(browser){
  const page=await browser.newPage({colorScheme:'dark'});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  try{
    await page.addInitScript(()=>{
      localStorage.setItem('gray-archive.appearance','system');
      document.addEventListener('securitypolicyviolation',()=>window.blocked=true);
    });
    // With all deferred JS held back, the palette must already be correct.
    let resume;
    const gate=new Promise(resolve=>{resume=resolve});
    const stalled=await browser.newPage({colorScheme:'dark'});
    try{
      await stalled.addInitScript(()=>localStorage.setItem('gray-archive.appearance','system'));
      await stalled.route('**/shared/reader.*.js',async route=>{await gate;await route.continue()});
      await stalled.goto(origin+'/',{waitUntil:'commit'});
      await stalled.waitForSelector('html[data-palette=dark] body',{state:'attached',timeout:4500});
    }finally{resume();await stalled.waitForLoadState();await stalled.close()}
    const measure=()=>page.evaluate(()=>performance.getEntriesByType('resource')
      .filter(r=>/\/shared\/\w+\.[a-f0-9]{24}\./.test(r.name)).map(r=>[new URL(r.name).pathname,r.transferSize]));
    await page.goto(origin+'/');
    const cold=await measure();assert.equal(cold.length,4);
    for(const [url,size] of cold){
      assert(size>0);if(!url.endsWith('.webp'))await transport(url);
      const response=await get(url);
      assert(response.headers['cache-control'].includes('immutable'));
      assert(url.includes(hash(response.body).slice(0,24)));
    }
    await page.goto(origin+'/posts/public/');
    await page.evaluate(()=>document.fonts.ready);
    const warm=await measure();assert.equal(warm.length,4);assert(warm.every(([,size])=>size===0));
    assert(await page.evaluate(()=>!window.blocked&&document.fonts.check('16px KaTeX_Main')));
    assert.deepEqual(errors,[]);
    console.log('Reader cold/warm transfer bytes',cold.reduce((sum,r)=>sum+r[1],0),0);
  }finally{await page.close()}
}
async function main(){
  const parent=path.resolve(__dirname,'../.gray');fs.mkdirSync(parent,{recursive:true});
  const folder=fs.mkdtempSync(path.join(parent,'release-test-')),filename=path.join(folder,'community.sqlite');
  let server,browser;
  try{
    const options={filename,ownerGitHub:'111',origin};
    const base={date:'2026-05-12',tags:['图形'],style:'auto',priority:0,category:'示例',visible:true,description:'测试'};
    const post={...base,id:'public',title:'静态文章',body:'## 旧标题\n\n公开内容 $x^2$\n\n'+('文章段落\n\n'.repeat(35)),legacy:{route:'2026/05/12/旧址/',anchors:{}}};
    const seed=[post,...['locked','trash','withdraw'].map(id=>({...base,id,title:'PRIVATE_'+id,body:'PRIVATE_CONTENT'}))];
    const store=openStore(siteStore({...options,seed}));
    try{
      const owner=store.member('1');
      const change=(id,action,version=1,patch={},credential)=>store.change(owner,{targets:[{id,version}],action,...patch},credential);
      change('locked','protection',1,{value:'password'},'PRIVATE_TEST');
      change('locked','publish',2);change('trash','trash');change('withdraw','withdraw');
      change('public','save',1,{data:{...post,title:'PRIVATE_DRAFT',body:'PRIVATE_NEW'}});
      change('draft','save',0,{data:{...base,id:'draft',title:'PRIVATE_UNLISTED',body:'PRIVATE_OTHER'}});
    }finally{store.close()}
    const original=hash(fs.readFileSync(filename));
    const opts={folder,log:()=>{},get:async()=>{throw Error('unexpected network')}};
    const hexo=require.resolve('hexo/package.json',{paths:[process.env.GRAY_HEXO||path.resolve(__dirname,'../../blog'),__dirname]});
    process.env.NODE_PATH=[path.dirname(path.dirname(hexo)),process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
    require('node:module').Module._initPaths();
    const source=path.join(folder,'hexo'),posts=path.join(source,'source','_posts');
    fs.mkdirSync(posts,{recursive:true});
    fs.writeFileSync(path.join(posts,'hello.md'),'---\ntitle: 新文章\nid: hello\ndate: 2025-01-01\n---\n新稿件');
    fs.writeFileSync(path.join(posts,'draft.md'),'---\ntitle: PRIVATE_DRAFT\ndraft: true\n---\nPRIVATE_NEW');
    fs.writeFileSync(path.join(posts,'locked.md'),'---\ntitle: PRIVATE_LOCKED\npassword: secret\n---\nPRIVATE_NEW');
    await assert.rejects(publish('hexo',source,opts));
    const fresh=verify(await publish('source',source,opts));
    assert.match(fresh.get('search.json').toString(),/新稿件/);
    assert.doesNotMatch(fresh.get('catalog.js').toString()+fresh.get('search.json').toString(),/PRIVATE_/);
    const old=path.join(source,'public','2025','01','01','hello');fs.mkdirSync(old,{recursive:true});
    fs.writeFileSync(path.join(old,'index.html'),'<title>新文章</title>PRIVATE_HTML');
    const migrated=verify(await publish('hexo',source,opts));
    assert.doesNotMatch(migrated.get('2025/01/01/hello/index.html').toString(),/PRIVATE_HTML/);
    const dir=await publish('site',filename,opts),files=verify(dir);
    assert.equal(hash(fs.readFileSync(filename)),original);
    assert.match(files.get('search.json').toString(),/公开内容/);
    assert.match(files.get('posts/public/index.html').toString(),/class="katex"/);
    for(const [file,bytes] of files){
      assert(!/PRIVATE_|data-accounts|data-simulated|data-mail-preview/.test(bytes.toString()),file);
      assert(!/studio|account|\.sqlite|locked|trash|withdraw|draft|\.env/.test(file),file);
    }
    server=preview(dir,port);await start(server);await transport('/');await transport('/blog/reader.js');
    for(const url of ['/manifest.json','/_headers','/studio/','/api/library','/posts/locked/','/account/session'])assert.equal((await get(url)).status,404);
    const font=[...files.keys()].find(n=>n.endsWith('.woff2'));
    const res=await get('/'+font,'br');assert.match(res.headers['cache-control'],/max-age/);assert(!res.headers['content-encoding']);
    browser=await chromium.launch({channel:'msedge'});
    const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    await page.goto(origin+'/2026/05/12/旧址/');await page.waitForURL(origin+'/posts/public/');
    await page.locator('[data-reading-prose] .katex').first().waitFor({state:'visible',timeout:8000});
    assert.equal(await page.locator('[data-account],a[href^="/studio/"]').count(),0);assert.deepEqual(errors,[]);
    await page.close();
    const staticSearch=await searchPreview(browser,false);
    await stop(server);
    const next=await publish('site',filename,opts);assert.notEqual(next,dir);
    fs.writeFileSync(path.join(next,'public','extra.txt'),'private');assert.throws(()=>verify(next),/清单外/);
    fs.appendFileSync(path.join(dir,'public','index.html'),'changed');assert.throws(()=>verify(dir),/不符/);
    server=createSite(options,{});await start(server);await transport('/blog/reader.js');
    for(const url of ['/account/community/account.js','/account/community/account.css','/shared/sheet.js']){
      await transport(url);assert.equal((await get(url)).headers['cache-control'],'public, no-cache');
    }
    await readerCache(browser);
    assert.deepEqual(await searchPreview(browser,true),staticSearch);
    await browser.close();browser=null;
    for(const route of ['/','/catalog.js','/search.json','/posts/public/','/account/session','/api/library','/api/article?id=public','/api/article-cover?id=public&v=1','/account/community/panels.html','/posts/locked/','/art/protected/locked.svg']){
      const reply=await get(route,'br','*');assert.match(reply.headers['cache-control'],/no-store/);assert(!reply.headers.etag);
      assert.notEqual(reply.status,304);if(route==='/')assert.equal(reply.headers['content-encoding'],'br');
    }
    console.log('Read-only release, private exclusions, legacy URL, browser math, manifests, Brotli, gzip, HEAD, 304 and no-store passed');
  }finally{
    await browser?.close();await stop(server);
    const target=fs.realpathSync(folder);assert.equal(path.dirname(target),fs.realpathSync(parent));
    assert(path.basename(target).startsWith('release-test-'));fs.rmSync(target,{recursive:true,maxRetries:3});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
