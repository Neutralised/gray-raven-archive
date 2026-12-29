// Offline provisioning for the B+ entry point. Never open an existing site for writing.
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {deployment,siteStore}=require('../server/community-site.cjs');
const {siteId}=require('../server/community.cjs');
const {openStore,check}=require('../server/store.cjs');
const {originalBuild}=require('../theme/legacy.cjs');
const {importHexo}=require('../theme/content.cjs');

function migrationSource(folder,log=console.log){
  let result;
  try{
    const legacy=originalBuild(path.join(folder,'public'));
    result=importHexo(folder,{legacy});
  }catch{check(false,'读取旧站失败，请核对 Hexo 依赖、文章标识、source/_posts 和 public 目录。')}
  const {posts,skipped}=result;
  const links=new Set(posts.map(p=>p.legacy?.route).filter(Boolean));
  const anchors=posts.reduce((n,p)=>n+Object.keys(p.legacy?.anchors||{}).length,0);
  log('旧站 · 公开 '+posts.length+' 篇，排除 '+skipped.length+' 篇，旧址 '+links.size+' 条，章节标识 '+anchors+' 个。');
  check(posts.length&&links.size===posts.length,'需要至少一篇公开文章，每篇都要匹配唯一的旧址。');
  return posts;
}
function inspect(filename,options){
  const db=new DatabaseSync(filename,{readOnly:true});
  try{
    const get=(sql,...params)=>db.prepare(sql).get(...params);
    const setting=key=>get('SELECT value FROM settings WHERE key=?',key)?.value;
    check(get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='settings'")&&
      setting('addon')===siteId&&setting('owner')==='1','请选择正式 B+ 社区库或对应的快照。');
    check(get('SELECT 1 FROM github_accounts g JOIN accounts a ON a.id=g.account WHERE a.id=1 AND a.digest IS NULL AND g.subject=?',options.ownerGitHub),
      '社区库的站长与 GRAY_OWNER 不匹配。');
    const marker=setting('phone_registration');
    check(!marker||(options.phone&&require('node:crypto').createHmac('sha256',options.phone.key).update('gray-phone-key-v1').digest('hex')===marker),'需恢复匹配的手机验证配置。');
    check(options.mailer||!setting('verified_registration'),'此站点已启用邮箱验证，请恢复邮件配置。');
    check(get('PRAGMA integrity_check').integrity_check==='ok'&&!get('PRAGMA foreign_key_check'),'社区库完整性或外键校验失败。');
    return ['articles','accounts','comments'].map(table=>get('SELECT COUNT(*) AS n FROM '+table).n);
  }finally{db.close()}
}
function render(options,filename,seed){
  const store=openStore(siteStore({...options,filename,seed}));
  try{
    for(const post of seed||[]){
      const target='/posts/'+post.id+'/';
      check(store.redirect(post.legacy.route)===target&&store.site().has(target.slice(1)+'index.html'),'文章或旧址渲染校验失败。');
    }
  }finally{store.close()}
}
function provision(options,seed,snapshot){
  const target=path.dirname(options.filename),home=path.dirname(target);
  const before=snapshot?inspect(snapshot,options):[seed.length,1,0];
  fs.mkdirSync(home,{recursive:true,mode:0o700});
  const stage=fs.mkdtempSync(path.join(home,'.community-stage-'));
  const file=path.join(stage,'community.sqlite');
  try{
    if(snapshot){
      // Copy a consistent view, including any committed WAL pages. Never upgrade the input file.
      const source=new DatabaseSync(snapshot,{readOnly:true});
      try{source.prepare('VACUUM INTO ?').run(file)}finally{source.close()}
    }
    render(options,file,seed);
    // Restoring a backup must not re-arm a publication cancelled after the snapshot.
    if(snapshot){
      const restored=new DatabaseSync(file);
      try{restored.exec('DELETE FROM publication_queue')}finally{restored.close()}
    }
    const after=inspect(file,options);
    check(after.every((value,i)=>value===before[i]),'文章、账号或评论数量不一致，已中止操作。');
    // Publish the closed database and any SQLite sidecars together on the same filesystem.
    check(!fs.existsSync(target),'目标社区目录已经存在，请指定新的 GRAY_DATA。');
    fs.renameSync(stage,target);
    return after;
  }catch(error){
    for(const suffix of ['','-wal','-shm','-journal'])fs.rmSync(file+suffix,{force:true});
    fs.rmdirSync(stage);
    throw error;
  }
}
function run(args,env=process.env,log=console.log){
  const [command,source]=args;
  check(args.length<=2&&(command==='check'||(['import','restore'].includes(command)&&source)),
    '用法 node tools/deploy-community.cjs check [Hexo目录] | import Hexo目录 | restore 快照文件');
  const options=deployment(env);
  try{require(require.resolve('sharp',{paths:[path.resolve(__dirname,'../server')]}))}
  catch{check(false,'图片处理模块加载失败，请在 server 目录运行 npm ci。')}
  log('本机配置 · 回调地址 '+options.origin+'/auth/callback，监听 '+options.host+':'+options.port+'。');
  log('邮箱验证'+(options.mailer?'已配置 '+options.mailer.provider:'未启用')+'，'+(options.trustProxy?'信任本机反代提供的 X-Real-IP':'按直接连接地址限流')+'。未向外部服务发起验证。');
  const present=fs.existsSync(options.filename);
  if(source)check(!fs.existsSync(path.dirname(options.filename)),'目标社区目录已存在。导入或恢复请使用新的 GRAY_DATA。');
  const posts=source&&command!=='restore'?migrationSource(source,log):undefined;
  let counts;
  if(command==='check'){
    if(present)counts=inspect(options.filename,options);
    else{
      render(options,':memory:',posts);
      log('目标尚无数据库，本次仅在内存中试建。');
    }
  }else{
    counts=provision(options,posts,command==='restore'?source:undefined);
    log(command==='import'?'导入完成。':'快照已恢复至新目录。');
  }
  if(counts)log('社区库校验通过 · 文章记录 '+counts[0]+' 条，账号 '+counts[1]+' 个，评论记录 '+counts[2]+' 条。');
}
if(require.main===module){
  try{run(process.argv.slice(2))}catch(error){
    // Avoid printing environment values, SQL, post text or provider responses.
    console.error(error.status?error.message:'操作失败，请检查数据库、目录权限和磁盘空间。');
    process.exitCode=1;
  }
}
module.exports={run,migrationSource};
