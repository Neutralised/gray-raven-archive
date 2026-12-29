// Independent process. No OAuth, SMTP or network access is required.
const fs=require('node:fs');
const path=require('node:path');
const {siteId}=require('../server/community.cjs');
const {backup}=require('./backup-community.cjs');
const {pattern,poll,settings,snapshots,summary}=require('../server/backups.cjs');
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
