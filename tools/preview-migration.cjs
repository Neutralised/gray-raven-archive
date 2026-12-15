// Local rehearsal only. No old application code, accounts or generated HTML are served.
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {originalBuild}=require('../theme/legacy.cjs');
const {importHexo,hash}=require('../theme/content.cjs');
const {openStore,check}=require('../server/store.cjs');
const {createServer}=require('../server/app.cjs');
const {community}=require('../server/community-routes.cjs');
const {openPreview}=require('./preview-community.cjs');
const root=path.resolve(__dirname,'../.gray');
function configuration({title,ownerName}){
  const addon={id:'migration-review-v1',open:(store,fresh)=>openPreview(store,fresh,{examples:false,ownerName})};
  return {owner:'1',team:true,addon,title,ownerName};
}
function digest(store,posts){
  const pages=store.site();
  const links=posts.map(p=>store.redirect(p.legacy.route));
  check(links.every((link,i)=>link==='/posts/'+posts[i].id+'/'&&pages.has(link.slice(1)+'index.html')),'历史地址未正确映射');
  return hash(JSON.stringify([links,[...pages].map(([file,body])=>[file,hash(body)])]));
}
function metadata(folder){
  const settings=fs.readFileSync(path.join(folder,'_config.yml'),'utf8');
  return {title:settings.match(/^title:[ \t]*(.+)$/m)?.[1].trim()||'灰域档案',
    ownerName:settings.match(/^author:[ \t]*(.+)$/m)?.[1].trim().slice(0,16)||'站长'};
}
function rehearse(folder){
  const start=performance.now();
  const legacy=originalBuild(path.join(folder,'public'));
  const {posts,skipped}=importHexo(folder,{legacy});
  const approved=posts.filter(post=>post.legacy);
  check(approved.length,'未找到能与旧站公开页面核对的文章');
  const {title,ownerName}=metadata(folder);
  fs.mkdirSync(root,{recursive:true,mode:0o700});
  const dir=fs.mkdtempSync(path.join(root,'migration-'));
  const snapshot=path.join(dir,'snapshot.sqlite'),trial=path.join(dir,'trial.sqlite'),filename=path.join(dir,'review.sqlite');
  const config=configuration({title,ownerName});
  const initial=openStore({...config,filename:trial,seed:approved});
  let expected;
  try{expected=digest(initial,approved)}finally{initial.close()}
  const db=new DatabaseSync(trial,{readOnly:true});
  try{db.prepare('VACUUM INTO ?').run(snapshot)}finally{db.close()}
  // Withdraw one post in the disposable database, then restore into a fresh file.
  const changed=openStore({...config,filename:trial});
  try{
    const {id,legacy}=approved[0];
    changed.change(changed.member('1'),{action:'withdraw',targets:[{id,version:1}]});
    check(!changed.redirect(legacy.route)&&!changed.site().has('posts/'+id+'/index.html'),'撤回校验失败');
  }finally{changed.close()}
  fs.copyFileSync(snapshot,filename,fs.constants.COPYFILE_EXCL);
  const copy=new DatabaseSync(filename,{readOnly:true});
  try{
    check(copy.prepare('PRAGMA integrity_check').get().integrity_check==='ok'&&!copy.prepare('PRAGMA foreign_key_check').get(),'快照校验失败');
  }finally{copy.close()}
  const restored=openStore({...config,filename});
  try{check(digest(restored,approved)===expected,'恢复后的公开页面或历史链接不一致')}finally{restored.close()}
  const result={title,ownerName,excluded:skipped.length,unmatched:posts.length-approved.length,imported:approved.length,
    elapsed:Math.round(performance.now()-start),bytes:fs.statSync(snapshot).size,checksum:expected};
  fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(result,null,2),{flag:'wx'});
  return dir;
}
function review(dir,port){
  const filename=path.join(dir,'review.sqlite');
  check(fs.existsSync(filename),'找不到演练副本');
  const summary=JSON.parse(fs.readFileSync(path.join(dir,'report.json'),'utf8'));
  return createServer({...configuration(summary),filename,origin:'http://127.0.0.1:'+port},{},(store,login)=>{
    const account=community(store,login,{prefix:'/review/',flags:'data-persistent',
      sample(id){check(['1','2','3','4'].includes(id));return store.extension.accounts.account(id)}});
    return {...account,handles:route=>route==='/migration/'||account.handles(route),handle(ctx){
      if(ctx.route!=='/migration/')return account.handle(ctx);
      check(!ctx.post,'请求方法不正确',405);
      ctx.send('report.html',require('./migration-report.cjs')(store,summary));
    }};
  });
}
function accountsReview(input,port){
  let dir,settings,posts;
  if(/^hexo-accounts-[a-zA-Z0-9]{6}$/.test(input)){
    dir=path.join(root,input);
    check(fs.existsSync(path.join(dir,'community.sqlite')),'找不到账号联调副本。');
    settings=JSON.parse(fs.readFileSync(path.join(dir,'site.json'),'utf8'));
  }else{
    posts=require('./deploy-community.cjs').migrationSource(input);
    settings=metadata(input);
    fs.mkdirSync(root,{recursive:true,mode:0o700});
    dir=fs.mkdtempSync(path.join(root,'hexo-accounts-'));
    fs.writeFileSync(path.join(dir,'site.json'),JSON.stringify(settings),{flag:'wx'});
  }
  const server=require('./preview-accounts.cjs').preview(port,path.join(dir,'community.sqlite'),true,{...settings,posts});
  return {server,dir};
}
if(require.main===module){
  const [input,resume]=process.argv.slice(2);
  check(input&&(input!=='--resume'||/^migration-[a-zA-Z0-9]{6}$/.test(resume)),'用法 node tools/preview-migration.cjs Hexo目录 或 --resume migration-xxxxxx');
  const accounts=input==='--accounts',port=accounts?8803:8800;
  let server,dir;
  if(accounts){
    check(resume,'用法 node tools/preview-migration.cjs --accounts Hexo目录 或 hexo-accounts-xxxxxx');
    ({server,dir}=accountsReview(resume,port));
  }else{
    dir=input==='--resume'?path.join(root,resume):rehearse(path.resolve(input));
    server=review(dir,port);
  }
  server.listen(port,'127.0.0.1',()=>console.log((accounts?'本机账号联调 · 模拟邮件和 GitHub http://127.0.0.1:8803/':'本机迁移核对 http://127.0.0.1:8800/migration/')+
    '\n继续使用此副本 node tools/preview-migration.cjs '+(accounts?'--accounts ':'--resume ')+path.basename(dir)));
  process.once('SIGINT',()=>server.close());process.once('SIGTERM',()=>server.close());
}
module.exports={rehearse,review,accountsReview};
