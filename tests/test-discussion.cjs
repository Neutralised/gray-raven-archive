const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {demo}=require('../tools/preview-community.cjs');
const {assess}=require('../tools/comment-policy.cjs');
const port=18804,origin='http://127.0.0.1:'+port,server=demo(port);
const headers={Origin:origin,'X-Gray-Studio':'1'};
async function api(p,key,data,status=200){
  const url=origin+'/'+(key.startsWith('api/')?key:'review/'+key);
  const r=data?await p.request.post(url,{data,headers}):await p.request.get(url);
  const result=await r.json();assert.equal(r.status(),status,key+' '+JSON.stringify(result).slice(0,200));return result;
}
async function shot(p,name){
  if(!process.argv.includes('--screenshots'))return;
  await p.screenshot({path:path.resolve(__dirname,'../docs/screenshots/v010-'+name+'.png')});
}
async function fits(p){
  const width=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
  assert(width[0]<=width[1],JSON.stringify(width));
}
async function located(p,no){
  await p.waitForURL('**/#comment-'+no);await p.waitForSelector('#comment-'+no+'[data-located]:focus');
  assert(await p.locator('#comment-'+no).evaluate(row=>{const r=row.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0}));
}
async function run(){
  for(const text of ['垃圾回收是什么时候触发的？','杀进程前建议先保存','我不同意你的观点。','如何防止泄露隐私？','👋','本文使用 1:25000 地图。','https://example.com/docs','你的垃圾回收算法值得讨论','我建议你先排查错误。','我有时想到自残，想找人求助。'])assert(!assess(text),text);
  for(const text of ['你这个白痴','你　是　脑\u200b残','你真是個廢物','ＦＵＣＫ　ＹＯＵ','我要伤害你','建议你去自残','曝光他的手机号','加群刷单赚钱','123'.repeat(20)])assert(assess(text),text);
  const browser=await chromium.launch({channel:'msedge'}),errors=[];
  async function visit(id,width=1440){
    const p=await browser.newPage({viewport:{width,height:width<500?844:880},reducedMotion:'reduce'});
    p.setDefaultTimeout(6500);p.on('pageerror',error=>errors.push(error.message));
    if(id)await api(p,'sample',{id});return p;
  }
  try{
    const reader=await visit('4'),admin=await visit('1'),other=await visit('2',390),guest=await visit();
    const post='sample-wave',thread='comments?post='+post;
    await api(guest,'my-comments',null,401);await api(other,'moderation',null,403);
    await api(other,'moderate',{no:1,action:'hide'},403);
    await api(guest,'comment',{post,text:'匿名'},401);
    await api(reader,'comment',{post:'ridge',text:'加密'},404);
    await api(reader,'comment',{post,reply:3,text:'跨文章'},409);
    await api(admin,'comment',{post,text:'你是白痴'},422);
    await api(reader,'comment',{post,text:'我要伤害你'},422);
    await api(reader,'comment',{post,reply:2,text:'你是白痴'},422);
    assert.equal((await api(guest,thread)).length,3);
    assert.equal((await api(admin,'seen',{})).notes.filter(n=>n.post===post).length,2);
    await reader.goto(origin+'/posts/sample-wave/#comment-2');await located(reader,2);
    await reader.locator('#comment-2').getByText('回复',{exact:true}).click();
    const field=reader.locator('.gu-compose textarea');await field.fill('你是白痴');
    await reader.locator('.gu-compose [type=submit],.gu-compose-footer button').first().click();
    await reader.getByText(/自动审核未通过/).waitFor();assert.equal(await field.inputValue(),'你是白痴');
    assert(await reader.locator('.gu-reply').isVisible());
    const text='把两个频率再靠近一点，听到的拍音也会变慢吗？';
    await field.fill(text);await reader.locator('.gu-compose-footer button').click();
    await reader.locator('.gu-comment[data-located]').getByText(text,{exact:true}).waitFor();
    const no=(await api(guest,thread)).at(-1).no;
    await api(reader,'comment',{post,reply:2,text:text+'！'},409);
    assert.equal((await api(admin,'session')).unread,1);
    const history=await api(reader,'my-comments?id=2');assert.equal(history.items.length,4);
    assert.deepEqual(history.items.map(r=>r.no),[no,5,3,1]);
    await reader.goto(origin+'/#me');await reader.locator('[data-comments]').getByText('4').waitFor();
    await shot(reader,'activity-profile');await reader.locator('.gu-history-link').click();
    await reader.locator('[data-panel=my-comments] [data-record="'+no+'"]').waitFor();
    await fits(reader);await shot(reader,'history');
    await reader.locator('.gu-tabs button').filter({hasText:'回复'}).click();
    await reader.locator('[data-panel=my-comments] .gu-tabs button[aria-pressed=true]').filter({hasText:'回复'}).waitFor();
    assert.equal(await reader.locator('[data-panel=my-comments] .gu-event').count(),2);
    await reader.locator('[data-panel=my-comments] .gu-locate').first().click();await located(reader,no);
    await reader.locator('[data-back]').first().click();await reader.waitForSelector('[data-panel=my-comments] .gu-event');
    await admin.goto(origin+'/#messages');await admin.waitForSelector('.gu-inbox [data-record="'+no+'"]');
    assert.equal((await api(admin,'session')).unread,0);
    await shot(admin,'notifications');await fits(admin);
    assert(await admin.locator('.gu-inbox [data-record="1"]').getByText(/评论了你的文章/).isVisible());
    await admin.locator('.gu-inbox [data-record="'+no+'"] .gu-locate').click();await located(admin,no);
    await admin.reload();await located(admin,no);
    await admin.locator('#comment-'+no+' .gu-parent').click();await admin.waitForSelector('#comment-2[data-located]');
    await reader.setViewportSize({width:390,height:844});await reader.goto(origin+'/#messages');
    await reader.waitForSelector('.gu-inbox .gu-locate');await fits(reader);await shot(reader,'notifications-mobile');
    await reader.locator('.gu-inbox .gu-locate').first().click();await located(reader,2);await shot(reader,'located');
    await reader.setViewportSize({width:320,height:700});await reader.goto(origin+'/#my-comments');await reader.waitForSelector('.gu-locate');await fits(reader);
    await other.goto(origin+'/posts/sample-wave/#comment-'+no);await located(other,no);
    await other.locator('#comment-'+no).getByText('举报').click();await other.locator('[name=reason]').selectOption({label:'其他'});
    await other.locator('dialog[open] button[type=submit]').click();await other.getByText('已举报').waitFor();
    await api(other,'report',{no,reason:'其他'},409);await api(reader,'report',{no,reason:'其他'},403);
    await admin.goto(origin+'/#messages');await admin.locator('.gu-tools [data-view=moderation]').click();
    await admin.waitForSelector('[data-panel=moderation] .gu-event');await shot(admin,'reports');
    await admin.getByText('隐藏',{exact:true}).click();await admin.locator('dialog[open] button[type=submit]').click();
    await admin.getByText('恢复',{exact:true}).waitFor();
    assert(!(await api(guest,thread)).some(c=>c.no===no));
    assert(!JSON.stringify(await api(admin,'seen',{})).includes(text));
    await guest.goto(origin+'/#my-comments');await guest.locator('.gu-choices').getByText('读者',{exact:true}).click();
    await guest.waitForSelector('[data-panel=my-comments] .gu-event');await api(guest,'logout',{});
    await guest.goto(origin+'/posts/sample-wave/#comment-'+no);await guest.getByText('该评论已删除或已隐藏。').waitFor();
    await api(admin,'moderate',{no,action:'restore'});assert((await api(guest,thread)).some(c=>c.no===no));
    await api(reader,'remove',{no:1});assert.equal((await api(guest,thread)).find(c=>c.no===2).parent,null);
    await api(reader,'comment',{post,reply:1,text:'删除后的回复'},409);
    await api(reader,'remove',{no});assert(!JSON.stringify(await api(admin,'seen',{})).includes(text));
    const id='sample-maps';let version=1;
    for(const action of ['withdraw','publish','trash','purge']){
      await api(admin,'api/change',{targets:[{id,version:version++}],action});
      if(action==='withdraw'){
        await api(reader,'comments?post='+id,null,404);
        for(const record of [(await api(reader,'my-comments')).items,(await api(admin,'seen',{})).notes])
          assert(!JSON.stringify(record).includes('沿着这条等高线'));
      }
    }
    const sample=require('../tools/preview-team.cjs').seed[1];
    await api(other,'api/change',{targets:[{id,version:0}],action:'submit',data:sample});
    await api(admin,'api/change',{targets:[{id,version:1}],action:'publish'});
    assert.deepEqual(await api(guest,'comments?post='+id),[]);
    const fresh=await api(reader,'comment',{post:id,text:'新文章里的讨论'});
    assert((await api(other,'seen',{})).notes.some(n=>n.no===fresh.no));
    for(let i=0;i<3;i++)await api(reader,'comment',{post,text:'测试内容 '+i});
    await api(reader,'comment',{post,text:'测试发送频率'},429);
    assert.deepEqual(errors,[]);console.log('Automatic policy, visibility, history, notifications, comment focus, reports and slug reuse passed');
  }finally{await browser.close()}
}
server.listen(port,'127.0.0.1',()=>run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()));
