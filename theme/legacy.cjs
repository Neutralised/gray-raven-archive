// Only migrate public, date-based Hexo URLs confirmed by an old static build.
const fs=require('node:fs');
const path=require('node:path');
const {hash}=require('./content.cjs');
const datePath=/^\d{4}\/\d\d\/\d\d\/[\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,199}\/$/u;
const anchor=/^[\p{L}\p{N}_.:-]{1,240}$/u;
function legacyPath(value){
  if(typeof value!=='string')return;
  const key=value.replace(/^\//,'').replace(/\/index\.html$/,'/').replace(/([^/])$/,'$1/');
  if(datePath.test(key)&&!/[. ]\/$/.test(key))return key;
}
function headings(tokens){
  const entries=[],seen=new Map();
  tokens.forEach((t,i)=>{
    if(t.type!=='heading_open'||!/^h[2-4]$/.test(t.tag))return;
    const digest=hash(t.tag+'\n'+tokens[i+1].content).slice(0,24),n=seen.get(digest)||0;
    seen.set(digest,n+1);entries.push({token:t,key:digest+'-'+n});
  });
  return entries;
}
function attachHeadings(tokens,legacy){
  for(const {token,key} of headings(tokens)){
    const id=legacy.anchors[key];
    if(id&&anchor.test(id))token.attrSet('data-legacy-anchor',id);
  }
}
// Recognise complete, standalone player paragraphs only. Leave code samples untouched.
function convertPlayers(post,tokens){
  const lines=post.body.split('\n');let count=0;
  for(const t of tokens){
    if(t.type!=='paragraph_open'||t.level!==0||t.map[1]!==t.map[0]+1)continue;
    const index=t.map[0];
    const match=/^\s*<iframe\s+[^<>]*?\bsrc=["']((?:https?:)?\/\/music\.163\.com\/outchain\/player\?[^"'<>]+)["'][^<>]*>\s*<\/iframe>\s*$/i.exec(lines[index]);
    if(!match)continue;
    const params=new URL(match[1].replaceAll('&amp;','&'),'https://music.163.com').searchParams;
    const id=params.get('id');
    if(params.get('type')!=='2'||!/^\d{1,18}$/.test(id||''))continue;
    lines[index]='[在网易云音乐收听 ↗](https://music.163.com/song?id='+id+')';count++;
  }
  if(count)post.body=lines.join('\n');
  return count;
}
function originalBuild(folder){
  const base=fs.realpathSync(folder);
  const md=require('../design/shared/markdown.js')({markdownit:require('../design/shared/vendor/markdown-it.min.js')});
  return function match(post,key,meta){
    const slug=meta.slug||path.parse(key).name;
    const route=legacyPath(meta.permalink||post.date.replaceAll('-','/')+'/'+slug+'/');
    if(!route)return;
    const file=path.join(base,route,'index.html');
    if(!fs.existsSync(file)||fs.realpathSync(file)!==file)return;
    const stat=fs.statSync(file);
    if(!stat.isFile()||stat.size>32*1024*1024)return;
    const html=fs.readFileSync(file,'utf8');
    const title=html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim();
    if(!title||![post.title,md.utils.escapeHtml(post.title)].some(t=>title===t||title.startsWith(t+' ')))return;
    const old=[...html.matchAll(/<(h[2-4])\s+[^>]*?\bid=["']([^"']+)["'][^>]*>/gi)];
    const tokens=md.parse(post.body,{}),current=headings(tokens),anchors={};
    // Never pair a changed outline by index. Persist by heading text and occurrence for later edits.
    if(old.length===current.length&&current.every(({token},i)=>token.tag===old[i][1])){
      const seen=new Set();
      current.forEach(({key},i)=>{
        const id=old[i][2];
        if(anchor.test(id)&&!seen.has(id)){anchors[key]=id;seen.add(id)}
      });
    }
    return {route,anchors,headings:old.length,players:convertPlayers(post,tokens)};
  };
}
function publishLegacy(output,redirects,root,legacy,url){
  const route=legacyPath(legacy.route),file=route+'index.html';
  if(!route||output.has(file)||redirects?.has(route))throw Error('历史链接无效或重复');
  if(redirects){redirects.set(route,url);return}
  output.set(file,'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>文章已迁移</title>'+
    '<link rel="canonical" href="'+url+'"><meta name="robots" content="noindex">'+
    '<noscript><meta http-equiv="refresh" content="0;url='+url+'"></noscript>'+
    '<a href="'+url+'">前往文章</a><script src="'+root+'blog/legacy.js"></script></html>');
  output.set('blog/legacy.js',"location.replace(document.querySelector('link[rel=canonical]').href+location.search+location.hash);");
}
module.exports={legacyPath,originalBuild,attachHeadings,publishLegacy};
