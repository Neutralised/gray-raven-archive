const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {once}=require('node:events');
const {randomUUID}=require('node:crypto');
const {request}=require('playwright');
const {createSite,deployment}=require('../server/community-site.cjs');
const {github}=require('../server/auth.cjs');
const {siteId}=require('../server/community.cjs');
const {backup}=require('../tools/backup-community.cjs');
const {run}=require('../tools/deploy-community.cjs');
const {accountsReview}=require('../tools/preview-migration.cjs');
const {hash}=require('../theme/content.cjs');
const root=path.resolve(__dirname,'../.gray'),port=18814,origin='http://127.0.0.1:'+port;
const start=async server=>{server.listen(port,'127.0.0.1');await once(server,'listening')};
const stop=async server=>{if(server?.listening){server.close();await once(server,'close')}};
function clean(dir,prefix){
  if(!dir)return;
  const target=fs.realpathSync(dir);
  assert.equal(path.dirname(target),fs.realpathSync(root));
  assert(path.basename(target).startsWith(prefix));
  fs.rmSync(target,{recursive:true,maxRetries:3});
}
async function main(){
  const hexo=require.resolve('hexo/package.json',{paths:[process.env.GRAY_HEXO||path.resolve(__dirname,'../../blog'),__dirname]});
  process.env.NODE_PATH=[path.dirname(path.dirname(hexo)),process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
  require('node:module').Module._initPaths();
  fs.mkdirSync(root,{recursive:true});
  const dir=fs.mkdtempSync(path.join(root,'site-test-')),source=path.join(dir,'hexo');
  const env={GRAY_ORIGIN:origin,PORT:String(port),GRAY_OWNER:'834119',GRAY_NAME:'旧站作者',GRAY_TITLE:'旧站',
    GITHUB_CLIENT_ID:randomUUID(),GITHUB_CLIENT_SECRET:randomUUID(),GRAY_DATA:path.join(dir,'stage')};
  const output=[],command=(args,settings=env)=>run(args,settings,line=>output.push(line));
  const options=deployment(env),file=options.filename;
  const put=(name,text)=>{const dest=path.join(source,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,text)};
  const legacy='/2024/06/01/notes/';
  const owner=await request.newContext(),reader=await request.newContext();
  async function api(context,route,data,status=200){
    const res=await context.fetch(origin+route,{method:data?'POST':'GET',maxRedirects:0,data,
      headers:{Origin:origin,'X-Gray-Studio':'1'}});
    assert.equal(res.status(),status,route+' returned '+res.status());
    return res.headers()['content-type']?.startsWith('application/json')?res.json():res;
  }
  let server,reviewDir;
  try{
    put('_config.yml','title: 旧站\nauthor: 旧站作者\n');
    put('source/_posts/notes.md','---\ntitle: 迁移测试\ndate: 2024-06-01\nid: notes\n---\n## 历史章节\n\n测试正文');
    put('source/_posts/hidden.md','---\ntitle: hidden\npassword: fixture-only\ndate: 2024-06-01\n---\nSKIP_ME');
    put('public/unused.html','');
    for(const patch of [{PORT:'0'},{GRAY_OWNER:'name'},{GITHUB_CLIENT_SECRET:' '},{GRAY_ORIGIN:origin+'/'},
      {GRAY_ORIGIN:'http://example.org'},{GRAY_MAIL_FROM:'test@example.test'},{GRAY_TRUST_PROXY:'yes'},{GRAY_IMAGE_QUOTA_MIB:'0'}]){
      assert.throws(()=>command(['check'],{...env,...patch}),e=>e.status===400);
    }
    const mail={GRAY_MAIL_FROM:'test@example.test',GRAY_MAIL_URL:'https://mail.example.test/send',GRAY_MAIL_TOKEN:randomUUID()};
    assert.throws(()=>command(['import',source]),/唯一的旧址/);
    put('public'+legacy+'index.html','<title>迁移测试 · 旧站</title><h2 id="历史章节">章节</h2>');
    command(['check',source],{...env,...mail,GRAY_ORIGIN:'https://blog.example.test',GRAY_TRUST_PROXY:'1'});
    assert(output.some(m=>m.includes('https://blog.example.test/auth/callback')));
    assert(!fs.existsSync(env.GRAY_DATA));
    command(['import',source]);command(['check']);
    assert(!fs.existsSync(path.join(env.GRAY_DATA,'archive.sqlite')));
    assert.throws(()=>command(['import',source]),/已存在/);
    assert.throws(()=>command(['check'],{...env,GRAY_OWNER:'42'}),/站长/);
    // Exercise the regular provider with local responses. No provider network traffic.
    const calls=[];
    const provider=github(options,async(url,init)=>{
      calls.push(url);
      if(calls.length===1){
        assert.equal(init.body.get('redirect_uri'),origin+'/auth/callback');
        return Response.json({access_token:'test-only'});
      }
      return Response.json({id:Number(env.GRAY_OWNER)});
    });
    server=createSite(options,provider);await start(server);
    const html=await (await api(reader,'/')).text();
    assert.match(html,/data-accounts/);assert.doesNotMatch(html,/data-simulated|data-mail-preview|\/review\/|sample-wave/);
    await api(reader,'/migration/',null,404);await api(reader,'/account/sample',{},404);
    const login=new URL((await api(owner,'/auth/login',null,303)).headers().location);
    assert.equal(login.searchParams.get('redirect_uri'),origin+'/auth/callback');
    const callback=await api(owner,'/auth/callback?code=fixture&state='+login.searchParams.get('state'),null,303);
    assert.equal(callback.headers().location,'/#me');assert.equal(calls.length,2);
    const library=await api(owner,'/api/library');
    assert.equal(library.user.id,'1');assert.equal(library.user.role,'owner');assert.equal(library.items.length,1);
    assert.equal(library.items[0].mine,true);assert.equal(library.items[0].byline,env.GRAY_NAME);
    assert.equal((await api(reader,legacy,null,302)).headers().location,'/posts/notes/');
    assert.match(await (await api(reader,'/posts/notes/')).text(),/data-legacy-anchor="历史章节"/);
    const account={handle:'orion',name:'远岫',password:randomUUID()};
    assert.equal((await api(reader,'/account/join',account)).role,'reader');
    await api(reader,'/account/comment',{post:'notes',text:'感谢分享这篇笔记。'});
    const snapshot=backup(file,path.join(dir,'snapshots'),siteId),sum=hash(fs.readFileSync(snapshot));
    await stop(server);
    const restored={...env,GRAY_DATA:path.join(dir,'restored')};
    assert.throws(()=>command(['restore',snapshot]),/已存在/);
    assert.throws(()=>command(['restore',snapshot],{...restored,GRAY_OWNER:'42'}),/站长/);
    assert(!fs.existsSync(restored.GRAY_DATA));
    command(['restore',snapshot],restored);command(['check'],restored);
    assert.equal(hash(fs.readFileSync(snapshot)),sum);
    server=createSite(deployment(restored));await start(server);
    assert.equal((await api(reader,'/account/login',account)).role,'reader');
    assert.equal((await api(reader,'/account/comments?post=notes'))[0].text,'感谢分享这篇笔记。');
    await api(reader,legacy,null,302);await stop(server);
    const verified={...env,...mail,GRAY_DATA:path.join(dir,'verified')};
    command(['import',source],verified);
    assert.throws(()=>command(['check'],{...env,GRAY_DATA:verified.GRAY_DATA}),/邮箱验证/);
    ({server,dir:reviewDir}=accountsReview(source,port));await start(server);
    const preview=await (await api(reader,'/')).text();assert.match(preview,/data-simulated/);assert.match(preview,/data-mail-preview/);
    await api(reader,legacy,null,302);await api(reader,'/account/sample',{},404);await stop(server);
    ({server}=accountsReview(path.basename(reviewDir),port));await start(server);await api(reader,legacy,null,302);await stop(server);
    const trial=path.join(reviewDir,'community.sqlite');
    assert.throws(()=>command(['restore',trial],{...env,GRAY_DATA:path.join(dir,'wrong')}),/正式 B\+/);
    for(const value of [env.GRAY_OWNER,env.GITHUB_CLIENT_ID,env.GITHUB_CLIENT_SECRET,mail.GRAY_MAIL_TOKEN,mail.GRAY_MAIL_FROM,'SKIP_ME']){
      assert(!output.join('\n').includes(value));
    }
    console.log('B+ preflight, isolated import, owner callback, reader comment, backup/restore and preview separation passed');
  }finally{
    await stop(server);await Promise.all([reader.dispose(),owner.dispose()]);
    clean(reviewDir,'hexo-accounts-');clean(dir,'site-test-');
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
