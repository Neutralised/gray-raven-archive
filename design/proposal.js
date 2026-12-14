(() => {
  const root = document.getElementById('gray-archive-preview');
  if (!root) return;
  const articles = {
    layers: { title: '把《战双》的界面拆成三层', date: '2026-12-12', tag: '界面设计', lead: '关卡地图上的蓝色菱形和连线，放进博客，能帮读者找到文章吗？', body: [['底层 · 背景', '打开关卡地图，第一眼能看见的是关卡。等高线藏在后面，让路径有了方位。用在博客上，这些线条可以留在页边，给正文腾出一块干净的底色。'], ['中层 · 内容', '置顶文章和归档列表使用直角边线和少量切角。日期跟着卡片走，相邻封面之间用折线连接。读者可以先扫过时间，也可以直接挑一篇感兴趣的文章。'], ['上层 · 交互', '空心菱形标出文章的位置，最新一篇用实心标记。关掉颜色，读者依然可以根据形状判断哪一篇更新。']] },
    map: { title: '从关卡地图到文章时间线', date: '2026-12-10', tag: '界面设计', lead: '把关卡的节点结构借给最近文章区。', body: [['节点如何排序', '文章按发布日期倒序排列。日期标记贴着各自的文章，连线在节点之间传递先后关系。'], ['窄屏阅读', '手机上仍然沿着同一条路线浏览。向左轻扫封面就能看到更早的文章，想按月份查找时也可以切到归档列表。']] },
    writing: { title: '中文长文的行距与留白', date: '2026-12-06', tag: '写作笔记', lead: '让段落、插图和标题各有位置。', body: [['用小标题定位', '一段文字解决一个问题。读者通过小标题先找到感兴趣的部分，再决定是否从头读起。'], ['给中文留出行距', '正文保持单栏。较宽的行距让相邻段落容易分辨，日期和标签放在标题附近。']] },
    hexo: { title: '我的 Hexo 主题目录', date: '2026-12-02', tag: '开发笔记', lead: '梳理首页、归档和文章的共用结构。', body: [['首页与组件', '顶栏和页脚共享，首页从文章元数据里取标题、日期、标签和封面。'], ['归档与正文', '归档按日期组织。文章正文使用独立阅读布局，共用标题、分隔线和交互样式。']] }
  };
  const panels = [...root.querySelectorAll('[data-panel]')];
  const nav = [...root.querySelectorAll('.ga-navigation a')];
  const dialog = root.querySelector('.ga-search-dialog');
  const searchInput = dialog.querySelector('input');
  const searchResults = dialog.querySelector('[data-search-results]');
  const searchTrigger = root.querySelector('[data-open-search]');
  const footerHome = root.querySelector('.ga-footer a');
  footerHome.firstChild.textContent = '回到顶部 ';
  const tagPicker = root.querySelector('.ga-tag-picker');
  const tagList = root.querySelector('[data-tag-list]');
  const readingTitle = root.querySelector('#ga-reading-title');
  const returnLink = root.querySelector('[data-back]');
  let activePanel = 'home';
  let priorPanel = 'home';
  let activeTag = '界面设计';
  let readingEntry = null;
  let currentPost;
  let sourceTop=0;
  let site;
  const write = root.querySelector('[data-write]');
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
      link.href = root.hasAttribute('data-site') ? '#post/'+name : '#ga-reading-title';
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
    for (const button of tagPicker.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.filter === activeTag));
    renderList(tagList, Object.entries(articles).filter(([, article]) => article.tag === activeTag));
  }
  function show(view, initial = false) {
    if (activePanel !== 'reading') priorPanel = activePanel;
    const previous = activePanel;
    activePanel = view;
    footerHome.firstChild.textContent = view === 'home' ? '回到顶部 ' : '返回首页 ';
    for (const panel of panels) panel.hidden = panel.dataset.panel !== view;
    for (const link of nav) {
      if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (previous !== view) root.dispatchEvent(new CustomEvent('ga:view', {detail:{previous,view}}));
    if (!initial) {
      const stage = root.closest('#ga-reader-stage');
      if (stage) stage.scrollTop = 0;
      else root.querySelector('.ga-masthead').scrollIntoView({ block: 'start' });
    }
  }
  function read(name, trigger, initial = false) {
    const article = articles[name];
    if (!Object.hasOwn(articles,name)) return;
    currentPost = name;
    if (activePanel !== 'reading') sourceTop=window.scrollY;
    readingTitle.textContent = article.title;
    root.querySelector('[data-reading-meta]').textContent = `${article.tag} ／ ${dateText(article.date)}`;
    root.querySelector('[data-reading-lead]').textContent = article.lead;
    const prose = root.querySelector('[data-reading-prose]');
    prose.replaceChildren();
    const rich = root.querySelector('#ga-entry-' + name);
    if (rich) prose.append(rich.content.cloneNode(true));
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
        origin: activePanel, trigger: readingEntry, initial
      }}));
    }
    show('reading', initial);
    if (!initial) returnLink.focus({ preventScroll: true });
  }
  function filterSearch() {
    const query = searchInput.value.trim().toLocaleLowerCase();
    if (site) return site.search(query);
    const hits = Object.entries(articles).filter(([, article]) => [article.title, article.tag, article.lead].some(value => value.toLocaleLowerCase().includes(query)));
    renderList(searchResults, hits);
  }
  function openSearch() {
    if (dialog.open) return;
    searchInput.value = '';
    filterSearch();
    dialog.showModal();
    searchInput.focus();
  }
  root.addEventListener('click', event => {
    const link = event.target.closest('a[data-view], a[data-article], a[data-back]');
    if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      const fromSearch = dialog.open;
      if (fromSearch) dialog.close();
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
        if (link.dataset.view === 'tags') setTag(link.dataset.tag);
        if (link.dataset.route) setMode(link.dataset.route);
        show(link.dataset.view);
      }
    }
    const tag = event.target.closest('button[data-filter]');
    if (tag) setTag(tag.dataset.filter);
  });
  document.addEventListener('keydown', event => {
    if (event.target !== document.body && !root.contains(event.target)) return;
    if (root.querySelector('.ga-lightbox[open]')) return;
    if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|TEXTAREA)$/.test(event.target.tagName)) return;
    event.preventDefault();
    openSearch();
  });
  searchTrigger.addEventListener('click', openSearch);
  dialog.querySelector('.ga-dialog-close').addEventListener('click', () => dialog.close());
  searchInput.addEventListener('input', filterSearch);

  // Additional sample posts share the listing, tag, search and reading views.
  const notes = [
    ['2026-11-25','用 CSS 绘制细线地图','开发笔记','用两组相交的渐变画出网格。','先给底图加上横线与竖线，再把颜色调淡。缩到手机宽度时，保留原先的线距，只裁掉屏幕以外的部分。'],
    ['2026-11-18','为封面建立一套几何规则','界面设计','七张封面的共同点是同一套构图比例。','每张图只保留一个视觉中心。把它们缩小到归档卡片的尺寸，如果还分得清各自的轮廓，就可以继续加刻度与细线。'],
    ['2026-11-09','个人博客信息架构草图','设计手记','访客通常从一篇文章开始认识博客。','我先画出从文章到标签、再从标签回到归档的路线，最后才补上首页。这样的顺序让每个入口都有明确的去处。'],
    ['2026-10-29','主题组件的命名方式','开发笔记','把同一个组件在模板和样式中的名字统一起来。','例如标题、日期、封面都归属于文章卡片。用同一前缀组织这些元素，就能通过名称找到对应的模板。'],
    ['2026-10-21','阅读视线如何找到焦点','界面设计','小小的实心菱形能引导视线落到一篇文章上。','拿掉强调色，再检查日期签、焦点框和标题字号。只剩灰度时，也应该能分辨当前选中的文章。'],
    ['2026-10-11','整理文章元数据','开发笔记','日期决定顺序，标签负责把相关内容聚到一起。','新建文章时填入标题和日期，封面可以稍后补齐。归档和搜索使用同一份元数据，省去重复编辑。'],
    ['2026-09-27','记一次构图比例调整','设计手记','把主图右移一点，标题便能多留两个字的空间。','测试时我选了三种长度的标题。长标题自然换到第二行后，仍需要与下方摘要保持足够的距离。'],
    ['2026-09-16','内容页面的标题层级','写作笔记','只读一遍小标题也应该能看出文章的脉络。','先摘出所有小标题，按顺序读一遍。遇到含义重复的地方，合并段落往往比增加一级标题更有效。'],
    ['2026-09-04','在窄屏下整理导航','开发笔记','手指点按时，文字周围也需要留出空间。','手机上把站名和搜索留在第一行，四个常用入口移到下一行平分宽度。这样就能保留完整的中文标签。'],
    ['2026-08-20','档案卡片的边角细节','界面设计','一道切角就能让普通矩形拥有方向感。','右下角的斜切与阅读按钮朝向一致。切角的尺寸始终小于一行文字的高度，避免打断标题的轮廓。'],
    ['2026-08-06','把零散笔记编成时间顺序','写作笔记','有些笔记在写完很久后才会找到合适的位置。','把日期写在标题旁边，再按月份回看，就能发现几篇独立的记录其实描述了同一次改动。'],
    ['2026-07-19','颜色与形状一起说明状态','设计手记','一次只点亮一个导航入口。','把当前页的文字改为蓝色，并在它的下方放一条细线。即使颜色差异不明显，位置依旧清楚。'],
    ['2026-07-03','开始搭建个人档案','开发笔记','为刚写下的文章留一个回头能找到的位置。','第一版只放了日期、标题和链接。随着内容慢慢积累，按月回看文章的需求也变得清晰起来。']
  ];
  for (const [date,title,tag,lead,text] of notes) articles[date] = {date,title,tag,lead,body:[['笔记',text]]};
  const entries = Object.entries(articles).sort((a,b) => b[1].date.localeCompare(a[1].date));
  const galleryView = root.hasAttribute('data-cover-preview') ? mountCoverGallery(root,entries) : null;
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
  setTag(activeTag);
  const heights = [.86, .04, .64, .33, 1, .46, .08, .8, .55, .12, .72, .22];
  const level = index => heights[index % heights.length];
  function card([name,post], index, records) {
    const item = element('li','','ga-entry');
    item.style.setProperty('--level',level(index));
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
      item.append(svg);
    }
    const link = element('a','','ga-card');
    link.href=root.hasAttribute('data-site') ? '#post/'+name : '#ga-reading-title';
    link.dataset.article=name;
    link.setAttribute('aria-label',dateText(post.date) + '，' + post.title + '，' + post.tag);
    const node = element('div','','ga-node');
    const date = element('time',dateText(post.date).slice(5));
    date.dateTime = post.date;
    node.append(element('span','','ga-diamond'),date);
    const surface = element('div','','ga-card-surface');
    const picture = new Image(960,336);
    picture.alt='';
    if (galleryView) galleryView.load(picture,post,post.image,true);
    else picture.src=post.image;
    const content = element('div','','ga-card-content');
    content.append(element('p',post.tag),element('h3',post.title),element('span','','ga-arrow'));
    surface.append(picture,content);
    link.append(node,surface);
    item.append(link);
    return item;
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function mount(viewport,records) {
    const route=viewport.parentNode;
    const rail=viewport.querySelector('ol');
    rail.replaceChildren(...records.map(card));
    route.append(root.querySelector('#ga-browse-controls').content.cloneNode(true));
    const previous=route.querySelector('[data-step="-1"]');
    const next=route.querySelector('[data-step="1"]');
    const indicator=route.querySelector('.ga-ruler i');
    const counter=route.querySelector('.ga-range');
    const cells=[...rail.children];
    let stride=0;
    let half=0;
    let target=0;
    let raf=0;
    const pad=n => String(n).padStart(2,'0');
    function update() {
      const view=viewport.clientWidth;
      if (!stride || !view) return;
      const max=viewport.scrollWidth-view;
      const left=Math.min(max,Math.max(0,viewport.scrollLeft));
      previous.disabled=left<=1;
      next.disabled=left>=max-1;
      viewport.toggleAttribute('data-at-end',next.disabled);
      indicator.style.left=(100*left/viewport.scrollWidth)+'%';
      indicator.style.width=(100*view/viewport.scrollWidth)+'%';
      const start=Math.min(cells.length,1+Math.ceil((left-4-half)/stride));
      const end=Math.max(start,Math.min(cells.length,1+Math.floor((left+view-4-half)/stride)));
      const label=pad(start)+(start===end?'':'–'+pad(end))+' / '+pad(cells.length);
      if (counter.textContent!==label) counter.textContent=label;
    }
    function measure() {
      if (!viewport.clientWidth || !cells.length) return;
      half=cells[0].getBoundingClientRect().width/2;
      stride=half*2+parseFloat(getComputedStyle(rail).columnGap);
      route.querySelector('.ga-transport').hidden=viewport.scrollWidth<=viewport.clientWidth;
      update();
    }
    function move(left,animated=true) {
      cancelAnimationFrame(raf);
      target=Math.max(0,Math.min(left,viewport.scrollWidth-viewport.clientWidth));
      const tick=()=>{
        const delta=target-viewport.scrollLeft;
        if (reduce.matches || root.hasAttribute('data-still') || !animated || Math.abs(delta)<2.5) {
          viewport.scrollLeft=target;
          raf=0;
        } else {
          viewport.scrollLeft+=delta*.29;
          raf=requestAnimationFrame(tick);
        }
      };
      tick();
    }
    const cancel=()=>{cancelAnimationFrame(raf);raf=0;};
    viewport.addEventListener('pointerdown',cancel);
    viewport.addEventListener('scroll',update,{passive:true});
    viewport.addEventListener('wheel',event=>{
      if (event.ctrlKey || event.metaKey || event.shiftKey || !event.deltaY) return;
      if (Math.abs(event.deltaX)>=Math.abs(event.deltaY)) {cancel();return;}
      const step=event.deltaY*(event.deltaMode===1?18:event.deltaMode===2?viewport.clientWidth:1);
      const current=raf?target:viewport.scrollLeft;
      const max=viewport.scrollWidth-viewport.clientWidth;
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
        const index=key==='Home'?0:key==='End'?cells.length-1:cells.indexOf(origin)+(key==='ArrowRight'?1:-1);
        const cell=cells[index];
        if (!cell) return;
        cell.querySelector('a').focus({preventScroll:true});
        move(index*stride-(viewport.clientWidth-2*half)/2+4);
      } else if (key==='ArrowRight' || key==='ArrowLeft') shift(key==='ArrowRight'?1:-1);
      else if (key==='Home' || key==='End') move(key==='Home'?0:viewport.scrollWidth,false);
      else move(viewport.scrollLeft+(key==='PageDown'?1:-1)*viewport.clientWidth*.85);
    });
    new ResizeObserver(measure).observe(viewport);
    measure();
  }
  mount(root.querySelector('[data-home-window]'),entries.filter(([name])=>name!=='layers'));
  mount(root.querySelector('[data-archive-window]'),entries);
  function setMode(mode) {
    archiveList.hidden=mode==='timeline';
    archiveRoute.hidden=!archiveList.hidden;
    for (const b of root.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed',String(mode===b.dataset.mode));
  }
  for (const b of root.querySelectorAll('[data-mode]')) b.addEventListener('click',()=>{
    setMode(b.dataset.mode);
    if (galleryView) galleryView.save();
    else window.openai?.setWidgetState?.({privateContent:{mode:b.dataset.mode}})?.catch(()=>{});
  });
  const restore=state=>{const m=state?.privateContent?.mode;if (m==='timeline'||m==='list') setMode(m);};
  restore(window.openai?.widgetState);
  window.addEventListener('openai:set_globals',e=>restore(e.detail?.globals?.widgetState));
  if (root.hasAttribute('data-site')) site=mountSite(root,entries,months,renderList,element);
  // Store reader state only in this history entry. No draft contents or
  // arbitrary return URLs are passed to the independent author page.
  const homeRail=root.querySelector('[data-home-window]');
  const archiveRail=root.querySelector('[data-archive-window]');
  if (write) root.addEventListener('click',e=>{
    const action=e.target.closest('[data-write]');
    if (!action || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return;
    const bookmark={panel:activePanel, prior:priorPanel, post:currentPost, sourceTop,
      tag:activeTag, mode:archiveRoute.hidden?'list':'timeline', y:window.scrollY,
      home:homeRail.scrollLeft, rail:archiveRail.scrollLeft, category:site?.category(),
      gallery:root.querySelector('[data-cover-open]')?.dataset.article,
      fromContents:!!action.closest('#ga-contents'),
      folds:[...root.querySelectorAll('.ga-code')].map(node=>node.open),
      search:dialog.open?{query:searchInput.value,top:searchResults.scrollTop}:null,
      motion:root.querySelector('[data-motion]')?.getAttribute('aria-pressed')};
    try { history.replaceState({...history.state,bookmark},''); } catch { return; }
    // Modified clicks keep the plain link and open the editor independently.
    e.preventDefault();
    location.assign(action.getAttribute('href')+'#return');
  });
  const saved=write && history.state?.bookmark;
  if (saved && panels.some(p=>p.dataset.panel===saved.panel)) {
    setMode(saved.mode);
    setTag(saved.tag);
    site?.select(saved.category);
    galleryView?.restore?.({privateContent:{cover:saved.gallery}});
    const from=saved.panel==='reading'?saved.prior:saved.panel;
    show(from,true);
    homeRail.scrollLeft=saved.home;
    archiveRail.scrollLeft=saved.rail;
    if (saved.panel==='reading') {
      const panel=panels.find(p=>p.dataset.panel===from);
      const trigger=[...panel.querySelectorAll('[data-article]')].find(a=>a.dataset.article===saved.post && a.getClientRects().length) || searchTrigger;
      window.scrollTo(0,saved.sourceTop);
      read(saved.post,trigger,true);
      root.querySelectorAll('.ga-code').forEach((node,i)=>{node.open=saved.folds[i]??true});
    }
    if (saved.search) {
      openSearch(); searchInput.value=saved.search.query; filterSearch(); searchResults.scrollTop=saved.search.top;
    }
    const finish=()=>{
      const motion=root.querySelector('[data-motion]');
      if (motion && saved.motion!==motion.getAttribute('aria-pressed')) motion.click();
      const note=saved.fromContents && root.querySelector('#ga-contents [data-write]');
      if (!saved.search) (note && note.getClientRects().length ? note : write).focus({preventScroll:true});
      window.scrollTo(0,saved.y);
    };
    window.addEventListener('pageshow',e=>{ if(!e.persisted) requestAnimationFrame(finish) },{once:true});
    history.replaceState({...history.state,bookmark:null},'');
  } else if (site) {
    const target=location.hash.slice(1)||'home';
    if(target==='timeline') {setMode('timeline');show('archive',true)}
    else if(target==='search') openSearch();
    else if(target.startsWith('post/') && Object.hasOwn(articles,target.slice(5))) read(target.slice(5),root.querySelector('.ga-primary'),true);
    else if(target.startsWith('ga-') && root.querySelector('#ga-entry-layers').content.getElementById(target)) read('layers',root.querySelector('.ga-primary'),true);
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
