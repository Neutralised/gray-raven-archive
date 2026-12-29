// Resolve the palette before styles load. Keep the preference distinct from the system result.
(() => {
  const key='gray-archive.appearance';
  const system=matchMedia('(prefers-color-scheme: dark)');
  let mode='light',picker,items,frame;
  function apply(value){
    mode=['system','dark'].includes(value)?value:'light';
    const dark=mode==='dark'||(mode==='system'&&system.matches);
    const html=document.documentElement,palette=dark?'dark':'light';
    if(picker&&html.dataset.palette!==palette){
      // Hover transitions must not leave light ink on light paper for one frame.
      html.setAttribute('data-palette-change','');
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        frame=requestAnimationFrame(()=>html.removeAttribute('data-palette-change'));
      });
    }
    html.dataset.palette=palette;
    const theme=document.querySelector('meta[name="theme-color"]');
    if(theme)theme.content=dark?'#101923':'#eaf1f8';
    if(!picker)return;
    for(const item of items){
      item.setAttribute('aria-checked',String(item.value===mode));
      if(item.value===mode){
        picker.title='外观 · '+item.textContent.trim();
        picker.setAttribute('aria-label',picker.title);
      }
    }
  }
  function restore(){
    try { apply(localStorage.getItem(key)); } catch { apply(mode); }
  }
  restore();
  system.addEventListener('change',()=>{if(mode==='system')apply(mode)});
  window.addEventListener('storage',event=>{if(event.key===key||event.key===null)restore()});
  window.addEventListener('pageshow',event=>{if(event.persisted)restore()});
  document.addEventListener('DOMContentLoaded',()=>{
    picker=document.querySelector('[data-appearance]');
    if(!picker)return;
    const group=picker.closest('.ga-appearance'),menu=group.querySelector('[role=menu]');
    items=[...menu.querySelectorAll('[role=menuitemradio]')];
    apply(mode);
    // Keep the dropdown aligned to the trigger, even with a second mobile navigation row.
    function position(){
      if(menu.hidden)return;
      const box=picker.getBoundingClientRect(),width=document.documentElement.clientWidth;
      const right=Math.min(width-10,Math.max(menu.offsetWidth+10,box.right));
      menu.style.right=(box.right-right)+'px';
      menu.style.maxHeight=Math.max(44,window.innerHeight-box.bottom-18)+'px';
    }
    function show(item){
      menu.hidden=false;picker.setAttribute('aria-expanded','true');position();
      item.focus({preventScroll:true});
      if(menu.scrollHeight>menu.clientHeight)item.scrollIntoView({block:'nearest'});
    }
    function close(restoreFocus=false){
      if(menu.hidden)return;
      menu.hidden=true;picker.setAttribute('aria-expanded','false');
      if(restoreFocus)picker.focus({preventScroll:true});
    }
    picker.addEventListener('click',()=>menu.hidden?show(items.find(item=>item.value===mode)):close());
    for(const item of items)item.addEventListener('click',()=>{
      apply(item.value);close(true);
      try { localStorage.setItem(key,mode); } catch { /* Retain the choice for this page. */ }
    });
    group.addEventListener('keydown',event=>{
      if(event.altKey||event.metaKey||event.ctrlKey)return;
      const {key}=event,index=items.indexOf(event.target);
      if(key==='Escape'&&!menu.hidden){event.preventDefault();close(true);return}
      if(key==='Tab'){close(true);return}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(key))return;
      event.preventDefault();
      const last=items.length-1;
      if(key==='Home')show(items[0]);
      if(key==='End')show(items[last]);
      if(key==='ArrowDown')show(items[index===last?0:index+1]);
      if(key==='ArrowUp')show(items[index<=0?last:index-1]);
    });
    function outside(event){if(!menu.hidden&&!group.contains(event.target))close()}
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    window.addEventListener('resize',position);
    window.addEventListener('pagehide',()=>close());
  });
})();
