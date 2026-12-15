const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {demo}=require('../tools/preview-community.cjs');
const port=18808,origin='http://127.0.0.1:'+port,server=demo(port,':memory:',true);
async function api(p,key,data,status=200){
  const url=origin+'/review/'+key,headers={Origin:origin,'X-Gray-Studio':'1'};
  const r=data?await p.request.post(url,{data,headers}):await p.request.get(url);
  assert.equal(r.status(),status,key);return r.json();
}
async function shot(p,name){
  if(process.argv.includes('--screenshots'))await p.screenshot({path:path.resolve(__dirname,'../docs/screenshots/v0105-'+name+'.png')});
}
const fits=async p=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
const range=(p,text)=>p.locator('.gu-pager:visible').first().getByText(text,{exact:true}).waitFor();
const turn=(p,label)=>p.locator('.gu-pager:visible').first().getByText(label,{exact:true}).click();
async function run(){
  const browser=await chromium.launch({channel:'msedge'}),errors=[];
  async function visit(id,width=1360){
    const p=await browser.newPage({viewport:{width,height:880},reducedMotion:'reduce'});
    p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
    if(id)await api(p,'sample',{id});return p;
  }
  try{
    const reader=await visit('4'),owner=await visit('1'),guest=await visit(null,390);
    const thread='comments?post=sample-wave&window=1';
    const first=await api(guest,thread);assert.equal(first.page.total,75);assert.equal(first.items.length,20);
    await api(guest,thread+'&before=-1',null,400);await api(guest,thread+'&at=2&target=7',null,400);
    await api(reader,'my-comments?filter=5',null,400);
    await api(reader,'moderation',null,403);
    const original=(await api(reader,'session')).unread;assert.equal(original,26);
    await reader.goto(origin+'/#messages');await range(reader,'1–20 / 26');await fits(reader);
    assert.equal((await api(reader,'session')).unread,6);
    await shot(reader,'inbox');await reader.reload();await range(reader,'1–20 / 26');
    assert.equal((await api(reader,'session')).unread,6);
    await turn(reader,'下一页');await range(reader,'21–26 / 26');assert.equal((await api(reader,'session')).unread,0);
    await turn(reader,'上一页');await range(reader,'1–20 / 26');
    await reader.locator('.gu-inbox [data-record="77"] .gu-locate').click();
    await reader.waitForSelector('#comment-77[data-located]:focus');assert.equal(await reader.locator('.gu-comment').count(),15);
    await reader.locator('#comment-77 .gu-parent').click();await reader.waitForSelector('#comment-1[data-located]:focus');
    await reader.waitForURL('**/#comment-1');await reader.reload();await reader.waitForSelector('#comment-1[data-located]');
    await turn(reader,'下一页');await range(reader,'21–40 / 75');assert.equal(await reader.locator('.gu-comment').count(),20);
    await shot(reader,'thread');await turn(reader,'最新');await range(reader,'56–75 / 75');
    await reader.goto(origin+'/#my-comments');await range(reader,'1–20 / 51');
    await reader.locator('.gu-tabs button').filter({hasText:'回复'}).click();await range(reader,'1–20 / 25');
    await turn(reader,'下一页');await range(reader,'21–25 / 25');
    await reader.locator('[data-panel=my-comments] .gu-locate').first().click();await reader.waitForSelector('.gu-comment[data-located]');
    await reader.locator('[data-back]').first().click();await range(reader,'21–25 / 25');
    await reader.goto(origin+'/#me');await reader.waitForSelector('.gu-storage');await shot(reader,'space');
    await api(reader,'apply',{text:'想写一封读者来信。'});
    const before=(await api(owner,'session')).unread;await api(owner,'decide',{id:'4',approve:false});
    assert.equal((await api(owner,'session')).unread,before-1);
    await owner.goto(origin+'/#moderation');await range(owner,'1–20 / 28');
    await owner.locator('.gu-tabs button').filter({hasText:'已举报'}).click();await range(owner,'1–20 / 24');
    await turn(owner,'下一页');await range(owner,'21–24 / 24');
    await owner.locator('.gu-event-actions button').filter({hasText:'保留'}).first().click();await owner.locator('dialog[open] button[type=submit]').click();
    await range(owner,'21–23 / 23');
    await guest.goto(origin+'/posts/sample-wave/#comment-43');await guest.waitForSelector('#comment-43[data-located]:focus');
    await fits(guest);await turn(guest,'上一页');await range(guest,'21–40 / 75');await fits(guest);await shot(guest,'mobile');
    await reader.setViewportSize({width:320,height:740});await reader.goto(origin+'/#my-comments');await range(reader,'1–20 / 51');await fits(reader);
    const next=(await api(reader,'my-comments')).page.last;
    await api(reader,'comment',{post:'sample-wave',text:'新的实验结果也很清楚。'});
    const older=await api(reader,'my-comments?after='+next);assert(older.items.every(item=>item.no<next));
    assert.equal(older.page.start,22);
    await api(owner,'moderate',{no:1,action:'hide'});
    const last=await api(guest,thread+'&target=77');assert.equal(last.items.at(-1).parent,null);
    await guest.goto(origin+'/posts/sample-wave/#comment-1');await guest.getByText('该评论已删除或已隐藏。').waitFor();
    assert.deepEqual(errors,[]);console.log('Windowed comments, cross-page replies, read receipts, filters and review on desktop and mobile passed');
  }finally{await browser.close()}
}
server.listen(port,'127.0.0.1',()=>run().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>server.close()));
