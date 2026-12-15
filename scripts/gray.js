// Install the repository as themes/gray-archive. Restrict the generated routes
// to approved HTML, assets and indexes, including when other plugins are present.
const {importHexo}=require('../theme/content.cjs');
const {buildStatic}=require('../theme/render.cjs');
let site;
hexo.extend.generator.register('gray-archive',async function(locals){
  const allowed=new Set(locals.posts.toArray().map(post=>post.source.replaceAll('\\','/')));
  const archive=this.config.gray_legacy_dir;
  const legacy=archive?require('../theme/legacy.cjs').originalBuild(require('node:path').resolve(this.base_dir,archive)):undefined;
  const {posts,skipped}=importHexo(this.base_dir,{allowed,allowSealed:true,sourceDir:this.config.source_dir,legacy});
  this.log.info('Gray Archive: %d public, %d excluded',posts.length,skipped.length);
  for(const post of posts)if(post.sealed)post.blurred=await require('../theme/locked-cover.cjs').lockedCover(post);
  site=await buildStatic(posts,this.config,require('node:path').join(this.base_dir,'.gray','albums'));
  return [...site].map(([path,data])=>({path,data}));
});
hexo.extend.filter.register('after_generate',function(){
  if(!site)throw Error('Gray Archive failed to generate');
  for(const file of this.route.list())if(!site.has(file))this.route.remove(file);
  for(const [file,data] of site)this.route.set(file,data);
},1000);
