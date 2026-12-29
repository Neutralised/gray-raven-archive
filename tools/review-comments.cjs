// SQL records keep stable comment IDs. Resolve public article metadata and visibility on each read.
const {createHash}=require('node:crypto');
const {check}=require('../server/store.cjs');
const {windowOf,filterIndex}=require('../server/window.cjs');
const {assess,normalize}=require('./comment-policy.cjs');
const reasons=['攻击或骚扰','危险内容','泄露隐私','广告或垃圾信息','其他'];
function discussion(store,{notify},owner,audit){
  const {one,query,run,atomic}=store;
  store.db.exec("CREATE INDEX IF NOT EXISTS hidden_comments ON comments(no) WHERE state='hidden'; CREATE INDEX IF NOT EXISTS by_reply ON comments(account,reply IS NOT NULL,no DESC)");
  // Zero identifies the article. Positive IDs identify comments and replies.
  store.db.exec(`CREATE TABLE IF NOT EXISTS likes(
    post TEXT NOT NULL,generation INTEGER NOT NULL,no INTEGER NOT NULL,
    account INTEGER NOT NULL REFERENCES accounts(id),at INTEGER NOT NULL,
    note INTEGER UNIQUE REFERENCES notes(id) ON DELETE SET NULL,
    PRIMARY KEY(post,generation,no,account));
    CREATE TABLE IF NOT EXISTS like_activity(account INTEGER NOT NULL,at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS recent_like_activity ON like_activity(at)`);
  let previous,posts,generations;
  function article(key){
    if(!posts||previous!==store.site()){
      posts=store.discussionIndex();previous=store.site();
      generations=JSON.stringify(Object.fromEntries([...posts].map(([key,p])=>[key,p.generation])));
    }
    return posts.get(key);
  }
  const live=c=>article(c.post)?.generation===c.generation;
  const publicOnly=info=>!info.stamp;
  const authorize=(post,canRead=publicOnly)=>{
    const info=article(post);check(info,'文章无法评论',404);
    check(canRead(info),'请先解锁文章。',403);return info;
  };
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
  function describe(c,canRead=publicOnly){
    if(!live(c))return {no:c.no,at:c.at,reply:!!c.reply,state:'unavailable'};
    const info=article(c.post);
    if(!canRead(info))return {no:c.no,at:c.at,post:c.post,title:info.title,reply:!!c.reply,state:'locked'};
    return {...visible(c),post:c.post,title:info.title};
  }
  function add(id,{post,text,reply=null},sample=false,canRead){
    const info=authorize(post,sample?()=>true:canRead);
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
  function rating(post,a,canRead,no=0){
    const info=authorize(post,canRead);
    const row=one(`SELECT COUNT(*) AS count,MAX(account=?) AS mine FROM likes
      WHERE post=? AND generation=? AND no=?`,a?.id??null,post,info.generation,no);
    return {likes:row.count,liked:!!row.mine};
  }
  function like(a,{post,no=0,liked},canRead){
    check(typeof post==='string'&&Number.isSafeInteger(no)&&no>=0&&typeof liked==='boolean','点赞参数不正确。',400);
    return atomic(()=>{
      const info=authorize(post,canRead),c=no?get(no):null;
      check(!no||(c?.state==='published'&&c.post===post&&live(c)),'评论已不可见。',404);
      const key=[post,info.generation,no,a.id],where='post=? AND generation=? AND no=? AND account=?';
      const prior=one('SELECT note FROM likes WHERE '+where,...key);
      if(liked&&!prior){
        const now=Date.now(),recipient=c?.id??info.author;
        run('DELETE FROM like_activity WHERE at<=?',now-60000);
        check(one('SELECT COUNT(*) AS n FROM like_activity WHERE account=?',a.id).n<60,'点赞过于频繁，请稍后重试。',429);
        run('INSERT INTO like_activity VALUES(?,?)',a.id,now);
        // The existing inbox accepts system rows. Resolve all target data at read time.
        const note=String(recipient)===a.id?null:run("INSERT INTO notes(recipient,at,kind) VALUES(?,?,'system')",recipient,now).lastInsertRowid;
        run('INSERT INTO likes(post,generation,no,account,at,note) VALUES(?,?,?,?,?,?)',...key,now,note);
      }else if(!liked&&prior){
        run('DELETE FROM likes WHERE '+where,...key);
        if(prior.note)run('DELETE FROM notes WHERE id=?',prior.note);
      }
      return rating(post,a,canRead,no);
    });
  }
  function likeNote(c,canRead){
    const at=c.sent,post=c.likedPost,info=article(post),no=c.likedNo;
    if(!info||info.generation!==c.likedGeneration||(no&&(!live(c)||c.state!=='published'||c.post!==post)))
      return {at,text:'获赞的内容已不可见。'};
    const target={at,post,no,kind:'like',title:info.title};
    if(!(canRead||publicOnly)(info))return {...target,state:'locked'};
    return {...target,state:'published',id:c.actorId,name:c.actorName,avatar:c.actorAvatar,
      reply:!!c.reply,text:no?Array.from(c.text).slice(0,140).join(''):null};
  }
  function note(c,canRead){
    const at=c.sent;
    if(c.likedPost)return likeNote(c,canRead);
    if(c.kind==='system')return {at,text:c.message};
    if(!c.no||c.state!=='published'||!live(c))return {at,text:'该评论已不可见或文章已下架。'};
    const description=describe(c,canRead);
    if(description.state==='locked')return {...description,at};
    const chars=Array.from(c.text),text=chars.length>140?chars.slice(0,140).join('')+'…':c.text;
    return {...description,...profile(c),at,kind:c.kind,text};
  }
  function readNotes(id,input,canRead){
    return atomic(()=>{
      const {items,page}=windowOf(store,{
        from:'FROM notes n WHERE n.recipient=?',params:[id],key:'n.id',
        select:(marks,keys)=>query('SELECT n.id AS serial,n.unread,n.at AS sent,n.kind,n.text AS message,'+fields+
          `,l.post AS likedPost,l.no AS likedNo,l.generation AS likedGeneration,
          actor.id AS actorId,actor.name AS actorName,actor.avatar AS actorAvatar
          FROM notes n LEFT JOIN likes l ON l.note=n.id LEFT JOIN profiles actor ON actor.uid=l.account
          LEFT JOIN comments c ON c.no=COALESCE(l.no,n.no) `+joins+' WHERE n.recipient=? AND n.id IN ('+marks+') ORDER BY n.id DESC',id,...keys)
      },input);
      const unread=items.filter(n=>n.unread).map(n=>n.serial);
      if(unread.length)run('UPDATE notes SET unread=0 WHERE recipient=? AND id IN ('+unread.map(()=>'?').join(',')+')',id,...unread);
      return {notes:items.map(n=>({...note(n,canRead),unread:!!n.unread})),page};
    });
  }
  function thread(post,a,input,canRead){
    const info=authorize(post,canRead);
    const params=[post,info.generation];
    return windowOf(store,{
      from:"FROM comments c WHERE c.post=? AND c.generation=? AND c.state='published'",params,key:'c.no',desc:false,
      select:(marks,keys)=>query('SELECT '+fields+',EXISTS(SELECT 1 FROM reports WHERE no=c.no AND account=?) AS reported,'+
          `(SELECT COUNT(*) FROM likes l WHERE l.post=c.post AND l.generation=c.generation AND l.no=c.no) AS likes,
          EXISTS(SELECT 1 FROM likes l WHERE l.post=c.post AND l.generation=c.generation AND l.no=c.no AND l.account=?) AS liked FROM comments c `+joins+
        ' WHERE c.no IN ('+marks+') ORDER BY c.no',a?.id??null,a?.id??null,...keys)
        .map(c=>({...visible(c),...profile(c),reported:!!c.reported,likes:c.likes,liked:!!c.liked}))
    },input);
  }
  function history(a,input={},canRead){
    const filter=filterIndex(input);
    const {total,replies}=one('SELECT COUNT(*) AS total,COUNT(reply) AS replies FROM comments WHERE account=?',a.id);
    return windowOf(store,{
      from:'FROM comments c WHERE c.account=?'+['',' AND (c.reply IS NOT NULL)=0',' AND (c.reply IS NOT NULL)=1'][filter],
      counts:[total,total-replies,replies],filter,params:[a.id],key:'c.no',
      select:(marks,keys)=>query(selection+' WHERE c.no IN ('+marks+') ORDER BY c.no DESC',...keys).map(c=>describe(c,canRead))
    },input);
  }
  function report(a,{no,reason},canRead){
    const c=get(no);check(c?.state==='published'&&live(c),'评论已不可见。',404);
    authorize(c.post,canRead);
    check(a.id!==c.id);check(reasons.includes(reason),'请选择举报原因。',400);
    check(run('INSERT OR IGNORE INTO reports(no,account,reason,created) VALUES(?,?,?,?)',no,a.id,reason,Date.now()).changes,'已经收到你的举报。',409);
    audit?.preserve(c,a.id,'report');
    if(assess(c.text))run("UPDATE comments SET state='hidden' WHERE no=?",no);
    return {ok:true};
  }
  const awaiting='SELECT no FROM reports WHERE resolved IS NULL';
  const hidden="SELECT no FROM comments WHERE state='hidden'";
  const reviewSource='FROM comments c WHERE c.no IN ('+awaiting+' UNION '+hidden+
    ') AND (c.post,c.generation) IN (SELECT key,value FROM json_each(?))';
  function reportCounts(){
    article(); // Refresh the visible generation map after a publish, withdrawal or permanent removal.
    const {total,open}=one("SELECT COUNT(*) AS total,COUNT(*) FILTER (WHERE c.state='published') AS open "+reviewSource,generations);
    return [total,open,total-open];
  }
  function review(a,input={},canRead){
    check(a.id===owner);
    const filter=filterIndex(input),counts=reportCounts();
    const reasons='(SELECT json_group_array(DISTINCT reason) FROM reports WHERE no=c.no AND resolved IS NULL)';
    const count='(SELECT COUNT(*) FROM reports WHERE no=c.no AND resolved IS NULL)';
    return windowOf(store,{
      from:reviewSource+[''," AND c.state='published'"," AND c.state='hidden'"][filter],
      params:[generations],counts,filter,key:'c.no',
      select:(marks,keys)=>query('SELECT '+fields+','+reasons+' AS reasons,'+count+' AS reportCount FROM comments c '+joins+
        ' WHERE c.no IN ('+marks+') ORDER BY c.no DESC',...keys).map(c=>{
          const item=describe(c,canRead);
          return item.state==='locked'?item:{...item,...profile(c),reports:JSON.parse(c.reasons),reportCount:c.reportCount};
        })
    },input);
  }
  function decide(a,{no,action},canRead){
    check(a.id===owner);
    const c=get(no);check(c&&live(c),'评论或文章已不可用。',404);
    authorize(c.post,canRead);
    const allowed={published:['hide','keep'],hidden:['restore']};
    check(allowed[c.state]?.includes(action),'状态已变化，请刷新重试。',409);
    if(action==='restore')check(!assess(c.text),'该评论仍未通过自动审核。',422);
    audit?.preserve(c,a.id,action);
    const resolved=run('UPDATE reports SET resolved=? WHERE no=? AND resolved IS NULL',Date.now(),no).changes;
    if(resolved)run("DELETE FROM reports WHERE no=? AND account IN (SELECT id FROM accounts WHERE handle LIKE '@closed-%')",no);
    check(action!=='keep'||resolved,'状态已变化，请刷新重试。',409);
    run('UPDATE comments SET state=? WHERE no=?',action==='hide'?'hidden':'published',no);
    return {ok:true};
  }
  function remove(a,{no},canRead){
    const c=get(no);check(c&&(a.id===owner||a.id===c.id));
    if(live(c))authorize(c.post,canRead);
    audit?.preserve(c,a.id,'remove');
    run('DELETE FROM comments WHERE no=?',no);return {ok:true};
  }
  return {rating,like,add:(id,input,canRead)=>atomic(()=>add(id,input,false,canRead)),seed:(id,input)=>add(id,input,true),thread,readNotes,review,
    report:(a,input,canRead)=>atomic(()=>report(a,input,canRead)),decide:(a,input,canRead)=>atomic(()=>decide(a,input,canRead)),remove:(a,input,canRead)=>atomic(()=>remove(a,input,canRead)),
    count:a=>one('SELECT COUNT(*) AS n FROM comments WHERE account=?',a.id).n,
    history,reported:()=>reportCounts()[1]};
}
module.exports={discussion};
