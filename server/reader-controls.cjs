// Restricted operator utility. Only reader accounts in the phone-enabled community are eligible.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const {check}=require('./store.cjs');
function controls({db,one}){
  db.exec(`CREATE TABLE IF NOT EXISTS reader_controls(
    account INTEGER PRIMARY KEY REFERENCES accounts(id), state TEXT NOT NULL,
    changed INTEGER NOT NULL,reason TEXT NOT NULL)`);
  return (id,created)=>{
    if(!id||id==='1')return 'normal';
    const row=one('SELECT state,changed FROM reader_controls WHERE account=?',id);
    if(row&&created!==undefined&&created<=row.changed&&row.state==='normal')return 'expired';
    return row?.state||'normal';
  };
}
function operate(db,id,state,reason,confirm){
  check(typeof id==='string'&&/^[1-9]\d{0,14}$/.test(id)&&id!=='1','仅处理普通读者账号。');
  check(['normal','limited','blocked','closed','unbind'].includes(state),'未知操作。');
  check(['abuse','spam','privacy','danger','appeal','request'].includes(reason),'请指定处置事由。');
  const erase=['closed','unbind'].includes(state);
  check(!erase||(confirm===`confirm-${id}`&&reason==='request'),'须核实本人申请并确认编号。');
  const get=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  db.exec('BEGIN IMMEDIATE');
  try{
    check(get("SELECT 1 FROM settings WHERE key='phone_registration'")&&get('SELECT 1 FROM accounts WHERE id=?',id)&&
      !get('SELECT 1 FROM members WHERE id=?',id)&&!get("SELECT 1 FROM articles WHERE json_extract(data,'$.owner')=?",id),'仅处理手机站点无文章的读者账号。');
    const prior=get('SELECT state FROM reader_controls WHERE account=?',id)?.state||'normal';
    check(prior!=='closed'&&(!erase||prior==='normal'),'请先核实当前处置状态。');
    if(state==='unbind')check(run('DELETE FROM verified_phones WHERE account=?',id).changes,'该账号没有绑定号码。');
    if(state==='closed'){
      run(`INSERT INTO moderation_evidence(at,actor,action,no,author,published,post,generation,reply,body,reports)
        SELECT ?,1,'close',no,account,at,post,generation,reply,text,'[]' FROM comments WHERE account=?`,Date.now(),id);
      run('DELETE FROM notes WHERE id IN (SELECT note FROM likes WHERE account=?) OR no IN (SELECT no FROM comments WHERE account=?) OR recipient=?',id,id,id);
      run('DELETE FROM likes WHERE account=? OR no IN (SELECT no FROM comments WHERE account=?)',id,id);
      for(const table of ['comments','avatars','applications','github_accounts','verified_phones','submissions'])run(`DELETE FROM ${table} WHERE account=?`,id);
      run("DELETE FROM image_usage WHERE account=? AND kind='avatar'",id);
      run("UPDATE accounts SET handle=?,name='已注销',digest=NULL,salt=NULL WHERE id=?",'@closed-'+id,id);
    }
    run('INSERT OR REPLACE INTO reader_controls VALUES(?,?,?,?)',id,state==='unbind'?'normal':state,Date.now(),reason);
    run('INSERT INTO security_events(at,request,actor,operation,status,target) VALUES(?,?,NULL,?,200,?)',Date.now(),randomUUID(),'operator.'+state+'.'+reason,id);
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error}
}
if(require.main===module){
  let db;
  try{
    const {filename}=require('./community-site.cjs').deployment(process.env);
    check(require('node:fs').existsSync(filename),'数据库不存在。');
    db=new DatabaseSync(filename);operate(db,...process.argv.slice(2));console.log('已记录并应用处置。');
  }catch(e){console.error(e.status?e.message:'未完成，请检查站点与数据库配置。');process.exitCode=1}finally{db?.close()}
}
module.exports={controls,operate};
