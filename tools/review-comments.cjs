// SQL records keep stable comment IDs. Resolve public article metadata and visibility on each read.
const {createHash}=require('node:crypto');
const {check}=require('../server/store.cjs');
const {assess,normalize}=require('./comment-policy.cjs');
const reasons=['攻击或骚扰','危险内容','泄露隐私','广告或垃圾信息','其他'];
function discussion(store,{notify},owner){
  const {one,query,run,atomic}=store;
  let previous,posts;
  function article(key){
    if(!posts||previous!==store.site()){
      posts=store.discussionIndex();previous=store.site();
    }
    return posts.get(key);
  }
  const live=c=>article(c.post)?.generation===c.generation;
  const fields=`c.no,c.at,c.post,c.generation,c.state,c.text,c.reply,p.id,p.name,p.avatar,
    parent.no AS original,substr(parent.text,1,80) AS quote,author.name AS recipient`;
  const joins=`LEFT JOIN profiles p ON p.uid=c.account
    LEFT JOIN comments parent ON parent.no=c.reply AND parent.state='published'
      AND parent.post=c.post AND parent.generation=c.generation
    LEFT JOIN accounts author ON author.id=parent.account`;
  const selection='SELECT '+fields+' FROM comments c '+joins;
  const get=no=>Number.isSafeInteger(no)&&one(selection+' WHERE c.no=?',no);
  function visible(c){
    return {no:c.no,at:c.at,state:c.state,text:c.text,reply:c.reply,
      parent:c.original?{no:c.original,name:c.recipient,text:c.quote}:null};
  }
  const profile=c=>({id:c.id,name:c.name,avatar:c.avatar});
  function describe(c){
    if(!live(c))return {no:c.no,at:c.at,reply:!!c.reply,state:'unavailable'};
    return {...visible(c),post:c.post,title:article(c.post).title};
  }
  function add(id,{post,text,reply=null},sample=false){
    const info=article(post);check(info,'文章无法评论',404);
    check(typeof text==='string'&&text.trim()&&text.length<=600,'请填写 1 至 600 个字符。',400);
    text=text.trim();
    const parent=get(reply);
    check(reply===null||(parent&&parent.state==='published'&&parent.post===post&&live(parent)),'原评论已不可用。',409);
    const reason=assess(text);
    check(!reason,'自动审核未通过，可能含有'+reason+'。请修改后重试。',422);
    const at=Date.now();
    if(!sample){
      run('DELETE FROM submissions WHERE at<=?',at-60000);
      const recent=query('SELECT fingerprint FROM submissions WHERE account=?',id);
      check(recent.length<5,'发送过于频繁，请一分钟后再试。',429);
      const fingerprint=createHash('sha256').update(JSON.stringify([post,info.generation,reply,normalize(text)||text])).digest('hex');
      check(!recent.some(item=>item.fingerprint===fingerprint),'这条内容已经提交过了。',409);
      run('INSERT INTO submissions VALUES(?,?,?)',id,at,fingerprint);
    }
    const no=run("INSERT INTO comments(account,post,generation,at,text,reply,state) VALUES(?,?,?,?,?,?,'published')",id,post,info.generation,at,text,reply).lastInsertRowid;
    const to=parent?.id||info.author;
    if(to!==id)notify(to,{kind:parent?'reply':'comment',no});
    return {no,state:'published'};
  }
  function note(c){
    const at=c.sent;
    if(c.kind==='system')return {at,text:c.message};
    if(!c.no||c.state!=='published'||!live(c))return {at,text:'该评论已不可见或文章已下架。'};
    const chars=Array.from(c.text),text=chars.length>140?chars.slice(0,140).join('')+'…':c.text;
    return {...describe(c),...profile(c),at,kind:c.kind,text};
  }
  function readNotes(id){
    return atomic(()=>{
      // Resolve the entire inbox in one query. A removed comment leaves only its notification time.
      const notes=query('SELECT n.at AS sent,n.kind,n.text AS message,'+fields+
        ' FROM notes n LEFT JOIN comments c ON c.no=n.no '+joins+' WHERE n.recipient=? ORDER BY n.id DESC',id).map(note);
      run('UPDATE notes SET unread=0 WHERE recipient=? AND unread=1',id);return notes;
    });
  }
  function thread(post,a){
    const info=article(post);check(info,'文章无法评论',404);
    return query('SELECT '+fields+',EXISTS(SELECT 1 FROM reports WHERE no=c.no AND account=?) AS reported FROM comments c '+joins+
      " WHERE c.post=? AND c.generation=? AND c.state='published' ORDER BY c.no",a?.id??null,post,info.generation)
      .map(c=>({...visible(c),...profile(c),reported:!!c.reported}));
  }
  function report(a,{no,reason}){
    const c=get(no);check(c?.state==='published'&&live(c),'评论已不可见。',404);
    check(a.id!==c.id);check(reasons.includes(reason),'请选择举报原因。',400);
    check(run('INSERT OR IGNORE INTO reports(no,account,reason,created) VALUES(?,?,?,?)',no,a.id,reason,Date.now()).changes,'已经收到你的举报。',409);
    if(assess(c.text))run("UPDATE comments SET state='hidden' WHERE no=?",no);
    return {ok:true};
  }
  const flagged='c.no IN (SELECT no FROM reports WHERE resolved IS NULL)';
  function review(a){
    check(a.id===owner);
    const reasons='(SELECT json_group_array(reason) FROM reports WHERE no=c.no AND resolved IS NULL)';
    return query('SELECT '+fields+','+reasons+' AS reasons FROM comments c '+joins+
      " WHERE c.state='hidden' OR "+flagged+' ORDER BY c.no DESC').filter(live).map(c=>({
      ...describe(c),...profile(c),reports:JSON.parse(c.reasons)
    }));
  }
  function decide(a,{no,action}){
    check(a.id===owner);
    const c=get(no);check(c&&live(c),'评论或文章已不可用。',404);
    const allowed={published:['hide','keep'],hidden:['restore']};
    check(allowed[c.state]?.includes(action),'状态已变化，请刷新重试。',409);
    if(action==='restore')check(!assess(c.text),'该评论仍未通过自动审核。',422);
    const resolved=run('UPDATE reports SET resolved=? WHERE no=? AND resolved IS NULL',Date.now(),no).changes;
    check(action!=='keep'||resolved,'状态已变化，请刷新重试。',409);
    run('UPDATE comments SET state=? WHERE no=?',action==='hide'?'hidden':'published',no);
    return {ok:true};
  }
  function remove(a,{no}){
    const c=get(no);check(c&&(a.id===owner||a.id===c.id));
    run('DELETE FROM comments WHERE no=?',no);return {ok:true};
  }
  return {add:(id,input)=>atomic(()=>add(id,input)),seed:(id,input)=>add(id,input,true),thread,readNotes,review,
    report:(a,input)=>atomic(()=>report(a,input)),decide:(a,input)=>atomic(()=>decide(a,input)),remove,
    count:a=>one('SELECT COUNT(*) AS n FROM comments WHERE account=?',a.id).n,
    history:a=>query(selection+' WHERE c.account=? ORDER BY c.no DESC',a.id).map(describe),
    reported:()=>query("SELECT post,generation FROM comments c WHERE c.state='published' AND "+flagged).filter(live).length};
}
module.exports={discussion};
