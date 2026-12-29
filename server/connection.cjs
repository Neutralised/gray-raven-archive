const {isIP}=require('node:net');
const {check}=require('../theme/check.cjs');
const validSubject=id=>typeof id==='string'&&/^[1-9]\d{0,15}$/.test(id);
function connection(env,defaultPort){
  const origin=env.GRAY_ORIGIN,port=Number(env.PORT||defaultPort);
  check(Number.isInteger(port)&&port>0&&port<=65535,'PORT 需要是 1 至 65535 之间的整数',400);
  check(origin&&URL.canParse(origin)&&new URL(origin).origin===origin&&
    (origin.startsWith('https://')||origin==='http://127.0.0.1:'+port),'GRAY_ORIGIN 需要 HTTPS 根地址或匹配端口的本机地址，末尾不加斜线',400);
  check(validSubject(env.GRAY_OWNER),'GRAY_OWNER 需要站长的 GitHub 数字 ID',400);
  for(const key of ['GITHUB_CLIENT_ID','GITHUB_CLIENT_SECRET']){
    check(env[key]&&!/^YOUR_|\s/.test(env[key]),'请配置 '+key,400);
  }
  check(['0','1',undefined].includes(env.GRAY_TRUST_PROXY),'GRAY_TRUST_PROXY 仅接受 0 或 1',400);
  return {origin,port};
}
function clientAddress(req,trustProxy){
  const peer=req.socket.remoteAddress,real=req.headers['x-real-ip'];
  return trustProxy&&peer==='127.0.0.1'&&typeof real==='string'&&isIP(real)?real:peer;
}
module.exports={connection,clientAddress,validSubject};
