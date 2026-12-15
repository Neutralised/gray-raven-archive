// Site-wide policy is independent of the article catalog and survives restarts and backups.
const {randomBytes,createHash}=require('node:crypto');
const {check}=require('./store.cjs');
const defaults={registration:'open',github:'linked',comments:'members',applications:true,indexing:true,maintenance:false};
const dev={...defaults,registration:'closed',applications:false,indexing:false};
const key='community.policy.v1';
const digest=value=>createHash('sha256').update(value).digest('hex');
function openPolicy({db,one,run,atomic},preset){
  const initial=preset==='dev'?dev:defaults;
  run('INSERT OR IGNORE INTO settings VALUES(?,?)',key,JSON.stringify({...initial,revision:1}));
  db.exec('CREATE TABLE IF NOT EXISTS signup_invites(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL)');
  const read=db.prepare('SELECT value FROM settings WHERE key=?');
  const current=()=>JSON.parse(read.get(key).value);
  function save(input){
    return atomic(()=>{
      const prior=current();
      check(input?.revision===prior.revision,'设置已在别处更新，请重新读取后再保存。',409);
      const {registration,github,comments,applications,indexing,maintenance}=input;
      check(Object.keys(input).every(k=>Object.hasOwn(prior,k))&&['open','invite','closed'].includes(registration)&&
        ['linked','owner'].includes(github)&&['members','closed'].includes(comments)&&
        [applications,indexing,maintenance].every(value=>typeof value==='boolean'),'请检查站点设置。',400);
      const next={registration,github,comments,applications,indexing,maintenance,revision:prior.revision+1};
      if(registration!=='invite')run('DELETE FROM signup_invites');
      run('UPDATE settings SET value=? WHERE key=?',JSON.stringify(next),key);
      run('INSERT INTO events VALUES(?,?,?,?)',new Date().toISOString(),'1','site-settings',String(next.revision));
      return next;
    });
  }
  function invite(revision){
    return atomic(()=>{
      const p=current();
      check(p.registration==='invite'&&p.revision===revision,'请先保存邀请制设置。',409);
      const now=Date.now(),code=randomBytes(15).toString('base64url'),expires=now+86400000;
      run('DELETE FROM signup_invites WHERE expires<=?',now);
      check(one('SELECT COUNT(*) AS n FROM signup_invites').n<100,'可用邀请码已达上限。',429);
      run('INSERT INTO signup_invites VALUES(?,?)',digest(code),expires);
      return {code,expires};
    });
  }
  // Check again inside the account creation transaction, after password processing.
  function checkJoin(code,consume=false){
    const p=current();
    check(!p.maintenance&&p.registration!=='closed','本站暂未开放注册。');
    if(p.registration!=='invite')return;
    const valid=typeof code==='string'&&code.trim().length===20&&digest(code.trim());
    check(valid&&one('SELECT 1 FROM signup_invites WHERE digest=? AND expires>?',valid,Date.now()),'邀请码无效、已使用或已过期。',400);
    if(consume)run('DELETE FROM signup_invites WHERE digest=?',valid);
  }
  return {current,save,invite,checkJoin};
}
module.exports={openPolicy};
