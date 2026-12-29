// Public HTML requests only. No visitor IDs, addresses, URLs or article names.
const {summary}=require('../tools/rotate-backups.cjs');
const minute=60000,day=1440*minute;
function operations({db,one,run},options,phones){
  db.exec('CREATE TABLE IF NOT EXISTS page_counts(at INTEGER PRIMARY KEY,hits INTEGER NOT NULL)');
  const pending=new Map();
  function record(){
    const at=Math.floor(Date.now()/minute)*minute;
    pending.set(at,(pending.get(at)||0)+1);
  }
  function flush(){
    const cutoff=Date.now()-day;
    for(const [at,hits] of pending){
      if(at>=cutoff)run(`INSERT INTO page_counts VALUES(?,?) ON CONFLICT(at) DO UPDATE SET hits=hits+excluded.hits`,at,hits);
      pending.delete(at);
    }
    run('DELETE FROM page_counts WHERE at<?',cutoff);
  }
  function overview(){
    const now=Date.now(),start=Math.floor(now/minute)*minute-day+minute;
    const hits=one('SELECT COALESCE(sum(hits),0) AS n FROM page_counts WHERE at>=?',start).n;
    let views=hits;
    for(const [at,n] of pending)if(at>=start)views+=n;
    const failures=one(`SELECT count(*) AS n FROM security_events WHERE at>=? AND status IN (401,403,429)
      AND operation IN ('account.login','auth.callback')`,now-15*minute).n;
    let backup=null;
    if(options.backups){
      try{backup=summary(options.backups,now)}catch{backup={state:'error'}}
    }
    return {views,failures,budget:phones?.budget(),backup,now};
  }
  return {record,flush,overview};
}
module.exports={operations};
