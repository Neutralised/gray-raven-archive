const fs=require('node:fs');
const path=require('node:path');
const pattern=/^auto-(\d{13})-[a-zA-Z0-9]{6}\.sqlite$/;
const poll=15*60000;
function settings(env){
  const home=path.resolve(env.GRAY_DATA||'.gray');
  const folder=path.resolve(env.GRAY_BACKUPS||path.join(home,'community-site-backups'),'auto');
  const hours=Number(env.GRAY_BACKUP_HOURS??24),keep=Number(env.GRAY_BACKUP_KEEP??7);
  if(!Number.isInteger(hours)||hours<1||hours>720||!Number.isInteger(keep)||keep<1||keep>365)
    throw Error('请核对备份间隔和保留数量');
  return {source:path.join(home,'community-site','community.sqlite'),folder,interval:hours*3600000,keep};
}
function snapshots(folder){
  if(!fs.existsSync(folder))return [];
  if(!fs.lstatSync(folder).isDirectory())throw Error('自动备份位置应为独立目录');
  return fs.readdirSync(folder,{withFileTypes:true})
    .filter(entry=>entry.isFile()&&pattern.test(entry.name))
    .map(entry=>entry.name).sort().reverse();
}
function summary({folder,interval},now=Date.now()){
  const files=snapshots(folder);
  if(!files.length)return {state:'missing'};
  const last=Number(pattern.exec(files[0])[1]);
  if(last>now||!fs.statSync(path.join(folder,files[0])).size)throw Error('请检查快照及系统时间');
  return {state:now-last>interval+poll?'stale':'ok',last,count:files.length};
}
module.exports={pattern,poll,settings,snapshots,summary};
