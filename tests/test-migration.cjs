const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {once}=require('node:events');
const {chromium}=require('playwright');
const {rehearse,review}=require('../tools/preview-migration.cjs');
const {legacyPath}=require('../theme/legacy.cjs');
const {importHexo,hash}=require('../theme/content.cjs');
const base=path.resolve(__dirname,'../.gray'),port=18813,origin='http://127.0.0.1:'+port;
async function check(){
  const hexo=require.resolve('hexo/package.json',{paths:[process.env.GRAY_HEXO||path.resolve(__dirname,'../../blog'),__dirname]});
  process.env.NODE_PATH=[path.dirname(path.dirname(hexo)),process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
  require('node:module').Module._initPaths();
  fs.mkdirSync(base,{recursive:true});
  const source=fs.mkdtempSync(path.join(base,'migration-fixture-'));
  function put(name,value){const file=path.join(source,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,value)}
  const old='/2024/05/01/迁移-笔记/',url='/posts/notes/';
  const player='<iframe src="//music.163.com/outchain/player?type=2&id=123&auto=1"></iframe>';
  const text='---\ntitle: 迁移笔记\ndate: 2024-05-01\nid: notes\n---\n## 前言\n\n'+('示例文本\n\n'.repeat(36))+
    '## 公式 $y^2$\n\n'+player+'\n\n~~~html\n'+player+'\n~~~\n\n'+('更多文本\n\n'.repeat(35));
  put('_config.yml','title: 旧站\nauthor: 旧站作者\n');
  put('source/_posts/迁移-笔记.md',text);
  put('source/_posts/private.md','---\ntitle: excluded\npassword: test-only\ndate: 2024-05-01\n---\nEXCLUDED_TEXT');
  put('source/_posts/absent.md','---\ntitle: missing\ndate: 2024-05-01\n---\nUNMATCHED_TEXT');
  put('public'+old+'index.html','<title>迁移笔记 · 旧站</title><h2 id="前言">前言</h2><h2 id="公式-2">公式</h2><script>OLD_SCRIPT</script>');
  put('public/2024/05/01/private/index.html','<title>excluded</title>');
  for(const invalid of ['/studio/','/2024/05/01/../','//example.com','/2024/05/01/name?query','/2024/05/01/a\\b'])assert(!legacyPath(invalid));
  assert.equal(legacyPath(old+'index.html'),old.slice(1));
  assert.equal(importHexo(source).posts[0].legacy,undefined);
  const dir=rehearse(source),meta=JSON.parse(fs.readFileSync(path.join(dir,'report.json'),'utf8'));
  assert.deepEqual([meta.imported,meta.excluded,meta.unmatched],[1,1,1]);
  const digest=()=>hash(fs.readFileSync(path.join(dir,'snapshot.sqlite'))),prior=digest();
  const sharp=require(require.resolve('sharp',{paths:[path.resolve(__dirname,'../server')]}));
  const album=path.join(dir,'albums');fs.mkdirSync(album);
  await sharp({create:{width:64,height:64,channels:3,background:'#4589be'}}).jpeg().toFile(path.join(album,'123.jpg'));
  const server=review(dir,port);server.listen(port,'127.0.0.1');await once(server,'listening');
  let browser;
  try{
    browser=await chromium.launch({channel:'msedge'});
    const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];
    page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
    const get=async(path,status=200)=>{const res=await page.request.get(origin+path,{maxRedirects:0});assert.equal(res.status(),status);return res.text()};
    const send=async(path,data)=>{
      const res=await page.request.post(origin+path,{headers:{Origin:origin,'X-Gray-Studio':'1'},data});
      assert.equal(res.status(),200,path+' '+(res.ok()?'':await res.text()));return res.json();
    };
    for(const path of [url,'/migration/','/catalog.js','/search.json'])assert.doesNotMatch(await get(path),/EXCLUDED_TEXT|UNMATCHED_TEXT|OLD_SCRIPT/);
    await get('/2024/05/01/private/',404);await get('/2024/05/01/absent/',404);
    for(const suffix of ['','index.html']){
      const response=await page.request.head(origin+old+suffix+'?from=test',{maxRedirects:0});
      assert.equal(response.status(),302);assert.equal(response.headers().location,url+'?from=test');
    }
    await get('/art/albums/456.jpg',404);await get('/studio/art/albums/123.jpg',404);
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:830});await page.goto(origin+'/migration/');
      assert.equal(await page.locator('.mr-review li').count(),1);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.click('.mr-actions a:last-child');await page.waitForURL('**/posts/notes/#*');
      await page.waitForFunction(()=>Math.abs(document.querySelector('[data-legacy-anchor="公式-2"]').getBoundingClientRect().top-40)<40);
      assert.equal(await page.locator('h2 .katex').count(),1);
      assert.equal(await page.locator('iframe').count(),0);
      await page.locator('.ga-track-art.ga-art-ready').waitFor();
      assert.equal(await page.locator('a[href="https://music.163.com/song?id=123"]').count(),1);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.route('**/art/albums/*.jpg',r=>r.fulfill({status:204}));
    await page.reload();
    await page.locator('.ga-track-art').evaluate(img=>img.decode().catch(()=>{}));
    assert.equal(await page.locator('.ga-art-ready').count(),0);
    assert(await page.locator('.ga-vinyl').isVisible());
    await page.unroute('**/art/albums/*.jpg');
    await send('/review/sample',{id:'1'});
    const library=JSON.parse(await get('/api/library')),data=library.items[0].working;
    assert.equal(data.id,'notes');assert(!data.legacy);assert.equal(data.body.split(player).length,3);
    assert.match(await get('/migration/'),/1 张音乐卡片/);
    // A cover uploaded immediately before an embed uses the regular media store.
    await page.setViewportSize({width:1320,height:860});
    await page.goto(origin+'/studio/?edit=notes');
    await page.waitForFunction(()=>document.querySelector('#body')?.value.includes('<iframe'));
    await page.locator('#rendered .ga-track').scrollIntoViewIfNeeded();
    await page.locator('#rendered .ga-track-art.ga-art-ready').waitFor();
    await page.locator('#body').evaluate(e=>{const i=e.value.indexOf('<iframe');e.setSelectionRange(i,i)});
    await page.locator('#upload').setInputFiles(path.resolve(__dirname,'../design/art/map.webp'));
    await page.locator('#rendered .ga-album-art img').evaluate(img=>img.decode());
    assert.match(await page.locator('#body').inputValue(),/!\[专辑封面\]\(\/media\//);
    await page.click('#save');
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('工作稿已保存'));
    await page.goto(origin+'/migration/');
    const saved=JSON.parse(await get('/api/library')).items[0];
    let version=saved.version;
    const change=(action,options={})=>send('/api/change',{action,targets:[{id:'notes',version:version++}],...options});
    await change('publish',{data:{...data,body:'## 新增\n\n'+saved.working.body}});
    assert.match(await get(url),/class="ga-album-art"/);
    await get('/art/albums/123.jpg',404);
    await get(old,302);assert.match(await get(url),/data-legacy-anchor="公式-2"/);
    await change('withdraw');await get(old,404);await get(url,404);
    await change('publish');await get(old,302);
    await change('protection',{value:'password',password:'test-only-password'});await change('publish');
    await get(old,404);assert.doesNotMatch(await get('/migration/'),/迁移笔记/);
    await change('trash');await change('purge');await change('publish',{targets:[{id:'notes',version:0}],data});
    await get(old,404);
    assert.equal(digest(),prior);assert.equal(fs.readFileSync(path.join(source,'source/_posts/迁移-笔记.md'),'utf8'),text);
    assert.deepEqual(errors,[]);
    console.log('Migration rehearsal, rollback, date URLs, Unicode anchors, protected articles and mobile layout passed');
  }finally{await browser?.close();server.close()}
}
check().catch(error=>{console.error(error);process.exitCode=1});
