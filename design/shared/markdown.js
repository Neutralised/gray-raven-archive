// Loaded by the author or a locally edited article. Parse math inside Markdown's token
// stream so that code fences, escaped dollars and inline code stay literal.
function createMarkdown(window) {
  const md = window.markdownit({html:false, linkify:false, typographer:false, maxNesting:32});
  const escape = md.utils.escapeHtml;
  let mathReady;
  function loadMath() {
    if (mathReady) return mathReady;
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'shared/vendor/katex.min.css';
    const script = document.createElement('script');
    script.src = 'shared/vendor/katex.min.js';
    mathReady = Promise.all([css,script].map(el=>new Promise((resolve,reject)=>{
      el.onload=resolve;
      el.onerror=reject;
      document.head.append(el);
    })));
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
    const fallback=()=>escape(markup+content+pairs.get(markup));
    if (!window.katex) {env.needsMath=true;return fallback()}
    try {
      return window.katex.renderToString(content,{displayMode:markup==='$$'||markup==='\\[',trust:false,
        throwOnError:true,maxSize:20,maxExpand:500,strict:'ignore'});
    } catch {
      env.invalid=true;
      return '<code>'+fallback()+'</code>';
    }
  };
  md.renderer.rules.table_open=()=>'<div class="aw-table"><table>';
  md.renderer.rules.table_close=()=>'</table></div>';
  if(typeof document==='undefined')return md;
  md.renderer.rules.link_open=()=>'<span class="aw-reference">';
  md.renderer.rules.link_close=()=>'</span>';
  md.renderer.rules.image=(tokens,i)=>{
    const src=tokens[i].attrGet('src');
    if(window.GrayStudio && /^\/media\/[a-f0-9]{64}\.(png|jpg|webp)$/.test(src))return '<img class="ga-local-art" src="/studio'+src+'" alt="'+escape(tokens[i].content)+'">';
    if(['art/diagram.webp','art/route-study.webp'].includes(src))return '<img class="ga-local-art" src="'+src+'" alt="'+escape(tokens[i].content)+'">';
    return '<span>〔图片 · '+escape(tokens[i].content)+'〕</span>';
  };
  let generation=0;
  return async (source,output,indicator)=>{
    const current=++generation;
    const env={};
    output.innerHTML=md.render(source,env);
    indicator.textContent=env.invalid?'公式待补全':source?'已同步':'等待输入';
    if (!env.needsMath) return;
    indicator.textContent='正在排版公式';
    try {
      await loadMath();
      if (generation!==current) return;
      if (!window.katex?.renderToString) throw Error('KaTeX did not initialise');
      output.innerHTML=md.render(source,env);
      indicator.textContent=env.invalid?'公式待补全':'已同步';
    } catch {
      if (generation===current) indicator.textContent='公式资源缺失，显示原文';
    }
  };
}
const renderDraft=typeof window!=='undefined'?createMarkdown(window):null;
if(typeof module!=='undefined')module.exports=createMarkdown;
