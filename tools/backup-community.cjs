// A self-contained SQLite snapshot also includes changes still in the live WAL.
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {previewId}=require('../server/community.cjs');
function backup(source,folder){
  const live=new DatabaseSync(source,{readOnly:true});
  let destination;
  try{
    const kind=live.prepare("SELECT value FROM settings WHERE key='addon'").get()?.value;
    if(kind!==previewId)throw Error('仅可备份社区审阅数据库');
    fs.mkdirSync(folder,{recursive:true,mode:0o700});
    const timestamp=new Date().toISOString().replace(/[:.]/g,'-');
    destination=path.join(fs.mkdtempSync(path.join(folder,timestamp+'-')),'community.sqlite');
    live.prepare('VACUUM INTO ?').run(destination);
  }finally{live.close()}
  const copy=new DatabaseSync(destination,{readOnly:true});
  try{
    if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||copy.prepare('PRAGMA foreign_key_check').get())
      throw Error('快照完整性校验失败，请勿使用该副本。');
  }finally{copy.close()}
  return destination;
}
if(require.main===module){
  const home=path.resolve(__dirname,'../.gray');
  console.log(backup(path.join(home,'community-preview/community.sqlite'),path.join(home,'community-backups')));
}
module.exports={backup};
