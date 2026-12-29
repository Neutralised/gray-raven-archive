// Independent process. No OAuth, SMTP or network access is required.
const fs=require('node:fs');
const path=require('node:path');
const {siteId}=require('../server/community.cjs');
const {backup}=require('./backup-community.cjs');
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
function rotate(options,mode='due',now=Date.now()){
  if(mode==='status'){
    if(summary(options,now).state!=='ok')throw Error('近期没有可用快照');
    return;
  }
  const {source,folder,interval,keep}=options;
  const prior=snapshots(folder);
  const age=prior.length?now-Number(pattern.exec(prior[0])[1]):Infinity;
  if(age<0)throw Error('请检查系统时间');

  if(mode==='due'&&age<interval)return;
  if(!['once','due'].includes(mode))throw Error('备份命令无效');
  // Only a closed snapshot that passed both SQLite checks enters the retention set.
  const file=backup(source,folder,siteId),stage=path.dirname(file);
  const target=path.join(folder,`auto-${now}-${stage.slice(-6)}.sqlite`);
  if(fs.existsSync(target))throw Error('已有同名快照');
  fs.renameSync(file,target);
  fs.rmdirSync(stage);
  for(const name of prior.slice(keep-1))fs.unlinkSync(path.join(folder,name));
  return target;
}
if(require.main===module){
  const mode=process.argv[2];
  function tick(){
    try{
      const result=rotate(settings(process.env),mode==='watch'?'due':mode);
      if(result)console.log('自动快照已校验',path.basename(result));
      else if(mode==='status')console.log('自动快照在有效期内。');
    }catch{
      console.error('自动快照检查或轮换失败，请核对配置、社区库、系统时间和磁盘空间。');
      if(mode!=='watch')process.exitCode=1;
    }
  }
  if(!['once','watch','status'].includes(mode))throw Error('请选择 once、watch 或 status');
  tick();
  if(mode==='watch')setInterval(tick,poll);
}
module.exports={settings,rotate,snapshots,summary};
