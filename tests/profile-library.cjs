const {openStore}=require('../server/store.cjs');
const {seed}=require('../tools/preview-team.cjs');
const assert=require('node:assert/strict');
for(const count of [6,100,500]){
  const posts=Array.from({length:count},(_,i)=>({...seed[1],id:'article-'+i,body:'春'.repeat(1000)}));
  const store=openStore({owner:'1',filename:':memory:',seed:posts});
  try{
    const list=store.list(store.member('1'));
    assert.equal(list.items.length,count);
    const bytes=Buffer.byteLength(JSON.stringify(list));
    const baseline=Buffer.byteLength(JSON.stringify({...list,items:list.items.map(({synced,...row},i)=>({...row,working:posts[i],preview:posts[i]}))}));
    assert(bytes<baseline*.2);
    console.log({count,baseline,bytes});
  }finally{store.close()}
}
