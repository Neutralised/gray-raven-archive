const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const covers = require('../design/shared/covers.js');
const url = pathToFileURL(path.join(__dirname,'../design','cover-preview.html')).href;
const expected = ['随笔','算法','教程'];
assert.equal(fs.readFileSync(path.join(__dirname,'../design','cover-preview.html'),'utf8'),require('../tools/build-covers.cjs').build(),'rebuild with node tools/build-covers.cjs');
assert.deepEqual(covers.kinds,['terrain','signal','blueprint']);
assert.equal(covers.describe({title:'demo',categories:['数学']}).kind,'signal');
for (const [i,kind] of covers.kinds.entries()) {
  const post = {cover_id:'档案/例子',path:'first',category:expected[i]};
  assert.equal(covers.describe(post).kind,kind);
  const svg = covers.svg(post);
  assert.equal(svg,covers.svg({...post,path:'second',title:'other title',date:'2026-01-01'}));
  assert.equal(svg,covers.svg({path:'档案/例子',cover_type:kind}));
  assert.notEqual(svg,covers.svg({...post,cover_id:'another'}));
  assert.equal(covers.source({...post,cover:'custom.webp'}),'custom.webp');
  for (const compact of [false,true]) {
    const samples = Array.from({length:80},(_,n)=>({slug:`cover-example-${n}`,cover_type:kind}));
    const renders = samples.map(p=>covers.svg(p,{compact}));
    assert(renders.every(text=>!(/NaN|undefined|Infinity/.test(text))));
    assert.equal(new Set(renders).size,samples.length);
    assert.deepEqual(samples.reverse().map(p=>covers.svg(p,{compact})),renders.reverse());
  }
}
assert(!covers.svg({slug:'<script>bad()</script>'}).includes('<script>'));
assert.equal(covers.source({slug:'untitled',cover_type:'constructor'}),covers.source({slug:'untitled'}));
console.log('Stable SVGs, custom sources, reordered records and 480 generated samples passed');
async function check(browser,width) {
  const mobile=width<500;
  const p=await browser.newPage({viewport:{width,height:860},hasTouch:mobile,isMobile:mobile,reducedMotion:width===390?'reduce':'no-preference'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(4500);
  try {
    const q=selector=>p.locator(selector);
    await p.goto(url);
    await p.evaluate(()=>document.fonts.ready);
    const cards=q('.gc-family');
    assert.equal(await cards.count(),3);
    const metrics = await p.evaluate(()=>{
      const root=document.querySelector('#gray-archive-preview');
      const outside=[...document.querySelectorAll('.ga-header-inner a,.ga-header-inner button,.ga-covers button,.ga-covers a')].filter(el=>{
        const r=el.getBoundingClientRect();return r.left < -1 || r.right>root.clientWidth+1;
      });
      return [root.scrollWidth-root.clientWidth,outside.map(el=>el.outerHTML.slice(0,80))];
    });
    assert.deepEqual(metrics,[0,[]],`${width} width: ${JSON.stringify(metrics)}`);
    const data=await p.evaluate(async()=>{
      const get=s=>document.querySelector(s), records=[];
      const large=get('[data-cover-large]');
      for (const button of document.querySelectorAll('.gc-family')) {
        button.click();
        const first=large.src;
        for(let j=0;j<16;j++) {
          const id=get('[data-cover-open]').dataset.article;
          const thumb=button.querySelector('img');
          await Promise.all([large.decode(),thumb.decode()]);
          const related=[...document.querySelectorAll('.ga-card')].filter(el=>el.dataset.article===id);
          const same=related.length===2 && related.every(el=>el.querySelector('img').src===thumb.src);
          records.push({id,same,kind:button.dataset.kind,large:large.src,small:thumb.src});
          get('[data-cover-next]').click();
          if (large.src===first) break;
        }
      }
      return records;
    });
    assert.equal(new Set(data.map(d=>d.id)).size,16);
    assert.equal(data.length,16);
    assert(data.every(d=>d.same));
    for (const {id,kind,large,small} of data) {
      const model={slug:id,cover_type:kind};
      assert.equal(large,covers.source(model),`browser and Node disagree for ${id}`);
      assert.equal(small,covers.source(model,{compact:true}),`thumbnail differs for ${id}`);
    }
    const clock=q('.ga-facet').first();
    const start=await clock.evaluate(el=>el.getAnimations()[0].currentTime);
    await q('[data-kind=signal]').click();
    await q('[data-cover-next]').click();
    const id=await q('[data-cover-open]').getAttribute('data-article');
    const src=await q('[data-cover-large]').getAttribute('src');
    await q('[data-cover-open]').click();
    await q('.gc-banner').evaluate(img=>img.decode());
    assert.equal(await q('.gc-banner').getAttribute('src'),src);
    await q('[data-back]').click();
    assert.equal(await q('[data-cover-large]').getAttribute('src'),src);
    await q('.ga-covers [data-route]').click();
    const card=q('.ga-card[data-located]');
    assert.equal(await card.getAttribute('data-article'),id);
    assert(await card.evaluate(a=>{
      const r=a.getBoundingClientRect(),box=a.closest('.ga-window').getBoundingClientRect();
      return r.left>=box.left-1 && r.right<=box.right+1 && a===document.activeElement;
    }));
    if (width!==390) assert(await clock.evaluate(el=>el.getAnimations()[0].currentTime)>start);
    await card.click();
    await q('[data-back]').click();
    const custom=q('[data-archive-window] [data-article=layers] img');
    assert.equal(await custom.getAttribute('src'),'art/diagram.webp');
    await custom.evaluate(img=>{img.src='data:image/webp;base64,AA=='});
    await p.waitForFunction(()=>document.querySelector('[data-article=layers] img').src.startsWith('data:image/svg+xml'));
    await custom.evaluate(img=>img.decode());
    assert.equal(await custom.getAttribute('src'),covers.source({slug:'layers',cover_type:'blueprint'},{compact:true}));
    assert.deepEqual(errors,[]);
    console.log(`${width}px: 16 pairs, article, gallery, timeline, focus and missing cover passed`);
  } finally {await p.close()}
}
(async()=>{
  const b=await chromium.launch({channel:'msedge'});
  try {for(const w of [1440,1024,736,390,320]) await check(b,w)} finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
