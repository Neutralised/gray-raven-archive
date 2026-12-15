// Run in <head>, before the first stylesheet. Keep the preference distinct from the resolved palette.
(() => {
  const key='gray-archive.appearance';
  const system=matchMedia('(prefers-color-scheme: dark)');
  let mode='light', picker, frame;
  function apply(value){
    mode=['system','dark'].includes(value)?value:'light';
    const dark=mode==='dark'||(mode==='system'&&system.matches);
    const html=document.documentElement, palette=dark?'dark':'light';
    if(picker&&html.dataset.palette!==palette){
      // Hover transitions must not leave light ink on light paper for one frame.
      html.setAttribute('data-palette-change','');
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        frame=requestAnimationFrame(()=>html.removeAttribute('data-palette-change'));
      });
    }
    html.dataset.palette=palette;
    if(picker){
      picker.value=mode;
      picker.title='外观 · '+picker.selectedOptions[0].textContent;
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
    apply(mode);
    picker.addEventListener('change',()=>{
      apply(picker.value);
      try { localStorage.setItem(key,mode); } catch { /* Per-page choice when storage is blocked. */ }
    });
  });
})();
