// Run the public registration and editorial flow without writing to the tunnel database.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const {chromium}=require('playwright');
const {createSite}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');
const port=18829,origin=`http://127.0.0.1:${port}`;
const provider={authorize:state=>origin+'/auth/callback?state='+state+'&code=42',identify:async code=>code};
const submit=p=>p.locator('dialog[open] button[type=submit]').click();
async function menu(p,action){await p.click('.gu-trigger');await p.click(`[data-action=${action}]`)}
async function run(){
  const site=createSite({origin,port,ownerGitHub:'42',filename:':memory:',seed,sitePreset:'dev'},provider);
  const browser=await chromium.launch({channel:'msedge'}),errors=[];
  async function view(width){
    const p=await browser.newPage({viewport:{width,height:880},reducedMotion:'reduce'});
    p.setDefaultTimeout(6500);p.on('pageerror',e=>errors.push(e.message));return p;
  }
  try{
    site.listen(port,'127.0.0.1');await once(site,'listening');
    const owner=await view(1440),reader=await view(390),guest=await view(1024);
    await owner.goto(origin+'/auth/login');await menu(owner,'settings');
    await owner.check('.gu-settings [name=registration][value=invite]');
    await owner.check('.gu-settings [name=applications][value=true]');
    await owner.getByText('保存设置',{exact:true}).click();
    await owner.getByText('已保存，设置已生效。').waitFor();
    await owner.getByText('生成邀请码',{exact:true}).click();
    const invite=await owner.locator('.gu-code-result code').innerText();
    await reader.goto(origin);await reader.getByText('注册',{exact:true}).click();
    await reader.fill('[name=handle]','riverside');await reader.fill('[name=name]','小溪');
    await reader.fill('[name=password]',randomUUID());await reader.fill('[name=invite]',invite);
    await submit(reader);await reader.waitForSelector('[data-apply]');
    assert.equal(await reader.locator('[data-action=write]').count(),0);

    const question='两个频率靠近时，能听见什么变化？',reply='可以留意拍音的节奏。';
    async function comment(p,text){
      await p.locator('.gu-comments').scrollIntoViewIfNeeded();
      await p.fill('.gu-compose textarea',text);await p.click('.gu-compose-footer button');
      await p.locator('.gu-comment').getByText(text,{exact:true}).waitFor();
    }
    async function follow(p,text){
      await menu(p,'messages');await p.locator('.gu-inbox .gu-locate').first().click();
      await p.locator('.gu-comment[data-located]:focus').getByText(text,{exact:true}).waitFor();
      assert.equal(new URL(p.url()).pathname,`/posts/${seed[0].id}/`);
    }
    await reader.goto(`${origin}/posts/${seed[0].id}/`);await comment(reader,question);
    await follow(owner,question);await owner.locator('.gu-comment[data-located]').getByText('回复',{exact:true}).click();
    await comment(owner,reply);await follow(reader,reply);
    await menu(reader,'me');await reader.click('[data-apply]');
    await reader.fill('dialog textarea','记录声音和频谱的观察');await submit(reader);
    await reader.getByText('撤回申请',{exact:true}).waitFor();
    await menu(owner,'messages');await owner.getByText('批准',{exact:true}).click();await submit(owner);
    await owner.getByText('批准',{exact:true}).waitFor({state:'detached'});
    await reader.reload();await menu(reader,'messages');await reader.getByText(/已批准写作申请/).waitFor();
    await menu(reader,'write');await reader.click('#new');
    const title='水面上的频率';
    await reader.fill('#title',title);await reader.fill('#body','## 两个声源\n\n频率之差为 $f_2-f_1$。');
    await reader.click('#publish');await reader.locator('#status').filter({hasText:'已提交审核'}).waitFor();
    await guest.goto(origin+'/#archive');const archive=guest.locator('[data-archive-list]');
    await archive.getByText(seed[0].title,{exact:true}).waitFor();assert.equal(await archive.getByText(title).count(),0);
    await menu(owner,'manage');await owner.click('[data-filter=review]');
    await owner.locator('#list').getByText(title,{exact:true}).click();await owner.waitForSelector('#rendered .katex');
    await owner.click('#publish');await owner.locator('#status').filter({hasText:'已发布至本站'}).waitFor();
    await guest.reload();await archive.getByText(title,{exact:true}).click();await guest.waitForSelector('[data-reading-prose] .katex');
    await reader.goto(origin);await menu(reader,'logout');await reader.waitForSelector('.gu-login');
    assert.deepEqual(errors,[]);console.log('Invitation, comment and reply links, writing approval, submission, publication and sign-out passed');
  }finally{
    await browser.close();
    if(site.listening){const closed=once(site,'close');site.close();site.closeAllConnections();await closed}
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
