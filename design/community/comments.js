// Fetched near the thread, or immediately when a link targets a specific comment.
export async function mount(box,post,{api,user,sign,avatar,personButton,button,node,sheet,root,pager,likeButton},comment){
  const target=node('div','');box.replaceChildren(target);
  const title=node('h2','评论'),list=node('div','','gu-thread'),form=node('form','','gu-compose');
  const field=node('textarea',''),reply=node('div','','gu-reply'),submit=node('button','发表评论','aw-btn');
  const feedback=node('p','','gu-feedback');feedback.setAttribute('role','status');
  field.rows=3;field.maxLength=600;field.required=true;field.placeholder='分享你的想法…';field.setAttribute('aria-label','评论内容');
  let parent,revision=0;
  const reset=()=>{parent=null;reply.replaceChildren();field.value='';submit.textContent='发表评论';feedback.textContent=''};
  const closed=root.dataset.discussion==='closed';
  if(closed)form.append(node('small','评论与回复已暂停，已有讨论仍可阅读。'));
  else if(user){
    const footer=node('div','','gu-compose-footer');
    footer.append(node('small','评论与回复会自动审核。请友善讨论，保护隐私。'),submit);
    form.append(reply,field,feedback,footer);
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled)return;
      submit.disabled=true;field.readOnly=true;feedback.textContent='';
      try{
        const result=await api('comment',{post,text:field.value,reply:parent});
        reset();await load(result.no);
      }catch(error){feedback.textContent=error.message;field.focus()}
      finally{submit.disabled=false;field.readOnly=false}
    };
  }else form.append(button('登录后参与讨论',()=>sign(false)));
  target.append(title,form,list);
  function follow(no){
    if(list.querySelector('#comment-'+no))return locate(no);
    return load(no);
  }
  function locate(no){
    if(!target.isConnected)return;
    const row=list.querySelector('#comment-'+no);
    const focus=row||node('p','该评论已删除或已隐藏。','gu-line');
    if(!row)list.prepend(focus);
    else history.replaceState(history.state,'','#comment-'+no);
    focus.tabIndex=-1;focus.dataset.located='';
    focus.focus({preventScroll:true});focus.scrollIntoView({block:'center',behavior:'instant'});
    focus.addEventListener('blur',()=>focus.removeAttribute('data-located'),{once:true});
  }
  async function load(no,position={},move=false){
    const ticket=++revision;
    const params=new URLSearchParams({post,window:'1',...position});
    if(no&&Number.isSafeInteger(Number(no))&&Number(no)>0)params.set('target',no);
    const result=await api('comments?'+params);
    if(ticket!==revision||!target.isConnected)return;
    const entries=Array.isArray(result)?result:result.items,page=result.page;
    list.replaceChildren();title.textContent='评论　'+(page?.total??entries.length);
    const turn=next=>load(null,next,true);
    const top=pager(page,turn,true);if(top)list.append(top);
    for(const entry of entries){
      const row=node('div','','gu-comment'),body=node('div',''),head=node('div','','gu-comment-head');
      row.id='comment-'+entry.no;
      const byline=node('div','','gu-comment-byline');
      const mine=entry.mine??(user?.id===entry.id);
      byline.append(entry.publicId?personButton(entry):node('strong',entry.name),node('time',new Date(entry.at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})));
      head.append(byline);
      if(!closed&&!root.hasAttribute('data-owner-only'))head.append(likeButton(post,entry,entry.no));
      if(user&&!closed)head.append(button('回复',()=>{
        parent=entry.no;feedback.textContent='';submit.textContent='发表回复';
        reply.replaceChildren('回复 '+entry.name,button('取消回复',reset,'gu-text'));field.focus();
      },'gu-text'));
      if(user&&!mine&&user.role!=='owner'){
        const flag=button(entry.reported?'已举报':'举报',async()=>{
          const result=await sheet(root,{title:'举报评论',caption:'请选择原因，系统会重新检查这条评论。',confirm:'提交举报',
            content:'<select name="reason" aria-label="举报原因" required autofocus><option>攻击或骚扰</option><option>危险内容</option><option>泄露隐私</option><option>广告或垃圾信息</option><option>其他</option></select>',
            submit:v=>api('report',{no:entry.no,reason:v.reason})});
          if(result)await load(entry.no);
        },'gu-text');flag.disabled=entry.reported;head.append(flag);
      }
      if(user&&(mine||user.role==='owner')){
        const hide=!mine;
        head.append(button(hide?'隐藏':'删除',async()=>{
          const label=hide?'隐藏':'删除';
          const ok=await sheet(root,{title:label+'这条评论？',caption:entry.text,confirm:label,
            submit:()=>hide?api('moderate',{no:entry.no,action:'hide'}):api('remove',{no:entry.no})});
          if(ok){if(parent===entry.no)reset();await load(null,page?{at:page.first}:{},true)}
        },'gu-text'));
      }
      body.append(head);
      if(entry.reply)body.append(entry.parent?button('回复 '+entry.parent.name+'　/　'+entry.parent.text,()=>follow(entry.reply),'gu-quote gu-parent'):node('small','原评论已不可见','gu-quote'));
      body.append(node('p',entry.text));if(!entry.publicId)row.append(avatar(entry));else row.classList.add('gu-with-person');row.append(body);list.append(row);
    }
    if(top)list.append(pager(page,turn,true));
    if(move){
      if(location.hash.startsWith('#comment-'))history.replaceState(history.state,'',location.pathname+location.search);
      list.tabIndex=-1;list.focus({preventScroll:true});list.scrollIntoView({block:'start',behavior:'instant'});
    }
    if(no)requestAnimationFrame(()=>{if(ticket===revision)locate(no)});
  }
  await load(comment);
}
