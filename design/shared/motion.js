(() => {
  const root = document.getElementById('gray-archive-preview');
  if (!root?.hasAttribute('data-motion-preview')) return;
  const one = selector => root.querySelector(selector);
  const nav = one('.ga-navigation');
  const author = root.hasAttribute('data-author');
  // A hidden image overlays the existing sleeve only after a successful load.
  function revealCover(img){
    if(img.matches?.('img.ga-track-art')&&img.naturalWidth)img.classList.add('ga-art-ready');
  }
  root.addEventListener('load',event=>revealCover(event.target),true);
  root.addEventListener('error',event=>{
    const img=event.target;
    if(img.matches?.('.ga-album-art>img')){
      img.parentNode.className='ga-vinyl';
      img.remove();
    }
  },true);
  root.querySelectorAll('.ga-track-art').forEach(revealCover);
  const dialogs = [...root.querySelectorAll('.ga-search-dialog, #output, #operation, #access')];
  const toggle = one('[data-motion]');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const settings = { stagger: true, swing: 40, period: 6, contourSwing: 44, contourPeriod: 7, speed: 100, relief: 100 };
  let enabled = !media.matches;
  let inFrame = true;
  const running = new Map();
  const ease = 'cubic-bezier(.2,.75,.24,1)';
  function animate(target, frames, duration, delay=0) {
    if (!enabled || !target?.animate) return;
    running.get(target)?.cancel();
    const a=target.animate(frames, {duration:duration*settings.speed/100,delay:delay*settings.speed/100,easing:ease,fill:'backwards'});
    running.set(target,a);
    const done=()=>{ if (running.get(target)===a) running.delete(target); };
    a.onfinish=done;
    a.oncancel=done;
  }
  function stopAll() {
    for (const a of running.values()) a.cancel();
    running.clear();
  }
  function hold() {
    // A view change must never pause or recreate the background animation.
    root.toggleAttribute('data-hold',!!root.querySelector('dialog[open]') || document.hidden || !inFrame);
  }
  function switchMotion(next) {
    enabled=next;
    root.toggleAttribute('data-still',!enabled);
    root.toggleAttribute('data-motion-opt-in',enabled && media.matches);
    toggle.setAttribute('aria-pressed',String(enabled));
    if (!enabled) stopAll();
  }
  toggle.addEventListener('click',()=>switchMotion(!enabled));
  media.addEventListener('change',()=>switchMotion(!media.matches));
  document.addEventListener('visibilitychange',hold);
  const modalObserver=new MutationObserver(hold);
  root.addEventListener('ga:modal',hold);
  function revealDialog(dialog) {
    if(dialog.classList.contains('ga-sheet'))return;
    animate(dialog,[{opacity:.2,translate:'0 -7px'},{opacity:1,translate:'0 0'}],210);
    animate(dialog.querySelector('.ga-search-field'),[{opacity:.3,clipPath:'polygon(0 0,65% 0,57% 100%,0 100%)'},{opacity:1,clipPath:'polygon(0 0,107% 0,100% 100%,0 100%)'}],230);
  }
  for(const dialog of dialogs){
    modalObserver.observe(dialog,{attributes:true,attributeFilter:['open']});
    dialog.addEventListener('beforetoggle',event=>{
      if(event.newState==='open')revealDialog(dialog);
    });
  }
  if ('IntersectionObserver' in window) new IntersectionObserver(([entry])=>{inFrame=entry.isIntersecting; hold();}).observe(root);
  hold();

  // Keep the original SVG and its animation clock alive across all views. Empty
  // slots are cheap even on a long page. Populate only the nearby ones.
  const sky = one('.ga-sky');
  const contours = one('.ga-contours');
  const clock = sky.querySelector('.ga-facet');
  // Keep a single tab's motion setting and animation phase across documents.
  // The CSS delays still control the independent timing of each facet and line.
  const motionKey='gray-archive.motion';
  function resumeMotion(){
    let previous;
    try {previous=JSON.parse(sessionStorage.getItem(motionKey))} catch { /* storage disabled */ }
    switchMotion(previous?.reduced===media.matches ? previous.enabled : !media.matches);
    if(Number.isFinite(previous?.time)){
      for(const layer of root.querySelectorAll('.ga-sky, .ga-contours')){
        for(const loop of layer.getAnimations({subtree:true}))loop.currentTime=previous.time;
      }
    }
    return previous?.author;
  }
  const fromAuthor=resumeMotion();
  window.addEventListener('pagehide',()=>{
    const time=clock.getAnimations()[0]?.currentTime;
    try {sessionStorage.setItem(motionKey,JSON.stringify({author,enabled,reduced:media.matches,time}))} catch { /* storage disabled */ }
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)resumeMotion()});
  const backdrop = document.createElement('div');
  backdrop.className = 'ga-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  contours.after(backdrop);
  function drawSection(slot) {
    if (slot.firstChild) return;
    const index = Number(slot.dataset.section);
    const planes = sky.cloneNode(true);
    const lines = contours.cloneNode(true);
    // All tiles share the first SVG's paint servers. A section always gets
    // the same arrangement, independent of scroll position and article height.
    planes.querySelector('defs').remove();
    const mirror = index % 2 ? -1 : 1;
    planes.querySelector('svg').style.transform = `scaleX(${mirror})`;
    const phase = (index * .381966) % 1;
    for (const [i, facet] of planes.querySelectorAll('.ga-facet').entries()) {
      const x = Math.round(87 * Math.sin(index * 2.3 + i * 3.7));
      const y = Math.round(48 * Math.cos(index * 3.2 + i * 2.1));
      facet.setAttribute('transform', `translate(${x} ${y})`);
      const base = Number(facet.style.getPropertyValue('--ga-phase'));
      facet.style.setProperty('--ga-phase', (base + phase) % 1);
    }
    lines.style.setProperty('--ga-mirror', `${mirror}, ${index % 4 < 2 ? -1 : 1}`);
    lines.style.setProperty('--ga-crop', `${Math.round(15 + phase * 70)}% ${Math.round(85 - phase * 70)}%`);
    for (const [i, line] of [...lines.children].entries()) {
      line.style.setProperty('--ga-phase', (.75 + phase + i * .5) % 1);
    }
    slot.append(planes, lines);
    // Re-entering a section must not rewind it. CSS handles the negative phase
    // offsets and respects the shared manual, modal and reduced-motion pauses.
    const source = clock.getAnimations()[0];
    if (!source) return;
    const sync = () => {
      if (!slot.contains(planes)) return;
      for (const loop of slot.getAnimations({subtree:true})) {
        if (source.startTime != null && source.playState === 'running') loop.startTime = source.startTime;
        else if (source.currentTime != null) loop.currentTime = source.currentTime;
      }
    };
    if (source.pending) source.ready.then(sync, () => {});
    else sync();
  }
  const nearby = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!target.isConnected) continue;
      if (isIntersecting) drawSection(target);
      else target.replaceChildren();
    }
  }, {root:root.closest('#ga-reader-stage'), rootMargin:'900px 0px'});
  function fitBackdrop() {
    const height = sky.getBoundingClientRect().height;
    if (!height) return;
    const stride = height * (1 - Number(getComputedStyle(root).getPropertyValue('--ga-overlap')));
    if (!(stride > 0)) return;
    const needed = Math.max(0, Math.ceil(root.getBoundingClientRect().height / stride) - 1);
    while (backdrop.childElementCount > needed) {
      const tail = backdrop.lastElementChild;
      if (nearby) nearby.unobserve(tail);
      tail.remove();
    }
    while (backdrop.childElementCount < needed) {
      const slot = document.createElement('div');
      slot.className = 'ga-scene';
      slot.dataset.section = backdrop.childElementCount + 1;
      slot.style.top = 'calc(' + slot.dataset.section + ' * var(--ga-stride))';
      backdrop.append(slot);
      if (nearby) nearby.observe(slot);
      else drawSection(slot);
    }
    backdrop.style.setProperty('--ga-stride', stride + 'px');
  }
  new ResizeObserver(fitBackdrop).observe(root);
  fitBackdrop();

  function reveal(target, direction=1, delay=0, distance=13) {
    animate(target,[{opacity:.18,transform:`translateX(${direction*distance}px)`},{opacity:1,transform:'translateX(0)'}],260,delay);
  }
  function stagger(groups,direction){
    groups.forEach((el,i)=>reveal(el,direction,i*42));
  }
  if(author){
    function showWorkspace(managing,initial){
      stopAll();
      const groups=managing ? '.am-head, .am-toolbar, .am-board' : '.aw-top, .aw-publish, .aw-columns';
      stagger(root.querySelectorAll(groups),initial||!managing?1:-1);
    }
    root.addEventListener('ga:workspace',({detail})=>showWorkspace(detail.managing,detail.initial));
    root.addEventListener('ga:filter',({detail})=>reveal(one('#list'),detail,0,8));
    root.addEventListener('ga:pane',({detail})=>{
      const preview=detail==='preview';
      reveal(one(preview?'.aw-preview':'.aw-editor'),preview?1:-1,0,12);
    });
    window.addEventListener('pageshow',event=>{
      if(event.persisted)showWorkspace(root.hasAttribute('data-manage'),true);
    });
    return;
  }
  if(!nav)return; // Standalone review pages only need the shared backdrop.
  const dialog=one('.ga-search-dialog');
  const buttons = [...nav.querySelectorAll('a')];
  const marker=document.createElement('span');
  marker.className='ga-glider';
  marker.setAttribute('aria-hidden','true');
  nav.append(marker);
  function placeMarker(animated) {
    const active=nav.querySelector('[aria-current=page]');
    const before=marker.getBoundingClientRect();
    marker.hidden=!active;
    if (!active) return;
    const x=active.offsetLeft;
    marker.style.width=active.offsetWidth+'px';
    marker.style.transform=`translateX(${x}px)`;
    if (!animated) return;
    const from=before.width ? before.left-nav.getBoundingClientRect().left : x;
    animate(marker,[{transform:`translateX(${from}px) scaleX(${before.width?1:.15})`},{transform:`translateX(${x}px) scaleX(1)`}],275);
  }
  new ResizeObserver(()=>placeMarker(false)).observe(nav);
  placeMarker(false);
  function slideReading(panel) {
    const surface=panel.querySelector('.ga-reading-surface');
    animate(surface,[{opacity:.4,transform:'translateY(11px)'},{opacity:1,transform:'none'}],255);
    animate(panel.querySelector('.ga-reading-header'),[{opacity:.4,transform:'translateX(10px)'},{opacity:1,transform:'none'}],270,30);
  }
  function revealPage(current,direction) {
    const view=current.dataset.panel;
    if (view==='reading') {slideReading(current);return;}
    // The page shell stays put, including the ambient background and timeline scrollers.
    const groups=[...current.children].filter(el=>!el.hidden && !(view==='home' && el.matches('.ga-page-heading')));
    stagger(groups,direction);
    const tick=current.querySelector('.ga-section-glyph,.ga-scale');
    animate(tick,[{opacity:0,translate:`${direction*6}px 0`},{opacity:1,translate:'0 0'}],235,90);
  }
  root.addEventListener('ga:view',({detail:{previous,view}})=>{
    stopAll();
    hold();
    placeMarker(true);
    const index=v=>buttons.findIndex(a=>a.dataset.view===v);
    const direction=previous==='reading' || index(previous)>index(view) ? -1 : 1;
    revealPage(one('[data-panel]:not([hidden])'),direction);
  });
  // Returning via history may reuse a live document or build a new one.
  function returnToBlog(){
    stopAll();
    if(dialog.open)revealDialog(dialog);
    else revealPage(one('[data-panel]:not([hidden])'),-1);
  }
  window.addEventListener('pageshow',event=>{
    if(event.persisted || fromAuthor)returnToBlog();
  });
  root.addEventListener('click',event=>{
    const mode=event.target.closest('[data-mode]');
    if (mode && mode.getAttribute('aria-pressed')==='false') {
      const timeline=mode.dataset.mode==='timeline';
      reveal(one(timeline?'[data-archive-route]':'[data-archive-list]'),timeline?1:-1,0,12);
    }
    const tag=event.target.closest('[data-filter]');
    if (tag && tag.getAttribute('aria-pressed')==='false') reveal(one('[data-tag-list]'),1,0,8);
    const anchor=event.target.closest('[data-anchor]');
    if (anchor && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      anchor.closest('section').scrollIntoView({block:'start',behavior:enabled?'smooth':'instant'});
      anchor.focus({preventScroll:true});
    }
  },true);
  const prose=one('[data-reading-prose]');
  prose.addEventListener('toggle',event=>{
    if (event.target.matches('details[open]')) animate(event.target.querySelector('pre'),[{opacity:.2,translate:'0 -4px'},{opacity:1,translate:'0 0'}],160);
  },true);
  dialog.addEventListener('click',event=>{
    if (event.target!==dialog) return;
    const box=dialog.getBoundingClientRect();
    if (event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom) dialog.close();
  });
  if (globalThis.Tweak) {
    const controls=new Tweak({container:root,onChange(){
      const set=(key,value)=>root.style.setProperty('--ga-'+key,value);
      root.toggleAttribute('data-in-phase',!settings.stagger);
      set('sky-cycle',settings.period+'s');
      set('map-cycle',settings.contourPeriod+'s');
      set('sky-swing',settings.swing/100);
      set('map-swing',settings.contourSwing/100);
      set('quick',1.7*settings.speed+'ms');
      set('action',2.65*settings.speed+'ms');
      set('relief',settings.relief/100);
    }});
    controls.addToggle(settings,'stagger',{label:'分区错峰'});
    controls.addSlider(settings,'period',{label:'三角面周期',min:6,max:48,step:1,unit:'秒'});
    controls.addSlider(settings,'swing',{label:'三角面浓度浮动',min:0,max:40,unit:'%'});
    controls.addSlider(settings,'contourPeriod',{label:'等高线周期',min:6,max:48,step:1,unit:'秒'});
    controls.addSlider(settings,'contourSwing',{label:'等高线浓度浮动',min:0,max:48,unit:'%'});
    controls.addSlider(settings,'speed',{label:'转场与聚焦时长',min:65,max:155,step:5,unit:'%'});
    controls.addSlider(settings,'relief',{label:'卡片高低差',min:30,max:140,unit:'%'});
  }
})();
