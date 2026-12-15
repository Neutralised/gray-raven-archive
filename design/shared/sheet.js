// Only forms need this module. The shared dialog frame is ready before page routing.
export async function sheet(root,{title,caption='',content='',confirm='确定',cancel='取消',submit,setup}){
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','gs-modal-heading');
  // Only template strings enter the markup. Account and article values use textContent.
  dialog.innerHTML=`<button class="gs-cross" aria-label="关闭" type="button"></button>
    <form class="gs-form"><h2 id="gs-modal-heading"></h2><p class="gs-caption"></p>
      <div class="gs-fields">${content}</div><p class="gs-error" role="alert"></p>
      <div class="gs-submit"><button type="button"></button><button type="submit"></button></div>
    </form>`;
  root.append(dialog);decorateGrayDialog(dialog);
  const find=s=>dialog.querySelector(s),form=find('form'),feedback=find('.gs-error');
  find('h2').textContent=title;find('.gs-caption').textContent=caption;
  const dismiss=find('.gs-submit [type=button]'),accept=find('[type=submit]');
  dismiss.textContent=cancel;accept.textContent=confirm;accept.hidden=!submit;
  dismiss.onclick=find('.gs-cross').onclick=()=>dialog.close();
  let result;
  const done=new Promise(resolve=>dialog.addEventListener('close',()=>{
    form.reset();dialog.remove();resolve(result);
  },{once:true}));
  const finish=value=>{if(dialog.open&&!dialog.hasAttribute('data-leaving')){result=value;dialog.close()}};
  setup?.(form,finish);
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!submit||accept.disabled||dialog.hasAttribute('data-leaving'))return;
    feedback.textContent='';accept.disabled=true;accept.textContent='处理中…';
    try {finish(await submit(Object.fromEntries(new FormData(form)),form))}
    catch(error){feedback.textContent=error.message;accept.disabled=false;accept.textContent=confirm}
  };
  dialog.showModal();
  return done;
}
