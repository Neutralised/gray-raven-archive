const path=require('node:path');
const {check}=require('./check.cjs');
const {originalBuild}=require('./legacy.cjs');
const {importHexo}=require('./content.cjs');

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
module.exports={migrationSource};
