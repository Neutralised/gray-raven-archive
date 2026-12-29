(() => {
  const root = document.getElementById('gray-archive-preview');
  if (!root) return;
  const integrated=root.hasAttribute('data-site');
  const published=root.hasAttribute('data-public')?GrayPublic:null;
  const library=published || (integrated ? GrayLibrary.readBlog() : null);
  const articles=integrated ? library.articles : sampleArticles();
  const panels = [...root.querySelectorAll('[data-panel]')];
  const nav = [...root.querySelectorAll('.ga-navigation a')];
  const dialog = root.querySelector('.ga-search-dialog');
  decorateGrayDialog(dialog);
  const searchInput = dialog.querySelector('input');
  const searchResults = dialog.querySelector('[data-search-results]');
  const searchTrigger = root.querySelector('[data-open-search]');
  const footerHome = root.querySelector('.ga-footer a[data-view]');
  footerHome.firstChild.textContent = '回到顶部 ';
  const tagPicker = root.querySelector('.ga-tag-picker');
  const tagList = root.querySelector('[data-tag-list]');
  const readingTitle = root.querySelector('#ga-reading-title');
  const returnLink = root.querySelector('[data-back]');
  let activePanel = 'home';
  let priorPanel = 'home';
  let activeTag = '界面设计';
  let readingEntry = null;
  let currentPost,profile;
  let sourceTop=0;
  let site;
  const workspace = root.querySelector('[data-account]')||root.querySelector('.ga-workspace');
  function dateText(date) { return date.replaceAll('-', '.'); }
  function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function renderList(container, entries) {
    container.replaceChildren();
    for (const [name, article] of entries) {
      const link = element('a', '', 'ga-archive-row');
      link.href = article.url || (integrated ? '#post/'+name : '#ga-reading-title');
      link.dataset.article = name;
      const time = element('time', dateText(article.date));
      time.dateTime = article.date;
      link.append(time, element('strong', article.title), element('span', article.tag, 'ga-row-tag'));
      container.append(link);
    }
    if (!entries.length) container.append(element('p', '未找到相关文章。', 'ga-no-results'));
  }
  function setTag(tag) {
    activeTag = tag || activeTag;
    if(integrated && ![...tagPicker.children].some(b=>b.dataset.filter===activeTag))activeTag=tagPicker.firstElementChild?.dataset.filter;
    for (const button of tagPicker.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.filter === activeTag));
    renderList(tagList, entries.filter(([, article]) => (article.tags||[article.tag]).includes(activeTag)));
  }
  function clearProtected(){
    root.querySelector('[data-reading-prose]').replaceChildren();
    root.querySelector('.ga-reader .gc-banner')?.remove();
    root.querySelector('.ga-lock-again')?.remove();
    root.querySelector('[data-reading-lead]').textContent='';
    const meta=root.querySelector('[data-reading-meta]');meta.textContent='';delete meta.dataset.tag;
    root.dispatchEvent(new Event('ga:relock'));
  }
  function show(view, initial = false) {
    if(view!=='archive')stopOutline?.();
    if(view!=='reading'){
      readVersion++;
      if(activePanel==='reading'&&articles[currentPost]?.locked){
        clearProtected();
      }
    }
    if (activePanel !== 'reading') priorPanel = activePanel;
    const previous = activePanel;
    activePanel = view;
    footerHome.firstChild.textContent = view === 'home' ? '回到顶部 ' : '返回首页 ';
    for (const panel of panels) panel.hidden = panel.dataset.panel !== view;
    for (const link of nav) {
      if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    prepare(view);
    if(view==='archive')refreshBackdrop();
    if(published && view!=='reading'){
      const timeline=view==='archive'&&!archiveList.hidden;
      const node=timeline&&archiveRail.querySelector('[aria-expanded=true]')?.dataset.article;
      if(!initial)history.pushState(node?{node}:null,'',published.root+(view==='home'?'':view==='author'?'#author/'+profile:timeline?'#timeline':'#'+view));
      document.title=published.title;
    }
    if (previous !== view) root.dispatchEvent(new CustomEvent('ga:view', {detail:{previous,view}}));
    if (!initial) {
      const stage = root.closest('#ga-reader-stage');
      if (stage) stage.scrollTop = 0;
      else root.querySelector('.ga-masthead').scrollIntoView({ block: 'start' });
    }
  }
  let readVersion=0,stopOutline;
  async function read(name, trigger, initial = false, section) {
    let article = articles[name];
    if (!Object.hasOwn(articles,name)) return;
    stopOutline?.();
    const version=++readVersion;
    const comment=trigger?.dataset.comment;
    let rendered,lock;
    if(article.locked){
      if(initial)prepare('home');
      try {
        const {unlock}=await import(published.root+'blog/unlock.js');
        if(version!==readVersion)return;
        rendered=await unlock(root,article,published.root);
      } catch {
        const note=element('p','无法载入解锁界面，请刷新后重试。','ga-no-results');
        note.setAttribute('role','alert');root.querySelector('[data-panel]:not([hidden])').prepend(note);
      }
      if(version!==readVersion)return;
      if(!rendered){
        if(initial){history.replaceState(null,'',published.root);show('home',true)}
        trigger?.focus({preventScroll:true});return;
      }
      if(article.online){
        // Only this view receives the unlocked metadata. The catalog and search always keep their public fields.
        article={...article,...rendered.metadata,unlocked:true};
        lock=rendered.control;
        rendered=rendered.content;
      }else{
        const cover=rendered.querySelector('[data-sealed-cover]');
        article={...article,cover:cover?.getAttribute('src')||null};
        cover?.remove();
      }
      if(!initial)history.pushState(null,'',article.url+(comment?'#comment-'+comment:''));
    }else if(article.url){
      const pane=root.querySelector('[data-reading-prose]');
      if(initial && root.dataset.initial===name)rendered=pane;
      else try {
        const response=await fetch(article.url);
        if(!response.ok)throw Error('Page unavailable');
        rendered=new DOMParser().parseFromString(await response.text(),'text/html').querySelector('[data-reading-prose]');
        if(!rendered)throw Error('Article unavailable');
      } catch {
        if(version===readVersion)location.assign(article.url);
        return;
      }
      if(version!==readVersion)return;
      if(!initial)history.pushState(null,'',article.url+(comment?'#comment-'+comment:''));
    }else if(article.markdown!=null){
      rendered=await site.renderMarkdown(article.markdown);
      if(version!==readVersion)return;
    }
    root.querySelector('.ga-lock-again')?.remove();
    if(lock)root.querySelector('.ga-metadata').append(lock);
    currentPost = name;
    const edit=root.querySelector('[data-edit-post]');
    if(edit&&published)edit.hidden=!!article.locked&&!article.unlocked||(root.dataset.editable!=='*'&&!root.dataset.editable?.split(',').includes(name));
    if(edit)edit.href=(published?'/studio/':'author-preview.html')+'?edit='+encodeURIComponent(name);
    const byline=root.querySelector('[data-byline]');
    if(byline){
      byline.textContent=article.byline||'';byline.hidden=!article.byline;
      byline.href=published.root+'#author/'+article.profile;
      byline.onclick=event=>{if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey){event.preventDefault();showAuthor(article.profile)}};
    }
    if (activePanel !== 'reading') sourceTop=window.scrollY;
    readingTitle.textContent = article.title;
    root.querySelector('[data-reading-meta]').textContent = `${article.tag} ／ ${dateText(article.date)}`;
    root.querySelector('[data-reading-lead]').textContent = article.lead;
    const prose = root.querySelector('[data-reading-prose]');
    if(rendered!==prose)prose.replaceChildren();
    const rich = root.querySelector('#ga-entry-' + name);
    if(article.url){if(rendered!==prose)prose.append(...rendered.childNodes)}
    else if (rendered) prose.append(rendered);
    else if (rich) prose.append(rich.content.cloneNode(true));
    else for (const [title, text] of article.body) {
      const section = element('section', '', 'ga-chapter');
      section.append(element('h2', title), element('p', text));
      prose.append(section);
    }
    if (!root.hasAttribute('data-reader-preview') || activePanel !== 'reading') readingEntry = trigger;
    if (root.hasAttribute('data-reader-preview')) {
      const index = entries.findIndex(([key]) => key === name);
      root.dispatchEvent(new CustomEvent('ga:article', {detail: {
        name, article, index, total: entries.length, older: entries[index+1], newer: entries[index-1],
        origin: activePanel, trigger: readingEntry, initial, comment, section
      }}));
    }
    show('reading', initial);
    if (!initial) returnLink.focus({ preventScroll: true });
  }
  function showAuthor(id,initial=false){
    const posts=entries.filter(([,post])=>post.profile&&post.profile===id);
    if(!posts.length)return show('missing',initial);
    profile=id;
    root.querySelector('[data-author-name]').textContent=posts[0][1].byline;
    renderList(root.querySelector('[data-author-posts]'),posts);
    show('author',initial);
  }
  function filterSearch() {
    const query = searchInput.value.trim().toLocaleLowerCase();
    if (site) return site.search(query);
    const hits = Object.entries(articles).filter(([, article]) => [article.title, article.tag, article.lead].some(value => value.toLocaleLowerCase().includes(query)));
    renderList(searchResults, hits);
  }
  function openSearch() {
    if (dialog.open) return;
    stopOutline?.();
    searchInput.value = '';
    filterSearch();
    dialog.showModal();
    searchInput.focus();
  }
  root.addEventListener('click', async event => {
    const link = event.target.closest('a[data-view], a[data-article], a[data-back]');
    if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      const fromSearch = dialog.open;
      if (fromSearch) await dialog.close();
      if (link.hasAttribute('data-back')) {
        show(priorPanel);
        if (readingEntry?.isConnected) {
          readingEntry.focus({preventScroll:true});
          if (root.hasAttribute('data-reader-preview')) root.dispatchEvent(new CustomEvent('ga:return'));
          else readingEntry.scrollIntoView({block:'nearest',inline:'nearest'});
        }
      } else if (link.hasAttribute('data-article')) {
        read(link.dataset.article, fromSearch ? searchTrigger : link);
      } else {
        if (link.dataset.view === 'tags' && link.dataset.tag) {
          if (ready.has('tags')) setTag(link.dataset.tag);
          else activeTag=link.dataset.tag;
        }
        if (link.dataset.route) setMode(link.dataset.route);
        show(link.dataset.view);
      }
    }
    const tag = event.target.closest('button[data-filter]');
    if (tag) setTag(tag.dataset.filter);
  });
  document.addEventListener('keydown', event => {
    if (event.target !== document.body && !root.contains(event.target)) return;
    if (root.querySelector('.ga-lightbox[open], .ga-sheet[open]')) return;
    if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|TEXTAREA)$/.test(event.target.tagName)) return;
    event.preventDefault();
    openSearch();
  });
  searchTrigger.addEventListener('click', openSearch);
  dialog.querySelector('.ga-dialog-close').addEventListener('click', () => dialog.close());
  searchInput.addEventListener('input', filterSearch);

  const entries = Object.entries(articles).sort((a,b) => b[1].date.localeCompare(a[1].date));
  const featured=integrated?entries.slice().sort((a,b)=>b[1].priority-a[1].priority)[0]:entries.find(([name])=>name==='layers');
  if(integrated)setupBlog(root,entries,featured);
  const galleryView = root.hasAttribute('data-cover-preview') ? mountCoverGallery(root,entries,featured) : null;
  if (!galleryView) {
    const covers = {
      prism:'art/prism.webp', map:'art/map.webp', writing:'art/writing.webp', hexo:'art/hexo.webp',
      grid:'art/grid.webp', orbit:'art/orbit.webp', lattice:'art/lattice.webp'
    };
    const gallery = ['prism','map','writing','hexo','grid','orbit','lattice','prism','map','grid','orbit','writing','hexo','prism','lattice','orbit','map'];
    entries.forEach(([, article], index) => article.image = covers[gallery[index % gallery.length]]);
  }
  const archiveList = root.querySelector('[data-archive-list]');
  const archiveRoute = root.querySelector('[data-archive-route]');
  root.querySelector('[data-count]').textContent = entries.length + ' 篇';
  function mountArchive(){
    const months = new Map();
    for (const row of entries) {
      const month = row[1].date.slice(0,7);
      if (!months.has(month)) months.set(month, []);
      months.get(month).push(row);
    }
    for (const [month, records] of months) {
      const group = element('section','','ga-archive-layout');
      const dateHeading = element('h2','','ga-period');
      dateHeading.append(element('span','','ga-diamond'), month.slice(0,4) + ' 年 ' + month.slice(5) + ' 月');
      const rows = element('div','','ga-archive-list');
      renderList(rows,records);
      group.append(dateHeading,rows);
      archiveList.append(group);
    }
    site?.archive(months);
  }
  const heights = [.86, .04, .64, .33, 1, .46, .08, .8, .55, .12, .72, .22];
  const level = index => heights[index % heights.length];
  function card([name,post], index, records) {
    const item = element('li','','ga-entry');
    item.style.setProperty('--level',level(index));
    const minor=i=>i%2===1&&!(records[i]?.[1].priority>0);
    if(integrated){
      item.toggleAttribute('data-minor',minor(index));
      item.toggleAttribute('data-next-minor',minor(index+1));
    }
    if (index < records.length - 1) {
      const change = level(index+1) - level(index);
      item.style.setProperty('--delta',change);
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('class','ga-trace');
      svg.setAttribute('aria-hidden','true');
      svg.setAttribute('viewBox','0 0 100 100');
      svg.setAttribute('preserveAspectRatio','none');
      svg.toggleAttribute('data-climb', change < 0);
      const path = document.createElementNS(svg.namespaceURI,'path');
      path.setAttribute('d','M0 0 H14 L86 100 H100');
      path.setAttribute('fill','none');
      path.setAttribute('stroke','currentColor');
      path.setAttribute('stroke-width','2.4');
      path.setAttribute('vector-effect','non-scaling-stroke');
      svg.append(path);
      if(root.hasAttribute('data-motion-preview')){
        const signal=path.cloneNode();
        signal.setAttribute('class','ga-signal');
        svg.append(signal);
      }
      item.append(svg);
    }
    const link = element('a','','ga-card');
    link.href=post.url || (integrated ? '#post/'+name : '#ga-reading-title');
    link.dataset.article=name;
    link.setAttribute('aria-label',dateText(post.date) + '，' + post.title + '，' + post.tag);
    const node = element('div','','ga-node');
    const date = element('time',dateText(post.date).slice(5));
    date.dateTime = post.date;
    node.append(element('span','','ga-diamond'),date);
    const surface = element('div','','ga-card-surface');
    const picture = new Image(960,336);
    picture.alt='';
    if (!integrated) {
      if (galleryView) galleryView.load(picture,post,galleryView.thumbnail(post),true);
      else picture.src=post.image;
    }
    const content = element('div','','ga-card-content');
    content.append(element('p',post.tag),element('h3',post.title),element('span','','ga-arrow'));
    surface.append(picture,content);
    link.append(node,surface);
    item.append(link);
    return item;
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function mount(viewport,records,restoreLeft=0) {
    const route=viewport.parentNode;
    if(!records.length){route.hidden=true;return}
    const rail=viewport.querySelector('ol');
    const count=records.length;
    const windowed=integrated && count>32;
    const cells=new Map();
    if(windowed){
      rail.dataset.windowed='';
      rail.style.setProperty('--columns',count);
    }
    function ensure(i){
      if(cells.has(i))return cells.get(i);
      const cell=card(records[i],i,records);
      if(integrated&&viewport===archiveRail){
        const link=cell.querySelector('a');
        link.setAttribute('aria-expanded','false');link.setAttribute('aria-controls','ga-outline');
      }
      cell.dataset.index=i;
      cell.setAttribute('aria-posinset',i+1);
      cell.setAttribute('aria-setsize',count);
      if(windowed)cell.style.gridColumn=i+1;
      // Insert only missing cards. Reparenting a live link drops keyboard focus.
      let before=null;
      if(windowed)for(const child of rail.children){
        if(Number(child.dataset.index)>i){before=child;break}
      }
      rail.insertBefore(cell,before);
      cells.set(i,cell);
      return cell;
    }
    function illustrate(i){
      const cell=ensure(i);
      const picture=cell.querySelector('img');
      if(!picture.hasAttribute('src')){
        const post=records[i][1];
        galleryView.load(picture,post,galleryView.thumbnail(post),true);
      }
      return cell;
    }
    // Measure a real card first. The container determines both width and gap.
    for(let i=0;i<(windowed?1:count);i++)ensure(i);
    let low=-1,high=-1,selected=-1;
    function populate(left,view){
      const start=Math.max(0,Math.floor(left/stride)-2);
      const end=Math.min(count,Math.ceil((left+view)/stride)+2);
      if(start===low && end===high)return;
      low=start;high=end;
      for(const [i,cell] of cells){
        if((i>=start && i<end) || i===selected || cell.contains(document.activeElement))continue;
        if(windowed){cell.remove();cells.delete(i)}
        else {
          const image=cell.querySelector('img[src]');
          if(image){image.onerror=null;image.removeAttribute('src')}
        }
      }
      for(let i=start;i<end;i++)illustrate(i);
    }
    route.append(root.querySelector('#ga-browse-controls').content.cloneNode(true));
    const previous=route.querySelector('[data-step="-1"]');
    const next=route.querySelector('[data-step="1"]');
    const transport=route.querySelector('.ga-transport');
    const indicator=route.querySelector('.ga-ruler i');
    const counter=route.querySelector('.ga-range');
    let stride=0;
    let half=0,inset=4,view=0,max=0,track=0,travel=0;
    let target=0;
    let raf=0;
    const pad=n => String(n).padStart(2,'0');
    function update() {
      if (!stride || !view) return;
      const left=Math.min(max,Math.max(0,viewport.scrollLeft));
      if(integrated)populate(left,view);
      if(selected>=0||transport.hidden)return;
      if(previous.disabled!==(left<=1))previous.disabled=left<=1;
      if(next.disabled!==(left>=max-1))next.disabled=left>=max-1;
      viewport.toggleAttribute('data-at-end',next.disabled);
      indicator.style.transform=`translateX(${travel*left}%)`;
      const start=Math.min(count,1+Math.ceil((left-inset-half)/stride));
      const end=Math.max(start,Math.min(count,1+Math.floor((left+view-inset-half)/stride)));
      const label=pad(start)+(start===end?'':'–'+pad(end))+' / '+pad(count);
      if (counter.textContent!==label) counter.textContent=label;
    }
    function measure() {
      view=viewport.clientWidth;
      if (!view || !count) return;
      max=viewport.scrollWidth-view;
      half=rail.firstElementChild.getBoundingClientRect().width/2;
      const style=getComputedStyle(rail);
      inset=parseFloat(style.paddingLeft);
      stride=half*2+parseFloat(style.columnGap);
      if(restoreLeft){viewport.scrollLeft=restoreLeft;restoreLeft=0}
      if(selected>=0)move(selected*stride,false);
      if(selected<0)transport.hidden=max<=0;
      sizeThumb();
      update();
    }
    function sizeThumb(){
      if(selected<0&&track&&max>0&&!transport.hidden){
        // Use the thumb's own width for percentage translations, even at the 3px minimum.
        const width=Math.max(3,track*view/(view+max));
        indicator.style.width=width+'px';
        travel=100*(track-width)/(width*max);
        indicator.style.transform=`translateX(${travel*viewport.scrollLeft}%)`;
      }
    }
    new ResizeObserver(([{contentRect}])=>{
      track=contentRect.width;
      sizeThumb();
    }).observe(indicator.parentElement);
    function move(left,animated=true) {
      cancelAnimationFrame(raf);
      target=Math.max(0,Math.min(left,max));
      if(!animated||reduce.matches||root.hasAttribute('data-still')){
        viewport.scrollLeft=target;raf=0;return;
      }
      const delta=target-viewport.scrollLeft,begin=performance.now();
      // A fixed duration avoids a long tail on slower displays and subpixel stalls.
      const tick=now=>{
        const t=reduce.matches||root.hasAttribute('data-still')?1:Math.min(1,Math.max(0,(now-begin)/210));
        viewport.scrollLeft=target-delta*(1-t)**3;
        raf=t<1?requestAnimationFrame(tick):0;
      };
      raf=requestAnimationFrame(tick);
    }
    const cancel=()=>{cancelAnimationFrame(raf);raf=0;};
    viewport.addEventListener('pointerdown',cancel);
    viewport.addEventListener('scroll',update,{passive:true});
    viewport.addEventListener('wheel',event=>{
      if (event.ctrlKey || event.metaKey || event.shiftKey || !event.deltaY) return;
      if (Math.abs(event.deltaX)>=Math.abs(event.deltaY)) {cancel();return;}
      const step=event.deltaY*(event.deltaMode===1?18:event.deltaMode===2?viewport.clientWidth:1);
      const current=raf?target:viewport.scrollLeft;
      if (max<=1 || (step<0 && current<=1) || (step>0 && current>=max-1)) return;
      event.preventDefault();
      // A physical mouse notch moves one entry. Preserve precise trackpad deltas.
      const notch=event.deltaMode===1 || (Math.abs(step)>=80 && Number.isInteger(step) && !event.deltaX);
      if (notch) shift(Math.sign(step));
      else move(current+step,false);
    },{passive:false});
    function shift(by) {
      const current=raf?target:viewport.scrollLeft;
      const align=by>0 ? Math.floor((current+1)/stride)+1 : Math.ceil((current-1)/stride)-1;
      move(align*stride);
    }
    previous.addEventListener('click',()=>shift(-1));
    next.addEventListener('click',()=>shift(1));
    viewport.addEventListener('keydown',event=>{
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      const key=event.key;
      if (!['ArrowRight','ArrowLeft','PageUp','PageDown','Home','End'].includes(key)) return;
      event.preventDefault();
      const origin=event.target.closest('.ga-entry');
      if (origin && !key.startsWith('Page')) {
        const index=key==='Home'?0:key==='End'?count-1:(pending?.index??Number(origin.dataset.index))+(key==='ArrowRight'?1:-1);
        if(index<0||index>=count)return;
        if(selected>=0){select(index,true);return}
        const cell=integrated?illustrate(index):ensure(index);
        cell.querySelector('a').focus({preventScroll:true});
        move(index*stride+inset+half-viewport.clientWidth/2);
      } else if (key==='ArrowRight' || key==='ArrowLeft') shift(key==='ArrowRight'?1:-1);
      else if (key==='Home' || key==='End') move(key==='Home'?0:viewport.scrollWidth,false);
      else move(viewport.scrollLeft+(key==='PageDown'?1:-1)*viewport.clientWidth*.85);
    });
    if(integrated)viewport.addEventListener('focusin',event=>{
      const cell=event.target.closest('.ga-entry');
      if(cell)illustrate(Number(cell.dataset.index));
    });
    // Only the archive uses a second step. Home cards remain ordinary article links.
    let detail,pending,driver;
    const effects=[];
    const compact=matchMedia('(max-width:760px)');
    function settle(replay=false){
      const next=pending;
      pending=driver=null;
      for(const effect of effects)effect.cancel();
      effects.length=0;
      if(detail.inert){
        detail.hidden=true;detail.inert=false;
        detail.style.removeProperty('height');
      }
      if(replay&&next)select(next.index,next.focus);
    }
    function play(node,frames,duration,reverse=false){
      const effect=node.animate(reverse?frames.reverse():frames,{duration,easing:'cubic-bezier(.2,.75,.24,1)',fill:'both'});
      effects.push(effect);
      return effect;
    }
    // The desktop rail keeps its stride. One anchor moves every card and connector.
    // On narrow screens the stepped route flattens, so also track nearby rows.
    function snapshot(index,fold){
      const anchor=ensure(index),rect=anchor.getBoundingClientRect();
      const rows=[],traces=[];
      if(fold&&compact.matches)for(let i=Math.max(0,index-3);i<=Math.min(index+3,count-1);i++){
        const cell=cells.get(i);
        if(!cell)continue;
        if(cell!==anchor)rows.push([cell,cell.getBoundingClientRect()]);
        const trace=cell.querySelector('.ga-trace');
        if(trace)traces.push(trace);
      }
      return {anchor,rect,rows,traces};
    }
    function transition({anchor,rect,rows,traces},fold,closing){
      const end=anchor.getBoundingClientRect();
      const dx=rect.left-end.left+(rect.width-end.width)/2,dy=rect.top-end.top;
      const duration=fold?240:190;
      const shifts=rows.filter(([cell])=>cell.isConnected).map(([cell,start])=>{
        const now=cell.getBoundingClientRect();
        return [cell,start.left-now.left+(start.width-now.width)/2-dx,start.top-now.top-dy];
      });
      // Translate the clipping window vertically so the selected card stays visible.
      if(dy)play(viewport,[{transform:`translateY(${dy}px)`},{transform:'none'}],duration);
      for(const [cell,x,y] of shifts)play(cell,[{transform:`translate(${x}px,${y}px)`},{transform:'none'}],duration);
      // A flattened connector would cross the neighbouring title until rows align.
      for(const trace of traces)play(trace,[{opacity:0},{opacity:0,offset:.93},{opacity:1}],duration);
      // Home/End can cross thousands of entries. Don't fly through unloaded cells.
      driver=play(rail,Math.abs(dx)>view*2?[{opacity:.45},{opacity:1}]:
        [{transform:`translateX(${dx}px)`},{transform:'none'}],duration);
      if(fold)play(detail,[{transform:compact.matches?'translateY(100%)':'translateX(100%)'},
        {transform:'none'}],duration,closing);
      play(detail.querySelector('.gs-summary'),[{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],160,closing);
      driver.onfinish=e=>{if(driver===e.target)settle(true)};
    }
    // A negative index closes the outline. Only the latest destination survives.
    function select(index,focus=false,instant=false){
      if(index < -1||index>=count)return;
      if(driver&&!instant){pending=index===selected?null:{index,focus};return}
      if(driver)settle();
      if(index===selected){if(index>=0)move(index*stride);return}
      ++readVersion;
      const opening=selected<0,closing=index<0;
      const before=!instant&&!reduce.matches&&!root.hasAttribute('data-still')&&rail.animate&&
        snapshot(closing?selected:index,opening||closing);
      const panelHeight=before&&closing?detail.offsetHeight:0;
      if(!opening)cells.get(selected).querySelector('a').setAttribute('aria-expanded','false');
      if(closing){
        const old=selected,link=ensure(old).querySelector('a');selected=-1;
        if(before){detail.style.height=panelHeight+'px';detail.inert=true}
        else detail.hidden=true;
        route.removeAttribute('data-peek');
        if(published)history.replaceState({...history.state,node:null},'');
        if(focus)link.focus({preventScroll:true});
        measure();move(old*stride+half+inset-view/2,false);update();
      }else{
        selected=index;
        renderOutline(index,opening,focus);
      }
      if(before)transition(before,opening||closing,closing);
    }
    function renderOutline(index,opening,keepFocus){
      const [name,post]=records[index],link=illustrate(index).querySelector('a');
      link.setAttribute('aria-expanded','true');
      if(opening){detail.hidden=false;route.setAttribute('data-peek','')}
      const title=element('h2',post.title),body=element('div','','gs-summary');
      title.tabIndex=-1;title.id='gs-outline-title';
      body.append(element('time',dateText(post.date)+'　'+post.tag),title);
      if(post.lead)body.append(element('p',post.lead));
      const template=published||post.markdown!=null?null:document.getElementById('ga-entry-'+name)?.content;
      const outline=post.locked?[]:post.outline||Array.from(template?.querySelectorAll('.ga-chapter h2')||[],h=>h.textContent);
      if(outline.length>1)for(const [i,label] of outline.slice(0,8).entries()){
        const jump=element('button',label);jump.prepend(element('span',pad(i+1)));
        jump.onclick=()=>read(name,link,false,i);body.append(jump);
      }
      const scroll=detail.querySelector('.gs-outline-scroll');
      scroll.replaceChildren(body);
      const action=detail.querySelector('a');
      action.href=link.href;action.firstChild.textContent=post.locked?'解锁文章':'开始阅读';
      action.onclick=e=>{
        if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
        e.preventDefault();read(name,link);
      };
      for(const b of detail.querySelectorAll('[data-by]'))b.disabled=!records[index+Number(b.dataset.by)];
      if(published)history.replaceState({...history.state,node:name},'');
      if(opening)measure();else {move(index*stride,false);update()}
      scroll.scrollTop=0;
      (keepFocus?link:title).focus({preventScroll:true});
      if(opening)route.scrollIntoView({block:'nearest'});
    }
    if(integrated&&viewport===archiveRail){
      detail=element('aside','','gs-outline');detail.hidden=true;detail.id='ga-outline';
      detail.setAttribute('aria-labelledby','gs-outline-title');
      detail.innerHTML=`<div class="gs-outline-nav"><button aria-label="上一篇" data-by="-1">←</button>
        <button aria-label="下一篇" data-by="1">→</button><button aria-label="关闭大纲">×</button></div>
        <div class="gs-outline-scroll"></div><a class="ga-primary">开始阅读<span class="ga-arrow" aria-hidden="true"></span></a>`;
      route.append(detail);
      const close=(focus=true,instant=false)=>select(-1,focus,instant);
      const step=by=>{
        const index=(pending?.index>=0?pending.index:selected)+by;
        if(index>=0)select(index);
      };
      stopOutline=()=>{if(driver)settle()};
      const finish=()=>{if(driver)settle(true)};
      reduce.addEventListener('change',finish);
      new MutationObserver(finish).observe(root,{attributeFilter:['data-still']});
      window.addEventListener('resize',finish);
      detail.querySelector('button:last-child').onclick=()=>close();
      for(const b of detail.querySelectorAll('[data-by]'))b.onclick=()=>step(Number(b.dataset.by));
      viewport.addEventListener('click',e=>{
        const cell=e.target.closest('.ga-card');
        if(!cell||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
        e.preventDefault();e.stopPropagation();select(Number(cell.parentNode.dataset.index));
      });
      root.addEventListener('click',e=>{
        if(activePanel==='archive'&&e.target.closest('.ga-archive')&&!e.target.closest('.gs-outline,.ga-card,dialog,.ga-transport'))close(false,!!e.target.closest('[data-mode]'));
      },true);
      document.addEventListener('keydown',e=>{
        if(activePanel!=='archive'||route.hidden||e.defaultPrevented||root.querySelector('dialog[open]'))return;
        if(selected<0){if(e.key==='Escape')pending=null;return}
        if(e.key==='Escape'){e.preventDefault();close()}
        if(detail.contains(e.target)&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
          e.preventDefault();step(e.key==='ArrowLeft'?-1:1);
        }
      });
      viewport.addEventListener('ga:locate',()=>close(false,true));
      if(published&&history.state?.node)select(records.findIndex(([name])=>name===history.state.node),false,true);
    }
    if(viewport.hasAttribute('data-archive-window')){
      viewport.addEventListener('ga:locate',event=>{
        const position=records.findIndex(([key])=>key===event.detail);
        if(position<0)return;
        measure();
        if(!stride)return;
        const columns=Math.max(1,Math.round(viewport.clientWidth/stride));
        move(stride*Math.max(0,position-Math.floor(columns/2)),false);
        update();
        const anchor=ensure(position).querySelector('a');
        anchor.focus({preventScroll:true});
        anchor.setAttribute('data-located','');
        anchor.addEventListener('blur',()=>anchor.removeAttribute('data-located'),{once:true});
      });
    }
    // Opening/closing already measures synchronously. Ignore the duplicate resize delivery.
    new ResizeObserver(()=>{if(viewport.clientWidth!==view)measure()}).observe(viewport);
    measure();
  }
  const homeRail=root.querySelector('[data-home-window]');
  const archiveRail=root.querySelector('[data-archive-window]');
  const portrait=matchMedia('(orientation:portrait)');
  let backdrop;
  function refreshBackdrop(){
    const {background,backgroundBase}=root.dataset;
    if(!background||archiveRoute.hidden||activePanel!=='archive'){
      if(!background){backdrop?.remove();backdrop=null;archiveRoute.removeAttribute('data-photo')}
      return;
    }
    const src=backgroundBase+background+'/'+(portrait.matches?'tall':'wide')+'.jpg';
    if(backdrop?.getAttribute('src')===src)return;
    backdrop?.remove();archiveRoute.removeAttribute('data-photo');
    const img=backdrop=new Image();img.alt='';img.className='gs-backdrop';
    img.onload=()=>{if(img===backdrop){root.append(img);archiveRoute.setAttribute('data-photo','')}};
    img.onerror=()=>{if(img===backdrop)backdrop=null};img.src=src;
  }
  portrait.addEventListener('change',refreshBackdrop);
  const saved=workspace && history.state?.bookmark;
  const ready=new Set();
  if(integrated)site=mountSite(root,entries,renderList,element);
  // Prepare before ga:view so focus, cover location and transitions see the
  // finished panel. Keep the mounted nodes and their listeners on return.
  function prepare(view){
    const key=view==='archive' && archiveList.hidden?'timeline':view;
    if(ready.has(key))return;
    switch(key){
      case 'home':
        mount(homeRail,entries.filter(row=>row!==featured),saved?.home);
        break;
      case 'timeline':
        mount(archiveRail,entries,saved?.rail);
        break;
      case 'archive': mountArchive();break;
      case 'tags': site?.tags();setTag(activeTag);break;
      case 'categories': site?.categories(saved?.category);break;
      case 'covers': galleryView?.mount();break;
      case 'about': site?.about();break;
    }
    ready.add(key);
  }
  // Keep the standalone design studies fully populated for comparison.
  if(!integrated)for(const view of ['home','archive','timeline','tags','covers'])prepare(view);
  function setMode(mode) {
    if(mode!=='timeline')stopOutline?.();
    archiveList.hidden=mode==='timeline';
    archiveRoute.hidden=!archiveList.hidden;
    if(activePanel==='archive'){prepare('archive');refreshBackdrop()}
    for (const b of root.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed',String(mode===b.dataset.mode));
  }
  for (const b of root.querySelectorAll('[data-mode]')) b.addEventListener('click',()=>{
    setMode(b.dataset.mode);
    if(published)history.replaceState({...history.state,node:null},'',published.root+(archiveList.hidden?'#timeline':'#archive'));
    if (galleryView) galleryView.save();
    else window.openai?.setWidgetState?.({privateContent:{mode:b.dataset.mode}})?.catch(()=>{});
  });
  const restore=state=>{const m=state?.privateContent?.mode;if (m==='timeline'||m==='list') setMode(m);};
  restore(window.openai?.widgetState);
  window.addEventListener('openai:set_globals',e=>restore(e.detail?.globals?.widgetState));
  // Store reader state only in this history entry. No draft contents or
  // arbitrary return URLs are passed to the independent author page.
  if (workspace) root.addEventListener('click',e=>{
    const action=e.target.closest('[data-write]');
    if (!action || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return;
    const bookmark={panel:activePanel, prior:priorPanel, post:currentPost, sourceTop,
      profile,tag:activeTag, mode:archiveRoute.hidden?'list':'timeline', y:window.scrollY,
      home:ready.has('home')?homeRail.scrollLeft:saved?.home,
      rail:ready.has('timeline')?archiveRail.scrollLeft:saved?.rail, category:site?.category()??saved?.category,
      gallery:galleryView?.selection(),
      fromContents:!!action.closest('#ga-contents'), managing:action.dataset.write==='manage', edit:action.hasAttribute('data-edit-post'),
      folds:[...root.querySelectorAll('.ga-code')].map(node=>node.open),
      search:dialog.open?{query:searchInput.value,top:searchResults.scrollTop}:null};
    try { history.replaceState({...history.state,bookmark},''); } catch { return; }
    // Preserve both the #manage destination and any ?edit= article ID.
    const destination=new URL(action.href);
    destination.searchParams.set('from','blog');
    e.preventDefault();
    location.assign(destination.href);
  });
  if(published){
    window.addEventListener('pagehide',()=>{if(activePanel==='reading'&&articles[currentPost]?.locked)clearProtected()});
    window.addEventListener('popstate',()=>location.reload());
    window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  }
  if(integrated&&!published)window.addEventListener('pageshow',event=>{
    if(event.persisted && GrayLibrary.readBlog().revision!==library.revision)location.reload();
  });
  if (saved && panels.some(p=>p.dataset.panel===saved.panel)) {
    setMode(saved.mode);
    if(integrated)activeTag=saved.tag;
    else setTag(saved.tag);
    galleryView?.restore?.({privateContent:{cover:saved.gallery}});
    const missing=saved.panel==='reading'&&!Object.hasOwn(articles,saved.post);
    const from=missing?'archive':saved.panel==='reading'?saved.prior:saved.panel;
    if(from==='author')showAuthor(saved.profile,true);else show(from,true);
    let restored;
    if (!missing && saved.panel==='reading') {
      const panel=panels.find(p=>p.dataset.panel===from);
      const trigger=[...panel.querySelectorAll('[data-article]')].find(a=>a.dataset.article===saved.post && a.getClientRects().length) || searchTrigger;
      window.scrollTo(0,saved.sourceTop);
      restored=read(saved.post,trigger,true).then(()=>{
        root.querySelectorAll('.ga-code').forEach((node,i)=>{node.open=saved.folds[i]??true});
      });
    }
    if (saved.search) {
      openSearch(); searchInput.value=saved.search.query; filterSearch(); searchResults.scrollTop=saved.search.top;
    }
    const finish=()=>{
      if (!saved.search) {
        const selector=saved.managing?'[data-write="manage"]':'[data-write=""]';
        const note=saved.fromContents && root.querySelector('#ga-contents '+selector);
        const edit=saved.edit && root.querySelector('[data-edit-post]');
        const target=note||edit;
        (target && target.getClientRects().length ? target : workspace.querySelector('.gu-trigger')||workspace.querySelector(selector))?.focus({preventScroll:true});
      }
      window.scrollTo(0,saved.y);
    };
    window.addEventListener('pageshow',e=>{ if(!e.persisted) Promise.resolve(restored).then(()=>requestAnimationFrame(finish)) },{once:true});
    history.replaceState({...history.state,bookmark:null},'');
  } else if (site) {
    const target=root.dataset.initial?'post/'+root.dataset.initial:location.hash.slice(1)||'home';
    if(published&&target.startsWith('author/'))showAuthor(target.slice(7),true);
    else if(target==='timeline'||(target==='archive'&&history.state?.node)) {setMode('timeline');show('archive',true)}
    else if(target==='search') {show('home',true);openSearch()}
    else if(target.startsWith('post/') && Object.hasOwn(articles,target.slice(5))) read(target.slice(5),root.querySelector('.ga-primary'),true);
    else if(target.startsWith('ga-') && !published && articles.layers && root.querySelector('#ga-entry-layers').content.getElementById(target)) read('layers',root.querySelector('.ga-primary'),true);
    else show(target!=='reading' && panels.some(p=>p.dataset.panel===target)?target:'missing',true);
  } else if (galleryView && location.hash === '#timeline') {
    setMode('timeline');
    show('archive',true);
  } else if (galleryView && (!location.hash || location.hash === '#covers')) {
    show('covers',true);
  } else if (root.hasAttribute('data-reader-preview') && location.hash !== '#home') {
    read('layers', root.querySelector('.ga-primary'), true);
  }
  if (globalThis.Tweak && !root.hasAttribute('data-motion-preview')) {
    const options={facets:82, contour:52, stagger:100};
    const tweak = new Tweak({container:root,onChange(){
      root.style.setProperty('--ga-facets',options.facets/100);
      root.style.setProperty('--ga-map-opacity',options.contour/100);
      root.style.setProperty('--ga-relief',options.stagger/100);
    }});
    tweak.addSlider(options,'facets',{label:'渐变三角面浓度',min:0,max:100,unit:'%'});
    tweak.addSlider(options,'contour',{label:'等高线浓度',min:0,max:100,unit:'%'});
    tweak.addSlider(options,'stagger',{label:'卡片高低差',min:30,max:140,unit:'%'});
  }
})();
