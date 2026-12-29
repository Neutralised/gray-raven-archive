// Shared by reading time and search. Preserve the original accessible formula tree.
function* grayArticleText(content){
  const walker=document.createTreeWalker(content,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT,node=>{
    if(node.nodeType===Node.TEXT_NODE)return NodeFilter.FILTER_ACCEPT;
    return node.matches('.katex-mathml,script,style,.ga-track-label,.ga-track-actions')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_SKIP;
  });
  for(let node; (node=walker.nextNode());)yield node.data;
}
(() => {
  const root = document.getElementById('gray-archive-preview');
  if (!root?.hasAttribute('data-reader-preview')) return;
  const $ = (s, scope = root) => scope.querySelector(s);
  const all = (s, scope = root) => [...scope.querySelectorAll(s)];
  const make = (tag, text = '', cls = '') => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.textContent = text;
    return e;
  };
  const pad = n => String(n).padStart(2, '0');
  const panel = $('.ga-reader');
  if(root.hasAttribute('data-public')){
    const skip=make('button','跳至正文','ga-skip');skip.type='button';root.prepend(skip);
    skip.onclick=()=>{
      const target=panel.hidden?$('.ga-main'):$('#ga-reading-title');
      target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView();
    };
  }
  const paper = $('.ga-reading-surface', panel);
  const prose = $('[data-reading-prose]');
  const toggle = $('[data-contents-toggle]');
  const index = $('.ga-index');
  const nav = $('#ga-contents');
  const list = $('[data-index-items]');
  const topLink = $('[data-back]');
  const stage = document.getElementById('ga-reader-stage');
  const scroller = stage || document.scrollingElement;
  const relativeY = node => node.getBoundingClientRect().top - (stage?.getBoundingClientRect().top || 0);
  const compact = () => toggle.getClientRects().length > 0;
  const still = () => root.hasAttribute('data-still');
  let chapters = [], locations = [], current = null, scheduled = false, source, featured;

  // On a phone the breadcrumb has room for type size, and the sticky bar for chapter steps.
  const steps=[];
  if(root.hasAttribute('data-site')){
    const sizes=make('div','','ga-options gs-type');
    sizes.setAttribute('role','group');
    sizes.setAttribute('aria-label','正文字号');
    const key='gray-archive.reader-size';
    function setSize(size){
      panel.style.setProperty('--mobile-text',size+'px');
      for(const option of sizes.children)option.setAttribute('aria-pressed',String(option.dataset.size===size));
    }
    for(const [size,label] of [['15','小字'],['16','标准'],['18','大字']]){
      const option=make('button',label);
      option.type='button';option.dataset.size=size;
      option.onclick=()=>{setSize(size);try{localStorage.setItem(key,size)}catch{ /* session only */ }};
      sizes.append(option);
    }
    let saved;
    try{saved=localStorage.getItem(key)}catch{ /* keep default */ }
    setSize(['15','18'].includes(saved)?saved:'16');
    $('.ga-breadcrumb').append(sizes);
    const group=make('div','','gs-steps');
    for(const by of [-1,1]){
      const button=make('button');
      button.type='button';button.dataset.chapter=by;
      button.setAttribute('aria-label',by<0?'上一节':'下一节');
      button.onclick=()=>{
        const part=chapters[(current?.i??0)+by];
        if(part)jump($('h2',part.section));
      };
      group.append(button);steps.push(button);
    }
    toggle.after(group);
  }
  // Capture the line under the reader's eye before changing the column width. A DOM
  // range survives reflow and doesn't require scanning every paragraph or formula.
  const focusButton=$('.ga-immerse');
  const focusLabel=$('span',focusButton);
  function readingAnchor(){
    const rect=paper.getBoundingClientRect();
    const x=rect.left+rect.width/2;
    const y=(stage?.getBoundingClientRect().top||0)+Math.min(scroller.clientHeight*.32,260);
    const hit=document.elementFromPoint(x,y);
    if(!paper.contains(hit))return paper;
    const caret=document.caretPositionFromPoint?.(x,y);
    if(caret?.offsetNode.nodeType===Node.TEXT_NODE && paper.contains(caret.offsetNode)){
      const range=document.createRange();
      range.setStart(caret.offsetNode,caret.offset);
      range.collapse(true);
      const line=range.getBoundingClientRect();
      if(line.height&&Math.abs(line.top-y)<60)return range;
    }
    return hit.closest('p,li,tr,figure,pre,h1,h2,h3,h4,.katex-display')||hit;
  }
  function immerse(on,keepPosition=true){
    focusButton.title=focusLabel.textContent=on?'退出沉浸':'沉浸阅读';
    focusButton.setAttribute('aria-label',focusButton.title);
    if(on===root.hasAttribute('data-immersive'))return;
    expand(false);
    const anchor=keepPosition&&scroller.scrollTop>4?readingAnchor():null;
    const before=anchor&&relativeY(anchor);
    root.toggleAttribute('data-immersive',on);
    if(anchor)scroller.scrollTop+=relativeY(anchor)-before;
    if(keepPosition&&document.activeElement!==focusButton)focusButton.focus({preventScroll:true});
    schedule();
  }
  immerse(false);
  focusButton.onclick=()=>immerse(!root.hasAttribute('data-immersive'));
  function expand(open) {
    toggle.setAttribute('aria-expanded', String(open));
    index.toggleAttribute('data-open', open);
    if (open) {
      const link=current?.link;
      nav.scrollTop = link ? nav.scrollTop + link.getBoundingClientRect().top - nav.getBoundingClientRect().top - nav.clientHeight/3 : 0;
    }
  }
  const percentage=$('[data-percentage]'),small=$('[data-small-progress]');
  const meter=$('.ga-meter i'),bar=make('i','','ga-progress-bar');
  bar.setAttribute('aria-hidden','true');index.append(bar);
  const position=$('[data-position]'),currentLabel=$('[data-current-label]');
  function track() {
    scheduled=false;
    if(panel.hidden)return;
    const height=scroller.clientHeight,mobile=compact();
    const line=Math.max(mobile?82:34,Math.min(height*.22,145));
    const offset=stage?.getBoundingClientRect().top||0;
    const top=prose.getBoundingClientRect().top-offset,size=prose.offsetHeight;
    const end=scroller.scrollHeight-height-scroller.scrollTop<2||top+size<=height;
    // Probe live positions so folding code and late images cannot stale the index.
    let lo=0,hi=locations.length;
    while(!end&&lo<hi){
      const mid=(lo+hi)>>>1;
      if(locations[mid].heading.getBoundingClientRect().top<=offset+line)lo=mid+1;
      else hi=mid;
    }
    const at=locations[end?locations.length-1:Math.max(0,lo-1)];
    if(at&&current!==at){
      let scroll;
      if(!mobile&&nav.scrollHeight>nav.clientHeight){
        const box=nav.getBoundingClientRect(),link=at.link.getBoundingClientRect();
        if(link.top<box.top||link.bottom>box.bottom)scroll=nav.scrollTop+link.top-box.top-box.height/2;
      }
      current?.link.removeAttribute('aria-current');at.link.setAttribute('aria-current','location');
      if(current?.i!==at.i){
        const from=current?.i??0;
        if(current){
          chapters[from].section.removeAttribute('data-current');
          chapters[from].item.removeAttribute('data-current');
        }
        for(let i=Math.min(from,at.i);i<Math.max(from,at.i);i++)chapters[i].item.toggleAttribute('data-read',i<at.i);
        chapters[at.i].section.setAttribute('data-current','');
        chapters[at.i].item.setAttribute('data-current','');
        if(steps.length){steps[0].disabled=at.i===0;steps[1].disabled=at.i===chapters.length-1}
        position.textContent=`${pad(at.i+1)} / ${pad(chapters.length)}`;
        currentLabel.textContent=pad(at.i+1)+'　'+chapters[at.i].name;
      }
      if(scroll!==undefined)nav.scrollTop=scroll;
      current=at;
    }
    const distance=Math.max(1,size-height+line);
    const percent=end?100:Math.round(Math.max(0,Math.min(1,(line-top)/distance))*100);
    const value=`${percent}%`;
    if(percentage.textContent!==value){
      index.dataset.progress=value;
      meter.style.transform=bar.style.transform=`scaleX(${percent/100})`;
      percentage.textContent=small.textContent=value;
    }
  }
  function schedule() {
    if (!scheduled && !panel.hidden) {
      scheduled = true;
      requestAnimationFrame(track);
    }
  }
  (stage || window).addEventListener('scroll', schedule, {passive:true});
  new ResizeObserver(() => { if (!compact()) expand(false); schedule(); }).observe(paper);
  window.addEventListener('resize', schedule);
  toggle.addEventListener('click', () => expand(!index.hasAttribute('data-open')));
  document.addEventListener('pointerdown', e => { if (!index.contains(e.target)) expand(false); });
  document.addEventListener('focusin', e => { if (!index.contains(e.target)) expand(false); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || panel.hidden || $('dialog[open]')) return;
    if (index.hasAttribute('data-open')) {
      expand(false);
      toggle.focus({preventScroll:true});
    } else if(root.hasAttribute('data-immersive')) immerse(false);
  });
  function jump(target, smooth = true) {
    expand(false);
    const offset = compact() ? 68 : target.matches('p') ? 18 : 30;
    const y = target === root ? 0 : scroller.scrollTop + relativeY(target) - offset;
    scroller.scrollTo({top:y, behavior:smooth && !still() ? 'smooth' : 'instant'});
    const focus = target === root ? topLink : target.matches('a') ? target : $('a', target);
    focus?.focus({preventScroll:true});
    schedule();
  }
  const feedbackTimers=new WeakMap();
  function copyFeedback(button,label,done,original,announcement=label){
    clearTimeout(feedbackTimers.get(button));
    button.textContent=label;button.setAttribute('aria-label',announcement);
    feedbackTimers.set(button,setTimeout(()=>{button.textContent=done;button.setAttribute('aria-label',original)},2200));
  }
  function contents() {
    chapters = [];
    locations = [];
    current = null;
    list.replaceChildren();
    expand(false);
    for (const [i, section] of all('.ga-chapter', prose).entries()) {
      const name = [...grayArticleText($('h2', section))].join('');
      const item = make('div', '', 'ga-index-item');
      chapters.push({section, item, name});
      list.append(item);
      for (const [j, heading] of all('h2,h3,h4', section).entries()) {
        if (!heading.id) heading.id = 'ga-part-' + i + '-' + j;
        const label = [...grayArticleText(heading)].join('');
        const anchor = make('a', label);
        anchor.setAttribute('href', '#' + heading.id);
        anchor.dataset.jump = '';
        const link = anchor.cloneNode(true);
        if (!heading.querySelector('a')) anchor.replaceChildren(...heading.childNodes);
        if (!j) {
          anchor.prepend(make('span',pad(i+1)));
          link.prepend(make('span',pad(i+1)));
        } else link.className = 'ga-sub ' + heading.localName;
        heading.replaceChildren(anchor);
        if(root.hasAttribute('data-public')){
          const copy=make('button','','ga-copy-section');
          copy.type='button';copy.title='复制章节链接';copy.setAttribute('aria-label','复制章节链接');
          copy.setAttribute('aria-live','polite');
          copy.onclick=async()=>{
            if(copy.textContent)return;
            const url=new URL(location.pathname,location.origin);
            url.hash=encodeURIComponent(heading.id);
            try{await navigator.clipboard.writeText(url.href);copyFeedback(copy,'已复制','',copy.title)}
            catch{anchor.click();copyFeedback(copy,'请复制地址栏','',copy.title)}
          };
          heading.append(copy);
        }
        item.append(link);
        locations.push({i, heading, link});
      }
    }
    panel.toggleAttribute('data-brief', chapters.length <= 1);
    if(!chapters.length)$('[data-current-label]').textContent='';
    schedule();
  }

  // Preserve the exact source for copying. Line numbers are drawn by CSS only.
  function prepareCode(pre) {
    const text = pre.textContent;
    const wrap = make('div', '', 'ga-listing');
    const fold = make('details', '', 'ga-code');
    fold.open = true;
    const summary = make('summary');
    summary.append(make('span', pre.dataset.language),make('b', pre.dataset.filename),make('i'));
    const copy = make('button', '复制', 'ga-copy');
    copy.type = 'button';
    copy.setAttribute('aria-label', '复制 ' + pre.dataset.filename);
    copy.setAttribute('aria-live','polite');
    const block = $('code', pre);
    block.replaceChildren();
    const newline = String.fromCharCode(10);
    const syntax = pre.dataset.language === 'CSS'
      ? /(\.[\w-]+|[\w-]+(?=:)|\d+(?:\.\d+)?(?:px|vw)?|[a-z]+(?=\())/g
      : /(\b(?:const|function|return|if|false|true)\b|\b\d+\b|\w+(?=\())/g;
    for (const [i, row] of text.split(newline).entries()) {
      const line = make('span', '', 'ga-line');
      if (i) block.append(newline);
      row.split(syntax).forEach((token, k) => {
        if (k % 2 === 0) line.append(token);
        else line.append(make('span',token, /^[0-9]/.test(token) ? 'ga-number' : /^(?:function|const|return|if|true|false|\.)/.test(token) ? 'ga-key' : 'ga-name'));
      });
      block.append(line);
    }
    pre.replaceWith(wrap);
    fold.append(summary,pre);
    wrap.append(fold,copy);
    copy.addEventListener('click', async () => {
      let done = false;
      try { await navigator.clipboard.writeText(text); done = true; } catch {
        if (!fold.open) fold.open = true;
        const range = document.createRange();
        range.selectNodeContents(block);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        try { done = document.execCommand('copy'); } catch { /* Keep the text selected. */ }
        if (done) selection.removeAllRanges();
      }
      copyFeedback(copy,done?'已复制':'已选中','复制','复制 '+pre.dataset.filename,done?'已复制代码':'已选中代码，请手动复制');
    });
  }
  function setTime(node,date) {
    node.dateTime = date;
    node.textContent = date.replaceAll('-','.');
  }
  function neighbours(older,newer) {
    const links = $('.ga-neighbours');
    links.replaceChildren();
    for (const [entry, next] of [[older,false],[newer,true]]) {
      if (!entry) continue;
      const link = make('a', '', next ? 'ga-next' : 'ga-prev');
      link.href = entry[1].url || (root.hasAttribute('data-site') ? '#post/'+entry[0] : '#ga-reading-title');
      link.dataset.article = entry[0];
      const label = make('span', next ? '下一篇' : '上一篇');
      label.append(make('i','','ga-arrow'));
      link.append(label,make('b',entry[1].title));
      links.append(link);
    }
  }
  function remember(origin,trigger,initial) {
    const rail = trigger.closest('.ga-window');
    source = {top:scroller.scrollTop, rail, left:rail?.scrollLeft, trigger, width:root.clientWidth, initial};
    const text = rail ? '返回时间线' : {covers:'返回封面图鉴',home:'返回首页',archive:'返回归档',tags:'返回标签',categories:'返回分类',about:'返回关于',author:'返回作者主页',messages:'返回消息通知','my-comments':'返回我的评论',moderation:'返回举报记录',me:'返回个人主页'}[origin];
    for (const label of all('[data-return-name]')) label.textContent = text;
  }
  // Only the reader can request the third-party player. Keep one active frame,
  // including when the page stays mounted behind a different view.
  let activeTrack;
  function closeTrack(){
    if(!activeTrack)return;
    const {button,frame}=activeTrack;
    frame.remove();
    button.setAttribute('aria-expanded','false');
    button.textContent='展开播放器';
    activeTrack=null;
  }
  prose.addEventListener('click',event=>{
    const button=event.target.closest('[data-track-toggle]');
    if(!button)return;
    const card=button.closest('.ga-track'),id=card.dataset.track;
    const closing=button===activeTrack?.button;
    closeTrack();
    if(closing||!/^\d{1,18}$/.test(id))return;
    const frame=make('iframe');
    frame.title='网易云音乐 · '+$('.ga-track-info :is(h3,b)',card).textContent;
    frame.referrerPolicy='no-referrer';
    frame.allow='encrypted-media';
    frame.setAttribute('sandbox','allow-scripts allow-same-origin');
    frame.src='https://music.163.com/outchain/player?type=2&id='+id+'&auto=0&height=66';
    button.textContent='收起播放器';
    button.setAttribute('aria-expanded','true');
    card.append(frame);
    activeTrack={button,frame};
    frame.scrollIntoView({block:'nearest',behavior:still()?'instant':'smooth'});
  });
  window.addEventListener('pagehide',closeTrack);
  root.addEventListener('ga:relock',()=>{
    immerse(false,false);
    closeTrack();
    contents();$('[data-current-label]').textContent='';
  });
  root.addEventListener('ga:return', () => {
    if (!source) return;
    const {top, rail, left, trigger, width, initial} = source;
    if (rail) rail.scrollLeft = left;
    scroller.scrollTop = top;
    if (!initial && width !== root.clientWidth) trigger.scrollIntoView({block:'nearest',inline:'nearest'});
  });
  root.addEventListener('ga:article', ({detail}) => {
    closeTrack();
    const {name,article,origin,trigger,initial,older,newer} = detail;
    featured = name === 'layers' || !!article.url;
    if (origin !== 'reading') remember(origin,trigger,initial);
    // Count only the visible expression, excluding the accessibility tree and TeX source.
    const text=[...grayArticleText(prose)].join('');
    const count = (text.match(/[\p{Script=Han}]|[a-zA-Z0-9_]+(?:-[a-zA-Z0-9_]+)*/gu) || []).length;
    const meta = $('[data-reading-meta]');
    meta.textContent = article.tag;
    meta.dataset.tag = article.tag;
    $('[data-file-id]').textContent = 'N° ' + String(detail.total - detail.index).padStart(3,'0');
    setTime($('[data-publish]'),article.date);
    const edited = article.markdown==null && $('#ga-entry-' + name)?.dataset.edited;
    $('[data-edited]').hidden = !edited;
    if (edited) setTime($('[data-edited] time'),edited);
    $('[data-words]').textContent = count.toLocaleString('en-US') + ' 字';
    $('[data-minutes]').textContent = '约 ' + Math.max(1, Math.ceil(count / 320)) + ' 分钟';
    for (const img of all('img[data-diagram]',prose)) img.src = root.hasAttribute('data-site')?'art/diagram.webp':$('.ga-figure img').src;
    for (const pre of all('pre[data-language]',prose)) prepareCode(pre);
    neighbours(older,newer);
    contents();
    const chapter=chapters[detail.section]?.section;
    if(chapter)requestAnimationFrame(()=>{if(prose.contains(chapter)&&!panel.hidden)jump(chapter,false)});
    const startAt = location.hash.slice(1) || stage?.dataset.start;
    if (initial && startAt && featured) {
      let id = startAt;
      try { id = decodeURIComponent(startAt); } catch { /* Keep malformed fragments literal. */ }
      const target = all('[data-legacy-anchor]',prose).find(h=>h.dataset.legacyAnchor===id) || document.getElementById(id);
      if (target && prose.contains(target)) requestAnimationFrame(() => {
        if (prose.contains(target)) jump(target,false);
      });
    }
    if (!stage && !initial && !detail.comment && location.hash) {
      try { history.replaceState(history.state, '', location.href.split('#')[0]); } catch { /* Restricted preview. */ }
    }
    if (!stage) document.title = article.title + ' · ' + (article.url?GrayPublic.title:'灰域档案');
    if (!initial && origin === 'reading' && !still()) paper.animate([{opacity:.65,translate:'0 8px'},{opacity:1,translate:'0 0'}],{duration:220,easing:'ease-out'});
  });
  root.addEventListener('ga:view', ({detail}) => {
    if (detail.view !== 'reading') {
      immerse(false,false);
      closeTrack();
      expand(false);
      if (!stage && !root.hasAttribute('data-public')) {
        document.title = '灰域档案 · 设计与开发笔记';
        if (location.hash) {
          try { history.replaceState(history.state,'',location.href.split('#')[0]); } catch { /* Restricted preview. */ }
        }
      }
    }
    schedule();
  });
  const lightbox = $('.ga-lightbox');
  const viewer = $('.ga-image-stage');
  const image = $('img', viewer);
  let scale = 1;
  function zoom(to) {
    const x = (viewer.scrollLeft+viewer.clientWidth/2) / viewer.scrollWidth;
    const y = (viewer.scrollTop+viewer.clientHeight/2) / viewer.scrollHeight;
    scale = Math.min(4,Math.max(1,to));
    image.style.width = scale*100 + '%';
    $('[data-zoom=reset]').textContent = scale*100 + '%';
    $('[data-zoom=out]').disabled = scale === 1;
    $('[data-zoom=in]').disabled = scale === 4;
    viewer.scrollLeft = x*viewer.scrollWidth - viewer.clientWidth/2;
    viewer.scrollTop = y*viewer.scrollHeight - viewer.clientHeight/2;
  }
  function enlarge(button) {
    const original = $('img',button);
    image.src = original.src;
    image.alt = original.alt;
    $('#ga-full-caption').textContent = $('figcaption b',button.parentElement).textContent;
    lightbox.showModal();
    zoom(1);
    $('[data-zoom=close]').focus({preventScroll:true});
  }
  lightbox.addEventListener('click', e => {
    const action = e.target.closest('[data-zoom]')?.dataset.zoom;
    if (e.target === lightbox || action === 'close') lightbox.close();
    if (action === 'in') zoom(scale+.5);
    if (action === 'out') zoom(scale-.5);
    if (action === 'reset') zoom(1);
    if (e.target === image) zoom(scale === 1 ? 2 : 1);
  });
  root.addEventListener('click', e => {
    const plate = e.target.closest('[data-enlarge]');
    if (plate) enlarge(plate);
    if (e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
    const link = e.target.closest('[data-jump],[data-to-top],[data-return-bottom]');
    if (!link) return;
    e.preventDefault();
    if (link.hasAttribute('data-return-bottom')) { topLink.click(); return; }
    const target = link.hasAttribute('data-to-top') ? root : document.getElementById(link.hash.slice(1));
    if (!target) return;
    jump(target);
    if (featured && !stage) {
      try { history.replaceState(history.state, '', target === root ? location.href.split('#')[0] : link.hash); } catch { /* Restricted preview. */ }
    }
  });
  if (globalThis.Tweak) {
    const prefs = {font:16,leading:190,width:710};
    const t = new Tweak({container:panel,onChange(){
      panel.style.setProperty('--ga-text-size',prefs.font+'px');
      panel.style.setProperty('--ga-leading',prefs.leading/100);
      panel.style.setProperty('--ga-line-width',prefs.width+'px');
    }});
    t.addSlider(prefs,'font',{label:'正文字号',min:15,max:19,unit:'px'});
    t.addSlider(prefs,'leading',{label:'正文行高',min:160,max:215,step:5,unit:'%'});
    t.addSlider(prefs,'width',{label:'正文最大宽度',min:580,max:800,step:10,unit:'px'});
  }
})();
