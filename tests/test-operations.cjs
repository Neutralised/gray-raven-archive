const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {once}=require('node:events');
const {randomUUID}=require('node:crypto');
const {parseEnv}=require('node:util');
const {deployment,createSite}=require('../server/community-site.cjs');
const {mailGateway}=require('../server/recovery.cjs');
const {probe}=require('../tools/site-probe.cjs');
const {rotate,settings,snapshots,summary}=require('../tools/rotate-backups.cjs');
const {run}=require('../tools/deploy-community.cjs');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
function containers(){
  const yaml=require(require.resolve('js-yaml',{paths:[process.env.GRAY_HEXO||path.resolve(root,'../blog'),root]}));
  const {services:{blog,backup},volumes}=yaml.load(read('compose.yaml'));
  assert.equal(blog.image,backup.image);
  assert.deepEqual(blog.ports,['127.0.0.1:8788:8788']);
  assert.deepEqual(blog.volumes,['site:/data']);assert.equal(blog.env_file,'.env.community');
  assert.deepEqual(backup.volumes,['site:/data:ro','snapshots:/backups']);
  assert.equal(backup.network_mode,'none');assert(!backup.env_file);
  assert.deepEqual(Object.keys(volumes),['site','snapshots']);
  assert(blog.read_only&&backup.read_only);assert.match(read('Dockerfile'),/USER node/);
  assert.match(read('.dockerignore'),/^\*\*$/m);
  for(const service of [blog,backup]){
    for(const file of [...service.healthcheck.test,...service.command||[]].filter(v=>v.endsWith('.cjs'))){
      assert(fs.existsSync(path.resolve(root,file)));assert(read('.dockerignore').includes('!'+file));
    }
  }
  return blog.environment;
}
async function main(){
  const docker=containers(),sample=parseEnv(read('deploy/community.env.example'));
  assert.throws(()=>deployment(sample));
  const parent=path.join(root,'.gray');fs.mkdirSync(parent,{recursive:true});
  const folder=fs.mkdtempSync(path.join(parent,'operations-'));
  const env={...sample,GRAY_OWNER:'123',PORT:'18815',GRAY_ORIGIN:'http://127.0.0.1:18815',GRAY_DATA:folder,
    GITHUB_CLIENT_ID:randomUUID(),GITHUB_CLIENT_SECRET:randomUUID(),GRAY_MAIL_PROVIDER:'resend',
    GRAY_MAIL_TOKEN:randomUUID(),GRAY_MAIL_FROM:'Gray <mail@example.test>'};
  const options=deployment(env),log=[],record=line=>log.push(line);
  assert.equal(options.host,'127.0.0.1');
  const container=deployment({...env,...docker,GRAY_ORIGIN:'https://example.test'});
  assert.equal(container.host,'0.0.0.0');assert(!container.trustProxy);
  assert.throws(()=>deployment({...env,GRAY_LISTEN:'0.0.0.0',GRAY_TRUST_PROXY:'1'}));
  for(const patch of [{GRAY_MAIL_PROVIDER:'other'},{GRAY_MAIL_FROM:'invalid'},
    {GRAY_MAIL_TOKEN:'YOUR_KEY'},{GRAY_MAIL_URL:'https://example.test/'}])assert.throws(()=>deployment({...env,...patch}));
  const messages=[];
  options.mailer=mailGateway(env,async (url,init)=>{
    assert.equal(url,'https://api.resend.com/emails');assert.equal(init.redirect,'error');
    assert.equal(init.headers.Authorization,'Bearer '+env.GRAY_MAIL_TOKEN);
    messages.push(JSON.parse(init.body));return Response.json({id:randomUUID()});
  });
  fs.mkdirSync(path.dirname(options.filename));
  const server=createSite(options);
  try{
    server.listen(options.port,options.host);await once(server,'listening');
    await probe('health',options,null,record);await probe('release',options,null,record);await probe('login',options,null,record);
    await assert.rejects(probe('login',{...options,clientId:'different'},null,record));
    await assert.rejects(probe('send-test',options,'wrong',record));assert.equal(messages.length,0);
    await probe('send-test',options,'test@example.test',record);
    assert.deepEqual(messages[0].to,['test@example.test']);assert(!messages[0].text.includes('验证码'));
    await options.mailer.send({email:'test@example.test',code:'365012',purpose:'join'});
    assert.match(messages[1].text,/365012/);
    await assert.rejects(mailGateway(env,async()=>Response.json({})).test('test@example.test'));
    await assert.rejects(mailGateway(env,async()=>Response.json({},{status:429})).test('test@example.test'));
    const rotation=settings({...env,GRAY_BACKUP_KEEP:'2'}),now=Date.now(),day=86400000;
    assert.throws(()=>settings({GRAY_BACKUP_KEEP:'0'}));assert.throws(()=>rotate(rotation,'status',now));
    assert.equal(summary(rotation,now).state,'missing');
    const first=rotate(rotation,'due',now);
    assert.deepEqual(summary(rotation,now),{state:'ok',last:now,count:1});
    assert.equal(summary(rotation,now+day+16*60000).state,'stale');
    assert.equal(rotate(rotation,'due',now+1000),undefined);rotate(rotation,'status',now+1000);
    const manual=path.join(rotation.folder,'manual.sqlite');fs.writeFileSync(manual,'untouched');
    const second=rotate(rotation,'due',now+day);
    assert.throws(()=>rotate({...rotation,source:path.join(folder,'missing.sqlite')},'due',now+day*2));
    assert(fs.existsSync(first));assert.throws(()=>rotate(rotation,'status',now+day*3));
    const latest=rotate(rotation,'due',now+day*2);
    assert(!fs.existsSync(first));assert(fs.existsSync(second));assert.equal(snapshots(rotation.folder).length,2);
    assert.equal(fs.readFileSync(manual,'utf8'),'untouched');
    const dest={...env,GRAY_DATA:path.join(folder,'restored')};
    run(['restore',latest],dest,record);run(['check'],dest,record);
    for(const secret of [env.GITHUB_CLIENT_ID,env.GITHUB_CLIENT_SECRET,env.GRAY_MAIL_TOKEN,'test@example.test','365012'])
      assert(!log.join('\n').includes(secret));
    console.log('Compose structure, local OAuth probe, Resend adapter, backup retention, failed run and restore passed');
  }finally{
    if(server.listening){server.close();await once(server,'close')}
    const target=fs.realpathSync(folder);assert.equal(path.dirname(target),fs.realpathSync(parent));
    assert(path.basename(target).startsWith('operations-'));fs.rmSync(target,{recursive:true,maxRetries:3});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
