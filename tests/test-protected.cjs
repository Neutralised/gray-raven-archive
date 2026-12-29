const assert=require('node:assert/strict');
const path=require('node:path');
const {once}=require('node:events');
const {chromium}=require('playwright');
const {hash}=require('../theme/content.cjs');
const {demo,password}=require('../tools/preview-protected.cjs');
const port=process.argv.includes('--screenshots')?18812:18811,origin='http://127.0.0.1:'+port;
const post='valley',read='/api/read/'+post,comments='/review/comments?post='+post;
const privateText=/过水点以北|坡度测量|野外笔记|路线手记|沿溪流向上|沿岸有一排|过桥以后|valley-0617/;
let now=Date.now();
function checkGuestCapacity(){
  const login=require('../server/auth.cjs').auth(origin);
  function guest(){
    const req={headers:{}};
    login.readings(req,{setHeader(_,value){req.headers.cookie=value.split(';')[0]}}).set(post,'version');
    return req;
  }
  const first=guest(),second=guest();
  for(let i=2;i<1024;i++)guest();
  assert.equal(login.readings(first).get(post),'version');
  guest();
  assert.equal(login.readings(second),undefined);
  assert.equal(login.readings(first).get(post),'version');
}
async function run(){
  checkGuestCapacity();
  const server=await demo(port,':memory:',()=>now);
  server.listen(port,'127.0.0.1');await once(server,'listening');
  let browser;
  try{
    browser=await chromium.launch({channel:'msedge'});
    const errors=[];
    async function client(width=1440){
      const page=await browser.newPage({viewport:{width,height:width<600?844:900},reducedMotion:'reduce'});
      page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
      const request=async(url,body,status=200)=>{
        const res=body?await page.request.post(origin+url,{headers:{Origin:origin,'X-Gray-Studio':'1'},data:body}):await page.request.get(origin+url);
        assert.equal(res.status(),status,url+' returned '+res.status());
        assert.match(res.headers()['cache-control'],/no-store/);
        if(res.headers()['content-type'].startsWith('application/json'))return res.json();
        return res.text();
      };
      const sample=id=>request('/review/sample',{id});
      const get=async id=>(await request('/api/library')).items.find(r=>r.working.id===id);
      const change=async(id,action,fields={},status=200)=>request('/api/change',{
        action,targets:[{id,version:(await get(id))?.version||0}],...fields},status);
      return {page,request,sample,get,change};
    }
    async function shot(p,name){
      await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.getClientRects().length&&i.src&&i.loading!=='lazy').map(i=>i.decode().catch(()=>{})))});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' horizontal overflow');
      if(process.argv.includes('--screenshots'))await p.screenshot({path:path.resolve(__dirname,'../docs/screenshots/v0107-'+name+'.png')});
    }
    const visitor=await client(),mobile=await client(390),owner=await client(),reader=await client(),author=await client(),editor=await client();
    const g=visitor.page,o=owner.page,m=mobile.page;
    await owner.sample('1');await reader.sample('4');await author.sample('2');await editor.sample('3');
    const record=await owner.request('/api/article?id='+post),name=record.working.body.match(/\/media\/([a-f0-9.]+webp)/)[1];
    const image=read+'/media/'+name,cover=read+'/cover';
    const publicImages=['/media/'+name,'/media/'+hash(record.working.image.src)+'.webp'];
    assert(!/salt|hash|valley-0617/.test(JSON.stringify(record)));
    for(const url of ['/','/posts/valley/','/catalog.js','/search.json']){
      const text=JSON.stringify(await visitor.request(url));assert(!privateText.test(text)&&!text.includes(name),url);
    }
    const preview=await visitor.request('/art/protected/valley.svg');
    assert.match(preview,/opacity="\.64"/);assert(!preview.includes(record.working.image.src));
    const bytes=Buffer.from(preview.match(/data:image\/webp;base64,([^"]+)/)[1],'base64');
    const metadata=await require('../server/node_modules/sharp')(bytes).metadata();
    assert.deepEqual([metadata.width,metadata.height],[160,60]);
    assert.notEqual(preview,await visitor.request('/art/protected/ridge.svg'));
    for(const url of publicImages)await visitor.request(url,null,404);
    for(const url of [comments,image,cover])await reader.request(url,null,403);
    await reader.request('/review/likes?post='+post,null,403);
    await reader.request('/review/like',{post,liked:true},403);
    await reader.request('/review/like',{post,no:7,liked:true},403);
    await reader.request('/review/comment',{post,text:'未解锁的讨论'},403);
    await reader.request('/review/report',{no:7,reason:'其他'},403);
    await reader.request('/review/remove',{no:6},403);
    assert.deepEqual(await reader.request(read),{locked:true});
    for(const payload of [await reader.request('/review/my-comments'),await reader.request('/review/seen',{}),await owner.request('/review/seen',{})]){
      const text=JSON.stringify(payload);assert(!privateText.test(text)&&text.includes('locked'));
    }
    await g.clock.install();
    await g.goto(origin+'/');await g.waitForSelector('.ga-primary');await shot(g,'home');
    assert(!await g.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('unlock.js')||r.name.includes('/api/read/'))));
    await g.click('.ga-navigation [data-view=archive]');await g.click('[data-mode=timeline]');
    await g.click('[data-archive-window] [data-article=valley]');
    assert.equal(await g.locator('.gs-summary button').count(),0);
    assert.doesNotMatch(await g.textContent('.gs-summary'),privateText);
    await g.click('.gs-outline .ga-primary');await g.waitForSelector('[name=key]');await shot(g,'unlock');
    assert.doesNotMatch(await g.textContent('dialog[open]'),/15 分钟/);
    const submit='dialog[open] .gs-submit [type=submit]';
    await g.fill('[name=key]','wrong-key');await g.click(submit);await g.waitForSelector('.gs-error:has-text("不正确")');
    await g.fill('[name=key]',password);await g.click(submit);await g.waitForSelector('.ga-reader .katex');
    await g.waitForSelector('.gc-banner');await shot(g,'reader');
    await g.locator('.ga-local-art').scrollIntoViewIfNeeded();await g.locator('.ga-local-art').evaluate(img=>img.decode());
    await g.waitForSelector('.ga-code');await g.locator('.gu-comments').scrollIntoViewIfNeeded();await g.waitForSelector('#comment-7');
    assert.equal((await visitor.request(comments)).length,2);await visitor.request('/review/comment',{post,text:'访客留言'},401);
    await visitor.request(cover);await visitor.request(image);await mobile.request(cover,null,403);
    await g.click('[data-back]');assert(!privateText.test(await g.locator('body').textContent()));
    assert.equal(await g.locator('.gc-banner,[data-reading-prose] img,.gu-comment').count(),0);
    await g.click('.gs-outline .ga-primary');await g.waitForSelector('.ga-reader .katex');
    assert(!await g.evaluate(()=>[localStorage,sessionStorage].some(s=>JSON.stringify(s).includes('valley-0617'))));
    await m.goto(origin+'/posts/valley/#comment-7');await m.waitForSelector('[name=key]');await shot(m,'mobile');
    await m.fill('[name=key]',password);await m.click(submit);await m.waitForSelector('#comment-7[data-located]');await shot(m,'located');
    await m.click('.ga-lock-again');await m.waitForSelector('.ga-primary');
    assert.deepEqual(await mobile.request(read),{locked:true});await mobile.request(cover,null,403);
    await reader.page.goto(origin+'/#messages');await reader.page.click('[data-record="7"] .gu-locate');
    await reader.page.fill('[name=key]',password);await reader.page.click(submit);await reader.page.waitForSelector('#comment-7[data-located]');
    const cookie=(await g.context().cookies()).find(c=>c.name.endsWith('-reader'));
    assert(cookie?.httpOnly&&cookie.expires===-1&&cookie.sameSite==='Lax');
    const article=await g.waitForSelector('.ga-reader .katex');
    const hour=60*60*1000;
    now+=hour;await g.clock.fastForward(hour);
    for(const client of [visitor,reader]){
      const data=await client.request(read);
      assert.match(data.html,/过水点以北/);assert(!('remaining' in data));
      await client.request(cover);await client.request(image);
      assert.equal((await client.request(comments)).length,2);
    }
    assert(await article.evaluate(el=>el.isConnected),'the reader reloaded or replaced the article');
    await g.reload();await g.waitForSelector('.ga-reader .katex');
    await reader.request('/review/comment',{post,reply:7,text:'谢谢，已经找到了。'});
    await reader.request('/review/report',{no:7,reason:'其他'});
    const review=await owner.request('/review/moderation');assert.equal(review.items[0].state,'locked');assert(!privateText.test(JSON.stringify(review)));
    await owner.request('/review/moderate',{no:7,action:'keep'},403);
    await owner.request(read,{password});await owner.request('/review/moderate',{no:7,action:'keep'});
    await o.goto(origin+'/studio/?edit=valley');await o.waitForSelector('#protection[data-locked]');await shot(o,'studio');
    await o.click('#export');await o.waitForSelector('#output[open]');
    assert.match(await o.textContent('#source'),/published: false/);assert(!((await o.textContent('#source')).includes(password)));
    assert.match(await o.textContent('#asset-path'),/明文/);await o.click('#close');
    await o.click('#protection');await o.waitForSelector('[name=repeat]');await shot(o,'access');
    const next='updated-key-213';await o.fill('[name=password]',next);await o.fill('[name=repeat]','mismatch');await o.click(submit);
    await o.waitForSelector('.gs-error:has-text("不同")');await o.fill('[name=repeat]',next);await o.click(submit);
    await o.waitForSelector('#visibility:has-text("密码已修改")');assert((await owner.get(post)).accessChanged);
    assert(!JSON.stringify(await owner.get(post)).includes(next));await reader.request(comments);
    await owner.request('/api/change',{action:'protection',value:'public',targets:[{id:post,version:1}]},409);
    await o.click('#publish');await o.waitForSelector('#status:has-text("已发布至本站")');
    assert.deepEqual(await visitor.request(read),{locked:true});await reader.request(comments,null,403);await visitor.request(image,null,403);
    await visitor.request(read,{password},403);await visitor.request(read,{password:next});
    now+=hour;await visitor.request(cover);
    await o.goto(origin+'/studio/#manage');await o.waitForSelector('[data-id=valley] [data-locked]');await shot(o,'manage');
    await o.click('[data-id=valley] [data-action=protection]');await o.click('.gs-modes [data-mode=public]');await o.click(submit);
    await o.waitForSelector('[data-id=valley] button:has-text("将解除保护")');await owner.change(post,'publish',{},409);
    await o.click('[data-id=valley] [data-action=edit]');await o.click('#publish');await o.waitForSelector('dialog[open] h2:has-text("解除保护")');await o.click(submit);
    await o.waitForSelector('#status:has-text("已发布至本站")');assert.match(await visitor.request('/posts/valley/'),/过水点以北/);
    await visitor.request('/art/protected/valley.svg',null,404);
    for(const url of publicImages)await visitor.request(url);
    const protect={value:'password',password:next};
    await owner.change(post,'protection',protect);await visitor.request(comments);await owner.change(post,'publish');
    for(const url of publicImages)await visitor.request(url,null,404);
    for(const actions of [['withdraw','publish'],['trash','restore']]){
      await visitor.request(read,{password:next});await owner.change(post,actions[0]);await visitor.request(read,null,404);
      await owner.change(post,actions[1]);await visitor.request(cover,null,403);
    }
    const id='field-note',data={...require('../tools/preview-team.cjs').seed[2],id};
    await author.change(id,'save',{data});await author.change(id,'protection',protect);await author.change(id,'submit');
    await editor.change(id,'protection',{value:'public'},403);await author.change(id,'publish',{},403);
    await editor.change(id,'publish');await visitor.request(read,{password:next});
    const auto=await visitor.request('/art/protected/'+id+'.svg');
    assert.match(auto,/data:image\/webp/);assert.notEqual(auto,preview);
    assert.deepEqual(await visitor.request('/api/read/'+id),{locked:true});
    await visitor.sample('4');await visitor.request(cover,null,403);
    await author.change(id,'save',{data:{...data,body:'新版本'}});await author.change(id,'rollback',{value:4});
    assert((await author.get(id)).protected);
    now+=61000;
    for(let i=0;i<9;i++)await visitor.request(read,{password:'tooShort'.slice(0,3)},i<8?400:429);
    assert.deepEqual(errors,[]);console.log('Protected articles, grant isolation, publishing, moderation, deep links and mobile layouts passed');
  }finally{await browser?.close();server.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
