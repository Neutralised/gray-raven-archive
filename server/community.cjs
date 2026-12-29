// Optional community store. All compound operations use the article database's transaction.
const fs=require('node:fs');
const path=require('node:path');
const {check}=require('./store.cjs');
const previewId='community-preview-v1',accountPreviewId='account-preview-v1',siteId='community-site-v1';
function openCommunity(store,fresh,preset){
  const policy=require('./site-policy.cjs').openPolicy(store,preset);
  const {db,one,query,run,atomic,member,setMember}=store;
  if(fresh)db.exec(fs.readFileSync(path.join(__dirname,'community.sql'),'utf8'));
  db.exec(`CREATE TABLE IF NOT EXISTS archive_background (
    id INTEGER PRIMARY KEY CHECK(id=1), version TEXT NOT NULL, wide BLOB NOT NULL, tall BLOB NOT NULL)`);
  const backgroundVersion=()=>one('SELECT version FROM archive_background WHERE id=1')?.version||'';
  const background=(version,shape)=>one(shape==='wide'?
    'SELECT wide AS data FROM archive_background WHERE version=?':
    'SELECT tall AS data FROM archive_background WHERE version=?',version)?.data;
  function saveBackground(previous,image){
    return atomic(()=>{
      check(previous===backgroundVersion(),'背景已被更新，请刷新后重新选择。',409);
      if(image)run('INSERT OR REPLACE INTO archive_background VALUES(1,?,?,?)',image.version,image.wide,image.tall);
      else run('DELETE FROM archive_background');
      return {version:backgroundVersion()};
    });
  }
  const owner=member('1');
  run('DELETE FROM submissions WHERE at<=?',Date.now()-60000);
  const account=id=>id&&one('SELECT id,name,avatar FROM profiles WHERE uid=?',id);
  const credentials=handle=>one('SELECT CAST(id AS TEXT) AS id,handle,salt,digest FROM accounts WHERE handle=?',handle);
  const avatar=url=>one('SELECT data FROM avatars WHERE url=?',url)?.data;
  function saveAvatar(id,image){
    atomic(()=>{
      store.quota.avatar(id,image?.data.length);
      if(!image)run('DELETE FROM avatars WHERE account=?',id);
      else run('INSERT INTO avatars VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET url=excluded.url,data=excluded.data',id,image.url,image.data);
    });
  }
  function notify(id,message){
    const {kind='system',no=null,text=null}=typeof message==='string'?{text:message}:message;
    run('INSERT INTO notes(recipient,at,kind,no,text) VALUES(?,?,?,?,?)',id,Date.now(),kind,no,text);
  }
  function register(handle,name,salt,digest,onCreated){
    return atomic(()=>{
      // Recheck after asynchronous scrypt while holding the database write lock.
      check(!credentials(handle),'该账号已注册',409);
      const id=String(run('INSERT INTO accounts(handle,name,salt,digest) VALUES(?,?,?,?)',handle,name,salt,digest).lastInsertRowid);
      check(!member(id),'账号与现有成员冲突。',409);
      onCreated?.(id);
      notify(id,'注册成功。你可以在个人主页完善资料。');
      return account(id);
    });
  }
  function rename(id,name){
    atomic(()=>{
      run('UPDATE accounts SET name=? WHERE id=?',name,id);
      const role=member(id);
      if(role&&role.id!==owner.id)setMember(owner,{...role,name});
    });
  }
  const pending=()=>query("SELECT p.id,p.name,p.avatar,a.body AS text FROM applications a JOIN profiles p ON p.uid=a.account WHERE a.state='pending' ORDER BY a.id LIMIT 20");
  const request=id=>one("SELECT body FROM applications WHERE account=? AND state='pending'",id)?.body||'';
  function apply(id,body){
    atomic(()=>{
      check(!member(id));
      if(body===null){
        check(run("UPDATE applications SET state='withdrawn',decided=? WHERE account=? AND state='pending'",Date.now(),id).changes,'申请已处理或已撤回',409);
      }else{
        check(!request(id),'已经提交申请',409);
        run("INSERT INTO applications(account,body,created,state) VALUES(?,?,?,'pending')",id,body,Date.now());
      }
    });
  }
  function resolve(id,approve){
    check(run("UPDATE applications SET state=?,decided=? WHERE account=? AND state='pending'",approve?'approved':'rejected',Date.now(),id).changes,'申请已处理或已撤回',409);
    notify(id,approve?'站长已批准写作申请。现在可以从头像菜单进入写作台，投稿后由编辑审核。':'本次写作申请未通过，你可以补充写作方向后重新申请。');
  }
  function decide(actor,id,approve){
    check(actor===owner.id);check(typeof id==='string'&&typeof approve==='boolean','申请参数无效',400);
    atomic(()=>{
      const applicant=account(id);check(applicant?.id===id&&!member(id),'申请已处理或已撤回',409);
      resolve(id,approve);
      if(approve)setMember(owner,{id,name:applicant.name,role:'author'});
    });
  }
  // Also reconcile role changes made directly in the studio.
  function onMemberChange({id,role}){
    check(typeof id==='string'&&account(id)?.id===id,'请先注册该账号，再授予权限。',400);
    if(role!=='revoke'&&request(id))resolve(id,true);
  }
  function stats(id){
    return one(`SELECT COUNT(*) FILTER (WHERE json_type(data,'$.preview')='object') AS published,
      COUNT(*) FILTER (WHERE json_type(data,'$.preview')='null') AS drafts FROM articles
      WHERE json_extract(data,'$.owner')=? AND json_extract(data,'$.deleted')=0`,id);
  }
  return {backgroundVersion,background,saveBackground,policy,account,credentials,avatar,saveAvatar,notify,register,rename,pending,request,apply,decide,onMemberChange,stats,
    unread:id=>one('SELECT COUNT(*) AS n FROM notes WHERE recipient=? AND unread=1',id).n,
    pendingCount:()=>one("SELECT COUNT(*) AS n FROM applications WHERE state='pending'").n};
}
module.exports={openCommunity,previewId,accountPreviewId,siteId};
