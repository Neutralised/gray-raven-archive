const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const {buildPublic,render}=require('../theme/render.cjs');
const prose=body=>render(body,{assets:{},root:'/'});
const song='<iframe frameborder="no" width=330 src="//music.163.com/outchain/player?type=2&amp;id=123&auto=1&height=66"></iframe>';
const prior='[在网易云音乐收听 ↗](https://music.163.com/song?id=456)';
const sample='> > **Hoeffding Inequality: **\n> >\n> > $x^2$\n\n'+
  '<details><summary>展开说明</summary>\n\n**结论：**内容 <mark>标记</mark><br><kbd>Ctrl</kbd> H<sub>2</sub>O\n\n</details>\n\n'+
  '<table><tr><th>项目</th><td colspan="2">数据</td></tr></table>\n\n'+
  '<a href="https://example.org/" target="_blank">示例</a>';
const fixture='<h2>四月 <em>试读</em></h2>\n\n'+sample+'\n\n### 曲目 - 作者\n\nAlbum: 测试专辑\n\n'+song+'\n\n## 五月\n\n'+prior;
const html=prose(fixture);
assert.match(html,/<strong>Hoeffding Inequality:<\/strong>/);
assert.match(html,/<strong>结论：<\/strong>内容/);
assert.match(html,/<details><summary>展开说明<\/summary>/);
assert.match(html,/<td colspan="2">数据/);
assert.match(html,/<a href="https:\/\/example.org\/" target="_blank" rel="noopener noreferrer">/);
assert.match(html,/class="katex"/);
assert.equal((html.match(/class="ga-track"/g)||[]).length,2);
assert.doesNotMatch(html,/<iframe|outchain|auto=1/);
assert.match(prose('**普通** 与 **组合 *斜体* 文字**'),/<strong>普通<\/strong> 与 <strong>组合 <em>斜体<\/em> 文字<\/strong>/);
assert.match(prose('`**示例: ** <b>文字</b>`'),/\*\*示例: \*\* &lt;b&gt;/);
assert.doesNotMatch(prose('\\*\\*引用: \\*\\*\n\n~~~html\n'+song+'\n~~~\n\n`'+song+'`'),/ga-track|<strong>|<iframe/);
assert.doesNotMatch(prose('<mark class="unrelated" style="color:red" data-track="123">正文</mark>'),/unrelated|color:red|data-track/);
assert.doesNotMatch(prose('<script>sample</script>\n\n</div>\n\n<img src="https://example.org/a.png">'),/<script|<\/div>|<img/);
for(const item of [song.replace('music.163.com','example.org'),song.replace('type=2','type=0'),song.replace('id=123','id=text'),
  '前文 '+song,'[普通歌曲链接](https://music.163.com/song?id=456)'])assert.doesNotMatch(prose(item),/ga-track|<iframe/);
const name='a'.repeat(64)+'.webp';
const withCover=fixture.replace(song,'![专辑封面](/media/'+name+')\n\n'+song);
const protectedHtml=render(withCover,{sealed:true,assets:{[name]:{src:'data:image/webp;base64,AA=='}}});
assert.match(protectedHtml,/<div class="ga-album-art"><img [^>]+src="data:image\/webp;base64,AA=="/);
assert.equal((protectedHtml.match(/alt="专辑封面"/g)||[]).length,1);
assert.match(protectedHtml,/<h3>曲目 - 作者<\/h3>/);
assert.doesNotMatch(prose(withCover),/class="ga-album-art"/);
assert.match(prose(withCover),/class="ga-vinyl"/);
const site=buildPublic([{id:'song',title:'合辑',body:fixture,date:'2024-05-01',tags:[],priority:0,visible:false}]);
assert.doesNotMatch(site.get('search.json'),/outchain|<iframe|<mark|<summary/);
assert.match(site.get('search.json'),/曲目 - 作者/);
const origin='https://reader.test';
async function check(){
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const page=await browser.newPage({reducedMotion:'reduce'}),errors=[],requests=[];
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(origin+'/**',r=>{
      const key=new URL(r.request().url()).pathname.slice(1).replace(/(^|\/)$/,'$1index.html');
      const body=site.get(key);
      if(body==null)return r.fulfill({status:404,body:''});
      const contentType={js:'text/javascript',css:'text/css',html:'text/html; charset=utf-8',webp:'image/webp',woff2:'font/woff2'}[key.split('.').at(-1)];
      return r.fulfill({contentType,body});
    });
    await page.route('https://music.163.com/**',r=>{
      requests.push(r.request().url());return r.fulfill({contentType:'text/html',body:'<main>Player</main>'});
    });
    const q=s=>page.locator(s);
    await page.goto(origin+'/posts/song/');
    await q('.ga-index-item').first().waitFor({state:'attached'});
    assert.equal(await q('.ga-chapter h2 em').textContent(),'试读');
    assert.equal(await q('.ga-track h3').count(),1);
    assert.equal(await q('.ga-track-info p').textContent(),'Album: 测试专辑');
    assert.equal(await q('.ga-track iframe').count(),0);assert.deepEqual(requests,[]);
    await q('details summary').click();assert(await q('details mark').isVisible());
    const buttons=q('[data-track-toggle]');
    for(const width of [1360,390,320]){
      await page.setViewportSize({width,height:800});
      for(const [i,id] of ['123','456'].entries()){
        await buttons.nth(i).press('Enter');
        await page.frameLocator('.ga-track iframe').locator('main').waitFor();
        assert.equal(requests.at(-1),'https://music.163.com/outchain/player?type=2&id='+id+'&auto=0&height=66');
        assert.equal(await q('iframe').count(),1);
        assert.equal(await buttons.nth(i).getAttribute('aria-expanded'),'true');
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await buttons.last().click();assert.equal(await q('iframe').count(),0);
    }
    await buttons.first().click();await q('[data-back]').first().click();await q('iframe').waitFor({state:'detached'});
    const before=requests.length;
    await page.goto(pathToFileURL(path.resolve(__dirname,'../design/author-preview.html')).href);
    await page.setViewportSize({width:1360,height:800});
    await q('#body').fill(sample+'\n\n');await q('#body').press('Control+End');
    await q('[data-insert=music]').click();await page.keyboard.insertText('123');
    await q('#rendered .ga-track').waitFor();await q('#rendered .katex').waitFor();
    assert.equal(await q('#rendered blockquote strong').textContent(),'Hoeffding Inequality:');
    assert.equal(await q('#rendered mark').textContent(),'标记');
    assert.equal(await q('#rendered iframe,#rendered [data-track-toggle]').count(),0);
    await q('#body').fill(fixture.replace(song,'![专辑封面](art/diagram.webp)\n\n'+song));
    await q('#rendered .ga-album-art img').evaluate(img=>img.decode());
    assert.equal(await q('#rendered .ga-vinyl').count(),1);
    assert.equal(requests.length,before);assert.deepEqual(errors,[]);
    console.log('Rich text, legacy embeds, lazy player switching, article exit, mobile and writing preview passed');
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1});
