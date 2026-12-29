const {createSite}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');
const {publicIdentity}=require('../server/public-identity.cjs');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const port=18920,origin=`http://127.0.0.1:${port}`,contact='site@example.org',icp='京ICP备2026093040号';
const police='川公网安备51060302511119号';
const server=createSite({origin,filename:':memory:',ownerGitHub:'1',title:'灰羽档案',contact,icp,police,seed},{});
async function test(){
  assert.equal(publicIdentity().footer,'');
  assert.throws(()=>publicIdentity({icp:'<script>'}));
  assert.throws(()=>publicIdentity({contact:'user@example.org"'}));
  const icon=origin+'/account/community/police.png';
  const first=await fetch(icon);assert.equal(first.headers.get('cache-control'),'public, no-cache');
  const etag=first.headers.get('etag');assert(etag);await first.arrayBuffer();
  assert.equal((await fetch(icon,{headers:{'If-None-Match':etag}})).status,304);
  assert.equal((await fetch(origin+'/shared/sheet.js',{method:'POST'})).status,405);
  const browser=await chromium.launch({channel:'msedge'});
  try{
    for(const width of [1440,390,320]){
      const p=await browser.newPage({viewport:{width,height:840},reducedMotion:'reduce'});p.setDefaultTimeout(4000);
      const errors=[];p.on('pageerror',e=>errors.push(e.message));
      await p.goto(origin);await p.waitForSelector('.gu-login');
      assert.equal(await p.title(),'灰羽档案');assert.equal(await p.locator('.ga-wordmark span').textContent(),'灰羽档案');
      await p.getByRole('button',{name:'登录',exact:true}).click();
      const github=p.getByRole('button',{name:'使用 GitHub 登录'});await github.waitFor();
      assert(await github.evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return range.getClientRects().length===1&&el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth}));
      if(process.argv.includes('--screenshots'))await github.screenshot({path:`.gray/github-${width}.png`});
      await p.keyboard.press('Escape');await p.waitForSelector('dialog[open]',{state:'hidden'});
      const link=p.getByText(icp,{exact:true});assert.equal(await link.getAttribute('href'),'https://beian.miit.gov.cn/');
      const filing=p.getByText(police,{exact:true});
      assert.equal(await filing.getAttribute('href'),'https://beian.mps.gov.cn/#/query/webSearch?code=51060302511119');
      assert.equal(await filing.getAttribute('target'),'_blank');
      assert(await filing.locator('img').evaluate(async img=>{await img.decode();return img.naturalWidth===36&&img.width===18&&img.height===20}));
      await link.scrollIntoViewIfNeeded();assert(await link.evaluate(a=>Math.abs(a.getBoundingClientRect().left+a.offsetWidth/2-a.closest('footer').getBoundingClientRect().left-a.closest('footer').offsetWidth/2)<2&&document.documentElement.scrollWidth<=innerWidth));
      assert.equal(await p.locator('.gu-filing a[href^="mailto:"]').getAttribute('href'),'mailto:'+contact);
      if(process.argv.includes('--screenshots'))await p.locator('.ga-footer').screenshot({path:`.gray/footer-${width}.png`});
      await p.click('[data-notice]');await p.waitForSelector('dialog[open] .gu-notice');await p.keyboard.press('Escape');
      await p.goto(origin+'/posts/sample-wave/');assert((await p.title()).endsWith(' · 灰羽档案'));assert.equal(await link.count(),1);assert.equal(await filing.count(),1);
      assert.deepEqual(errors,[]);await p.close();
    }
    console.log('Public identity, filing, contact and notice passed');
  }finally{await browser.close()}
}
server.listen(port,'127.0.0.1',()=>test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()));
