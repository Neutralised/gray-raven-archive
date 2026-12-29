const {once}=require('node:events');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');

async function run(){
  const origin='http://127.0.0.1:18974';
  const server=createSite({origin,filename:':memory:',seed,ownerGitHub:'42'},
    {authorize:s=>origin+'/auth/callback?state='+s+'&code=test',identify:async()=> '42'});
  const browser=await chromium.launch({channel:'msedge'});
  try{
    server.listen(18974,'127.0.0.1');await once(server,'listening');
    const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(6500);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/auth/login');
    let attempts=0,math=0;
    await page.route('**/author/preview.js',r=>++attempts===1?r.abort():r.continue());
    await page.route('**/vendor/katex.min.css',r=>++math===1?r.abort():r.continue());
    await page.goto(origin+'/studio/#manage');
    await page.click('[data-id=sample-wave] [data-action=open]');
    await page.waitForSelector('#body');
    assert.equal(attempts,0);
    await page.click('[data-pane-to=preview]');
    await page.getByText('预览资源未加载，编辑后重试').waitFor();
    await page.click('[data-pane-to=edit]');
    await page.fill('#body','## 重试\n\n$x^2$');
    await page.setViewportSize({width:1280,height:800});
    await page.getByText('公式资源缺失，显示原文').waitFor();
    await page.fill('#body','## 最新版\n\n$y^2$');
    await page.waitForSelector('#rendered .katex');
    assert.equal(await page.textContent('#rendered h2'),'最新版');
    assert.equal(attempts,2);assert.equal(math,2);
    await page.evaluate(()=>{
      const body=document.querySelector('#body');
      for(let i=0;i<8;i++){
        body.value='## 版本 '+i+'\n\n'+'内容'.repeat(2500);
        body.dispatchEvent(new Event('input'));
      }
    });
    await page.locator('#rendered h2').filter({hasText:'版本 7'}).waitFor();
    assert.equal(attempts,2);assert.deepEqual(errors,[]);
    console.log('Lazy mobile preview, resource retries, resizing and latest draft passed');
  }finally{await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
