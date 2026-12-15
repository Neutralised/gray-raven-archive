// Index only logical image sizes. Never scan article bodies or fetch blobs on a profile visit.
const {hash}=require('../theme/content.cjs');
function imageQuota({db,one,run,check},limit){
  check(Number.isSafeInteger(limit)&&limit>0,'图片额度必须是正整数字节数',400);
  function record(account,kind,ref,slot,src){
    if(!src)return run('DELETE FROM image_usage WHERE account=? AND kind=? AND ref=? AND slot=?',account,kind,ref,slot);
    const size=typeof src==='number'?src:Buffer.byteLength(src.slice(src.indexOf(',')+1),'base64');
    const digest=kind==='cover'?hash(src):ref;
    run('INSERT OR REPLACE INTO image_usage VALUES(?,?,?,?,?,?)',account,kind,ref,slot,digest,size);
  }
  function usage(id){
    const result={limit,used:0,media:0,avatar:0,cover:0};
    const rows=db.prepare(`SELECT kind,SUM(bytes) AS size FROM (
      SELECT kind,ref,digest,MAX(bytes) AS bytes FROM image_usage WHERE account=? GROUP BY kind,ref,digest
    ) GROUP BY kind`).all(id);
    for(const {kind,size} of rows){result[kind]=size;result.used+=size}
    return result;
  }
  function guard(id,update){
    const before=usage(id).used;
    update();
    // An existing archive can exceed a newly lowered limit. Still allow replacements that free space.
    check(usage(id).used<=Math.max(limit,before),'图片空间不足，请缩小图片或联系站长调整额度',413);
  }
  function current(row){
    for(const slot of ['working','preview'])record(row.owner,'cover',row.working.id,slot,row[slot]?.image?.src);
  }
  function sync(row,old,changed){
    if(!changed&&row.working.image?.src===old?.working.image?.src&&row.preview?.image?.src===old?.preview?.image?.src)return;
    const {owner,working:{id}}=row;
    guard(owner,()=>{
      current(row);
      if(changed){
        if(old.working.image)record(owner,'cover',id,String(old.version),old.working.image.src);
        run(`DELETE FROM image_usage WHERE account=? AND kind='cover' AND ref=? AND slot NOT IN ('working','preview')
          AND slot NOT IN (SELECT CAST(version AS TEXT) FROM history WHERE id=?)`,owner,id,id);
      }
    });
  }
  function init(){
    if(one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='image_usage'"))return;
    db.exec(`CREATE TABLE image_usage(account TEXT,kind TEXT,ref TEXT,slot TEXT,digest TEXT,bytes INTEGER,
      PRIMARY KEY(account,kind,ref,slot)) WITHOUT ROWID`);
    for(const row of db.prepare('SELECT creator,name,src FROM media').iterate())record(row.creator,'media',row.name,'',row.src);
    for(const row of db.prepare('SELECT data FROM articles').iterate())current(JSON.parse(row.data));
    for(const row of db.prepare(`SELECT h.id,h.version,json_extract(a.data,'$.owner') AS owner,json_extract(h.data,'$.image.src') AS src
      FROM history h JOIN articles a ON h.id=a.id WHERE json_type(h.data,'$.image')='object'`).iterate())record(row.owner,'cover',row.id,String(row.version),row.src);
    if(one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='avatars'")){
      for(const row of db.prepare('SELECT account,length(data) AS size FROM avatars').iterate())record(String(row.account),'avatar','','',row.size);
    }
  }
  return {init,usage,sync,
    purge:(owner,id)=>run("DELETE FROM image_usage WHERE account=? AND kind='cover' AND ref=?",owner,id),
    avatar:(id,bytes)=>guard(id,()=>record(id,'avatar','','',bytes)),
    media:(id,name,src)=>guard(id,()=>record(id,'media',name,'',src))};
}
module.exports={imageQuota};
