const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {once}=require('node:events');
const {chromium}=require('playwright');
const {openStore}=require('../server/store.cjs');
const {createSite,siteStore}=require('../server/community-site.cjs');
const {seed}=require('../tools/preview-team.cjs');
const {imageData}=require('../theme/content.cjs');
const origin='http://127.0.0.1:18951',options={filename:':memory:',origin,seed,ownerGitHub:'42',title:'灰羽档案'};
function checks(){
  const store=openStore(siteStore(options)),owner=store.member('1');
  try{
    const data={...seed[1],id:'test-due',body:'draft'};
    const id=data.id,due=Date.now()+3600000;
    const row=()=>store.list(owner).items.find(i=>i.working.id===id);
    const change=(action,value,data,user=owner)=>store.change(user,{action,value,data,targets:[{id,version:row()?.version||0}]});
    change('save',null,data);assert.throws(()=>change('schedule',Date.now()-1));
    assert.throws(()=>change('schedule',due,null,{...owner,role:'editor'}));
    change('schedule',due);store.publishDue(due-1);assert(!row().preview);
    change('unschedule');store.publishDue(due);assert(!row().preview);
    change('schedule',due);change('save',null,{...data,body:'UniqueDraftBody4823079'});assert(!row().plan);
    assert.equal(store.history(owner,id,store.history(owner,id)[0].version).previous.body,'draft');
    change('schedule',due);store.publishDue(due+86400001);assert(row().plan.failed&&!row().preview);
    const policy=store.extension.accounts.policy;
    change('schedule',due);policy.save({...policy.current(),maintenance:true});store.publishDue(due);assert(!row().preview);
    policy.save({...policy.current(),maintenance:false});store.publishDue(due);assert(row().preview&&row().synced);assert.equal(store.detail(owner,id).working.body,'UniqueDraftBody4823079');assert(!row().plan);
    const version=row().version;store.publishDue(due+1);assert.equal(row().version,version);
    store.change(owner,{action:'protection',value:'password',targets:[{id,version}]},'test-only');
    change('schedule',due);store.publishDue(due);assert(row().liveProtected);assert(!store.site().get('posts/'+id+'/index.html').includes('UniqueDraftBody4823079'));
    change('protection','public');assert.throws(()=>change('schedule',due),e=>e.status===409);
    const name=store.upload(owner,imageData(fs.readFileSync('design/art/map.webp')));
    assert(!store.mediaList({id:'2'}).items.length);assert.throws(()=>store.removeMedia({id:'2'},name));
    assert.equal(store.removeMedia(owner,name).storage.media,0);
    console.log('Schedule, cancellation, failed/expired jobs, ownership, history and quota passed');
  }finally{store.close()}
}
async function restartCheck(){
  const parent=path.resolve('.gray');fs.mkdirSync(parent,{recursive:true});
  const dir=fs.mkdtempSync(path.join(parent,'creation-')),filename=path.join(dir,'test.sqlite');
  const config={...options,filename},store=openStore(siteStore(config));
  const owner=store.member('1'),id='scheduled-test',route='/posts/'+id+'/';
  try{
    store.change(owner,{action:'save',targets:[{id,version:0}],data:{...seed[1],id}});
    store.change(owner,{action:'schedule',targets:[{id,version:1}],value:Date.now()+1500});
  }finally{store.close()}
  const server=createSite(config,{});
  try{
    server.listen(18951,'127.0.0.1');await once(server,'listening');
    const status=async()=>{const r=await fetch(origin+route);await r.text();return r.status};
    assert.equal(await status(),404);
    await new Promise(resolve=>setTimeout(resolve,15800));assert.equal(await status(),200);
    console.log('Persisted queue published through live server timer after reopening');
  }finally{
    await new Promise(resolve=>server.close(resolve));
    assert.equal(path.dirname(fs.realpathSync(dir)),fs.realpathSync(parent));assert.match(path.basename(dir),/^creation-[A-Za-z0-9]+$/);
    fs.rmSync(dir,{recursive:true,maxRetries:3});
  }
}
async function run(){
  checks();await restartCheck();const server=createSite(options,{authorize:state=>origin+'/auth/callback?state='+state+'&code=ok',identify:async()=> '42'});
  const browser=await chromium.launch({channel:'msedge'});
  try{
    server.listen(18951,'127.0.0.1');await once(server,'listening');
    const p=await browser.newPage({viewport:{width:1366,height:860},reducedMotion:'reduce'});p.setDefaultTimeout(5500);
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    const shot=async name=>{if(process.argv.includes('--screenshots'))await p.screenshot({path:'.gray/create-'+name+'.png'})};
    const saved=()=>p.locator('#status').filter({hasText:'工作稿已保存'}).waitFor();
    await p.goto(origin+'/auth/login');await p.goto(origin+'/studio/?edit=sample-wave');await p.waitForSelector('#schedule');
    const old=await p.inputValue('#body');await p.context().setOffline(true);
    await p.fill('#body',old.replace('## 先听一段纯音','## 从纯音开始').replace('标准音 A','标准音 A4')+'\n\n同一个音高也可以有不同的音色。');
    await p.getByText(/连接中断/).waitFor();await p.context().setOffline(false);await saved();
    await p.click('#versions');await p.getByText('对比工作稿').first().click();await p.waitForSelector('.gs-diff');
    assert.match(await p.innerText('.gs-diff'),/标准音 A4/);await shot('diff');await p.click('#close-access');
    for(const f of ['map.webp','map-bg.webp']){
      await p.setInputFiles('#upload',path.resolve('design/art',f));await p.waitForFunction(n=>document.querySelector('#body').value.split('/media/').length>n,f==='map.webp'?1:2);await saved();
    }
    await p.click('#media-library');await p.waitForSelector('.gs-gallery img');await p.waitForFunction(()=>[...document.querySelectorAll('.gs-gallery img')].every(i=>i.naturalWidth));await shot('gallery');
    await p.locator('.gs-gallery').getByText('删除').first().click();await p.getByText('删除图片',{exact:true}).click();await p.locator("#access-feedback").filter({hasText:/仍在使用这张图片/}).waitFor();
    await p.locator('.gs-gallery').getByText('插入').first().click();await saved();assert.equal((await p.inputValue('#body')).split('/media/').length,4);
    await p.click('#schedule');await p.waitForSelector('[name=when]');await shot('schedule');await p.click('dialog[open] [type=submit]');await p.getByText('已设置定时发布',{exact:true}).waitFor();
    await p.reload();await p.getByText('管理排期',{exact:true}).waitFor();await p.setViewportSize({width:390,height:844});await p.click('#schedule');await p.waitForSelector('[name=remove]');await shot('mobile');
    await p.check('[name=remove]');await p.click('dialog[open] [type=submit]');await p.getByText('已取消排期',{exact:true}).waitFor();
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
    console.log('Offline recovery, version diff, image reuse, deletion guard and mobile scheduling passed');
  }finally{await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
