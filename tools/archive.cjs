const fs=require('node:fs');
const path=require('node:path');
const {openStore}=require('../server/store.cjs');
const {importHexo}=require('../theme/content.cjs');
const env=process.env;
const [command,folder]=process.argv.slice(2);
const data=path.resolve(env.GRAY_DATA||'.gray');
const filename=path.join(data,'archive.sqlite');
if(!['check','import','export'].includes(command)||!folder)throw Error('用法 node tools/archive.cjs check|import|export 目录');
if(command!=='export'){
  const {posts,skipped}=importHexo(folder);
  console.log(`可导入 ${posts.length} 篇，排除 ${skipped.length} 篇。`);
  if(command==='import'){
    if(fs.existsSync(filename))throw Error('仅允许导入空目录，现有文章不会被覆盖');
    fs.mkdirSync(data,{recursive:true,mode:0o700});
    openStore({filename,owner:env.GRAY_OWNER,ownerName:env.GRAY_NAME,seed:posts}).close();
  }
}else{
  if(!fs.existsSync(filename))throw Error('找不到文章库');
  const store=openStore({filename,owner:env.GRAY_OWNER,title:env.GRAY_TITLE});
  try{
    // Write into a new directory every time, so withdrawn files cannot linger.
    fs.mkdirSync(folder);
    // An offline snapshot has no reader service. Omit password-protected online articles entirely.
    const posts=store.published().filter(post=>!post.protected);
    const snapshot=require('../theme/render.cjs').buildPublic(posts,{title:env.GRAY_TITLE});
    for(const [name,content] of snapshot){
      const file=path.join(folder,name);
      fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content,{flag:'wx'});
    }
    console.log(`已导出 ${posts.length} 篇公开文章`);
  }finally{store.close()}
}
