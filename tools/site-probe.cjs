// Always talk to this machine, including when the public origin is HTTPS.
const http=require('node:http');
const {deployment}=require('../server/community-site.cjs');
const {check}=require('../server/store.cjs');
function local(options,path){
  return new Promise((resolve,reject)=>{
    http.get({host:'127.0.0.1',port:options.port,path,headers:{Host:new URL(options.origin).host},
      signal:AbortSignal.timeout(4000)},res=>{
      let body='';
      res.setEncoding('utf8');
      res.on('data',chunk=>{body+=chunk;if(body.length>1024*1024)res.destroy(Error('响应过长'))});
      res.on('error',reject);
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));
    }).on('error',reject);
  });
}
async function probe(command,options,recipient,log=console.log){
  if(command==='send-test'){
    check(options.mailer&&recipient,'请配置邮件服务和 GRAY_MAIL_TEST_TO。',400);
    await options.mailer.test(recipient);
    return log('网关已接受一封测试邮件，请在收件箱核实。');
  }
  check(['health','login','dev'].includes(command),'请选择 health、login、dev 或 send-test。',400);
  const home=await local(options,'/');
  if(home.status===503&&home.body.includes('data-community-maintenance')&&home.headers['retry-after']){
    check(command==='health','站点正在维护，请关闭维护模式后再联调。');
    return log('社区服务运行中，访客当前看到维护公告。');
  }
  check(home.status===200&&home.body.includes('data-community data-accounts')&&
    !/data-simulated|data-mail-preview/.test(home.body)&&home.body.includes('data-verification')===!!options.mailer,
    '请确认运行的是正式社区入口，且邮箱配置一致。');
  if(command==='health')return log('社区首页可用。');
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
