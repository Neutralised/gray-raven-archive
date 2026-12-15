const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const hash=value=>createHash('sha256').update(value).digest('hex');
const validId=id=>typeof id==='string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(id);
function day(value){
  if(value instanceof Date)return [value.getFullYear(),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-');
  return String(value||'').slice(0,10);
}
function raster(data){
  if(!data.length||data.length>2*1024*1024)return;
  if(data.subarray(0,8).toString('hex')==='89504e470d0a1a0a' && data.toString('ascii',12,16)==='IHDR')return 'png';
  if(data.subarray(0,3).toString('hex')==='ffd8ff')return 'jpg';
  if(data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP')return 'webp';
}
function imageData(bytes){
  const ext=raster(bytes);
  if(ext)return {ext,src:`data:image/${ext==='jpg'?'jpeg':ext};base64,${bytes.toString('base64')}`};
}
// Only read the current post's own assets or files explicitly under source/images.
function asset(file,source,ref){
  if(typeof ref!=='string'||!ref||/[:\\?#\0]/.test(ref))return;
  const stem=file.slice(0,-path.extname(file).length);
  const global=ref.startsWith('/images/');
  const base=global?path.join(source,'images'):stem;
  let relative=global?ref.slice(8):ref.replace(/^\.\//,'');
  if(relative.startsWith(path.basename(stem)+'/'))relative=relative.slice(path.basename(stem).length+1);
  if(!/\.(?:png|jpe?g|webp)$/i.test(relative)||relative.split('/').some(s=>!s||s==='.'||s==='..'))return;
  const target=path.resolve(base,relative);
  if(!target.startsWith(base+path.sep)||!fs.existsSync(target)||fs.realpathSync(target)!==target)return;
  const stat=fs.statSync(target);
  if(stat.isFile()&&stat.size<=2*1024*1024)return imageData(fs.readFileSync(target));
}
// Only map image tokens from prose. A literal example in a fence or inline
// code must never import an asset. Skip ambiguous matches within one paragraph.
let imageParser;
function importHtmlImages(body,resolve){
  if(!/<img\s/i.test(body))return body;
  imageParser??=require('../design/shared/markdown.js')({markdownit:require('../design/shared/vendor/markdown-it.min.js')});
  const lines=body.split('\n');
  for(const token of imageParser.parse(body,{})){
    const cover=token.type==='music_open'&&token.meta.cover;
    if(!cover&&(token.type!=='inline'||!token.map))continue;
    const [start,end]=cover?token.meta.coverMap:token.map,refs=new Map();
    for(const child of cover?[cover]:token.children){
      if(child.type!=='image'||!child.meta?.original)continue;
      const key=child.meta.original;
      if(!refs.has(key))refs.set(key,{child,count:0});
      refs.get(key).count++;
    }
    if(!refs.size)continue;
    let block=lines.slice(start,end).join('\n');
    for(const [source,{child,count}] of refs){
      if(block.split(source).length!==count+1)continue;
      const src=resolve(child.attrGet('src'));
      if(src)block=block.replaceAll(source,()=>'<img src="'+src+'" alt="'+imageParser.utils.escapeHtml(child.content)+'">');
    }
    lines[start]=block;
    lines.fill(null,start+1,end);
  }
  return lines.filter(line=>line!==null).join('\n');
}
function names(input){return (Array.isArray(input)?input.flat():[input]).filter(x=>typeof x==='string'||typeof x==='number').map(String)}
function eligible(meta,sealed){
  return typeof meta.title==='string' && meta.title.trim() && !Object.hasOwn(meta,'password') && (sealed||(!meta.encrypt&&!Object.hasOwn(meta,'password_env'))) &&
    !meta.hidden && !meta.private && !meta.draft && (meta.published==null||meta.published===true) &&
    (!meta.visibility||meta.visibility==='public') && (!meta.status||meta.status==='published') && (!meta.layout||meta.layout==='post');
}
function importHexo(folder,{allowed,allowSealed=false,now=new Date(),sourceDir='source',legacy}={}){
  const project=fs.realpathSync(folder);
  const fromHost=createRequire(path.join(project,'package.json'));
  const {parse}=createRequire(fromHost.resolve('hexo'))('hexo-front-matter');
  const source=path.resolve(project,sourceDir),base=path.join(source,'_posts');
  if(!base.startsWith(project+path.sep)||fs.realpathSync(base)!==base)throw Error('文章目录必须位于项目内，且不能是链接');
  const posts=[],skipped=[],ids=new Set();
  function walk(dir){
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      if(entry.name.startsWith('.')||entry.name.startsWith('_')||entry.isSymbolicLink())continue;
      const file=path.join(dir,entry.name);
      if(entry.isDirectory()){walk(file);continue}
      if(!entry.isFile()||!(/\.md(?:own|x|arkdown)?$|\.markdown$/i.test(entry.name)))continue;
      const key=path.relative(source,file).split(path.sep).join('/');
      const meta=parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').replaceAll('\r\n','\n'));
      const date=day(meta.date||fs.statSync(file).mtime);
      const sealed=allowSealed&&meta.encrypt==='gray-v1';
      if(!eligible(meta,sealed)||(allowed&&!allowed.has(key))||!/^\d{4}-\d\d-\d\d$/.test(date)||date>day(now)||
          (meta.date instanceof Date&&meta.date>now)){skipped.push(key);continue}
      const id=validId(meta.id)?meta.id:validId(meta.cover_id)?meta.cover_id:'post-'+hash(key).slice(0,20);
      if(ids.has(id))throw Error('文章标识重复 '+id);
      ids.add(id);
      if(sealed&&!/^GRAY_POST_[A-Z0-9_]+$/.test(meta.password_env||''))throw Error('加密文章需指定 GRAY_POST_ 开头的 password_env');
      const image=asset(file,source,meta.cover);
      const assets={};
      function register(ref){
        const img=asset(file,source,ref);
        if(!img)return;
        const name=hash(img.src)+'.'+img.ext;
        assets[name]=img;
        return '/media/'+name;
      }
      const body=importHtmlImages(meta._content.replace(/(!\[[^\]\n]*\]\()([^()\n]+)\)/g,(all,start,ref)=>{
        const src=register(ref);
        return src?start+src+')':all;
      }),register);
      const protection=sealed?{sealed:{key:meta.password_env,hint:typeof meta.password_hint==='string'?meta.password_hint:''}}:{};
      const post={...protection,id,title:meta.title,date,description:typeof meta.description==='string'?meta.description:'',
        category:names(meta.categories).join(' / '),tags:names(meta.tags),body,assets,visible:meta.show_cover!==false,
        priority:Math.max(0,Math.min(99,parseInt(meta.priority,10)||0)),style:image?'custom':meta.cover_type||'auto',image:image||null};
      if(legacy&&!sealed){
        const match=legacy(post,key,meta);
        if(match)post.legacy=match;
      }
      posts.push(post);
    }
  }
  walk(base);
  return {posts,skipped};
}
module.exports={importHexo,hash,raster,imageData,validId};
