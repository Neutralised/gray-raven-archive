const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {demo}=require('../tools/preview-continuity.cjs');
const port=18918,origin=`http://127.0.0.1:${port}`,post='sample-wave',url=origin+'/posts/'+post+'/';
const server=demo(port);
async function run(){
  const browser=await chromium.launch({channel:'msedge'}),errors=[];
  const shot=async(p,name)=>{if(process.argv.includes('--screenshots'))await p.screenshot({path:'.gray/'+name+'.png'})};
  async function request(p,key,data,status=200){
    const result=await p.request.fetch(origin+'/review/'+key,{method:data?'POST':'GET',headers:{Origin:origin,'X-Gray-Studio':'1'},data});
    const body=await result.json();assert.equal(result.status(),status,JSON.stringify(body).slice(0,120));return body;
  }
  async function visit(id,width=1440){
    const p=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});p.setDefaultTimeout(5000);
    p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    if(id)await request(p,'sample',{id});return p;
  }
  try{
    const guest=await visit(),author=await visit('2'),owner=await visit('1'),reader=await visit('4',390);
    await request(guest,'like',{post,liked:true},401);
    await request(author,'like',{post,no:3,liked:true},404);
    const unread=async p=>(await request(p,'session')).unread;
    const before=await unread(owner),rb=await unread(reader),ab=await unread(author);
    await author.goto(url);const ctrl='.ga-metadata .gu-like';
    await author.click(ctrl);await author.waitForSelector(ctrl+'[aria-pressed=true]');await shot(author,'liked-article');
    await author.reload();await author.waitForSelector(ctrl+'[aria-pressed=true]');
    await author.locator('.gu-comments').scrollIntoViewIfNeeded();
    for(const no of [1,2]){
      const b=`#comment-${no} .gu-like`;await author.click(b);await author.waitForSelector(b+'[aria-pressed=true]');
      assert.deepEqual(await request(author,'like',{post,no,liked:true}),{liked:true,likes:1});
    }
    await shot(author,'liked-thread');
    assert.equal(await unread(owner),before+2);assert.equal(await unread(reader),rb+1);assert.equal(await unread(author),ab);
    await owner.goto(origin+'/#messages');await owner.waitForSelector('text=听风 赞了你的文章');await shot(owner,'liked-inbox');
    const locate=(p,label)=>p.locator('.gu-event').filter({hasText:label}).locator('.gu-locate');
    await locate(owner,'赞了你的回复').click();await owner.waitForSelector('#comment-2[data-located]');
    await owner.goto(origin+'/#messages');await locate(owner,'赞了你的文章').click();await owner.waitForSelector(ctrl);assert.equal(owner.url(),url);
    await reader.goto(origin+'/#messages');await locate(reader,'赞了你的评论').click();await reader.waitForSelector('#comment-1[data-located]');
    await reader.evaluate(()=>localStorage.setItem('gray-archive.appearance','dark'));await reader.reload();await reader.waitForSelector('#comment-1[data-located]');await shot(reader,'liked-mobile');
    assert(await reader.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await author.click('#comment-1 .gu-like');await author.waitForSelector('#comment-1 .gu-like[aria-pressed=false]');
    assert(!(await request(reader,'seen',{})).notes.some(n=>n.kind==='like'));
    await request(owner,'like',{post,liked:true});assert.equal(await unread(owner),0);
    await request(owner,'remove',{no:2});await request(author,'like',{post,no:2,liked:true},404);
    assert(!(await request(owner,'seen',{})).notes.some(n=>n.kind==='like'&&n.no===2));
    await reader.setViewportSize({width:320,height:780});
    assert(await reader.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await reader.goto(origin+'/#me');await reader.waitForSelector('.gc-shelf h2:has-text("我的收藏")');
    assert.equal(await reader.locator('.gc-tabs button').last().innerText().then(s=>s.trim().startsWith('收藏文章')),true);
    assert.deepEqual(errors,[]);console.log('Likes and notifications OK');
  }finally{await browser.close()}
}
server.listen(port,'127.0.0.1',()=>run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()));
