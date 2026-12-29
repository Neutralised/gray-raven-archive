// Emit only the theme's public render map into a NEW, independently verifiable release.
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {check}=require('../theme/check.cjs');
const {delivery,fontPolicy}=require('../theme/http-assets.cjs');
const {hash,importHexo}=require('../theme/content.cjs');
const {legacyPath}=require('../theme/legacy.cjs');
const {buildStatic,isThemeAsset}=require('../theme/render.cjs');
const {migrationSource}=require('../theme/migration.cjs');
const home=path.resolve(__dirname,'../.gray');
const headers=`/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY

/katex/fonts/*
  Cache-Control: ${fontPolicy}
/shared/vendor/fonts/*
  Cache-Control: ${fontPolicy}
`+['/','/posts/*','/catalog.js','/search.json','/blog/*','/shared/*.js','/shared/*.css','/art/*','/media/*']
  .map(route=>route+'\n  Cache-Control: public, no-cache\n').join('');
const missing='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>页面未找到</title><main><h1>页面未找到</h1><a href="/">回到首页</a></main></html>';
function fromSite(file){
  const {DatabaseSync}=require('node:sqlite');
  const {siteId}=require('../server/community.cjs');
  const {publishedPosts}=require('../server/store.cjs');
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec('PRAGMA busy_timeout=5000; BEGIN');
    check(db.prepare("SELECT value FROM settings WHERE key='addon'").get()?.value===siteId,'请选择正式社区库或其快照。');
    const posts=publishedPosts(db);
    db.exec('COMMIT');
    return posts;
  }finally{db.close()}
}
function allowed(file){
  return isThemeAsset(file)||['index.html','404.html','_headers','catalog.js','search.json','blog/legacy.js'].includes(file)||
    /^(?:posts\/[a-z0-9-]{1,80}\/index\.html|art\/albums\/\d{1,18}\.jpg|media\/[a-f0-9]{64}\.(?:jpg|png|webp))$/.test(file)||
    (file.endsWith('/index.html')&&legacyPath(file)===file.slice(0,-10));
}
function verify(dir){
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  const root=path.join(dir,'public'),files=new Map();
  check(manifest.format==='gray-static-v1'&&fs.lstatSync(root).isDirectory(),'发布目录无效。');
  function walk(prefix){
    for(const entry of fs.readdirSync(path.join(root,prefix),{withFileTypes:true})){
      const name=prefix+entry.name;
      if(entry.isDirectory()){walk(name+'/');continue}
      check(entry.isFile()&&allowed(name)&&Object.hasOwn(manifest.files,name),'发布目录含清单外文件或链接。');
      const bytes=fs.readFileSync(path.join(root,name));
      check(hash(bytes)===manifest.files[name],'文件内容与清单不符。');
      files.set(name,bytes);
    }
  }
  walk('');
  check(files.size===Object.keys(manifest.files).length&&['index.html','catalog.js','search.json','404.html','_headers'].every(n=>files.has(n)),
    '发布文件不完整。');
  return files;
}
async function publish(kind,source,{folder=home,title=process.env.GRAY_TITLE,get,log=console.log}={}){
  check(['hexo','source','site'].includes(kind)&&source,'请选择 hexo 旧站目录、source 稿件工程或 site 社区数据库。');
  let posts;
  if(kind==='site')posts=fromSite(path.resolve(source));
  else if(kind==='hexo')posts=migrationSource(path.resolve(source),log);
  else{
    // Explicit opt-in for newly written Markdown without an old public/ build.
    // Do not apply this more permissive fallback to a failed legacy migration.
    const dir=path.resolve(source),archive=path.join(dir,'public');
    const legacy=fs.existsSync(archive)?require('../theme/legacy.cjs').originalBuild(archive):undefined;
    const imported=importHexo(dir,{legacy});
    posts=imported.posts;
    log(`稿件 · 排除 ${imported.skipped.length} 篇，${posts.filter(p=>!p.legacy).length} 篇没有旧址。`);
  }
  check(posts.every(p=>!p.protected&&!p.sealed),'仅可发布公开文章。');
  const pages=await buildStatic(posts,{title},path.join(folder,'albums'),get);
  pages.set('_headers',headers);pages.set('404.html',missing);
  const releases=path.join(folder,'releases');
  fs.mkdirSync(releases,{recursive:true,mode:0o700});
  const stage=fs.mkdtempSync(path.join(releases,'.building-'));
  const dir=path.join(releases,`release-${Date.now()}-${stage.slice(-6)}`);
  const files=Object.create(null);
  let bytes=0;
  for(const [file,data] of pages){
    check(allowed(file),'发现未批准的发布路径。');
    const dest=path.join(stage,'public',file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,data,{flag:'wx'});
    files[file]=hash(data);bytes+=Buffer.byteLength(data);
  }
  const manifest={format:'gray-static-v1',count:posts.length,bytes,files};
  fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify(manifest,null,2));
  verify(stage);
  fs.renameSync(stage,dir);
  log(`构建已校验 · ${posts.length} 篇，${pages.size} 个文件，${bytes} 字节。`);
  log('仅发布此目录中的内容 '+path.join(dir,'public'));
  log('本机预览 node tools/publish-static.cjs preview "'+dir+'"');
  return dir;
}
function preview(dir,port=8804){
  const files=verify(dir),deliver=delivery();
  return http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','no-referrer');
    if(req.headers.host!=='127.0.0.1:'+port){res.writeHead(400);return res.end()}
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end()}
    if(req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
    let file;
    try{file=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname).slice(1)}
    catch{res.writeHead(400);return res.end()}
    if(!file||file.endsWith('/'))file+='index.html';
    else if(files.has(file+'/index.html'))file+='/index.html';
    if(file==='_headers'||!files.has(file)){
      res.writeHead(404,{'Content-Type':'text/html; charset=utf-8'});return res.end(files.get('404.html'));
    }
    try{await deliver(req,res,file,files.get(file),true)}catch{res.writeHead(500,{'Cache-Control':'no-store'});res.end()}
  });
}
async function main([command,source,extra,...rest]){
  check(source&&!rest.length&&(command==='preview'||extra===undefined),'用法 hexo 旧站目录 | source 稿件工程 | site 数据库 | verify 发布目录 | preview 发布目录 [端口]');
  if(command==='verify')return console.log('发布校验通过 · '+verify(source).size+' 个文件。');
  if(command!=='preview')return publish(command,source);
  const port=Number(extra??8804);
  check(Number.isInteger(port)&&port>0&&port<65536,'端口无效。');
  const server=preview(source,port);
  server.once('error',()=>{console.error('无法监听，请检查端口。');process.exitCode=1});
  server.listen(port,'127.0.0.1',()=>console.log('静态阅读版 http://127.0.0.1:'+port+'/'));
}
if(require.main===module)main(process.argv.slice(2)).catch(error=>{
  console.error(error.status?error.message:'发布失败，请检查来源、磁盘空间及发布清单。');process.exitCode=1;
});
module.exports={publish,preview,verify};
