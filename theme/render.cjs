const fs=require('node:fs');
const path=require('node:path');
const {hash,validId}=require('./content.cjs');
const {seal}=require('./seal.cjs');
const katex=require('../design/shared/vendor/katex.min.js');
const markdown=require('../design/shared/markdown.js')({
  markdownit:require('../design/shared/vendor/markdown-it.min.js'),katex
});
const escape=markdown.utils.escapeHtml;
const design=path.resolve(__dirname,'../design');
const read=file=>fs.readFileSync(path.join(design,file));
const media=/^\/media\/([a-f0-9]{64}\.(?:png|jpg|webp))$/;
markdown.renderer.rules.image=(tokens,i,options,env)=>{
  const token=tokens[i],src=token.attrGet('src'),alt=escape(token.content);
  const match=media.exec(src);
  if(!match||!Object.hasOwn(env.assets,match[1]))return `<span>〔图片 · ${alt}〕</span>`;
  if(env.sealed)return `<img loading="lazy" class="ga-local-art" src="${escape(env.assets[match[1]].src)}" alt="${alt}">`;
  env.include(match[1],env.assets[match[1]]);
  return `<img loading="lazy" class="ga-local-art" src="${env.root}media/${match[1]}" alt="${alt}">`;
};
markdown.renderer.rules.table_open=()=>'<div class="ga-table-wrap"><table>';
// Keep the catalog plain text. Resolve stand-alone math symbols without
// flattening structural TeX commands (fractions, indices, etc.) into misleading text.
function outlineText(token){
  if(token.type==='formula')return token.content.replace(/\\[a-zA-Z]+/g,command=>{
    try{
      const html=katex.renderToString(command,{output:'html',trust:false,maxExpand:20});
      const symbol=markdown.utils.unescapeAll(html.replace(/<[^>]*>/g,'')).trim();
      if([...symbol].length===1)return symbol;
    }catch{/* Not a standalone symbol. */}
    return command;
  });
  return ['text','code_inline'].includes(token.type)?token.content:token.tag==='br'?' ':'';
}
function render(body,env){
  let section=false;
  const tokens=markdown.parse(body,env);
  if(env.search){
    const lines=tokens.map(t=>{
      if(t.type==='music_open')return t.meta.title||'';
      if(t.type!=='inline')return t.content;
      return t.children.map(c=>['text','code_inline','formula'].includes(c.type)?c.content:
        ['softbreak','hardbreak'].includes(c.type)||c.tag==='br'?' ':'').join('');
    });
    env.search[env.id]=lines.filter(Boolean).join('\n');
    if(env.article){
      const outline=[];
      for(const [i,t] of tokens.entries())if(t.type==='heading_open'&&t.tag==='h2'){
        const label=tokens[i+1]?.children?.map(outlineText).join('').trim()||'第 '+(outline.length+1)+' 节';
        outline.push(Array.from(label).slice(0,64).join(''));
        if(outline.length===8)break;
      }
      if(outline.length>1)env.article.outline=outline;
    }
  }
  if(env.legacy)require('./legacy.cjs').attachHeadings(tokens,env.legacy);
  return markdown.renderer.render(tokens,markdown.options,env)
    .replace(/<pre><code(?: class="language-([\w+-]+)")?>/g,(_,lang)=>`<pre data-language="${lang||'TEXT'}" data-filename="代码示例"><code>`)
    .replace(/<h2(?=[ >])/g,()=>{const close=section?'</section>':'';section=true;return close+'<section class="ga-chapter"><h2'})+(section?'</section>':'');
}
const meta=require('./page-meta.cjs');
const files=['art/favicon.svg','art/apple-touch-icon.png','shared/missing.css','art/map-bg.webp','shared/proposal.css','shared/motion.css','shared/motion.js','shared/appearance.js','shared/appearance.css','shared/covers.js',
  'shared/dialog.js','shared/sheet.css','blog/site.css','blog/reader.css','blog/cover-preview.css','blog/cover-preview.js','blog/site.js','blog/reader.js','blog/proposal.js',
  'shared/vendor/katex.min.css','shared/vendor/katex.LICENSE',...['katex/fonts','shared/vendor/fonts'].flatMap(dir=>fs.readdirSync(path.join(design,dir)).filter(n=>n.endsWith('.woff2')).map(n=>dir+'/'+n))];
const assets=new Map(files.map(file=>[file,read(file)]));
assets.set('favicon.ico',read('art/favicon.ico'));
const {html:preview,workspace,links}=require('./site-template.cjs').build({production:true});
const shell=preview.replace(/<template id="ga-entry-layers"[\s\S]*?<\/template>/,'')
  .replace(/<script defer src="shared\/(?:library|catalog)\.js"><\/script>/g,'')
  .replace('katex/katex.min.css','shared/vendor/katex.min.css')
  .replace(/<div class="ga-tag-picker"[\s\S]*?<\/div>/,'<div class="ga-tag-picker" aria-label="按标签筛选"></div>')
  .replace(/<figure class="ga-figure"[\s\S]*?<\/figure>/,'<figure class="ga-figure"><img width="960" height="360" alt="" fetchpriority="high"></figure>')
  .replace(/<h2 id="ga-feature-title">[\s\S]*?<\/p>/,'<h2 id="ga-feature-title"></h2><p></p>')
  .replace('data-tag="界面设计">界面设计','data-tag="">').replace('href="#post/layers" data-article="layers"','href="#home"')
  .replace(' datetime="2026-12-12">2026.12.12','>')
  .replace(/<p>这里记录一个博客[\s\S]*?<\/p>/,'<p data-description></p>')
  .replace('<div class="ga-metadata">','<div class="ga-metadata"><a data-byline hidden></a>')
  .replace('</main>',`    <section class="ga-wrap ga-inside" data-panel="author" hidden>
      <header class="ga-page-heading"><h1 data-author-name></h1><span class="ga-scale" aria-hidden="true"></span></header>
      <div class="ga-archive-list" data-author-posts></div>
    </section>
  </main>`)
  .replace('data-site aria-label','data-site data-public aria-label')
  .replace('<head>',`<head>\n  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; frame-src https://music.163.com/outchain/player; base-uri 'none'; form-action 'none'">`)
  .replace('  <script defer src="blog/proposal.js">','  <script defer src="catalog.js"></script>\n  <script defer src="blog/proposal.js">')
  .replace('  <footer class="ga-wrap ga-footer"><span>', '  <footer class="ga-wrap ga-footer"><span><!-- account -->');
function personalize(html,user,ids){
  if(!user)return html.replace('<!-- account -->','<a href="/studio/">成员登录</a>　');
  return html.replace(/(<div id="gray-archive-preview"[^>]*?data-public )/,`$1data-editable="${ids}" `).replace('<!-- workspace -->',workspace.replaceAll('author-preview.html','/studio/'))
    .replaceAll('<!-- shortcuts -->',links.replaceAll('author-preview.html','/studio/'));
}
function catalog(data){return 'const GrayPublic='+JSON.stringify(data).replaceAll('<','\\u003c')+';'}
let online;
function buildPublic(posts,{optimized=false,gray_user_cards=false,author,origin,root='/',title='灰域档案',redirects,sleeve,description='这里收录已发布的文章。'}={},keys=process.env){
  if(!/^\/(?:[\w-]+\/)*$/.test(root))throw Error('请使用 / 或 /blog/ 形式的站点根路径');
  const metadata=meta.publication(root,title,origin);
  const output=new Map(assets),articles=Object.create(null),search=Object.create(null);
  if(optimized){
    online??=require('./reader-assets.cjs').readerAssets(shell,assets);
    for(const [file,data] of online.files)output.set(file,data);
  }
  const cards=gray_user_cards===true;
  if(cards)for(const file of ['extensions/static-card.js','extensions/card.js','extensions/card.css'])output.set(file,read(file));
  const base=(optimized?online.shell:shell).replace(/(src|href)="((?:shared|blog)\/|catalog\.js)/g,`$1="${root}$2`)
    .replaceAll('灰域档案 · 设计与开发笔记','灰域档案').replaceAll('灰域档案',()=>escape(title))
    .replace('</head>',cards?`<script type="module" src="${root}extensions/static-card.js"></script></head>`:'</head>')
    .replace('<p data-description></p>',()=>'<p>'+escape(description)+'</p>');
  function include(name,img){output.set('media/'+name,Buffer.from(img.src.split(',')[1],'base64'))}
  for(const post of posts){
    const {id,date,priority,category,style,visible,body}=post;
    if(!validId(id)||Object.hasOwn(articles,id))throw Error('文章 ID 无效或重复');
    const url=root+'posts/'+id+'/';
    if(post.protected||post.sealed){
      if(post.protected){
        articles[id]={title:post.title,lead:'本文受密码保护，解锁后可阅读正文与讨论。',date,priority,
          tag:'密码保护',tags:['密码保护'],category:'密码保护',slug:id,url,show_cover:true,cover_id:id,locked:true,online:true};
      }else{
        // Use an allowlist. No normal excerpt, search text, source image or custom cover may escape.
        const {key,hint}=post.sealed;
        if(!/^GRAY_POST_[A-Z0-9_]+$/.test(key))throw Error('无效的文章口令变量');
        const cover=post.image&&visible?'<img data-sealed-cover src="'+escape(post.image.src)+'" alt="">':'';
        const text=cover+render(body,{sealed:true,assets:post.assets||{}});
        output.set('sealed/'+id+'.json',seal(id,text,keys[key]));
        articles[id]={title:post.title,lead:'此文章已加密，输入口令后阅读。',date,priority,tags:['加密'],tag:'加密',category:'加密',
          slug:id,show_cover:true,cover_id:id,cover_type:'terrain',url,locked:true,hint:hint||''};
      }
      const coverPath='art/protected/'+id+'.svg';
      articles[id].cover=root+coverPath;
      if(post.sealed)output.set(coverPath,post.blurred||require('./locked-cover.cjs').fallback(post));
      output.set('posts/'+id+'/index.html',base.replace(/(<div id="gray-archive-preview"[^>]*?data-public )/,`$1data-initial="${id}" `)
        .replace('</head>',meta.icons(root)+'<meta name="robots" content="noindex"></head>'));
      for(const file of ['shared/sheet.js','blog/unlock.js'])if(!output.has(file))output.set(file,read(file));
      continue;
    }
    const tags=post.tags.length?post.tags:['未标记'];
    let cover=null;
    if(style==='custom'&&post.image){
      const name=hash(post.image.src)+'.'+post.image.ext;
      include(name,post.image);cover=root+'media/'+name;
    }
    articles[id]={title:post.title,lead:post.description,date,priority,tags,tag:tags[0],category:category||'未分类',
      slug:id,show_cover:visible,cover_id:id,cover_type:style,cover,url,byline:post.byline||'',profile:post.profile||''};
    if(cards&&!post.profile&&typeof author==='string'&&author.trim()&&!post.byline)Object.assign(articles[id],{byline:author.trim(),profile:'site-author'});
    if(post.legacy)require('./legacy.cjs').publishLegacy(output,redirects,root,post.legacy,url);
    const text=render(body,{root,assets:post.assets||{},include,legacy:post.legacy,search,id,sleeve,article:articles[id]});
    const page=base.replace(/(<div id="gray-archive-preview"[^>]*?data-public )/,`$1data-initial="${id}" `)
      .replace('</head>',()=>metadata.head(post.title,url,post.description||search[id]||post.title,visible&&cover)+'</head>')
      .replace(/<title>.*?<\/title>/,()=>`<title>${escape(post.title)} · ${escape(title)}</title>`)
      .replace('data-panel="home"','data-panel="home" hidden').replace('aria-label="文章阅读" hidden','aria-label="文章阅读"')
      .replace('id="ga-reading-title"></h1>',()=>`id="ga-reading-title">${escape(post.title)}</h1>`)
      .replace('data-reading-prose></div>',()=>`data-reading-prose>${text}</div>`);
    output.set('posts/'+id+'/index.html',page);
  }
  output.set('index.html',base.replace('</head>',()=>metadata.head(null,root,description)+'</head>'));
  output.set('404.html',meta.missing(root,title));
  metadata.index(output);
  output.set('search.json',JSON.stringify(search));
  output.set('catalog.js',catalog({title,root,articles}));
  return output;
}
// Static readers only see successfully cached local files. Encrypted posts and
// manual artwork are excluded before performing any external lookup.
async function buildStatic(posts,config,cacheFolder,get){
  const ids=new Set(),covers=new Map();
  for(const post of posts){
    if(post.sealed||post.protected||!/music\.163\.com/i.test(post.body))continue;
    for(const t of markdown.parse(post.body,{}))if(t.type==='music_open'&&!t.meta.cover)ids.add(t.meta.id);
  }
  if(!ids.size)return buildPublic(posts,config);
  get??=require('./album-art.cjs').albumCache(cacheFolder);
  const deadline=Date.now()+8000,queue=ids.values();
  async function worker(){
    for(const id of queue){
      const bytes=await get(id,deadline);
      if(bytes)covers.set(id,bytes);
    }
  }
  await Promise.all(Array.from({length:Math.min(3,ids.size)},worker));
  const file=id=>'art/albums/'+id+'.jpg';
  const pages=buildPublic(posts,{...config,sleeve:id=>covers.has(id)?(config.root||'/')+file(id):null});
  for(const [id,bytes] of covers)pages.set(file(id),bytes);
  return pages;
}
module.exports={buildPublic,buildStatic,personalize,read,catalog,render,isThemeAsset:file=>assets.has(file),isReaderBundle:file=>!!online?.files.has(file)};
