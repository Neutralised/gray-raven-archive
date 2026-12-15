const assert=require('node:assert/strict');
const {fork}=require('node:child_process');
const {once}=require('node:events');
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {demo}=require('../tools/preview-community.cjs');
const {backup}=require('../tools/backup-community.cjs');
const {openStore}=require('../server/store.cjs');
const port=18826,origin='http://127.0.0.1:'+port;
if(process.argv[2]==='worker'){
  const server=demo(port,process.argv[3]);
  server.listen(port,'127.0.0.1',()=>process.send('ready'));
  process.once('disconnect',()=>server.close());
}else run().catch(e=>{console.error(e);process.exitCode=1});
async function run(){
  const parent=path.resolve(__dirname,'../.gray');fs.mkdirSync(parent,{recursive:true});
  const folder=fs.mkdtempSync(path.join(parent,'restart-'));
  const file=path.join(folder,'community.sqlite'),ordinary=path.join(folder,'archive.sqlite');
  let child;
  async function start(database=file){
    child=fork(__filename,['worker',database],{stdio:['ignore','inherit','inherit','ipc']});
    const ready=await Promise.race([once(child,'message'),once(child,'exit')]);assert.equal(ready[0],'ready');
  }
  async function stop(){
    if(!child?.connected)return;
    const exited=once(child,'exit');child.disconnect();assert.equal((await exited)[0],0);child=null;
  }
  function client(){
    let cookie='';
    return async(key,data,status=200)=>{
      const r=await fetch(origin+'/'+(key.startsWith('api/')?key:'review/'+key),{
        method:data?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json','X-Gray-Studio':'1',Cookie:cookie,Connection:'close'},
        body:data?JSON.stringify(data):undefined});
      const payload=await r.json();assert.equal(r.status,status,key+' '+(payload?.error||''));
      for(const header of r.headers.getSetCookie())if(header.startsWith('gray-local-'+port+'='))cookie=header.split(';')[0];
      return payload;
    };
  }
  const reader=client(),admin=client(),author=client(),login={handle:'retest',password:randomUUID()};
  const post='sample-wave',text='需要跨进程保存的评论',request='我想分享数字信号处理笔记。';
  const asOwner=()=>admin('sample',{id:'1'});
  const image=await makeAvatar();
  try{
    openStore({filename:ordinary,owner:'1'}).close();
    assert.throws(()=>demo(port,ordinary),e=>e.status===409);
    assert.throws(()=>backup(ordinary,path.join(folder,'backups')),/仅可备份社区审阅数据库/);
    await start();
    assert((await (await fetch(origin+'/')).text()).includes('data-persistent'));
    assert.equal((await fetch(origin+'/.gray/community-preview/community.sqlite')).status,404);
    await asOwner();await author('sample',{id:'2'});
    await admin('profile',{name:'北辰星'});
    await author('api/members',{id:'5',role:'editor',name:'无权授权'},403);
    await admin('api/members',{id:'5',role:'editor',name:'尚未注册'},400);
    const user=await reader('join',{...login,name:'初始昵称'});
    assert.equal(user.role,'reader');assert.equal(typeof user.id,'string');
    await reader('profile',{name:'墨川'});
    const url=(await reader('avatar',{image})).user.avatar;
    const savedAvatar=Buffer.from(await (await fetch(origin+url)).arrayBuffer());
    assert(url.endsWith(require('../theme/content.cjs').hash(savedAvatar)+'.png'));
    await reader('apply',{text:request});
    await admin('decide',{id:'0'+user.id,approve:true},409);
    const c=await reader('comment',{post,text});
    const reply=await admin('comment',{post,reply:c.no,text:'这是一条持久化回复'});
    await author('report',{no:c.no,reason:'其他'});
    await admin('api/members',{id:'2',role:'revoke'});
    await stop();
    assert.throws(()=>openStore({filename:file,owner:'1'}),e=>e.status===409);
    const inspect=new DatabaseSync(file);
    const stored=inspect.prepare('SELECT salt,digest FROM accounts WHERE handle=?').get(login.handle);
    assert.equal(stored.salt.length,16);assert.equal(stored.digest.length,32);
    assert(!fs.readFileSync(file).includes(login.password));
    // Force the final write to fail and verify both transactional rollbacks after restart.
    inspect.exec(`CREATE TRIGGER fail_note BEFORE INSERT ON notes WHEN NEW.kind IN ('comment','reply') BEGIN SELECT RAISE(ABORT,'test'); END;
      CREATE TRIGGER fail_role BEFORE INSERT ON members BEGIN SELECT RAISE(ABORT,'test'); END;`);inspect.close();
    await start();
    assert.equal(await reader('session'),null);await reader('api/library',null,401);
    await reader('login',{...login,password:'wrong-password'},401);
    await reader('join',{...login,handle:'RETEST',name:'duplicate'},409);
    const current=await reader('login',login);assert.equal(current.id,user.id);assert.equal(current.name,'墨川');
    assert.equal(current.avatar,url);assert.equal(current.unread,2);assert.equal((await reader('me')).request,request);
    assert.deepEqual(Buffer.from(await (await fetch(origin+url)).arrayBuffer()),savedAvatar);
    assert.equal((await author('sample',{id:'2'})).role,'reader');await asOwner();
    assert.equal((await admin('api/library')).user.name,'北辰星');
    const flagged=(await admin('moderation')).items[0];assert.equal(flagged.no,c.no);assert.deepEqual(flagged.reports,['其他']);
    assert((await author('comments?post='+post)).find(item=>item.no===c.no).reported);
    await reader('comment',{post,text},409);
    await reader('comment',{post,text:'不能留下半条记录'},500);
    await admin('decide',{id:user.id,approve:true},500);
    assert.equal((await reader('me')).comments,1);assert.equal((await reader('me')).request,request);
    assert.equal((await reader('session')).unread,2);
    await stop();
    const reset=new DatabaseSync(file);
    assert.equal(reset.prepare('SELECT count(*) AS n FROM submissions WHERE account=?').get(user.id).n,1);
    assert(!reset.prepare('SELECT id FROM members WHERE id=?').get(user.id));
    reset.exec('DROP TRIGGER fail_note; DROP TRIGGER fail_role');reset.close();
    await start();await asOwner();await reader('login',login);
    assert.equal((await admin('seen',{})).requests.length,1);
    await admin('decide',{id:user.id,approve:true});await admin('decide',{id:user.id,approve:true},409);
    assert.equal((await reader('api/library')).user.role,'author');
    const draft={...require('../tools/preview-team.cjs').seed[1],id:'persistent-draft'};
    await reader('api/change',{targets:[{id:draft.id,version:0}],action:'save',data:draft});
    const inbox=await reader('seen',{});assert.equal(inbox.notes.length,3);assert(inbox.notes.some(n=>n.no===reply.no));
    await admin('moderate',{no:c.no,action:'hide'});
    const applicant=client();await applicant('sample',{id:'4'});await applicant('apply',{text:request});
    await admin('api/members',{id:'4',role:'author',name:'栖川'});
    assert.equal(await applicant('session'),null);
    assert.equal((await admin('seen',{})).requests.length,0);
    const snapshot=backup(file,path.join(folder,'backups'));
    await admin('remove',{no:reply.no});await reader('avatar',{image:null});await stop();
    await start();await asOwner();
    assert.equal((await applicant('sample',{id:'4'})).role,'author');
    assert.equal((await applicant('me')).request,'');
    assert.equal((await applicant('seen',{})).notes.filter(n=>n.text.includes('已批准')).length,1);
    const saved=await reader('login',login);assert.equal(saved.unread,0);assert.equal(saved.avatar,null);assert.equal(saved.role,'author');
    assert.equal((await reader('me')).drafts,1);assert.equal((await reader('me')).request,'');
    assert.equal((await fetch(origin+url)).status,404);
    assert.equal((await reader('my-comments')).items[0].state,'hidden');
    assert.equal((await admin('moderation')).items[0].state,'hidden');
    assert(!(await reader('seen',{})).notes.some(n=>n.no===reply.no));
    await admin('moderate',{no:c.no,action:'restore'});
    const added=await reader('comment',{post,text:'重启后使用新的评论编号'});assert(added.no>reply.no);
    await stop();await start(snapshot);
    assert.equal((await reader('login',login)).avatar,url);
    assert((await reader('seen',{})).notes.some(n=>n.no===reply.no));
    assert.equal((await reader('my-comments')).items.length,1);
    console.log('SQLite restarts, identity, roles, avatar, applications, notes, moderation, atomic rollback and online snapshot restore passed');
  }finally{
    await stop();
    // Only remove this run's private, uniquely created test directory.
    const target=fs.realpathSync(folder);
    assert.equal(path.dirname(target),fs.realpathSync(parent));assert.match(path.basename(target),/^restart-[A-Za-z0-9]+$/);
    fs.rmSync(target,{recursive:true,maxRetries:3});
  }
}
async function makeAvatar(){
  const browser=await require('playwright').chromium.launch({channel:'msedge'});
  try{
    const page=await browser.newPage();
    return await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=256;return c.toDataURL()});
  }finally{await browser.close()}
}
