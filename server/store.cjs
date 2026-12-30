const {randomUUID}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {imageData,hash,validId}=require('../theme/content.cjs');
const {buildPublic,render}=require('../theme/render.cjs');
const {check}=require('../theme/check.cjs');
const {validSubject:validUser}=require('./connection.cjs');
function text(s,n){check(typeof s==='string'&&s.length<=n,'字段格式或长度不正确',400);return s}
function tags(values){
  check(Array.isArray(values)&&values.length<=100,'标签格式或数量不正确',400);
  return [...new Set(values.map(v=>text(v,100).trim()).filter(Boolean))];
}
function picture(image){
  if(!image)return null;
  const match=/^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(text(image.src,2800000));
  const data=match&&imageData(Buffer.from(match[1],'base64'));
  check(data&&data.src===image.src,'仅支持 2 MiB 以内的 PNG、JPEG 或 WebP 图片',400);
  return data;
}
function draft(input,prior,user){
  const {id,priority,style,visible}=input;
  check(validId(id)&&Number.isInteger(priority)&&priority>=0&&priority<=99,'标识或优先级无效',400);
  check(user.role==='owner'||priority===(prior?.priority||0));
  check(['terrain','signal','blueprint','auto','custom'].includes(style)&&typeof visible==='boolean','封面设置无效',400);
  const image=style==='custom'?(prior?.image&&input.image===prior.image?prior.image:picture(input.image)):null;
  check(style!=='custom'||image,'请先选择封面',400);
  return {id,title:text(input.title,300),description:text(input.description,2000),tags:tags(input.tags),
    body:text(input.body,1000000),category:text(input.category,150),date:prior?.date||new Date().toISOString().slice(0,10),
    priority,visible,style,image};
}
// Seed/import field order may differ from the normalized editor payload.
function sameDraft(a,b){
  return a===b||!!a&&Object.keys(b).every(key=>key==='image'?a.image?.src===b.image?.src:
    key==='tags'?JSON.stringify(a.tags)===JSON.stringify(b.tags):a[key]===b[key]);
}
const canReview=(user,row)=>user.role==='editor' && row.review && !row.deleted;
const canSee=(user,row)=>user.role==='owner'||user.id===row.owner||canReview(user,row);
const mediaNames=body=>[...new Set(Array.from(body.matchAll(/\/media\/([a-f0-9]{64}\.(?:png|jpg|webp))/g),m=>m[1]))];
// Both serving and offline export use the live policy and only the published revision.
// An export must never create profile IDs or materialize a locked post, even temporarily.
function publishedPosts(db,ensureProfile){
  const rows=db.prepare(`SELECT a.id, p.live IS NOT NULL AS locked,
      json_extract(a.data,'$.preview') AS post,json_extract(a.data,'$.owner') AS owner,
      json_extract(a.data,'$.byline') AS byline,json_extract(a.data,'$.legacy') AS legacy
    FROM articles a LEFT JOIN article_access p ON a.id=p.id
    WHERE json_extract(a.data,'$.deleted')=0 AND json_type(a.data,'$.preview')='object'
      AND (p.live IS NULL OR ?=1) ORDER BY a.rowid`).all(ensureProfile?1:0);
  const media=db.prepare('SELECT src FROM media WHERE name=? LIMIT 1');
  const profiles=db.prepare('SELECT value FROM settings WHERE key=?');
  return rows.map(row=>{
    const post=JSON.parse(row.post),{id,title,date,priority}=post;
    check(row.id===id,'文章标识不一致',409);
    if(row.locked)return {id,title,date,priority,protected:true};
    const assets=Object.create(null);
    for(const name of mediaNames(post.body)){
      const data=media.get(name);if(data)assets[name]=data;
    }
    const profile=ensureProfile?ensureProfile(row.owner):profiles.get('profile/'+row.owner)?.value;
    return {...post,assets,legacy:row.legacy&&JSON.parse(row.legacy),byline:row.byline,profile};
  });
}
function openStore(options){
  check(validUser(options.owner),'需设置站长 GitHub 数字 ID',400);
  const db=new DatabaseSync(options.filename);
  try{return initialize(db,options)}catch(error){db.close();throw error}
}
function initialize(db,{owner,origin,userCards=false,team=false,title,description,ownerName='站长',seed=[],addon,imageQuotaBytes=Number(process.env.GRAY_IMAGE_QUOTA_MIB??100)*1048576}){
  db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
  // Refuse to attach sample identities to a real archive, or to open a review DB as a public one.
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' LIMIT 1").get()){
    const settings=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='settings'").get();
    check(settings,'无法识别已有数据库，已停止打开。',409);
    const kind=db.prepare("SELECT value FROM settings WHERE key='addon'").get()?.value;
    check(kind===addon?.id&&db.prepare("SELECT value FROM settings WHERE key='owner'").get()?.value===owner,'数据库用途或版本不匹配，已停止打开。',409);
  }
  db.exec('PRAGMA journal_mode=WAL');
  const schema=`
    CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, role TEXT, name TEXT);
    CREATE TABLE IF NOT EXISTS articles(id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS article_access(id TEXT PRIMARY KEY,draft TEXT,live TEXT,stamp TEXT);
    CREATE TABLE IF NOT EXISTS publication_queue(id TEXT PRIMARY KEY,version INTEGER NOT NULL,due INTEGER NOT NULL,failed INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS next_publication ON publication_queue(failed,due);
    CREATE TABLE IF NOT EXISTS history(id TEXT, version INTEGER, data TEXT, PRIMARY KEY(id,version));
    CREATE TABLE IF NOT EXISTS media(name TEXT, creator TEXT, src TEXT, PRIMARY KEY(name,creator));
    CREATE TABLE IF NOT EXISTS events(time TEXT, actor TEXT, action TEXT, target TEXT);
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);`;
  const run=(sql,...params)=>db.prepare(sql).run(...params);
  const query=(sql,...params)=>db.prepare(sql).all(...params);
  const one=(sql,...params)=>db.prepare(sql).get(...params);
  const quota=require('./quota.cjs').imageQuota({db,one,run,check},imageQuotaBytes);
  const get=id=>JSON.parse(one('SELECT data FROM articles WHERE id=?',id)?.data||'null');
  // Match canSee without bringing entire JSON documents into the JS heap.
  const scope=`(?='owner' OR json_extract(data,'$.owner')=? OR
    (?='editor' AND json_extract(data,'$.review')=1 AND json_extract(data,'$.deleted')=0))`;
  const viewer=user=>[user.role,user.id,user.role];
  // Access policy is independent of content history. Restoring a draft never restores an old password.
  const policy=id=>one('SELECT draft,live,stamp FROM article_access WHERE id=?',id)||{draft:null,live:null,stamp:null};
  function savePolicy(id,{draft,live,stamp}){
    if(!draft&&!live)run('DELETE FROM article_access WHERE id=?',id);
    else run('INSERT OR REPLACE INTO article_access VALUES(?,?,?,?)',id,draft,live,stamp);
  }
  const save=row=>run('INSERT OR REPLACE INTO articles VALUES(?,?)',row.working.id,JSON.stringify(row));
  const log=(user,action,target)=>run('INSERT INTO events VALUES(?,?,?,?)',new Date().toISOString(),user.id,action,target);
  const member=id=>id===owner?{id,role:'owner',name:extension?.ownerName?.()||ownerName}:team?one('SELECT * FROM members WHERE id=?',id):undefined;
  const insertMedia=(name,creator,img)=>run('INSERT OR IGNORE INTO media VALUES(?,?,?)',name,creator,img.src);
  const media=name=>one('SELECT src FROM media WHERE name=? LIMIT 1',name);
  function profile(id){
    const key='profile/'+id;
    const prior=one('SELECT value FROM settings WHERE key=?',key);
    if(prior)return prior.value;
    const slug=randomUUID();run('INSERT INTO settings VALUES(?,?)',key,slug);return slug;
  }
  function published(){return publishedPosts(db,profile)}
  function protectedPost(id,stamp,file){
    const row=get(id),p=row?.preview;
    check(p&&!row.deleted&&stamp&&policy(id).stamp===stamp,'阅读权限已失效，请重新打开文章。',403);
    const cover=p.style==='custom'&&p.visible?p.image:null;
    if(file){
      const image=file==='cover'?cover:mediaNames(p.body).includes(file)&&media(file);
      check(image,'图片不存在',404);
      return {file:file==='cover'?'cover.'+cover.ext:file,bytes:Buffer.from(image.src.split(',')[1],'base64')};
    }
    const root='/api/read/'+id+'/';
    // Render only on demand. Each private image request checks membership and the current grant again.
    const assets=Object.fromEntries(mediaNames(p.body).map(name=>[name,true]));
    return {html:render(p.body,{root,assets,include:()=>{}}),lead:p.description,tag:p.tags[0]||p.category||'未分类',
      show_cover:p.visible,cover_type:p.style,cover:cover?root+'cover':null};
  }
  let site,extension,redirects,albums,indexedSite,discussionPosts;
  function atomic(fn){
    db.exec('BEGIN IMMEDIATE');
    try {
      const result=fn();
      db.exec('COMMIT');return result;
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  // Commit public snapshots and private state together. No partial batch is observable.
  function transaction(fn){
    const next=atomic(()=>{
      if(!fn())return;
      const links=new Map(),songs=new Set();
      function sleeve(id){songs.add(id);return '/art/albums/'+id+'.jpg'}
      return {pages:buildPublic(published(),{optimized:true,gray_user_cards:userCards&&!addon,origin,title,description,redirects:links,sleeve}),links,songs};
    });
    if(next){site=next.pages;redirects=next.links;albums=next.songs}
  }
  transaction(()=>{
    db.exec(schema);
    const prior=one("SELECT value FROM settings WHERE key='owner'");
    check(!prior||prior.value===owner,'此数据库属于另一位站长',409);
    if(prior)check(one("SELECT value FROM settings WHERE key='addon'")?.value===addon?.id,'数据库用途不匹配',409);
    if(!prior){
      if(addon)run("INSERT INTO settings VALUES('addon',?)",addon.id);
      run("INSERT INTO settings VALUES('owner',?)",owner);
      for(const {assets,readingCredential,legacy,...working} of seed){
        if(readingCredential)savePolicy(working.id,{draft:readingCredential,live:readingCredential,stamp:randomUUID()});
        for(const [name,img] of Object.entries(assets||{}))insertMedia(name,owner,img);
        save({owner,byline:ownerName,legacy,working,preview:working,version:1,review:false,deleted:false});
      }
    }else check(!seed.length||addon,'只能将文章导入全新的数据库',409);
    if(addon)extension=addon.open({db,one,query,run,atomic,quota,member,setMember,profile,discussionIndex,site:()=>site},!prior);
    quota.init();
    return true;
  });
  function access(user,id){const row=get(id);check(row&&canSee(user,row));return row}
  function summaries(user,ids){
    const rows=query(`SELECT a.id, json_extract(data,'$.owner') AS owner,
      json_extract(data,'$.byline') AS byline, json_extract(data,'$.version') AS version,
      json_extract(data,'$.review') AS review, json_extract(data,'$.deleted') AS deleted,
      json_type(data,'$.preview')='object' AS published,
      json_extract(data,'$.preview')=json_extract(data,'$.working') AS synced,
      json_extract(data,'$.working.title','$.working.category','$.working.tags',
        '$.working.date','$.working.priority','$.working.style') AS fields,
      p.draft IS NOT NULL AS locked,p.live IS NOT NULL AS live,p.draft IS NOT p.live AS changed,
      q.due,q.failed FROM articles a LEFT JOIN article_access p USING(id)
      LEFT JOIN publication_queue q ON q.id=a.id AND ?='owner'
      WHERE ${scope} ${ids?`AND a.id IN (${ids.map(()=>'?').join(',')})`:''} ORDER BY a.rowid`,
      user.role,...viewer(user),...(ids||[]));
    return rows.map(r=>{
      const [title,category,tags,date,priority,style]=JSON.parse(r.fields);
      return {working:{id:r.id,title,category,tags,date,priority,style},preview:!!r.published,
        synced:!!r.synced&&!r.changed,byline:r.byline,version:r.version,mine:r.owner===user.id,
        review:!!r.review,deleted:!!r.deleted,protected:!!r.locked,liveProtected:!!r.live,
        accessChanged:!!(r.published&&r.changed),plan:r.due?{due:r.due,failed:r.failed}:undefined};
    });
  }
  function detail(user,id){
    check(validId(id),'无效文章标识',400);
    const row=access(user,id);
    check(!row.deleted,'文章已删除',404);
    return {userId:user.id,version:row.version,working:row.working};
  }
  function list(user){
    const admin=team&&user.role==='owner';
    return {user,team,storage:quota.usage(user.id),items:summaries(user),
      members:admin?query('SELECT * FROM members ORDER BY id'):[],
      events:user.role==='owner'?query('SELECT * FROM events ORDER BY rowid DESC LIMIT 25'):[]};
  }
  function setMember(user,{id,role,name}){
    check(team&&user.role==='owner'&&validUser(id)&&id!==owner);
    check(['editor','author','revoke'].includes(role),'角色无效',400);
    if(role==='revoke')run('DELETE FROM members WHERE id=?',id);
    else {
      const alias=text(name,40).trim();check(alias,'请填写公开署名',400);
      run('INSERT OR REPLACE INTO members VALUES(?,?,?)',id,role,alias);
    }
    log(user,role,id);
  }
  function changeMember(user,input){
    atomic(()=>{setMember(user,input);extension?.onMemberChange?.(input)});
  }
  function change(user,{action,targets,value,data,confirmPublic,saveMode,reuseCover},credential){
    let savedFields;
    const compact=action==='save'&&(saveMode==='auto'||saveMode==='manual');
    const admin=user.role==='owner';
    check(Array.isArray(targets)&&targets.length>0&&targets.length<=100,'每次请选择 1 至 100 篇文章',400);
    check(new Set(targets.map(t=>t.id)).size===targets.length,'不能重复操作同一篇文章',400);
    transaction(()=>{
      let rebuild=false;
      for(const {id,version} of targets){
        check(validId(id),'无效的文章 ID',400);
        const old=get(id);
        check(old?canSee(user,old):['save','submit','publish'].includes(action));
        check(version===(old?.version||0),'版本已变化，请先导出当前修改，再刷新页面',409);
        const row=old?{...old}:{owner:user.id,byline:user.name,deleted:false,review:false,preview:null};
        const own=row.owner===user.id,access=policy(id);
        check(!row.deleted||['restore','purge'].includes(action));
        if(data!=null){
          check(targets.length===1&&['save','submit','publish'].includes(action)&&data.id===id);
          // Only reuse the authenticated, version-checked record, never caller-supplied image bytes.
          if(compact&&reuseCover===true){
            check(data.style==='custom'&&old?.working.image&&data.image==null,'封面已变化，请刷新后再试',409);
            data={...data,image:old.working.image};
          }
          row.working=draft(data,row.working,user);
          if(compact){
            const {body,image,...fields}=row.working;
            savedFields=fields;
            if(reuseCover!==true)savedFields.image=image;
          }
          for(const file of mediaNames(row.working.body))check(one('SELECT 1 FROM media WHERE name=? AND creator=?',file,user.id)||
            (old&&mediaNames(old.working.body).includes(file)),'正文图片缺失或无权使用',400);
          if(own&&!sameDraft(old?.working,row.working))row.review=false;
        }
        check(row.working,'缺少工作稿',400);
        const w=row.working;
        if(['publish','submit'].includes(action))check(w.title.trim(),'请先填写文章标题',400);
        if(old?.preview&&['publish','withdraw','purge'].includes(action))extension?.audit?.publication(user.id,action,old);
        const scheduled=one('SELECT * FROM publication_queue WHERE id=?',id);
        if(scheduled)run('DELETE FROM publication_queue WHERE id=?',id);
        switch(action){
          case 'schedule':{
            check(admin&&targets.length===1);
            check(w.title.trim()&&!row.review,'请先填写标题并完成审核。',400);
            check(!access.live||access.draft,'解除保护需要手动确认发布。',409);
            const now=Date.now();
            check(Number.isSafeInteger(value)&&value>now&&value<=now+365*86400000,'请设置未来一年内的发布时间。',400);
            run('INSERT INTO publication_queue(id,version,due) VALUES(?,?,?)',id,version+1,value);
            break;
          }
          case 'unschedule':check(admin&&scheduled,'当前没有发布计划。',409);break;
          case 'protection':{
            check((admin||own)&&targets.length===1);
            check(value==='public'||(value==='password'&&credential),'请设置阅读密码',400);
            access.draft=value==='public'?null:credential;
            row.review=false;break;
          }
          case 'save':
            check(data);
            if(scheduled&&sameDraft(old.working,w))
              run('INSERT INTO publication_queue VALUES(?,?,?,?)',id,version+1,scheduled.due,scheduled.failed);
            break;
          case 'submit':check(team&&own&&!admin);row.review=true;break;
          case 'return':check(row.review&&(own||admin||canReview(user,row)));row.review=false;break;
          case 'publish':
            check(admin||canReview(user,row)||(own&&user.role==='editor'));
            check(!access.live||access.draft||confirmPublic===true,'请确认解除保护后再发布。',409);
            access.live=access.draft;access.stamp=access.live?randomUUID():null;
            row.preview=w;row.review=false;rebuild=true;break;
          case 'withdraw':check(admin);access.live=access.stamp=null;row.preview=null;row.review=false;rebuild=true;break;
          case 'trash':check(admin||(own&&!row.preview));if(access.live)access.stamp=randomUUID();row.review=false;row.deleted=true;rebuild||=!!row.preview;break;
          case 'restore':check(row.deleted&&(admin||(own&&!row.preview)));row.deleted=false;rebuild||=!!row.preview;break;
          case 'purge':
            check(row.deleted&&(admin||(own&&!row.preview)));
            savePolicy(id,{});quota.purge(row.owner,id);run('DELETE FROM articles WHERE id=?',id);run('DELETE FROM history WHERE id=?',id);log(user,action,id);continue;
          case 'rollback':{
            check(old&&(admin||own));
            const entry=one('SELECT data FROM history WHERE id=? AND version=?',id,value);
            check(entry,'没有此历史版本',404);
            row.working={...JSON.parse(entry.data),priority:w.priority};row.review=false;break;
          }
          case 'priority': case 'category': case 'tags':{
            check(admin||own);
            if(action==='priority')check(admin&&Number.isInteger(value)&&value>=0&&value<=99);
            if(action==='category')check(text(value,150).trim(),'请填写分类',400);
            const patch=p=>({...p,[action]:action==='tags'?tags([...p.tags,...tags(value)]):value});
            row.working=patch(w);row.review=false;
            if(row.preview&&admin){row.preview=patch(row.preview);rebuild=true}
            break;
          }
          default:check(false,'不支持的操作',400);
        }
        // History stores previous working copies. A pinned revision already lives in
        // articles until it is replaced, so a manual save never duplicates the head.
        const changed=old&&!sameDraft(old.working,row.working);
        const now=Date.now();
        let archived=false;
        if(changed){
          const due=!old.checkpointAt||now-old.checkpointAt>=300000;
          const prior=old.working;
          const blank=!prior.title&&!prior.body&&!prior.description&&!prior.category&&!prior.tags.length&&
            !prior.priority&&prior.style==='auto'&&prior.visible&&!prior.image;
          if(!compact||old.keepWorking||(due&&!blank)){
            const last=one('SELECT data FROM history WHERE id=? ORDER BY version DESC LIMIT 1',id);
            if(!last||!sameDraft(JSON.parse(last.data),old.working)){
              run('INSERT INTO history VALUES(?,?,?)',id,version,JSON.stringify(old.working));
              run('DELETE FROM history WHERE id=? AND version NOT IN (SELECT version FROM history WHERE id=? ORDER BY version DESC LIMIT 20)',id,id);
              archived=true;
            }
            row.checkpointAt=now;
          }
          delete row.keepWorking;
        }
        if((compact&&saveMode==='manual')||['publish','submit','rollback'].includes(action))row.keepWorking=true;
        if(['publish','withdraw','trash','protection'].includes(action))savePolicy(id,access);
        quota.sync(row,old,archived);
        row.version=version+1;save(row);log(user,action,id);
      }
      return rebuild;
    });
    const items=summaries(user,targets.map(t=>t.id));
    // Only the active editor needs the normalized draft, never the prior public body.
    if(items.length===1&&(data!=null||action==='rollback')){
      items[0].working=savedFields||get(items[0].working.id).working;
    }
    return {storage:quota.usage(user.id),items};
  }
  // One due item per tick. Reuse publication checks and the atomic public rebuild.
  function publishDue(now=Date.now()){
    const job=one('SELECT * FROM publication_queue WHERE failed=0 AND due<=? ORDER BY due LIMIT 1',now);
    if(!job||extension?.accounts?.policy.current().maintenance)return;
    try{
      check(now-job.due<86400000,'计划已过期。',409);
      change(member(owner),{action:'publish',targets:[{id:job.id,version:job.version}]});
    }catch{
      run('UPDATE publication_queue SET failed=1 WHERE id=? AND version=?',job.id,job.version);
      log(member(owner),'schedule-failed',job.id);
    }
  }
  // Internal only. A reused slug must not inherit a permanently deleted post's discussion.
  function discussionIndex(){
    if(discussionPosts&&indexedSite===site)return discussionPosts;
    const rows=query(`SELECT id, json_extract(data,'$.owner') AS author, json_extract(data,'$.preview.title') AS title, json_extract(data,'$.preview.date') AS date,
      (SELECT stamp FROM article_access WHERE article_access.id=articles.id) AS stamp,
      COALESCE(purges,0) AS generation FROM articles LEFT JOIN
      (SELECT target,COUNT(*) AS purges FROM events WHERE action='purge' GROUP BY target) ON target=id
      WHERE json_extract(data,'$.deleted')=0 AND json_extract(data,'$.preview') IS NOT NULL`);
    indexedSite=site;
    discussionPosts=new Map(rows.map(row=>[row.id,row]));
    return discussionPosts;
  }
  return {member,list,detail,change,publishDue,changeMember,published,discussionIndex,extension,storage:quota.usage,protectedPost,
    draftCover(user,id,version){
      // Recycle-bin thumbnails follow list visibility. Deleted drafts cannot be opened for editing.
      const row=one(`SELECT json_extract(data,'$.working.image') AS image FROM articles
        WHERE id=? AND ${scope} AND CAST(json_extract(data,'$.version') AS TEXT)=?`,id,...viewer(user),version);
      check(row?.image,'封面不可用，请刷新页面。',404);
      const {ext,src}=JSON.parse(row.image);
      return {file:'cover.'+ext,bytes:Buffer.from(src.split(',')[1],'base64')};
    },
    async blurredCover(id){
      const row=get(id);
      check(row&&!row.deleted&&row.preview&&policy(id).live,'图片不存在',404);
      return require('../theme/locked-cover.cjs').lockedCover(row.preview);
    },
    readingKey(id){
      const row=one(`SELECT live,stamp FROM article_access JOIN articles USING(id)
        WHERE id=? AND live IS NOT NULL AND json_extract(data,'$.deleted')=0 AND json_type(data,'$.preview')='object'`,id);
      check(row,'文章已变更，请刷新页面。',404);return row;
    },
    sameCover(user,data){
      const row=validId(data.id)&&get(data.id);
      return row&&canSee(user,row)&&row.working.image?.src===data.image?.src;
    },
    editable(user){return user.role==='owner'?'*':query(`SELECT id FROM articles WHERE ${scope} AND json_type(data,'$.preview')='object' AND json_extract(data,'$.deleted')=0`,...viewer(user)).map(r=>r.id).join(',')},
    hasAlbum:id=>albums.has(id),redirect:route=>redirects.get(route),site:()=>site,close:()=>db.close(),
    history(user,id,version){
      const row=access(user,id);check(row.owner===user.id||user.role==='owner');
      if(version!=null){
        check(/^[1-9]\d{0,14}$/.test(version),'无效版本',400);
        const item=one('SELECT data FROM history WHERE id=? AND version=?',id,Number(version));
        check(item,'该版本已不在历史记录中。',404);
        const {image,...previous}=JSON.parse(item.data);
        return {previous,coverChanged:image?.src!==row.working.image?.src,currentVersion:row.version};
      }
      return query('SELECT version,json_extract(data,\'$.title\') AS title FROM history WHERE id=? ORDER BY version DESC',id);
    },
    mediaList(user,before){
      check(!before||/^[1-9]\d{0,14}$/.test(before),'无效页码',400);
      const rows=query(`SELECT m.rowid AS cursor,m.name,u.bytes FROM media m JOIN image_usage u
        ON u.account=m.creator AND u.kind='media' AND u.ref=m.name AND u.slot=''
        WHERE m.creator=? AND m.rowid<? ORDER BY m.rowid DESC LIMIT 13`,user.id,before||Number.MAX_SAFE_INTEGER);
      return {items:rows.slice(0,12),more:rows.length>12};
    },
    removeMedia(user,name){
      check(typeof name==='string'&&/^[a-f0-9]{64}\.(png|jpg|webp)$/.test(name),'无效图片',400);
      atomic(()=>{
        check(one('SELECT 1 FROM media WHERE creator=? AND name=?',user.id,name),'图片不存在。',404);
        const ref='/media/'+name;
        check(!one('SELECT 1 FROM articles WHERE instr(data,?) LIMIT 1',ref)&&!one('SELECT 1 FROM history WHERE instr(data,?) LIMIT 1',ref),
          '工作稿、已发布文章、回收站或历史版本仍在使用这张图片。',409);
        run('DELETE FROM media WHERE creator=? AND name=?',user.id,name);
        run("DELETE FROM image_usage WHERE account=? AND kind='media' AND ref=?",user.id,name);
      });
      return {storage:quota.usage(user.id)};
    },
    upload(user,image){
      const img=picture(image);check(img,'请选择图片',400);
      const name=hash(img.src)+'.'+img.ext;
      atomic(()=>{if(insertMedia(name,user.id,img).changes)quota.media(user.id,name,img.src)});
      return name;
    },
    image(user,name){
      check(one('SELECT 1 FROM media WHERE name=? AND creator=?',name,user.id)||one(`SELECT 1 FROM articles WHERE ${scope} AND instr(json_extract(data,'$.working.body'),?) LIMIT 1`,...viewer(user),'/media/'+name));
      return Buffer.from(media(name).src.split(',')[1],'base64');
    }};
}
module.exports={openStore,check,publishedPosts};
