const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {albumCache}=require('../theme/album-art.cjs');
const {buildStatic}=require('../theme/render.cjs');
const sharp=require(require.resolve('sharp',{paths:[path.resolve(__dirname,'../server')]}));
const meta='<meta property="og:image" content="http://p2.music.126.net/demo==/123.jpg" />';
const song=id=>'<iframe src="//music.163.com/outchain/player?type=2&id='+id+'"></iframe>';
async function check(){
  const base=path.resolve(__dirname,'../.gray');fs.mkdirSync(base,{recursive:true});
  const dir=fs.mkdtempSync(path.join(base,'sleeves-'));
  const jpg=await sharp({create:{width:16,height:16,channels:3,background:'#1384af'}}).jpeg().toBuffer();
  const log=[];
  const request=async (url,{signal,redirect})=>{
    log.push({url,signal,redirect});
    return new Response(url.startsWith('https://music.163.com/song?')?meta:jpg);
  };
  const get=albumCache(dir,{request});
  const results=await Promise.all([get('123'),get('123'),get('123')]);
  for(const bytes of results)assert.deepEqual(bytes,jpg);
  assert.deepEqual(log.map(x=>x.url),['https://music.163.com/song?id=123','https://p2.music.126.net/demo==/123.jpg?param=256y256']);
  assert.equal(log[0].signal,log[1].signal);assert.equal(log[1].redirect,'error');
  assert.deepEqual(await albumCache(dir,{request})('123'),jpg);assert.equal(log.length,2);
  assert.equal(await get('n/a'),null);assert.equal(await get('987',Date.now()-1),null);
  const last=Date.now()-8*86400000;fs.utimesSync(path.join(dir,'123.jpg'),new Date(last),new Date(last));
  assert.deepEqual(await get('123'),jpg);assert.equal(log.length,4);
  let attempts=0,aborts=0;
  const slow=albumCache(dir,{timeout:55,request:async(url,{signal})=>{
    attempts++;
    if(url.includes('id=888'))return new Response(meta);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>resolve(new Response('expired')),2000);
      signal.addEventListener('abort',()=>{clearTimeout(timer);aborts++;reject(signal.reason)},{once:true});
    });
  }});
  assert.equal(await slow('777'),null);assert.equal(await slow('888'),null);
  assert.equal(aborts,2);assert.equal(attempts,3);
  assert.equal(await slow('888'),null);assert.equal(attempts,3);
  assert.equal(await albumCache(dir,{request})('888'),null);assert.equal(log.length,4);
  const later=albumCache(dir,{request,now:()=>Date.now()+31*60000});
  assert.deepEqual(await later('888'),jpg);assert.equal(log.length,6);
  let badCalls=0;
  const broken=albumCache(dir,{request:async url=>{badCalls++;return new Response(url.includes('id=13')?meta.replace('p2.music.126.net','example.org'):url.includes('id=14')?meta:'invalid')}});
  assert.equal(await broken('13'),null);assert.equal(await broken('14'),null);assert.equal(badCalls,3);
  const entry={title:'样本',id:'sample',date:'2024-01-02',tags:[],visible:false,priority:0};
  const posts=[{...entry,body:[song(123),song(123),song(777),'![专辑封面](cover.webp)\n\n'+song(124),'~~~html\n'+song(125)+'\n~~~'].join('\n\n')},
    {...entry,id:'private',body:song(126),protected:true}];
  const asked=[];
  const site=await buildStatic(posts,{root:'/blog/'},dir,async id=>{asked.push(id);return get(id)});
  assert.deepEqual(asked.sort(),['123','777']);
  assert.deepEqual(site.get('art/albums/123.jpg'),jpg);
  const html=site.get('posts/sample/index.html');
  assert.equal(html.split('src="/blog/art/albums/123.jpg"').length,3);
  assert.doesNotMatch(html,/art\/albums\/(777|124|125|126)\.jpg/);
  assert.equal(log.length,6);
  console.log('Album cache, concurrency, expiry, shared timeout, cooldown across restarts and static fallback passed');
}
check().catch(err=>{console.error(err);process.exitCode=1});
