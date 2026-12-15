// Synthetic in-memory benchmark, isolated from every persistent archive and preview.
const assert=require('node:assert/strict');
const {openStore}=require('../server/store.cjs');
const {openPreview}=require('../tools/preview-community.cjs');
const {seed}=require('../tools/preview-team.cjs');
function measure(fn){
  const times=[];let json;
  for(let i=0;i<35;i++){
    const t=performance.now();json=JSON.stringify(fn());
    if(i>=5)times.push(performance.now()-t);
  }
  times.sort((a,b)=>a-b);
  return {bytes:Buffer.byteLength(json),medianMs:+times[14].toFixed(3),p95Ms:+times[28].toFixed(3)};
}
for(const n of [1000,10000]){
  let sql;
  const store=openStore({filename:':memory:',owner:'1',team:true,seed,addon:{id:'performance',open(ctx,fresh){
    sql=ctx;return openPreview(ctx,fresh);
  }}});
  try{
    const {comments}=store.extension,post='sample-wave';
    const owner={id:'1'},reader={id:'4'};
    sql.atomic(()=>{
      const add=sql.db.prepare("INSERT INTO comments(account,post,generation,at,text,reply,state) VALUES(?,?,0,?,?,?,'published')");
      const note=sql.db.prepare("INSERT INTO notes(recipient,at,kind,no) VALUES(1,?,'comment',?)");
      const flag=sql.db.prepare("INSERT INTO reports(no,account,reason,created) VALUES(?,3,'其他',?)");
      for(let i=3;i<n;i++){
        const now=1797312000000+i;
        const no=add.run(4,post,now,'监听记录 '+i+'，把观察时长加倍后，主峰附近的细节会更明显。',i%2?null:2).lastInsertRowid;
        note.run(now,no);if(i%10===0)flag.run(no,now);
      }
    });
    const all=[];let input={};
    while(all.length<n){
      const {items,page}=comments.thread(post,null,input);assert(items.length>0&&items.length<=20);
      all.push(...items);input={after:page.last};
    }
    assert.equal(new Set(all.map(item=>item.no)).size,n);
    const target=all.at(-2).no;
    assert(comments.thread(post,null,{target}).items.some(c=>c.no===target));
    const queryPlan=sql.query("EXPLAIN QUERY PLAN SELECT no FROM comments WHERE post=? AND generation=0 AND state='published' AND no>? ORDER BY no LIMIT 20",post,20);
    assert(queryPlan.some(row=>row.detail.includes('thread_order')));
    console.log(JSON.stringify({n,fullArrayBytes:Buffer.byteLength(JSON.stringify(all)),
      thread:measure(()=>comments.thread(post,null)),target:measure(()=>comments.thread(post,null,{target})),
      mine:measure(()=>comments.history(reader,{filter:'2'})),notes:measure(()=>comments.readNotes('1',{})),
      moderation:measure(()=>comments.review(owner)),plan:queryPlan.map(row=>row.detail)},null,2));
  }finally{store.close()}
}
