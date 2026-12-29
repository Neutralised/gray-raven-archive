// The shell is shared across routes. Build each collection on first use.
function mountSite(root,entries,renderList,element) {
  const one=s=>root.querySelector(s);
  const all=s=>[...root.querySelectorAll(s)];
  const grid=one('.gs-grid');
  const groups=new Map();
  let active;
  function select(key) {
    if(!groups.has(key)) return;
    active=key;
    const {label,posts}=groups.get(key);
    for (const item of grid.children) item.setAttribute('aria-pressed',String(item.dataset.category===key));
    one('[data-category-title]').textContent=label;
    renderList(one('[data-category-list]'),posts);
  }
  function categories(savedKey) {
    const branches=[['design','视觉设计','terrain'],['code','前端开发','blueprint'],['notes','写作与排版','signal']];
    for(const [,post] of entries){
      const label=post.category;
      if(!branches.some(([,name])=>name===label))branches.push(['group-'+label,label,GrayCovers.describe(post).kind]);
    }
    for (const [key,label,style] of branches) {
      const posts=entries.filter(([,post])=>post.category===label);
      if(!posts.length)continue;
      groups.set(key,{label,posts});
      const button=element('button','','gs-branch');
      button.type='button';button.dataset.category=key;
      const art=new Image(960,360);
      art.src=GrayCovers.source({cover_type:style,cover_id:key},{compact:true});
      art.alt='';
      button.append(art,element('strong',label),element('span',`${posts.length} 篇`));
      button.onclick=()=>select(key);
      grid.append(button);
    }
    select(groups.has(savedKey)?savedKey:groups.keys().next().value);
  }
  let counts;
  function tagCounts(){
    if(counts)return counts;
    counts=new Map();
    for(const [,post] of entries)for(const tag of post.tags)counts.set(tag,(counts.get(tag)||0)+1);
    return counts;
  }
  function tags(){
    const picker=one('.ga-tag-picker');
    picker.replaceChildren();
    for(const [label,count] of tagCounts()){
      const button=element('button',label,'cursor-interaction');
      button.type='button';button.dataset.filter=label;
      button.append(element('small',String(count).padStart(2,'0')));
      picker.append(button);
    }
  }
  function archive(months){
    const monthsBar=one('.gs-months');
    const starts=all('.ga-archive-layout .ga-period');
    for(const [i,[month,posts]] of [...months].entries()) {
      const heading=starts[i];
      heading.tabIndex=-1;
      const button=element('button',month.slice(5)+' 月');
      button.append(element('small',String(posts.length).padStart(2,'0')));
      button.type='button';
      button.setAttribute('aria-label',month.replace('-',' 年 ')+' 月，'+posts.length+' 篇');
      button.onclick=()=>{
        heading.focus({preventScroll:true});
        heading.scrollIntoView({block:'start',behavior:root.hasAttribute('data-still')?'instant':'smooth'});
      };
      monthsBar.append(button);
    }
  }
  function about(){
    one('[data-about-art]').src=GrayCovers.source({cover_type:'terrain',cover_id:'gray-archive'},{compact:true});
    renderList(one('[data-start-list]'),root.hasAttribute('data-public')?entries.slice(0,3):entries.filter(([name])=>['layers','writing','hexo'].includes(name)));
  }
  one('[data-find]').onclick=()=>one('[data-open-search]').click();
  const navTitles={home:'首页',categories:'文章分类',archive:'文章归档',tags:'文章标签',about:'关于这个博客',covers:'封面图鉴',missing:'没有找到这一页'};
  root.addEventListener('ga:view',event=>{
    const name=navTitles[event.detail.view];
    if(name) document.title=name+' · '+(root.hasAttribute('data-public')?GrayPublic.title:'灰域档案');
  });
  const excerptLength=65;
  let recent,searchable,fullText,loading,previous,request=0;
  // Walk the original template, preserving the reader's math markup and skipping its duplicate source.
  function* articleText(id,post){
    yield post.lead+' ';
    if(post.url){yield fullText?.[id]||'';return}
    if(post.markdown!=null){yield post.markdown;return}
    const content=one('#ga-entry-'+id)?.content;
    if(!content){yield post.body.flat().join(' ');return}
    yield* grayArticleText(content);
  }
  function previewPost([id,post]){
    // Keep one extra character to decide whether to show an ellipsis, even for long Markdown strings.
    let summary='';
    for(const part of articleText(id,post)){
      for(let offset=0;offset<part.length;offset+=256){
        summary=(summary+part.slice(offset,offset+256)).replace(/\s+/g,' ');
        if(summary.length>excerptLength)return {id,post,summary:summary.slice(0,excerptLength+1)};
      }
    }
    return {id,post,summary};
  }
  function indexPost([id,post]){
    const summary=[...articleText(id,post)].join('').replace(/\s+/g,' ');
    return {id,post,summary,text:[post.title,...post.tags,post.category,summary].join(' ').toLocaleLowerCase()};
  }
  const results=one('[data-search-results]');
  const input=one('.ga-search-field input');
  const reset=one('[data-reset-search]');
  reset.onclick=()=>{input.value='';search('');input.focus()};
  function emphasize(node,words) {
    const source=node.textContent, lower=source.toLocaleLowerCase();
    let start=0;
    node.replaceChildren();
    while(start<source.length){
      let index=-1, length=0;
      for(const word of words){
        const pos=lower.indexOf(word,start);
        if(pos!==-1 && (index===-1 || pos<index)){index=pos;length=word.length}
      }
      if(index===-1){node.append(source.slice(start));break}
      node.append(source.slice(start,index),element('mark',source.slice(index,index+length)));
      start=index+length;
    }
  }
  async function search(query) {
    const ticket=++request;
    if(query && root.hasAttribute('data-public') && !searchable&&!fullText){
      one('[data-hits]').textContent='正在载入全文索引…';
      try {
        loading??=fetch(GrayPublic.root+'search.json').then(r=>{if(!r.ok)throw Error();return r.json()});
        fullText=await loading;
      } catch {
        loading=null;
        if(ticket===request)one('[data-hits]').textContent='索引暂时不可用，请重新输入';
        return;
      }
      if(ticket!==request)return;
    }
    const words=query.split(/\s+/).filter(Boolean);
    // With an empty query only the first five excerpts are visible.
    let matches;
    if(words.length){
      recent??=entries.slice(0,5).map(previewPost);
      searchable??=entries.map(indexPost);
      // A longer prefix can only narrow the previous hit set. Release the raw
      // JSON and its resolved promise after building the reusable search index.
      fullText=loading=null;
      const rows=previous&&query.startsWith(previous.query)?previous.matches:searchable;
      matches=rows.filter(row=>words.every(word=>row.text.includes(word)));
      previous={query,matches};
    }else matches=recent??=entries.slice(0,5).map(previewPost);
    reset.hidden=!words.length;
    one('[data-hits]').textContent=query ? `找到 ${matches.length} 篇文章` : '最近发布';
    const fragment=document.createDocumentFragment();
    renderList(fragment,matches.map(row=>[row.id,row.post]));
    results.scrollTop=0;
    if(!matches.length) {
      const empty=element('div','','gs-empty');
      empty.append(element('strong','没有找到匹配的文章'),element('p','试试更短的关键词，或选择一个标签。'));
      for(const label of tagCounts().keys()) {
        const button=element('button',label);
        button.type='button';
        button.onclick=()=>{ input.value=label; search(input.value); input.focus() };
        empty.append(button);
      }
      results.replaceChildren(empty);
      return;
    }
    for (const [i,link] of [...fragment.children].entries()) {
      const {summary}=matches[i];
      const lower=words.length?summary.toLocaleLowerCase():'';
      const hit=words.find(word=>lower.includes(word));
      const start=hit ? Math.max(0,lower.indexOf(hit)-12):0;
      const end=start+excerptLength;
      const excerpt=element('p',(start?'…':'')+summary.slice(start,end)+(end<summary.length?'…':''));
      link.append(excerpt);
      if (words.length) for(const node of link.querySelectorAll('strong,.ga-row-tag,p')) emphasize(node,words);
    }
    results.replaceChildren(fragment);
  }
  one('.ga-search-dialog').addEventListener('keydown',event=>{
    if (event.isComposing||event.metaKey||event.altKey||event.ctrlKey) return;
    if(!['Enter','ArrowDown','ArrowUp'].includes(event.key))return;
    const rows=[...results.querySelectorAll('a')];
    if(!rows.length) return;
    const pos=rows.indexOf(event.target);
    if (event.target!==input && pos===-1) return;
    if (event.key==='Enter' && event.target===input) {
      event.preventDefault();rows[0].click();
    } else if(event.key==='ArrowDown'||event.key==='ArrowUp') {
      event.preventDefault();
      const next=event.key==='ArrowDown'?pos+1:pos===-1?rows.length-1:pos-1;
      (rows[next]||input).focus();
    }
  });
  return {categories,tags,archive,about,category:()=>active,search,renderMarkdown:renderLocalArticle};
}

// Keep the archive chronological. Only the featured slot follows priority.
function setupBlog(root,entries,featured){
  const one=s=>root.querySelector(s);
  const edit=document.createElement('a');edit.dataset.write='';edit.dataset.editPost='';edit.textContent='编辑本文 ↗';
  if(one('.ga-workspace')||root.dataset.editable)one('.ga-reader .ga-kicker').append(edit);
  one('.ga-latest').hidden=entries.length<2;
  if(!featured){
    one('.ga-feature').hidden=true;
    for(const selector of ['[data-panel=home]','[data-panel=archive]','[data-panel=categories]']){
      const empty=document.createElement('p');empty.className='am-no-posts';empty.textContent=root.hasAttribute('data-public')?'还没有公开文章。':'还没有展示文章。可从写作台选择文章加入博客预览。';
      one(selector).append(empty);
    }
    one('[data-category-title]').textContent='暂无分类';
    return;
  }
  const [id,post]=featured;
  const title=one('#ga-feature-title'),link=one('.ga-primary'),tag=one('.ga-feature-kicker a'),time=one('.ga-feature-actions time');
  if(post.locked)link.firstChild.textContent='解锁文章';
  link.dataset.article=id;link.href=post.url||'#post/'+id;
  if(post.title!==title.textContent)title.textContent=post.title;
  const description=one('.ga-feature-copy p');
  if(post.lead!==description.textContent)description.textContent=post.lead;
  description.hidden=!post.lead;
  tag.dataset.tag=post.tag;tag.textContent=post.tag;
  time.dateTime=post.date;time.textContent=post.date.replaceAll('-','.');
  one('.ga-pinned').textContent=post.priority?'置顶':'最新';
  if(post.cover!=='art/diagram.webp'){
    one('.ga-feature').classList.add('gs-alternate');
    one('.ga-figure').removeAttribute('aria-label');
    for(const label of root.querySelectorAll('.ga-figure-label'))label.hidden=true;
  }
}

let markdownReady;
async function renderLocalArticle(source){
  function load(src){return new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=src;script.onload=resolve;script.onerror=reject;document.head.append(script);
  })}
  const result=document.createDocumentFragment(),content=document.createElement('div');
  try {
    markdownReady??=load('shared/vendor/markdown-it.min.js').then(()=>load('shared/markdown.js'));
    await markdownReady;
    await renderDraft(source,content,document.createElement('span'));
  }catch{
    const fallback=document.createElement('p');fallback.textContent=source;result.append(fallback);return result;
  }
  let target=result;
  for(const node of [...content.children]){
    if(node.localName==='h2'){
      target=document.createElement('section');target.className='ga-chapter';result.append(target);
    }
    if(node.matches('pre')&&node.firstElementChild){
      node.dataset.language=node.firstElementChild.className.replace(/^language-/,'').toUpperCase()||'TEXT';
      node.dataset.filename='代码示例';
    }
    if(node.matches('.aw-table'))node.className='ga-table-wrap';
    target.append(node);
  }
  return result;
}
