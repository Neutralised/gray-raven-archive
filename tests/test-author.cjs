const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const zlib = require('node:zlib');
const {chromium} = require('playwright');
const file=name=>path.join(__dirname,'../design',name);
const url=name=>pathToFileURL(file(name)).href;
const author=url('author-preview.html');
const images=process.argv.includes('--screenshots');
const html=fs.readFileSync(file('author-preview.html'),'utf8');
assert.equal(html.replaceAll('\r\n','\n'),require('../tools/build-author.cjs').build());
for (const name of ['shared/vendor/markdown-it.min.js','shared/vendor/katex.min.js','shared/vendor/katex.min.css','shared/markdown.js','author/editor.js','author/editor.css']) {
  const data=fs.readFileSync(file(name));
  console.log(name, data.length,'bytes,', zlib.gzipSync(data).length,'gzip');
}
async function check(browser,width) {
  const errors=[],requests=[];
  const page=await browser.newPage({viewport:{width,height:width>900?1000:860},reducedMotion:width===390?'reduce':'no-preference'});
  page.setDefaultTimeout(4500);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.type()==='error')console.log('console',msg.text().slice(0,220))});
  page.on('request',req=>{if(!req.url().startsWith('data:')) requests.push(req.url())});
  const q=selector=>page.locator(selector);
  const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
  const mobile=width<=860;
  async function view(pane) {if(mobile)await q(`[data-pane-to=${pane}]`).click()}
  async function capture(name) {if(images)await page.screenshot({path:file('../docs/screenshots/'+name+'.png')})}
  try {
    await page.goto(author);
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(140);
    if(width===1440 || width===390) await capture('author-'+width);
    assert.deepEqual(errors,[]);
    assert.equal(await overflow(),0);
    await view('preview');
    await q('#rendered .katex-display').waitFor();
    assert.equal(await q('#rendered .katex').count(),3);
    assert.equal(await q('#rendered table').count(),1);
    assert.equal(await overflow(),0);
    if (width===390) await capture('author-mobile-preview');
    await view('edit');
    await q('#new').click();
    await q('#title').fill('随笔 #1: "A"');
    await q('#category').fill('旅行');
    assert(await q('#preview-lead').isHidden());
    assert.match(decodeURIComponent(await q('#cover').getAttribute('src')),/地形图/);
    await q('#description').fill('照片与路线');
    const data='## 章节\n\n**测试** $x^2$ 和 `$code$`\n\n$$\n\\frac{1}{2}\n$$\n\n```js\nconst a = "$x$"\n```\n\n<img src=x onerror="alert()"> ![alt](https://example.com/a.jpg)';
    await q('#body').fill(data);
    await q('#style').selectOption('blueprint');
    const saved=await q('#cover').getAttribute('src');
    assert.match(decodeURIComponent(saved),/工程图纸/);
    await q('#title').fill('改名 #1: "B"');
    assert.equal(saved,await q('#cover').getAttribute('src'));
    await view('preview');
    await q('#rendered strong').waitFor();
    assert.equal(await q('#rendered .katex').count(),2);
    assert.equal(await q('#rendered img').count(),0);
    assert.equal(await q('#preview-title').textContent(),'改名 #1: "B"');
    assert.equal(await q('#preview-lead').textContent(),'照片与路线');
    await view('edit');
    await q('#file').setInputFiles(file('art/map-bg.webp'));
    await page.waitForFunction(()=>document.getElementById('cover').src.startsWith('data:image/webp;'));
    await q('#visible').uncheck();
    assert.equal(await q('#cover').getAttribute('hidden')!==null,true);
    await q('#save').click();
    await page.reload();
    assert.equal(await q('#body').inputValue(),data);
    assert.equal(await q('#style').inputValue(),'custom');
    assert.equal(await q('#visible').isChecked(),false);
    await q('#visible').check();
    await q('#cover').evaluate(img=>img.decode());
    await q('#visible').uncheck();
    await q('#export').click();
    const markdown=await q('#source').textContent();
    assert(markdown.endsWith(data));
    assert(markdown.includes('show_cover: false'));
    assert(markdown.includes('title: '+JSON.stringify('改名 #1: "B"')));
    const asset=await q('#image-download').getAttribute('download');
    assert(markdown.includes(`cover: "/images/articles/${asset}"`));
    if (width===1440) {
      const download=page.waitForEvent('download');
      await q('#md-download').click();
      assert.equal(fs.readFileSync(await (await download).path(),'utf8'),markdown);
    }
    await q('#close').click();
    await q('#body').fill('一篇没有公式的文章');
    await q('#save').click();
    requests.length=0;
    await page.reload();
    assert(!requests.some(r=>r.includes('katex')));
    await q('#body').fill('公式 $x$');
    await page.waitForFunction(()=>document.querySelector('#rendered .katex'));
    assert(requests.some(r=>r.endsWith('/katex.min.js')));
    await q('#body').fill('');
    await q('#body').pressSequentially('行内 $a^2+b^2=c^2$');
    await page.waitForFunction(()=>document.querySelector('#rendered .katex annotation')?.textContent==='a^2+b^2=c^2');
    await q('#body').fill('$$\\frac{a}{$$');
    await page.waitForFunction(()=>document.querySelector('#preview-state').textContent==='公式待补全');
    await q('#body').fill('用 \\(x=1\\) 表示，另有 $y=2$。\n\n\\[\n\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}\n\\]\n\n$$\\int_0^1 x^2\\,dx=\\frac{1}{3}$$\n\n行内代码 ' + String.fromCharCode(96) + '$a$' + String.fromCharCode(96)+'，价格 \\$25');
    await page.waitForFunction(()=>document.querySelectorAll('#rendered .katex-display').length===2);
    assert.equal(await q('#rendered .katex').count(),4);
    assert.equal(await q('#rendered code').textContent(),'$a$');
    assert.equal(await q('#preview-state').textContent(),'已同步');
    await view('preview');
    assert.equal(await overflow(),0);
    if (width===1440 && images) {
      await page.evaluate(()=>document.fonts.ready);
      await q('#rendered').screenshot({path:file('../docs/screenshots/author-formulas.png')});
    }
    await view('edit');
    await q('#body').fill('');
    await q('[data-insert=inline]').click();
    assert.equal(await q('#body').inputValue(),'$x^2$');
    await q('#body').fill('');
    await q('[data-insert=math]').click();
    await page.waitForFunction(()=>document.querySelector('#rendered .katex-display'));
    await q('#drafts').selectOption('sample-signal');
    assert.equal(await q('#title').inputValue(),'听见一段波形的颜色');
    assert(!requests.some(r=>/^https?:/.test(r)));
    assert.deepEqual(errors,[]);
    console.log(width,'draft, math, image, visibility, export and lazy loads passed');
  } finally {await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try {
    const page=await browser.newPage();
    const leaks=[];
    page.on('request',req=>{if(req.url().includes('/author/')) leaks.push(req.url())});
    for(const name of ['reading-preview.html','motion-preview.html','cover-preview.html#home']) {
      const [path,part]=name.split('#');
      await page.goto(url(path)+(part?'#'+part:''));
    }
    await page.locator('[data-panel=home] [data-article=layers]').first().click();
    await page.locator('.ga-reader').waitFor();
    assert.deepEqual(leaks,[]);
    console.log('Reader, motion, cover homepage and article loaded zero author assets');
    await page.close();
    for(const width of [1440,390,1024,736,320])await check(browser,width);
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
