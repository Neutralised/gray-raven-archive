// Loaded by the author or a locally edited article. Parse math inside Markdown's token
// stream so that code fences, escaped dollars and inline code stay literal.
function createMarkdown(window) {
  const md = window.markdownit({html:true, linkify:false, typographer:false, maxNesting:32});
  const escape = md.utils.escapeHtml;
  // Typora accepts space before a closing pair. Adjust delimiter tokens only, so
  // formulas, code, escaped asterisks and ordinary Markdown keep their own rules.
  md.inline.ruler2.before('balance_pairs','spaced_strong',state=>{
    function adjust(delimiters){
      let opened=false;
      for(let i=0;i<delimiters.length;i++){
        const d=delimiters[i], next=delimiters[i+1];
        if(d.marker!==42||d.length!==2||next?.token!==d.token+1||next.marker!==42)continue;
        const before=state.tokens[d.token-1], after=state.tokens[next.token+1];
        if(opened&&!d.close&&before?.type==='text'&&
          ((!d.open&&/\S[ \t\u3000]+$/.test(before.content))||
           (/[：。！？、，；]$/.test(before.content)&&/^[\p{Script=Han}]/u.test(after?.content||'')))){
          d.close=next.close=true;d.open=next.open=false;
          before.content=before.content.trimEnd();
        }
        if(d.close)opened=false;
        if(d.open)opened=true;
        i++;
      }
    }
    adjust(state.delimiters);
    for(const m of state.tokens_meta)if(m?.delimiters)adjust(m.delimiters);
  });

  // Let markdown-it tokenize tags, never emit the input markup. Only matched
  // elements are rebuilt. Fences and inline code do not produce html_inline.
  md.disable('html_block');
  md.renderer.rules.html_inline=md.renderer.rules.html_block=(tokens,i)=>escape(tokens[i].content);
  const phrasing=new Set('b strong em i u del s ins small sub sup mark kbd samp code span abbr ruby rt rp q a'.split(' '));
  const blocks=new Set('p div details summary blockquote ul ol li table caption thead tbody tfoot tr th td figure figcaption'.split(' '));
  function attributes(tag){
    // Each input is a single complete opening tag recognized by markdown-it.
    const fields=Object.create(null);
    const pattern=/\s+([\w:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/gy;
    pattern.lastIndex=tag.match(/^<[\w-]+/)[0].length;
    let field;
    while((field=pattern.exec(tag)))fields[field[1].toLowerCase()]=md.utils.unescapeAll(field[2]??field[3]??field[4]??'');
    return fields;
  }
  function element(token,name,closing,attrs){
    if(name==='a'){
      if(!closing){
        const url=(attrs.href||'').trim();
        if(!/^(?:https?:\/\/|mailto:|#|\/(?!\/)|\.{1,2}\/)/i.test(url)||/[\s\\\u0000-\u001f]/.test(url)||!md.validateLink(url))return false;
        token.attrSet('href',md.normalizeLink(url));
        if(attrs.target==='_blank'){token.attrSet('target','_blank');token.attrSet('rel','noopener noreferrer')}
      }
      token.type=closing?'link_close':'link_open';
    }else if(name==='table')token.type=closing?'table_close':'table_open';
    else token.type='article_tag';
    token.tag=name;token.nesting=closing?-1:1;
    if(!closing){
      if(attrs.title)token.attrSet('title',attrs.title);
      if(name==='details'&&Object.hasOwn(attrs,'open'))token.attrSet('open','');
      if(name==='td'||name==='th')for(const k of ['colspan','rowspan'])if(/^[1-9]\d?$/.test(attrs[k]))token.attrSet(k,attrs[k]);
    }
    return true;
  }
  function formatTags(tokens){
    const containers=[];
    for(const [i,inline] of tokens.entries()){
      if(inline.type==='heading_open'||inline.type==='blockquote_close'||inline.type==='list_item_close')containers.length=0;
      if(inline.type!=='inline')continue;
      let paragraph=tokens[i-1]?.type==='paragraph_open';
      const first=inline.children[0],last=inline.children.at(-1);
      const heading=paragraph&&first?.type==='html_inline'&&/^<(h[1-6])(?:\s[^>]*)?>$/i.exec(first.content);
      if(heading&&last.type==='html_inline'&&last.content.toLowerCase()==='</'+heading[1].toLowerCase()+'>'){
        containers.length=0;
        tokens[i-1].type='heading_open';tokens[i+1].type='heading_close';
        tokens[i-1].tag=tokens[i+1].tag=heading[1].toLowerCase();
        inline.children=inline.children.slice(1,-1);
        inline.content=inline.content.slice(first.content.length,-last.content.length);
        paragraph=false;
      }
      const stack=[];
      for(const tag of inline.children){
        if(tag.type!=='html_inline')continue;
        if(tag.content.startsWith('<!--')){tag.type='text';tag.content='';continue}
        const match=/^<(\/?)([a-z][\w-]*)(?=[\s/>])/i.exec(tag.content);
        if(!match)continue;
        const closing=!!match[1],name=match[2].toLowerCase();
        if(!closing&&name==='img'){
          const attrs=attributes(tag.content);
          tag.meta={original:tag.content};tag.type='image';tag.tag='img';tag.content=attrs.alt||'';
          tag.attrSet('src',attrs.src||'');tag.attrSet('alt',tag.content);
          tag.children=[{type:'text',content:tag.content}];continue;
        }
        if(!closing&&(name==='br'||(name==='hr'&&paragraph))){
          tag.type='article_tag';tag.tag=name;
          if(name==='hr')tokens[i-1].hidden=tokens[i+1].hidden=true;
          continue;
        }
        const block=paragraph&&blocks.has(name);
        if(!block&&!phrasing.has(name))continue;
        const active=block?containers:stack;
        if(!closing){
          if(active.length<32)active.push({name,tag,i,level:inline.level});
          continue;
        }
        const open=active.at(-1);
        if(open?.name!==name||open.level!==inline.level)continue;
        active.pop();
        if(!element(open.tag,name,false,attributes(open.tag.content)))continue;
        element(tag,name,true);
        if(block){
          tokens[open.i-1].hidden=tokens[open.i+1].hidden=true;
          tokens[i-1].hidden=tokens[i+1].hidden=true;
        }
      }
    }
  }

  function song(inline){
    // v0.11 rehearsal databases contain this exact link in place of an iframe.
    const saved=/^\[在网易云音乐收听 ↗\]\(https:\/\/music\.163\.com\/song\?id=(\d{1,18})\)$/.exec(inline.content);
    if(saved)return {id:saved[1]};
    const parts=inline.children.filter(c=>c.type!=='softbreak'&&!(c.type==='text'&&!c.content.trim()));
    if(parts.length!==2||parts.some(t=>t.type!=='html_inline')||!/^<iframe\s/i.test(parts[0].content)||!/^<\/iframe\s*>$/i.test(parts[1].content))return;
    const {src,title}=attributes(parts[0].content);
    if(!/^(?:https?:)?\/\/music\.163\.com\/outchain\/player\?/i.test(src))return;
    const params=new URL(src,'https://music.163.com').searchParams,id=params.get('id');
    if(params.get('type')==='2'&&/^\d{1,18}$/.test(id||''))return {id,title};
  }
  md.core.ruler.after('inline','article_content',state=>{
    const tokens=state.tokens,result=[];
    formatTags(tokens);
    let number=0;
    for(let i=0;i<tokens.length;i++){
      const t=tokens[i];
      const track=t.type==='paragraph_open'&&song(tokens[i+1]);
      if(!track){result.push(t);continue}
      // Only an explicitly labelled, separate image may replace the sleeve.
      const prev=tokens[i-2],image=prev?.children?.[0];
      const cover=tokens[i-3]?.type==='paragraph_open'&&tokens[i-3].level===t.level&&
        prev.children?.length===1&&image.type==='image'&&image.content==='专辑封面';
      if(cover){
        track.cover=image;track.coverMap=prev.map;
        result.splice(-3);
      }
      const before=i-(cover?3:0);
      const album=tokens[before-3]?.type==='paragraph_open'&&/^(?:Album|专辑)\s*[:：]\s*\S/i.test(tokens[before-2].content);
      const heading=before-(album?6:3);
      const named=tokens[heading]?.type==='heading_open'&&tokens[heading].tag==='h3'&&tokens[heading].level===t.level&&
        (album||/\s[-–—]\s/.test(tokens[heading+1].content));
      const start=new state.Token('music_open','div',1);
      start.meta={...track,number:++number,named};
      // Keep the actual heading token in the outline for TOC and historical links.
      const metadata=named?result.splice(heading-before):[];
      const end=new state.Token('music_close','div',-1);
      end.meta=start.meta;
      result.push(start,...metadata,end);
      i+=2;
    }
    state.tokens=result;
  });
  md.renderer.rules.music_open=(tokens,i,options,env,renderer)=>{
    const {id,title,number,named,cover}=tokens[i].meta;
    const image=cover?renderer.renderInline([cover],options,env):'';
    const url=!cover&&env.sleeve?.(id);
    const auto=url?'<img class="ga-track-art" alt="" decoding="async" loading="lazy" '+
      (env.editor?'data-src':'src')+'="'+escape(url)+'">':'';
    const art=image.startsWith('<img ')?'<div class="ga-album-art">'+image+'</div>':
      '<div class="ga-vinyl" data-sleeve="'+(number%3)+'" aria-hidden="true">'+auto+'</div>';
    return '<div class="ga-track" data-track="'+id+'">'+art+
      '<div class="ga-track-info"><span class="ga-track-label">TRACK '+String(number).padStart(2,'0')+'<i></i>网易云音乐</span>'+
      (named?'':'<b>'+escape(title||'单曲 '+id)+'</b>');
  };
  md.renderer.rules.music_close=(tokens,i,options,env)=>{
    const {id}=tokens[i].meta;
    const actions=env.editor?'<span class="ga-track-hint">阅读页可展开播放器</span>':
      '<button type="button" data-track-toggle aria-expanded="false">展开播放器</button>'+
      '<a href="https://music.163.com/song?id='+id+'" target="_blank" rel="noopener noreferrer">网易云打开 ↗</a>';
    return '</div><div class="ga-track-actions">'+actions+'</div></div>\n';
  };

  let mathReady,mathLoaded=!!window.katex?.renderToString;
  function loadMath() {
    if (mathReady) return mathReady;
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'shared/vendor/katex.min.css';
    const script = document.createElement('script');
    script.src = 'shared/vendor/katex.min.js';
    mathReady = Promise.all([css,script].map(el=>new Promise((resolve,reject)=>{
      el.onload=resolve;
      el.onerror=()=>reject(Error('Math unavailable'));
      document.head.append(el);
    }))).then(()=>{
      if(!window.katex?.renderToString)throw Error('KaTeX did not initialise');
      mathLoaded=true;
    }).catch(error=>{
      css.remove();script.remove();mathReady=null;
      throw error;
    });
    return mathReady;
  }
  const pairs=new Map([['$', '$'],['$$', '$$'],['\\(', '\\)'],['\\[', '\\]']]);
  md.inline.ruler.before('escape','formula',(state,silent)=>{
    const {src,pos,posMax}=state;
    if (src[pos]!=='$' && src[pos]!=='\\') return false;
    const pair=src.slice(pos,pos+2);
    const mark=pairs.has(pair)?pair:src[pos];
    const closing=pairs.get(mark);
    if (!closing) return false;
    const begin=pos+mark.length;
    if (mark==='$' && /\s/.test(src[begin])) return false;
    let end=begin;
    while ((end=src.indexOf(closing,end))!==-1 && end<posMax) {
      let slash=end;
      while (src[slash-1]==='\\') slash--;
      if ((end-slash)%2===0) break;
      end+=mark.length;
    }
    if (end<=begin || end+mark.length>posMax || (mark==='$' && /\s/.test(src[end-1]))) return false;
    if (!silent) {
      const token=state.push('formula','',0);
      token.content=src.slice(begin,end);
      token.markup=mark;
    }
    state.pos=end+mark.length;
    return true;
  });
  // Block parsing preserves multi-line matrices and aligned equations.
  md.block.ruler.before('fence','display_formula',(state,start,end,silent)=>{
    const line=i=>state.src.slice(state.bMarks[i]+state.tShift[i],state.eMarks[i]).trim();
    const mark=line(start);
    if (mark!=='$$' && mark!=='\\[') return false;
    let stop=start+1;
    while (stop<end && line(stop)!==pairs.get(mark)) stop++;
    if (stop===end) return false;
    if (silent) return true;
    const token=state.push('formula','',0);
    token.markup=mark;
    token.content=state.getLines(start+1,stop,0,false);
    state.line=stop+1;
    return true;
  },{alt:['paragraph']});
  md.renderer.rules.formula=(tokens,i,options,env)=>{
    const {markup,content}=tokens[i];
    if(env.editor)env.formulaCount++;
    const fallback=()=>escape(markup+content+pairs.get(markup));
    if (!mathLoaded) {env.needsMath=true;return fallback()}
    const displayMode=markup==='$$'||markup==='\\[';
    const key=env.cache&&(displayMode?'D':'I')+content;
    if(env.cache?.has(key))return env.cache.get(key);
    try {
      const html=window.katex.renderToString(content,{displayMode,trust:false,
        throwOnError:true,maxSize:20,maxExpand:500,strict:'ignore'});
      if(env.cache){
        const cost=key.length+html.length;
        if(cost<=2000000){
          while(cacheSize+cost>2000000){
            const first=env.cache.keys().next().value;
            cacheSize-=first.length+env.cache.get(first).length;
            env.cache.delete(first);
          }
          env.cache.set(key,html);cacheSize+=cost;
        }
      }
      return html;
    } catch {
      env.invalid=true;
      return '<code>'+fallback()+'</code>';
    }
  };
  md.renderer.rules.table_open=()=>'<div class="aw-table"><table>';
  md.renderer.rules.table_close=()=>'</table></div>';
  if(typeof document==='undefined')return md;
  const editor=!!document.querySelector('[data-author]');
  if(editor){
    md.renderer.rules.link_open=()=>'<span class="aw-reference">';
    md.renderer.rules.link_close=()=>'</span>';
  }
  md.renderer.rules.image=(tokens,i)=>{
    const src=tokens[i].attrGet('src');
    if(window.GrayStudio && /^\/media\/[a-f0-9]{64}\.(png|jpg|webp)$/.test(src))return '<img class="ga-local-art" src="/studio'+src+'" alt="'+escape(tokens[i].content)+'">';
    if(['art/diagram.webp','art/route-study.webp'].includes(src))return '<img class="ga-local-art" src="'+src+'" alt="'+escape(tokens[i].content)+'">';
    return '<span>〔图片 · '+escape(tokens[i].content)+'〕</span>';
  };
  let generation=0,coverTimer,cacheSize=0,parts=[];
  const formulas=new Map();
  // Replacing a paragraph at the preview root can invalidate layout of every
  // following formula. Keep matching containers and patch their children in place.
  function compatible(a,b){
    if(a.nodeType!==b.nodeType)return false;
    if(a.nodeType===Node.TEXT_NODE)return true;
    return a.nodeType===Node.ELEMENT_NODE&&a.namespaceURI===b.namespaceURI&&a.localName===b.localName&&
      a.attributes.length===b.attributes.length&&[...b.attributes].every(attr=>a.getAttribute(attr.name)===attr.value);
  }
  function reconcile(node,fresh){
    if(node.nodeType===Node.TEXT_NODE){node.data=fresh.data;return}
    const old=[...node.childNodes],next=[...fresh.childNodes];
    let i=0,a=old.length,b=next.length;
    while(i<a&&i<b&&old[i].isEqualNode(next[i]))i++;
    while(a>i&&b>i&&old[a-1].isEqualNode(next[b-1])){a--;b--}
    for(;i<Math.min(a,b);i++){
      if(old[i].isEqualNode(next[i]))continue;
      if(compatible(old[i],next[i])&&!old[i].classList?.contains('katex'))reconcile(old[i],next[i]);
      else old[i].replaceWith(next[i]);
    }
    for(let j=i;j<a;j++)old[j].remove();
    for(let j=i;j<b;j++)node.insertBefore(next[j],old[a]||null);
  }
  // Resolve references and containers across the entire document before comparing
  // rendered blocks. Never splice the source by blank lines or parse unsafe HTML.
  function patch(output,tokens,env){
    const chunks=[];
    // HTML containers can span several hidden top-level paragraphs.
    const full=tokens.some(t=>!t.level&&t.hidden);
    if(full){
      parts=[];output.innerHTML=md.renderer.render(tokens,md.options,env);return;
    }
    let start=0,depth=0;
    for(let i=0;i<tokens.length;i++){
      const token=tokens[i];
      depth+=token.nesting;
      if(!depth){
        const html=md.renderer.render(tokens.slice(start,i+1),md.options,env);
        if(html)chunks.push(html);
        start=i+1;
      }
    }
    let left=0,end=chunks.length,oldEnd=parts.length;
    while(left<end&&chunks[left]===parts[left]?.html)left++;
    while(end>left&&oldEnd>left&&chunks[end-1]===parts[oldEnd-1].html){end--;oldEnd--}
    if(!parts.length)output.replaceChildren();
    const next=parts.slice(0,left);
    let cursor=left;
    // Keep unchanged anchors in document order even when a distant edit adds
    // or removes blocks. Lists of old indices handle duplicate paragraphs.
    const indices=new Map();
    for(let i=oldEnd-1;i>=left;i--){
      const html=parts[i].html;
      if(!indices.has(html))indices.set(html,[]);
      indices.get(html).push(i);
    }
    function replaceUntil(stop,oldStop){
      const aligned=stop-next.length===oldStop-cursor;
      while(next.length<stop){
        const html=chunks[next.length],part=parts[cursor];
        const template=document.createElement('template');
        template.innerHTML=html;
        const nodes=[...template.content.childNodes];
        if(aligned&&nodes.length===part.nodes.length&&nodes.every((n,j)=>compatible(part.nodes[j],n))){
          for(const [j,node] of nodes.entries())if(!node.isEqualNode(part.nodes[j]))reconcile(part.nodes[j],node);
          next.push({html,nodes:part.nodes});cursor++;
        }else{
          output.insertBefore(template.content,part?.nodes[0]||null);
          next.push({html,nodes});
          if(aligned){for(const node of part.nodes)node.remove();cursor++}
        }
      }
      while(cursor<oldStop)for(const node of parts[cursor++].nodes)node.remove();
    }
    for(let i=left;i<end;i++){
      const matches=indices.get(chunks[i]);
      if(!matches)continue;
      while(matches.length&&matches.at(-1)<cursor)matches.pop();
      if(!matches.length)continue;
      replaceUntil(i,matches.pop());
      next.push(parts[cursor++]);
    }
    replaceUntil(end,oldEnd);
    parts=next.concat(parts.slice(oldEnd));
  }
  function preview(output,source,env){
    if(editor){
      env.formulaCount=0;
      patch(output,md.parse(source,env),env);
      output.toggleAttribute('data-dense',env.formulaCount>=100);
    }
    else output.innerHTML=md.render(source,env);
    clearTimeout(coverTimer);
    if(editor&&window.GrayStudio)coverTimer=setTimeout(()=>{
      if(document.querySelector('#protection[data-locked]'))return;
      for(const img of output.querySelectorAll('.ga-track-art[data-src]:not([src])'))img.src=img.dataset.src;
    },600);
  }
  const render=async (source,output,indicator,allowAlbum=false,valid=()=>true)=>{
    const current=++generation;
    const env={editor,cache:editor?formulas:null};
    if(allowAlbum&&editor&&window.GrayStudio)env.sleeve=id=>'/studio/art/albums/'+id+'.jpg';
    preview(output,source,env);
    indicator.textContent=env.invalid?'公式待补全':source?'已同步':'等待输入';
    if (!env.needsMath) return;
    indicator.textContent='正在排版公式';
    try {
      await loadMath();
      if (generation!==current||!valid()) return;
      preview(output,source,env);
      indicator.textContent=env.invalid?'公式待补全':'已同步';
    } catch {
      if (generation===current&&valid()) indicator.textContent='公式资源缺失，显示原文';
    }
  };
  render.reset=()=>{
    generation++;clearTimeout(coverTimer);parts=[];formulas.clear();cacheSize=0;
  };
  return render;
}
const renderDraft=typeof window!=='undefined'?createMarkdown(window):null;
if(typeof module!=='undefined')module.exports=createMarkdown;
