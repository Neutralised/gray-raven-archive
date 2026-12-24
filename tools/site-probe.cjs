// Always talk to this machine, including when the public origin is HTTPS.
const http=require('node:http');
const {deployment}=require('../server/community-site.cjs');
const {check}=require('../server/store.cjs');
const {hash}=require('../theme/content.cjs');
function local(options,path,binary=false){
  return new Promise((resolve,reject)=>{
    http.get({host:'127.0.0.1',port:options.port,path,headers:{Host:new URL(options.origin).host},
      signal:AbortSignal.timeout(4000)},res=>{
      const chunks=[];let size=0;
      res.on('data',chunk=>{
        size+=chunk.length;
        if(size>1024*1024)return res.destroy(Error('响应过长'));
        chunks.push(chunk);
      });
      res.on('error',reject);
      res.on('end',()=>{
        const bytes=Buffer.concat(chunks);
        resolve({status:res.statusCode,headers:res.headers,body:binary?bytes:bytes.toString()});
      });
    }).on('error',reject);
  });
}
// Read only the fixed template assets on the configured loopback server.
async function verifyReader(options,home){
  check(home.headers['cache-control']?.includes('no-store'),'首页缓存策略不符。');
  const head=home.body.split('</head>')[0];
  async function verify(name,ext,source){
    const match=source.match(new RegExp(name+'\\.([a-f0-9]{24})\\.'+ext));
    check(match,'缺少阅读资源 '+name+'.'+ext);
    const path='/shared/'+match[0];
    const result=await local(options,path,true);
    check(result.status===200&&result.headers['cache-control']?.includes('immutable')&&
      hash(result.body).slice(0,24)===match[1],'资源内容或缓存策略不符 '+path);
    return result.body;
  }
  const css=await verify('reader','css',head);
  await verify('map','webp',css.toString());
  await verify('reader','js',head);
  await verify('navigation','js',head);
}
async function probe(command,options,recipient,log=console.log){
  if(command==='send-test'){
    check(options.mailer&&recipient,'请配置邮件服务和 GRAY_MAIL_TEST_TO。',400);
    await options.mailer.test(recipient);
    return log('网关已接受一封测试邮件，请在收件箱核实。');
  }
  check(['health','login','dev','release'].includes(command),'请选择 health、login、dev、release 或 send-test。',400);
  const home=await local(options,'/');
  if(home.status===503&&home.body.includes('data-community-maintenance')&&home.headers['retry-after']){
    check(command==='health','站点正在维护，请关闭维护模式后再联调。');
    return log('社区服务运行中，访客当前看到维护公告。');
  }
  const root=home.body.match(/<div id="gray-archive-preview"[^>]*>/)?.[0]||'';
  check(home.status===200&&/\sdata-community(?=\s|>)/.test(root)&&/\sdata-accounts(?=\s|>)/.test(root)&&
    /\sdata-owner-only(?=\s|>)/.test(root)===!!options.ownerOnly&&
    root.includes('data-phone-signup')===(!!options.phone&&!options.ownerOnly)&&
    !/data-simulated|data-mail-preview/.test(home.body)&&home.body.includes('data-verification')===!!options.mailer,
    '请确认运行的是正式社区入口，且邮箱配置一致。');
  if(command==='health')return log('社区首页可用。');
  if(command==='release'){
    await verifyReader(options,home);
    return log('首页与四项阅读资源的内容摘要、缓存策略检查通过。');
  }
  if(command==='dev'){
    check(options.host==='127.0.0.1'&&options.origin.startsWith('https://')&&!options.trustProxy,
      '初次隧道联调请使用回环监听、HTTPS 站点地址并关闭反代信任。');
    check(home.body.includes('data-registration="closed"')&&home.body.includes('data-applications="false"')&&
      home.headers['x-robots-tag']==='noindex, nofollow','请先关闭注册、写作申请与收录，再执行初次联调检查。');
    log('本机联调入口已就绪，注册、写作申请与收录已关闭。尚未检查公网路由。');
  }
  const {status,headers}=await local(options,'/auth/login');
  check(status===303&&URL.canParse(headers.location),'未取得登录跳转，请核对运行中的站点。');
  const url=new URL(headers.location),q=url.searchParams;
  check(url.origin==='https://github.com'&&url.pathname==='/login/oauth/authorize'&&
    q.get('client_id')===options.clientId&&q.get('redirect_uri')===options.origin+'/auth/callback'&&
    q.get('state')&&q.get('code_challenge')&&q.get('code_challenge_method')==='S256','GitHub 应用或回调配置不符。');
  log('站点、邮件开关、GitHub 登录跳转和回调地址一致。未访问 GitHub 或发信。');
}
if(require.main===module){
  (async()=>probe(process.argv[2],deployment(process.env),process.env.GRAY_MAIL_TEST_TO))().catch(error=>{
    console.error(error.status===400||error.status===403?error.message:'联调失败，请检查服务进程、端口或邮件网关。');
    process.exitCode=1;
  });
}
module.exports={probe};
