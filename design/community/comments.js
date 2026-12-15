// Fetched only near the end of a public article. A detached mount cannot update another post.
export async function mount(box,post,{api,user,sign,avatar,button,node,sheet,root}){
  const target=node('div','');box.replaceChildren(target);
  const title=node('h2','评论'),list=node('div','','gu-thread'),form=node('form','','gu-compose');
  const field=node('textarea',''),reply=node('div','','gu-reply'),submit=node('button','发表评论','aw-btn');
  field.rows=3;field.maxLength=600;field.required=true;field.placeholder='分享你的想法…';field.setAttribute('aria-label','评论内容');
  let parent;
  const reset=()=>{parent=null;reply.replaceChildren();field.value=''};
  if(user){
    form.append(reply,field,submit);
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled)return;
      submit.disabled=true;
      try{await api('comment',{post,text:field.value,reply:parent});reset();await load()}
      catch(error){reply.textContent=error.message}finally{submit.disabled=false}
    };
  }else form.append(button('登录后参与讨论',()=>sign(false)));
  target.append(title,form,list);
  async function load(){
    const entries=await api('comments?post='+encodeURIComponent(post));
    const authors=new Map(entries.map(e=>[e.no,e.name]));
    list.replaceChildren();title.textContent=`评论　${entries.length}`;
    for(const entry of entries){
      const row=node('div','','gu-comment'),body=node('div',''),head=node('div','','gu-comment-head');
      head.append(node('strong',entry.name),node('time',new Date(entry.at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})));
      if(user)head.append(button('回复',()=>{
        parent=entry.no;reply.replaceChildren('回复 '+entry.name,button('取消回复',reset,'gu-text'));field.focus();
      },'gu-text'));
      if(user&&(user.id===entry.id||user.role==='owner'))head.append(button('删除',async()=>{
        const ok=await sheet(root,{title:'删除这条评论？',caption:entry.text,confirm:'删除',submit:()=>api('remove',{no:entry.no})});
        if(ok){if(parent===entry.no)reset();await load()}
      },'gu-text'));
      body.append(head);
      if(entry.reply)body.append(node('small','回复 '+(authors.get(entry.reply)||'已删除的评论')));
      body.append(node('p',entry.text));row.append(avatar(entry.avatar),body);list.append(row);
    }
  }
  await load();
}
