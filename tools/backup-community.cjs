// A self-contained SQLite snapshot also includes changes still in the live WAL.
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {previewId,accountPreviewId,siteId}=require('../server/community.cjs');
function backup(source,folder,expected=previewId){
  const live=new DatabaseSync(source,{readOnly:true});
  let destination;
  try{
    try{
      live.exec('PRAGMA busy_timeout=5000');
      const kind=live.prepare("SELECT value FROM settings WHERE key='addon'").get()?.value;
      if(![previewId,accountPreviewId,siteId].includes(expected)||kind!==expected)
        throw Error(expected===previewId?'默认仅可备份社区审阅数据库':'数据库与当前备份模式不匹配');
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
    fs.chmodSync(destination,0o600);
    return destination;
  }catch(error){
    if(destination){
      for(const suffix of ['','-wal','-shm','-journal'])fs.rmSync(destination+suffix,{force:true});
      fs.rmdirSync(path.dirname(destination));
    }
    throw error;
  }
}
if(require.main===module){
  const mode=process.argv[2];
  if(process.argv.length>3||(mode&&!['--accounts','--site'].includes(mode)))throw Error('用法 node tools/backup-community.cjs [--accounts|--site]');
  const isSite=mode==='--site';
  const home=isSite?path.resolve(process.env.GRAY_DATA||'.gray'):path.resolve(__dirname,'../.gray');
  const [kind,folder,output]=isSite?[siteId,'community-site','community-site-backups']:
    mode?[accountPreviewId,'account-preview','account-preview-backups']:[previewId,'community-preview','community-backups'];
  console.log(backup(path.join(home,folder,'community.sqlite'),path.join(home,output),kind));
}
module.exports={backup};
