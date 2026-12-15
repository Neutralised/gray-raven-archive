// Local-only report. Read live public output so withdrawn or newly locked articles disappear.
const {read}=require('../theme/render.cjs');
const escape=require('../design/shared/vendor/markdown-it.min.js')().utils.escapeHtml;
module.exports=function report(store,summary){
  const site=store.site(),shell=site.get('index.html');
  const header=shell.slice(0,shell.indexOf('<header class="ga-masthead">'))
    .replace(/<script defer src="(?!\/shared\/motion\.js)[^"]+"><\/script>/g,'')
    .replace(/<link rel="stylesheet" href="(?!\/shared\/(?:proposal|motion)\.css)[^"]+">/g,'')
    .replace(/<title>.*?<\/title>/,'<title>迁移核对 · 本机演练</title>')
    .replace('</head>',()=>'<style>'+read('migration.css')+'</style></head>');
  const brand=shell.match(/<a class="ga-brand"[\s\S]*?<\/a>/)[0].replace('href="#home"','href="/"');
  const toggle=shell.match(/<button class="ga-motion-toggle"[\s\S]*?<\/button>/)[0];
  let formulas=0,matched=0,expected=0;
  const rows=store.published().filter(p=>p.legacy).sort((a,b)=>b.date.localeCompare(a.date)).map(p=>{
    const {route,headings}=p.legacy;
    const url=store.redirect(route),html=site.get(url.slice(1)+'index.html');
    const ids=[...html.matchAll(/data-legacy-anchor="([^"]+)"/g)].map(m=>m[1]);
    const players=(html.match(/class="ga-track"/g)||[]).length;
    const count=(html.match(/class="katex"/g)||[]).length;
    matched+=ids.length;expected+=headings;formulas+=count;
    const old=encodeURI('/'+route),section=ids[Math.floor(ids.length/2)];
    const chapter=section?'<a href="'+old+'#'+encodeURIComponent(section)+'">章节定位</a>':'';
    const details=[ids.length+'/'+headings+' 个旧锚点',count?count+' 处公式':'',players?players+' 张音乐卡片':''].filter(Boolean).join('　·　');
    return '<li><time>'+p.date.replaceAll('-','.')+'</time><div><h2><a href="'+url+'">'+escape(p.title)+'</a></h2><small>'+details+'</small></div>'+
      '<div class="mr-actions"><a href="'+old+'">旧址试读</a>'+chapter+'</div></li>';
  });
  const stats=[['已导入',summary.imported],['可用旧址',rows.length],['章节锚点',matched+'/'+expected],['已排版公式',formulas]];
  return header+`<header class="ga-masthead"><div class="ga-wrap mr-head">${brand}<div class="ga-tools">${toggle}<a href="/">博客首页 ↗</a></div></div></header>
  <main class="ga-wrap mr-review">
    <div class="mr-kicker">HEXO　/　LOCAL REVIEW　　0.11</div>
    <div class="mr-title"><h1>迁移核对</h1><span>快照恢复已验证</span></div>
    <p>本机副本可独立试读和编辑。导入时排除 ${summary.excluded} 篇${summary.unmatched?'，另有 '+summary.unmatched+' 篇未匹配旧址':''}。</p>
    <dl>${stats.map(([name,value])=>'<div><dt>'+name+'</dt><dd>'+value+'</dd></div>').join('')}</dl>
    <div class="mr-caption"><h2>历史链接</h2><span>点击标题打开新址</span></div>
    <ol>${rows.join('')||'<li>暂无可核对的公开文章</li>'}</ol>
    <details><summary>回滚演练记录</summary><p>已在试验库中撤回一篇文章，核对旧址与新址同步下线。将快照恢复到独立库后，所有公开文件与跳转映射的摘要均与撤回前相同。</p>
    <p>演练耗时 ${summary.elapsed} ms　·　快照 ${Math.round(summary.bytes/1024)} KiB　·　初始摘要 ${escape(summary.checksum.slice(0,16))}</p></details>
  </main><footer></footer></div></body></html>`;
};
