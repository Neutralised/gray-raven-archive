// Only server-selected event names, validated identifiers and status codes enter the audit table.
// Network coordinates live separately in the gateway log, joined by the gateway request UUID.
const {randomUUID}=require('node:crypto');
const retention=190*86400000;
const routes=new Set('login join logout reset phone-action-code phone-action bind-phone-code bind-phone phone-code mail-code password link unlink sessions bind-email readers settings background invite operations like comment remove report moderate avatar profile apply decide'.split(' ').map(k=>'/account/'+k).concat('/auth/login','/auth/callback','/api/change','/api/media','/api/upload','/api/members','/api/logout'));
const actions=new Set('save submit return publish schedule unschedule withdraw trash restore purge rollback priority category tags protection hide keep'.split(' '));
function openAudit({db,run,query},trustProxy){
  db.exec(`CREATE TABLE IF NOT EXISTS security_events(
    serial INTEGER PRIMARY KEY, at INTEGER NOT NULL, request TEXT NOT NULL, actor INTEGER,
    operation TEXT NOT NULL, status INTEGER NOT NULL, target TEXT);
    CREATE INDEX IF NOT EXISTS security_time ON security_events(at);
    CREATE INDEX IF NOT EXISTS security_request ON security_events(request);
    CREATE TABLE IF NOT EXISTS publication_evidence(
      at INTEGER NOT NULL, actor TEXT NOT NULL, author TEXT NOT NULL, action TEXT NOT NULL,
      article TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS publication_time ON publication_evidence(at);
    CREATE TABLE IF NOT EXISTS moderation_evidence(
      serial INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor INTEGER NOT NULL, action TEXT NOT NULL,
      no INTEGER NOT NULL, author INTEGER NOT NULL, published INTEGER NOT NULL, post TEXT NOT NULL,
      generation INTEGER NOT NULL, reply INTEGER, body TEXT NOT NULL, reports TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS evidence_time ON moderation_evidence(at)`);
  function prune(now=Date.now()){
    for(const table of ['security_events','moderation_evidence','publication_evidence'])run(`DELETE FROM ${table} WHERE at<?`,now-retention);
  }
  prune();
  function preserve(c,actor,action){
    const reports=action==='report'?query('SELECT account,reason,created,resolved FROM reports WHERE no=? AND account=?',c.no,actor)
      :query('SELECT account,reason,created,resolved FROM reports WHERE no=?',c.no);
    run(`INSERT INTO moderation_evidence(at,actor,action,no,author,published,post,generation,reply,body,reports)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`,Date.now(),actor,action,c.no,c.id,c.at,c.post,c.generation,c.reply,c.text,JSON.stringify(reports));
  }
  function begin(req,res,route,actor){
    const read=/^\/api\/read\/([a-z0-9-]{1,80})$/.exec(route);
    if(!routes.has(route)&&!read)return;
    if(req.method!=='POST'&&!route.startsWith('/auth/'))return;
    const upstream=trustProxy&&req.socket.remoteAddress==='127.0.0.1'&&req.headers['x-gray-request'];
    const id=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(upstream)?upstream:randomUUID();
    const event=req.audit={actor,operation:read?'read.unlock':route.slice(1).replace('/','.'),target:read?.[1]};
    const serial=run('INSERT INTO security_events(at,request,actor,operation,status,target) VALUES(?,?,?,?,0,?)',
      Date.now(),id,actor??null,event.operation,event.target??null).lastInsertRowid;
    function finish(){
      res.off('close',finish);res.off('finish',finish);
      try{run('UPDATE security_events SET actor=?,operation=?,status=?,target=? WHERE serial=?',
        event.actor??null,event.operation,event.failure||(res.writableFinished?res.statusCode:499),event.failure||res.statusCode>=400?null:event.target??null,serial)}
      catch{console.error('Audit completion failed for request '+id)}
    }
    res.once('finish',finish);res.once('close',finish);
  }
  function publication(actor,action,row){
    const {id,title,body}=row.preview;
    run('INSERT INTO publication_evidence VALUES(?,?,?,?,?,?,?,?)',Date.now(),actor,row.owner,action,id,row.version,title,body);
  }
  return {begin,prune,preserve,publication};
}
function describe(event,route,input){
  if(!event||!input)return;
  if(['/account/phone-action','/account/phone-action-code'].includes(route)&&['reset','change','close'].includes(input.purpose))event.operation+='.'+input.purpose;
  if(route==='/api/change'){
    if(actions.has(input.action))event.operation+='.'+input.action;
    if(Array.isArray(input.targets))event.target=input.targets.slice(0,100).map(t=>t?.id).filter(v=>typeof v==='string'&&/^[a-z0-9-]{1,80}$/.test(v)).join(',');
  }else if(route==='/account/moderate'&&actions.has(input.action))event.operation+='.'+input.action;
  else if(route==='/account/like'&&input.liked===false)event.operation='account.unlike';
  else if(route==='/account/comment'&&input.reply)event.operation='account.reply';
  else if(route.startsWith('/api/read/')&&input.lock===true)event.operation='read.lock';
  if(['/account/like','/account/comment','/account/remove','/account/moderate','/account/report'].includes(route)){
    const post=typeof input.post==='string'&&/^[a-z0-9-]{1,80}$/.test(input.post)?input.post:'';
    event.target=post+(Number.isSafeInteger(input.no)?'#'+input.no:'');
  }
  if(['/api/members','/account/decide','/account/readers'].includes(route)&&typeof input.id==='string'&&/^\d{1,16}$/.test(input.id))event.target=input.id;
}
module.exports={openAudit,describe,retention};
