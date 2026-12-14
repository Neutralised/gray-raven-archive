// The standalone cover study opens every collection. The site loads the
// gallery on demand and shares each compact image with both timelines.
function mountCoverGallery(root, entries, featured) {
  const find = selector => root.querySelector(selector);
  const pictures = find('[data-cover-families]');
  const main = find('[data-cover-large]');
  const next = find('[data-cover-next]');
  const open = find('[data-cover-open]');
  const title = find('[data-cover-post]');
  const byType = new Map(GrayCovers.kinds.map(k=>[k,[]]));
  const selected = new Map();
  let active = 'terrain';
  let pendingCover;
  const thumbnail=post=>post.image??=GrayCovers.source(post,{compact:true});
  const frame = root.closest('#ga-reader-stage');
  const load = (img,post,src,compact=false) => {
    // If the author-specified file has disappeared, the article still gets
    // its own image. A failed generated SVG must not trigger a retry loop.
    img.toggleAttribute('data-custom',!!GrayCovers.describe(post).manual);
    img.onerror=post.cover ? () => {
      img.onerror = null;
      img.removeAttribute('data-custom');
      img.src = GrayCovers.source({...post,cover:''},{compact});
    } : null;
    img.src = src;
  };
  const pinned = featured?.[1];
  const hero = find('.ga-figure img');
  if(pinned)load(hero,pinned,GrayCovers.source(pinned));
  hero.addEventListener('error',()=>{
    for (const label of root.querySelectorAll('.ga-figure-label')) label.hidden=true;
    hero.parentNode.removeAttribute('aria-label');
    hero.alt=GrayCovers.describe(pinned).label;
    for (const plate of root.querySelectorAll('img[data-diagram]')) plate.src=hero.src;
  },{once:true});
  function mount(){
    for(const [name,post] of entries){
      const {kind,manual}=GrayCovers.describe(post);
      if(!manual)byType.get(kind).push([name,post]);
    }
    for (const [kind,group] of byType) {
      if (!group.length) continue;
      const [name,post]=group[0];
      const {label,code} = GrayCovers.describe(post);
      const button = document.createElement('button');
      button.type='button';
      button.className='gc-family cursor-interaction';
      button.dataset.kind=kind;
      button.setAttribute('aria-label',label);
      const image = new Image(960,360);
      image.alt='';
      image.src=thumbnail(post);
      const caption = document.createElement('span');
      const sub = document.createElement('small');
      sub.textContent=code;
      caption.append(label,sub,document.createElement('i'));
      button.append(image,caption);
      pictures.append(button);
      selected.set(kind,name);
      button.addEventListener('click',()=>{
        choose(kind,selected.get(kind));
        save();
        const box = main.getBoundingClientRect();
        if (box.top < (frame?.getBoundingClientRect().top || 0)) {
          main.scrollIntoView({block:'start',behavior:root.hasAttribute('data-still')?'instant':'smooth'});
        }
      });
    }
    for(const [kind,group] of byType){
      if(group.some(([name])=>name===pendingCover)){
        active=kind;
        selected.set(kind,pendingCover);
        break;
      }
    }
    if(!selected.has(active))active=selected.keys().next().value;
    if(active)choose(active,selected.get(active));
    else {
      find('.gc-detail').hidden=true;
      pictures.textContent='暂无使用自动封面的文章。';
    }
  }
  function choose(kind,key) {
    const group=byType.get(kind);
    if (!group?.length) return;
    const i=Math.max(0,group.findIndex(([name])=>name===key));
    const [name,post]=group[i];
    const {label}=GrayCovers.describe(post);
    active=kind;
    selected.set(active,name);
    for (const b of pictures.children) {
      b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
      if (b.dataset.kind===kind) b.querySelector('img').src=thumbnail(post);
    }
    main.src=GrayCovers.source(post);
    main.alt=post.title+' · '+label;
    title.textContent=post.title;
    title.dataset.article=open.dataset.article=name;
    if(root.hasAttribute('data-site')) title.href=open.href='#post/'+name;
    find('[data-cover-type]').textContent=label;
    find('[data-cover-tag]').textContent=post.tag;
    const date=find('[data-cover-date]');
    date.dateTime=post.date;
    date.textContent=post.date.replaceAll('-','.');
    find('[data-cover-index]').textContent=[i+1,group.length].map(n=>String(n).padStart(2,'0')).join(' / ');
    next.hidden=group.length<2;
  }
  next.addEventListener('click',()=>{
    const group=byType.get(active);
    const i=group.findIndex(([name])=>name===selected.get(active));
    choose(active,group[(i+1)%group.length][0]);
    save();
  });
  // Wait for the archive panel to be displayed before measuring its rail.
  // The regular navigation never disturbs the user's last scroll position.
  let locate=false;
  find('.ga-covers [data-route]').addEventListener('click',e=>{
    locate=!(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey);
  });
  root.addEventListener('ga:view',({detail:{view}})=>{
    if (!locate || view!=='archive') return;
    locate=false;
    const rail=find('[data-archive-window]');
    const anchor=[...rail.querySelectorAll('a')].find(a=>a.dataset.article===selected.get(active));
    if (!anchor) return;
    const second=rail.querySelector('.ga-entry:nth-child(2)');
    const stride=second?second.offsetLeft-rail.querySelector('.ga-entry').offsetLeft:rail.clientWidth;
    const columns = Math.max(1,Math.round(rail.clientWidth/stride));
    const position = [...rail.querySelectorAll('a')].indexOf(anchor);
    rail.scrollLeft = stride * Math.max(0,position-Math.floor(columns/2));
    anchor.focus({preventScroll:true});
    anchor.setAttribute('data-located','');
    anchor.addEventListener('blur',()=>anchor.removeAttribute('data-located'),{once:true});
  });
  root.addEventListener('ga:article',({detail:{article}})=>{
    // The pinned article already explains its custom artwork in the body.
    const header=find('.ga-reader .ga-reading-header');
    header.querySelector('.gc-banner')?.remove();
    if (article.show_cover===false) return;
    const image=new Image(960,360);
    image.className='gc-banner';
    image.alt='';
    load(image,article,GrayCovers.source(article));
    header.append(image);
  });
  function save() {
    const mode=find('[data-mode][aria-pressed=true]').dataset.mode;
    window.openai?.setWidgetState?.({privateContent:{mode,cover:selected.get(active)}})?.catch(()=>{});
  }
  function restore(state) {
    const key=state?.privateContent?.cover;
    if (!key) return;
    pendingCover=key;
    for (const [kind,group] of byType) if (group.some(([name])=>name===key)) choose(kind,key);
  }
  restore(window.openai?.widgetState);
  window.addEventListener('openai:set_globals',event=>restore(event.detail?.globals?.widgetState));
  return {load,save,restore,mount,thumbnail,selection:()=>selected.get(active)??pendingCover};
}
