// Public projections never serialize an account, a private post or a login identifier.
const {check}=require('./store.cjs');
const {assess}=require('./comment-policy.cjs');
const {randomUUID}=require('node:crypto');
const graphemes=new Intl.Segmenter('zh',{granularity:'grapheme'});
function introduction(raw){
  check(typeof raw==='string'&&raw.length<=512&&!/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(raw),'请使用单行纯文字。',400);
  const text=raw.trim();
  if(!text)return '';
  check([...graphemes.segment(text)].length<=32,'一句话介绍最多 32 个字符。',400);
  const normalized=text.normalize('NFKC').replace(/[\s\p{Cf}]/gu,'');
  check(!assess(text)&&!/[<>@]|https?:|www\.|[\p{L}\d][.。][a-z]{2,}|(?:\d[-.()]*){7}|加我|加群|私聊|扫码|微信|联系我|加微|qq号|[\[\]*`#]/iu.test(normalized),'请勿填写链接、联系方式或不适合公开展示的内容。',422);
  return text;
}
function publicCards(store,{accounts,readerState},bio){
  const {db,one,query,run,profile,member}=store;
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS public_profile_ref ON settings(value) WHERE key GLOB 'profile/*'`);
  if(bio)db.exec(`CREATE TABLE IF NOT EXISTS introductions(account INTEGER PRIMARY KEY REFERENCES accounts(id),body TEXT NOT NULL,revision TEXT NOT NULL,reported INTEGER NOT NULL DEFAULT 0)`);
  let prior,posts,generations,authors;
  function refresh(){
    if(prior===store.site()&&posts)return;
    posts=[...store.discussionIndex().values()].filter(p=>!p.stamp);
    posts.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    authors=new Set(posts.map(p=>p.author));
    generations=JSON.stringify(Object.fromEntries(posts.map(p=>[p.id,p.generation])));
    prior=store.site();
  }
  const visible=`FROM comments c JOIN json_each(?) j ON j.key=c.post AND j.value=c.generation
    WHERE c.account=? AND c.state='published'`;
  function resolve(ref,self){
    check(typeof ref==='string'&&/^[a-f0-9-]{36}$/.test(ref),'名片不可用。',404);
    const id=one("SELECT substr(key,9) AS id FROM settings WHERE key GLOB 'profile/*' AND value=?",ref)?.id;
    check(id&&!['blocked','closed'].includes(readerState(id)),'名片不可用。',404);
    refresh();
    check(id===self||authors.has(id)||one('SELECT 1 '+visible+' LIMIT 1',generations,id),'名片不可用。',404);
    return id;
  }
  // A locked discussion or private notification alone must not publish a reader's identity.
  function project(items,self,publicThread=false){
    const ids=[...new Set(items.map(item=>item.id).filter(Boolean))];
    if(!ids.length)return;
    refresh();
    const refs=new Map();
    const rows=query(`SELECT p.id,s.value AS ref,r.state FROM profiles p
      LEFT JOIN settings s ON s.key='profile/'||p.id LEFT JOIN reader_controls r ON r.account=p.uid
      WHERE p.uid IN (SELECT value FROM json_each(?))`,JSON.stringify(ids));
    for(const {id,ref,state} of rows){
      if(state==='closed'||state==='blocked')continue;
      if(!publicThread&&id!==self&&!authors.has(id)&&!one('SELECT 1 '+visible+' LIMIT 1',generations,id))continue;
      refs.set(id,ref||profile(id));
    }
    for(const item of items){
      if(!item.id)continue;
      const id=item.id;delete item.id;
      item.mine=id===self;
      item.publicId=refs.get(id)||null;
      item.avatar=item.avatar&&item.publicId?portrait(item.publicId):null;
    }
  }
  const thread=(items,self,post)=>{refresh();project(items,self,posts.some(p=>p.id===post))};
  const portrait=ref=>'/account/portrait/'+ref+'.png';
  function read(ref,self){
    const id=resolve(ref,self),a=accounts.account(id);
    check(a,'名片不可用。',404);
    const authored=posts.filter(p=>p.author===id);
    const own=JSON.stringify(Object.fromEntries(authored.map(p=>[p.id,p.generation])));
    const articles=one(`SELECT count(*) AS n FROM json_each(?) j JOIN likes l ON l.post=j.key AND l.generation=j.value AND l.no=0 WHERE l.account<>?`,own,id);
    const comments=one(`SELECT coalesce(sum((SELECT count(*) FROM likes l WHERE l.post=c.post AND l.generation=c.generation AND l.no=c.no AND l.account<>c.account)),0) AS n `+visible,generations,id);
    return {publicId:ref,name:a.name,avatar:a.avatar?portrait(ref):null,identity:({owner:'站长',editor:'编辑',author:'作者'})[member(id)?.role]||'',
      ...(bio?{bio:getBio(id)}:{}),publishedCount:authored.length,recent:authored.slice(0,3).map(({id,title,date})=>({id,title,date})),likesReceived:articles.n+comments.n};
  }
  const getBio=id=>one('SELECT body FROM introductions WHERE account=?',id)?.body||'';
  function save(id,raw){
    const text=introduction(raw);
    if(text===getBio(id))return;
    if(!text)run('DELETE FROM introductions WHERE account=?',id);
    else run('INSERT OR REPLACE INTO introductions(account,body,revision) VALUES(?,?,?)',id,text,randomUUID());
  }
  function report(ref,self,body){
    const id=resolve(ref,self);
    check(id!==self&&body&&body===getBio(id),'介绍已更改，请重新打开名片。',409);
    run('UPDATE introductions SET reported=1 WHERE account=?',id);
  }
  return {read,project,thread,bio,getBio,save,report,profile,
    image(ref,self){return one('SELECT data FROM avatars WHERE account=?',resolve(ref,self))?.data},
    count:()=>bio?one('SELECT count(*) AS n FROM introductions WHERE reported=1').n:0,
    reports:()=>query('SELECT a.name,i.body,i.revision FROM introductions i JOIN accounts a ON a.id=i.account WHERE i.reported=1 LIMIT 30'),
    decide({revision,clear}){
      check(typeof revision==='string'&&typeof clear==='boolean','操作不正确。',400);
      check(run((clear?'DELETE FROM introductions':'UPDATE introductions SET reported=0')+' WHERE revision=? AND reported=1',revision).changes,'介绍已变更。',409);
    }};
}
module.exports={publicCards,introduction};
