// A classic deferred script also works in the standalone file:// previews.
function decorateGrayDialog(dialog){
  if(dialog.classList.contains('ga-sheet'))return;
  const root=dialog.closest('#gray-archive-preview');
  const panel=document.createElement('div');panel.className='gs-panel';
  panel.append(...dialog.childNodes);
  dialog.append(panel);dialog.classList.add('ga-sheet');
  for(const side of ['nw','se'])for(const layer of ['far','near']){
    const facet=document.createElement('i');facet.className=`gs-plane ${side} ${layer}`;
    facet.setAttribute('aria-hidden','true');dialog.prepend(facet);
  }
  const change=()=>root.dispatchEvent(new Event('ga:modal'));
  const close=dialog.close.bind(dialog);
  // Keep the native top layer, focus trap and inert background until the last frame.
  dialog.close=async value=>{
    if(!dialog.open||dialog.hasAttribute('data-leaving'))return;
    dialog.setAttribute('data-leaving','');
    if(!root.hasAttribute('data-still')&&dialog.animate){
      const style=getComputedStyle(dialog),duration=Number(style.getPropertyValue('--gs-fade-ms'));
      const fade=dialog.animate([{opacity:style.opacity},{opacity:0}],{duration,easing:'ease-in-out'});
      await fade.finished.catch(()=>{});
    }
    dialog.removeAttribute('data-leaving');close(value);change();
  };
  dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close()});
  dialog.addEventListener('toggle',change);
  dialog.addEventListener('click',e=>{
    if(dialog.hasAttribute('data-leaving')){e.preventDefault();e.stopImmediatePropagation()}
  },true);
}
