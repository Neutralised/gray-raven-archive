const assert=require('node:assert/strict');
const fs=require('node:fs');
const {once}=require('node:events');
const {chromium}=require('playwright');
const {openStore}=require('../server/store.cjs');
const {createSite}=require('../server/community-site.cjs');
const {imageData}=require('../theme/content.cjs');
const {seed}=require('../tools/preview-team.cjs');

function checkpoints(){
  const store=openStore({owner:'1',filename:':memory:',seed});
  const owner=store.member('1'),id=seed[0].id,now=Date.now;
  let clock=now();Date.now=()=>clock;
  try{
    const blank={...seed[1],id:'empty',style:'auto',body:'',description:'',title:'',category:'',tags:[]};
    for(const [version,body] of ['', 'first', 'second'].entries()){
      store.change(owner,{action:'save',saveMode:'auto',data:{...blank,body},targets:[{id:blank.id,version}]});
    }
    assert.equal(store.history(owner,blank.id).length,1);
    assert.equal(store.history(owner,blank.id,2).previous.body,'first');
    const current=()=>store.detail(owner,id);
    const change=(action,options={})=>store.change(owner,{action,targets:[{id,version:current().version}],...options});
    const write=(body,saveMode='auto')=>change('save',{data:{...current().working,body},saveMode}).items[0];
    const history=()=>store.history(owner,id).map(({version})=>store.history(owner,id,version).previous.body);
    for(let i=0;i<25;i++){
      const row=write('v'+i);assert.equal(row.version,i+2);assert(!('body' in row.working));
    }
    assert.deepEqual(history(),[seed[0].body]);
    assert.throws(()=>change('save',{targets:[{id,version:1}],data:current().working,saveMode:'auto'}),e=>e.status===409);
    clock+=300000;write('new');assert.equal(history()[0],'v24');
    write('pinned','manual');write('pinned','manual');write('after');write('again');
    assert.deepEqual(history(),['pinned','v24',seed[0].body]);
    change('publish');write('later');write('latest');assert.equal(history()[0],'again');
    const version=store.history(owner,id)[1].version;
    change('rollback',{value:version});assert.equal(current().working.body,'pinned');assert.equal(history()[0],'latest');
    const image=imageData(fs.readFileSync('design/art/map.webp'));
    change('save',{saveMode:'manual',data:{...current().working,style:'custom',image}});
    const data={...current().working,body:'no echo',image:null};
    const reply=change('save',{saveMode:'auto',data,reuseCover:true});
    assert(!JSON.stringify(reply).includes('no echo'));assert(!('image' in reply.items[0].working));
    assert.equal(current().working.image.src,image.src);
    change('save',{saveMode:'auto',data:{...data,style:'auto'}});
    assert(store.storage(owner.id).cover>0);
    for(let i=0;i<25;i++)write('manual'+i,'manual');
    assert.equal(history().length,20);assert.equal(store.storage(owner.id).cover,0);
    assert.throws(()=>change('save',{data,reuseCover:true,saveMode:'auto'}),e=>e.status===409);
    console.log('History window, manual and publication pins, rollback, conflicts and cover accounting passed');
  }finally{Date.now=now;store.close()}
}
async function run(){
  checkpoints();
  const origin='http://127.0.0.1:18985';
  const server=createSite({origin,filename:':memory:',seed,ownerGitHub:'42'},
    {authorize:s=>origin+'/auth/callback?state='+s+'&code=test',identify:async()=> '42'});
  const browser=await chromium.launch({channel:'msedge'});
  try{
    server.listen(18985,'127.0.0.1');await once(server,'listening');
    const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6500);
    await page.goto(origin+'/auth/login');await page.goto(origin+'/studio/?edit=sample-wave');
    await page.waitForSelector('#rendered .katex');
    const result=await page.evaluate(async()=>{
      const output=document.querySelector('#rendered'),indicator=document.querySelector('#preview-state');
      const render=source=>renderDraft(source,output,indicator);
      const blocks=Array.from({length:338},(_,i)=>`段落 ${i} $x_{${i}}$`);
      await render(blocks.join('\n\n'));
      const nodes=[...output.querySelectorAll('.katex')];
      const original=katex.renderToString;let calls=0;
      katex.renderToString=(...args)=>{calls++;return original(...args)};
      blocks[3]+=' changed';blocks[200]+=' $y$';
      await render(blocks.join('\n\n'));
      katex.renderToString=original;
      const retained=nodes.filter(n=>n.isConnected).length;
      blocks[3]+=' changed again';blocks.splice(200,0,'inserted');
      await render(blocks.join('\n\n'));
      if(!nodes.every(n=>n.isConnected))throw Error('Lost math across separated insert');
      const sources=['# H\n\n- a\n- b\n\n> **strong**\n\n$$\nx\n$$','[x][ref]\n\n[ref]: https://example.org',
        '<details>\n\n<summary>标题</summary>\n\n$x$\n\n</details>', 'a\n\n|x|y|\n|---|---|\n|1|2|',
        'a\n\n```js\n$x$\n\n## literal\n```\n\nb','a\n\nb','a','', 'a\n\n$x$\n\nb','a\n\n$x$\n\n$z$\n\nb'];
      // Compare with the same configured renderer in a single full-document pass.
      const factory=window.markdownit;
      let parser;
      window.markdownit=options=>parser=factory(options);
      try{createMarkdown(window)}finally{window.markdownit=factory}
      for(const source of sources){
        await render(source);
        const compare=document.createElement('div');
        compare.innerHTML=parser.render(source,{editor:true,formulaCount:0});
        if(compare.innerHTML!==output.innerHTML)throw Error('Preview diverged for '+source);
      }
      return {calls,retained};
    });
    assert.deepEqual(result,{calls:1,retained:338});
    const start=new Date('2026-01-01T12:00:00Z');await page.clock.install({time:start});
    await page.clock.pauseAt(new Date(+start+1000));
    let unblock,failNext=false,coverGate;
    const held=new Promise(r=>unblock=r),requests=[];
    await page.route('**/api/change',async route=>{
      requests.push(route.request().postDataJSON());
      if(requests.length===1)await held;
      if(coverGate&&requests.at(-1).data?.image)await coverGate;
      if(failNext){failNext=false;return route.abort()}
      await route.continue();
    });
    const edit=text=>page.fill('#body',text),tick=ms=>page.clock.fastForward(ms);
    const saved=()=>page.locator('#status').filter({hasText:'工作稿已保存'}).waitFor();
    await edit('initial');await tick(2999);assert.equal(requests.length,0);const first=page.waitForRequest('**/api/change');await tick(1);await first;
    await edit('intermediate');await tick(3100);await edit('latest');await tick(3100);
    assert.equal(requests.length,1);unblock();await saved();
    assert.deepEqual(requests.map(r=>r.data.body),['initial','latest']);
    for(let i=0;i<8;i++){await edit('continuous'+i);await tick(i===7?1000:2000)}
    await saved();assert.equal(requests.length,3);assert.equal(requests[2].data.body,'continuous7');
    await edit('before IME');await page.dispatchEvent('#body','compositionstart');await tick(16000);
    assert.equal(requests.length,3);await page.dispatchEvent('#body','compositionend');await tick(5);await saved();
    await edit('manual');await page.keyboard.press('Control+s');await saved();await tick(16000);
    assert.equal(requests.length,5);assert.equal(requests.at(-1).saveMode,'manual');
    const ime=type=>page.dispatchEvent('#body','composition'+type);
    await ime('start');await ime('end');await tick(16000);assert.equal(requests.length,5);
    await page.fill('#title','');await edit('invalid publish');await page.dispatchEvent('#publish','click');
    await tick(3100);await saved();assert.equal(requests.at(-1).data.body,'invalid publish');
    failNext=true;await edit('retry');await tick(3100);
    await page.locator('#status').filter({hasText:'连接中断'}).waitFor();
    await ime('start');await page.evaluate(()=>window.dispatchEvent(new Event('online')));await tick(3200);
    assert.equal(requests.length,7);await ime('end');await saved();assert.equal(requests.length,8);
    assert.equal(requests.at(-1).data.body,'retry');
    await page.fill('#title','test');
    await page.setInputFiles('#file','design/community/police.png');
    await page.waitForFunction(()=>document.querySelector('#style').value==='custom',null,{polling:50});
    coverGate=new Promise(r=>unblock=r);
    const upload=page.waitForRequest('**/api/change');await tick(3100);await upload;
    await page.keyboard.press('Control+s');
    const second=page.waitForResponse(r=>r.url().endsWith('/api/change')&&r.request().postDataJSON().saveMode==='manual');
    unblock();await second;await saved();
    assert(requests.at(-2).data.image.src);assert.equal(requests.at(-1).reuseCover,true);
    assert.equal(requests.at(-1).data.image,null);
    await page.evaluate(async()=>{
      const id=['sample-wave'];
      await GrayStudio.change('protection',id,'password',undefined,{password:'test-only-123'});
      await GrayStudio.change('publish',id);
      await GrayStudio.change('protection',id,'public');
      GrayStudio.confirmChange=async()=>false;
    });
    await edit('cancel public');await page.dispatchEvent('#publish','click');await saved();
    assert.equal(requests.at(-1).action,'save');assert.equal(requests.at(-1).data.body,'cancel public');
    assert.deepEqual(errors,[]);console.log('Incremental math, slow save coalescing, deadline, IME and Ctrl+S passed');
  }finally{await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
