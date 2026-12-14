// Gallery and sample metadata are confined to the v0.6 preview. They don't
// participate in the SVG generator or determine the order of the timeline.
function mountCoverGallery(root, entries) {
  const find = selector => root.querySelector(selector);
  const pictures = find('[data-cover-families]');
  const main = find('[data-cover-large]');
  const next = find('[data-cover-next]');
  const open = find('[data-cover-open]');
  const title = find('[data-cover-post]');
  const byType = new Map(GrayCovers.kinds.map(k=>[k,[]]));
  const selected = new Map();
  const examples = {
    layers:{cover:find('.ga-figure img').getAttribute('src'),show_cover:false,cover_type:'blueprint'},
    map:{category:'地图'}, writing:{cover_type:'signal'}, '2026-11-25':{category:'教程'}, '2026-11-18':{category:'几何'},
    '2026-11-09':{cover_type:'terrain'}, '2026-10-21':{cover_type:'signal'},
    '2026-10-11':{cover_type:'terrain'}, '2026-09-27':{category:'数学'},
    '2026-09-04':{cover_type:'blueprint'}, '2026-08-06':{category:'随笔'},
    '2026-07-19':{cover_type:'signal'}
  };
  let active = 'terrain';
  for (const [name,post] of entries) {
    Object.assign(post,{slug:name},examples[name]);
    const {kind,manual} = GrayCovers.describe(post);
    post.image = GrayCovers.source(post,{compact:true});
    if (!manual) byType.get(kind).push([name,post]);
  }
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
  const pinned = entries.find(([name])=>name==='layers')[1];
  const hero = find('.ga-figure img');
  load(hero,pinned,pinned.cover);
  hero.addEventListener('error',()=>{
    for (const label of root.querySelectorAll('.ga-figure-label')) label.hidden=true;
    hero.parentNode.removeAttribute('aria-label');
    hero.alt=GrayCovers.describe(pinned).label;
    for (const plate of root.querySelectorAll('img[data-diagram]')) plate.src=hero.src;
  },{once:true});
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
    image.src=post.image;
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
      if (b.dataset.kind===kind) b.querySelector('img').src=post.image;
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
    const stride = rail.querySelector('.ga-entry:nth-child(2)').offsetLeft - rail.querySelector('.ga-entry').offsetLeft;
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
    for (const [kind,group] of byType) if (group.some(([name])=>name===key)) choose(kind,key);
  }
  choose(active,selected.get(active));
  restore(window.openai?.widgetState);
  window.addEventListener('openai:set_globals',event=>restore(event.detail?.globals?.widgetState));
  return {load,save,restore};
}
