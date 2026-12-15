// In-memory review only. Resolve permission, publication and message content at read time.
const {check}=require('../server/store.cjs');
const {assess,normalize}=require('./comment-policy.cjs');
const reasons=['攻击或骚扰','危险内容','泄露隐私','广告或垃圾信息','其他'];
function discussion({store,accounts,notify,profile,owner}){
  const rows=new Map(),recent=new Map();
  let previous,posts,serial=0;
  function article(key){
    if(previous!==store.site()){
      posts=store.discussionIndex();previous=store.site();
    }
    return posts.get(key);
  }
  function live(c){
    const post=article(c.post);
    return post?.generation===c.generation?post:null;
  }
  function parentOf(c){
    const parent=rows.get(c.reply);
    return parent?.state==='published'&&parent.post===c.post&&parent.generation===c.generation?parent:null;
  }
  function visible(c){
    const parent=parentOf(c);
    return {no:c.no,at:c.at,state:c.state,text:c.text,reply:c.reply,
      parent:parent?{no:parent.no,name:accounts.get(parent.id).name,text:Array.from(parent.text).slice(0,80).join('')}:null};
  }
  function describe(c){
    const post=live(c);
    if(!post)return {no:c.no,at:c.at,reply:!!c.reply,state:'unavailable'};
    return {...visible(c),post:c.post,title:post.title};
  }
  const mine=a=>[...rows.values()].filter(c=>c.id===a.id);
  const actionable=c=>c.state==='published'&&c.reports.size>0;
  const queue=()=>[...rows.values()].filter(c=>actionable(c)&&live(c));
  function announce(c){
    const post=live(c),parent=parentOf(c);
    // Direct replies notify the recipient once, even when they also wrote the article.
    const to=accounts.get(parent?.id||post.author);
    if(to&&to.id!==c.id)notify(to,{kind:parent?'reply':'comment',no:c.no});
  }
  function add(id,{post,text,reply},sample=false){
    const info=article(post);check(info,'文章无法评论',404);
    check(typeof text==='string'&&text.trim()&&text.length<=600,'请填写 1 至 600 个字符。',400);
    const at=Date.now(),c={post,id,at,text:text.trim(),reply:reply??null,generation:info.generation,
      state:'published',reports:new Map(),reporters:new Set()};
    check(c.reply===null||parentOf(c),'原评论已不可用。',409);
    const reason=assess(c.text);
    check(!reason,'自动审核未通过，可能含有'+reason+'。请修改后重试。',422);
    if(!sample){
      const window=(recent.get(id)||[]).filter(item=>at-item.at<60000);
      check(window.length<5,'发送过于频繁，请一分钟后再试。',429);
      const fingerprint=normalize(c.text)||c.text;
      check(!window.some(item=>item.post===post&&item.reply===c.reply&&item.fingerprint===fingerprint),'这条内容已经提交过了。',409);
      window.push({at,post,fingerprint,reply:c.reply});recent.set(id,window);
    }
    c.no=++serial;rows.set(c.no,c);
    announce(c);
    return {no:c.no,state:c.state};
  }
  function note(n){
    if(!n.no)return {at:n.at,text:n.text};
    const c=rows.get(n.no);
    if(!c||c.state!=='published'||!live(c))return {at:n.at,text:'该评论已不可见或文章已下架。'};
    const text=c.text.length>140?Array.from(c.text).slice(0,140).join('')+'…':c.text;
    return {...describe(c),...profile(accounts.get(c.id)),at:n.at,kind:n.kind,text};
  }
  function thread(post,a){
    check(article(post),'文章无法评论',404);
    return [...rows.values()].filter(c=>c.post===post&&live(c)&&c.state==='published')
      .map(c=>({...visible(c),...profile(accounts.get(c.id)),reported:c.reporters.has(a?.id)}));
  }
  function report(a,{no,reason}){
    const c=rows.get(no);
    check(c?.state==='published'&&live(c),'评论已不可见。',404);
    check(a.id!==c.id);check(reasons.includes(reason),'请选择举报原因。',400);
    check(!c.reporters.has(a.id),'已经收到你的举报。',409);
    c.reporters.add(a.id);c.reports.set(a.id,reason);
    // A report triggers a fresh check, not a vote. Multiple reports cannot force a takedown.
    if(assess(c.text))c.state='hidden';
    return {ok:true};
  }
  function review(a){
    check(a.id===owner);
    return [...rows.values()].reverse().filter(c=>(actionable(c)||c.state==='hidden')&&live(c)).map(c=>({
      ...describe(c),...profile(accounts.get(c.id)),reports:[...c.reports.values()]
    }));
  }
  function decide(a,{no,action}){
    check(a.id===owner);
    const c=rows.get(no);check(c&&live(c),'评论或文章已不可用。',404);
    const allowed={published:['hide','keep'],hidden:['restore']};
    check(allowed[c.state]?.includes(action)&&!(action==='keep'&&!c.reports.size),'状态已变化，请刷新重试。',409);
    if(action==='hide')c.state='hidden';
    if(action==='restore'){check(!assess(c.text),'该评论仍未通过自动审核。',422);c.state='published'}
    c.reports.clear();
    return {ok:true};
  }
  function remove(a,{no}){
    const c=rows.get(no);check(c&&(a.id===owner||a.id===c.id));
    rows.delete(no);return {ok:true};
  }
  return {add,thread,report,review,decide,remove,note,count:a=>mine(a).length,
    history:a=>mine(a).reverse().map(describe),reported:()=>queue().length};
}
module.exports={discussion};
