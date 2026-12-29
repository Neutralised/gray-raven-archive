const assert=require('node:assert/strict');
const {once}=require('node:events');
const {demo}=require('../tools/preview-community.cjs');
const {seed}=require('../tools/preview-team.cjs');
const {hash,imageData}=require('../theme/content.cjs');
const {uploadImage}=require('../server/images.cjs');
const sharp=require('../server/node_modules/sharp');
const port=18809,origin='http://127.0.0.1:'+port;
const make=(width,height=width)=>sharp({create:{width,height,channels:3,background:'#528adb'}});
// Exercise the upgrade path against a disposable in-memory database with legacy article JSON.
function migrate(image,other){
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(':memory:');
  try{
    db.exec('CREATE TABLE articles(id,data);CREATE TABLE history(id,version INTEGER,data);CREATE TABLE media(creator,name,src);CREATE TABLE avatars(account,data)');
    const run=(sql,...args)=>db.prepare(sql).run(...args);
    const one=(sql,...args)=>db.prepare(sql).get(...args);
    const {imageQuota}=require('../server/quota.cjs');
    const ledger=imageQuota({db,one,run,check:require('../server/store.cjs').check},1);
    const working={id:'legacy',image};
    const row={working,preview:working,owner:'2',version:2};
    run('INSERT INTO articles VALUES(?,?)','legacy',JSON.stringify(row));
    run('INSERT INTO history VALUES(?,?,?)','legacy',1,JSON.stringify({image:other}));
    run('INSERT INTO avatars VALUES(?,?)',2,Buffer.alloc(512));
    run('INSERT INTO media VALUES(?,?,?)','2','file',image.src);
    ledger.init();ledger.init();
    const size=img=>Buffer.from(img.src.split(',')[1],'base64').length;
    assert.deepEqual(ledger.usage('2'),{limit:1,used:2*size(image)+size(other)+512,avatar:512,media:size(image),cover:size(image)+size(other)});
    run('DELETE FROM history WHERE id=?','legacy');
    ledger.sync({...row,working:{id:'legacy'}},row,true);
    assert.equal(ledger.usage('2').cover,size(image));
    ledger.avatar('2',null);assert.equal(ledger.usage('2').avatar,0);
  }finally{db.close()}
}
async function run(){
  const png=await make(256).withMetadata().png().toBuffer();
  const avatar=imageData(png),wrong=imageData(await make(255).png().toBuffer());
  const jpeg=imageData(await make(100,80).withMetadata({orientation:6}).jpeg().toBuffer());
  const webp=imageData(await make(130).webp().toBuffer());
  migrate(avatar,jpeg);
  const normalized=await uploadImage(jpeg),bytes=img=>Buffer.from(img.src.split(',')[1],'base64');
  const meta=await sharp(bytes(normalized)).metadata();
  assert.deepEqual([meta.width,meta.height,meta.format,meta.exif,meta.icc],[80,100,'jpeg',undefined,undefined]);
  const expected=bytes(await uploadImage(avatar)),mediaBytes=bytes(await uploadImage(webp)).length;
  const limit=expected.length+mediaBytes+bytes(normalized).length;
  process.env.GRAY_IMAGE_QUOTA_MIB=String(limit/1048576);
  const server=demo(port);server.listen(port,'127.0.0.1');await once(server,'listening');
  let cookie='';
  async function api(key,data,status=200){
    const response=await fetch(origin+'/'+(key.startsWith('api/')?key:'review/'+key),{
      headers:{Origin:origin,'X-Gray-Studio':'1','Content-Type':'application/json',cookie},
      method:data?'POST':'GET',body:data&&JSON.stringify(data)});
    for(const line of response.headers.getSetCookie())if(line.startsWith('gray-local-'))cookie=line.split(';')[0];
    const result=await response.json();assert.equal(response.status,status,key+' '+result?.error);return result;
  }
  try{
    await api('sample',{id:'2'});
    const url=(await api('avatar',{image:avatar.src})).user.avatar;
    const saved=Buffer.from(await (await fetch(origin+url)).arrayBuffer());
    assert.deepEqual(saved,expected);assert.notDeepEqual(saved,png);assert(url.endsWith(hash(saved)+'.png'));
    const broken=imageData(png.subarray(0,png.length-30));
    const damaged=Buffer.from(png);damaged[damaged.indexOf('IDAT')+6]^=127;
    for(const image of [broken,imageData(damaged),wrong,webp,{src:avatar.src+'='}])await api('avatar',{image:image.src},400);
    assert.equal((await api('me')).user.avatar,url);
    const large=imageData(await make(4100).png().toBuffer());
    const animation=imageData(await sharp(Buffer.concat([Buffer.alloc(16*16*3),Buffer.alloc(16*16*3,255)]),
      {raw:{width:16,height:32,channels:3,pageHeight:16}}).webp({delay:[100,100]}).toBuffer());
    for(const image of [broken,large,animation,{src:webp.src.replace('webp','png')}])await api('api/upload',{image},400);
    const {name,storage}=await api('api/upload',{image:webp});assert.equal(storage.media,mediaBytes);
    const repeat=await api('api/upload',{image:webp});assert.equal(repeat.name,name);assert.deepEqual(repeat.storage,storage);
    const id='test-cover';
    const change=(version,image,status=200)=>api('api/change',{action:'save',targets:[{id,version}],
      data:{...seed[1],id,style:'custom',image,title:'版本 '+version}},status);
    await change(0,broken,400);
    const first=await change(0,jpeg);assert.equal(first.storage.used,limit);
    assert.deepEqual(first.items[0].working.image,normalized);
    const second=await change(1,normalized);assert.equal(second.storage.used,limit);
    await change(2,webp,413);await api('api/upload',{image:jpeg},413);
    const list=await api('api/library');assert.equal(list.items[0].version,2);
    assert(!JSON.stringify(list).includes('data:image/'));assert(!('body' in list.items[0].working));
    const cover=origin+'/api/article-cover?id='+id+'&v=';
    assert.equal((await fetch(cover+2)).status,401);
    assert.equal((await fetch(cover+1,{headers:{cookie}})).status,404);
    const response=await fetch(cover+2,{headers:{cookie}});
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes(normalized));
    assert.equal((await api('me')).storage.used,limit);
    const noisy=imageData(await sharp(require('node:crypto').randomBytes(256*256*3),{raw:{width:256,height:256,channels:3}}).png().toBuffer());
    await api('avatar',{image:noisy.src},413);assert.equal((await api('me')).user.avatar,url);
    const reset=await api('avatar',{image:null});assert.equal(reset.storage.avatar,0);
    assert.equal((await fetch(origin+url)).status,404);
    await api('api/change',{action:'trash',targets:[{id,version:2}]});
    await api('api/article?id='+id,null,404);
    assert.equal((await fetch(cover+3,{headers:{cookie}})).status,200);
    await api('api/change',{action:'purge',targets:[{id,version:3}]});
    assert.equal((await fetch(cover+3,{headers:{cookie}})).status,404);
    assert.equal((await api('me')).storage.used,mediaBytes);
    await api('sample',{id:'4'});assert.equal((await api('me')).storage.used,0);
    await api('api/upload',{image:jpeg},401);
    console.log('Server image decoding, corrupt/oversized/animated inputs, metadata, idempotence, quota and rollback passed');
  }finally{server.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
