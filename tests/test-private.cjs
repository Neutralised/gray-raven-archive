const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {openStore}=require('../server/store.cjs');
const {createServer}=require('../server/app.cjs');
const {github}=require('../server/auth.cjs');
const {seed}=require('../tools/preview-team.cjs');
const {imageData,hash}=require('../theme/content.cjs');
const config={owner:'1',filename:':memory:',seed};
const fails=(fn,status=403)=>assert.throws(fn,e=>e.status===status);
const personal=openStore(config);
assert(!personal.member('2'));fails(()=>personal.changeMember(personal.member('1'),{id:'2',name:'Test',role:'author'}));
personal.close();
const dir=path.resolve(__dirname,'../.gray');fs.mkdirSync(dir,{recursive:true});
const filename=path.join(fs.mkdtempSync(path.join(dir,'test-')),'archive.sqlite');
const store=openStore({...config,filename,team:true});
const owner=store.member('1');
for(const [id,role] of [['2','author'],['3','editor'],['4','author']])store.changeMember(owner,{id,role,name:'署名'+id});
const author=store.member('2'),other=store.member('4'),editor=store.member('3');
const change=(user,action,id,version,data,value)=>store.change(user,{action,targets:[{id,version}],data,value});
const data={...seed[1],id:'sample-private',body:'PRIVATE0123'};
const id=data.id;
change(author,'save',id,0,data);
assert(!JSON.stringify(store.list(author)).includes(data.body));
assert.equal(store.detail(author,id).working.body,data.body);
fails(()=>store.detail(other,id));fails(()=>store.detail(editor,id));
fails(()=>store.change(other,{action:'save',targets:[{id,version:1}],data:{...data,style:'custom',image:null},saveMode:'auto',reuseCover:true}));
assert.equal(store.list(editor).items.length,0);assert.equal(store.list(other).items.length,0);
for(const role of [editor,other])fails(()=>change(role,'save',id,1,data));
fails(()=>change(author,'save',id,0,data),409);
fails(()=>change(author,'publish',id,1,data));fails(()=>change(author,'save',id,1,{...data,priority:1}));
fails(()=>store.changeMember(editor,{id:'2',role:'editor',name:'fake'}));
const img=imageData(fs.readFileSync(path.resolve(__dirname,'../design/art/map.webp')));
const file=store.upload(author,img);assert.equal(file,hash(img.src)+'.webp');
fails(()=>store.image(editor,file));assert(!store.site().has('media/'+file));
const submission={...data,body:`## 小节\n\nPUBLIC0123 $x^2$ ![图](/media/${file})\n\n<script>untrusted</script>`};
change(author,'submit',id,1,submission);
assert(store.image(editor,file).length);assert.equal(store.list(editor).items.length,1);
fails(()=>store.history(editor,id));fails(()=>change(editor,'trash',id,2));
assert.equal(store.detail(editor,id).version,2);change(editor,'return',id,2);fails(()=>store.detail(editor,id));assert.equal(store.list(editor).items.length,0);
change(author,'submit',id,3);change(editor,'publish',id,4);
assert(store.site().has('media/'+file));
const page='posts/'+id+'/index.html';assert.match(store.site().get(page),/class="katex"/);
assert(!store.site().get(page).includes('<script>untrusted'));
change(author,'save',id,5,data);
assert(![...store.site().values()].some(x=>x.includes('PRIVATE0123')));
assert(![...store.site().keys()].some(n=>n.includes('author')||n.includes('library')||n.includes('markdown-it')));
assert(!store.site().get('index.html').includes('PUBLIC0123'));
fails(()=>change(author,'trash',id,6));
fails(()=>store.change(owner,{action:'trash',targets:[{id,version:6},{id:seed[0].id,version:22}]}),409);
assert(store.site().has(page));assert.equal(store.list(author).items[0].version,6);
change(owner,'priority',id,6,null,7);assert(!store.site().get('search.json').includes('PRIVATE0123'));
change(author,'rollback',id,7,null,5);assert.equal(store.detail(author,id).working.body,submission.body);
change(owner,'trash',id,8);assert(!store.site().has(page));assert(!store.site().has('media/'+file));
change(owner,'restore',id,9);assert(store.site().has(page));store.close();
const again=openStore({owner:'1',filename});assert(again.site().has(page));assert(!again.member('2'));again.close();
async function httpSession(){
  const origin='http://127.0.0.1:18792';
  const provider=github({clientId:'client',secret:'secret',origin},async(url,options)=>{
    if(url.includes('access_token')){
      assert(options.body.get('code_verifier'));return Response.json({access_token:'test'});
    }
    assert.equal(options.headers.Authorization,'Bearer test');return Response.json({id:1});
  });
  assert.equal(await provider.identify('code','verifier'),'1');
  assert.equal(new URL(provider.authorize('state','test')).searchParams.get('code_challenge_method'),'S256');
  const server=createServer({...config,origin,team:true},{authorize:s=>'/test?state='+s,identify:code=>code});
  await new Promise(r=>server.listen(18792,'127.0.0.1',r));
  const req=(url,cookie='',body)=>fetch(origin+url,{redirect:'manual',headers:{cookie,origin,'Content-Type':'application/json','X-Gray-Studio':'1'},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  async function login(id){
    const start=await req('/auth/login');
    const cookie=start.headers.get('set-cookie').split(';')[0];
    const callback=start.headers.get('location').replace('/test','/auth/callback')+'&code='+id;
    assert.equal((await req(callback)).status,401);
    const end=await req(callback,cookie);
    assert.equal((await req(callback,cookie)).status,401);
    if(id==='777'){assert.equal(end.status,403);return}
    assert.equal(end.status,303);return end.headers.getSetCookie().at(-1).split(';')[0];
  }
  try{
    assert.equal((await req('/api/library')).status,401);assert.equal((await req('/studio/author/editor.js')).status,401);
    assert.equal((await fetch(origin+'/auth/login',{method:'HEAD',redirect:'manual'})).status,405);
    assert.equal((await req('/shared/sheet.js','',{})).status,405);
    await login('777');const session=await login('1');
    assert.equal((await fetch(origin+'/api/logout',{method:'POST',headers:{cookie:session}})).status,403);
    assert.equal((await req('/api/members',session,{id:'2',name:'测试',role:'author'})).status,200);
    const user=await login('2');assert.equal((await req('/api/library',user)).status,200);
    const asset=(etag='')=>fetch(origin+'/studio/author/workspace.js',{headers:{cookie:user,'Accept-Encoding':'gzip','If-None-Match':etag}});
    const script=await asset(),tag=script.headers.get('etag');
    assert.equal(script.status,200);assert(tag);
    assert.equal(script.headers.get('content-encoding'),'gzip');
    assert.equal(script.headers.get('cache-control'),'private, no-cache');
    assert.match(script.headers.get('vary'),/Cookie/);
    assert.match(await script.text(),/GrayStudio/);
    assert.equal((await asset(tag)).status,304);
    for(const url of ['/studio/','/api/library','/api/article?id='+seed[0].id]){
      const response=await req(url,session);
      assert.equal(response.status,200);
      assert.match(response.headers.get('cache-control'),/no-store/);
      assert(!response.headers.has('etag'));
      await response.arrayBuffer();
    }
    const route='/api/article?id='+seed[0].id;
    assert.equal((await req(route,user)).status,403);
    const detail=await req(route,session);assert.match(detail.headers.get('cache-control'),/no-store/);
    assert.equal((await detail.json()).working.body,seed[0].body);
    await req('/api/members',session,{id:'2',role:'revoke'});assert.equal((await req(route,user)).status,401);assert.equal((await req('/api/library',user)).status,401);
    assert.equal((await asset(tag)).status,401);
    await req('/api/logout',session,{});assert.equal((await req('/api/library',session)).status,401);
  }finally{server.close()}
}
httpSession().then(()=>console.log('Personal access, roles, review, media, revisions, persistence, OAuth and session boundaries passed'));
