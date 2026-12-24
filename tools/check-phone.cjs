// No network by default. A single paid send requires a terminal and explicit confirmation.
const {randomUUID}=require('node:crypto');
const {createInterface}=require('node:readline/promises');
const {Writable}=require('node:stream');
const {pnvs}=require('../server/pnvs.cjs');
async function main(mode){
  if(!['--check','--send-one'].includes(mode)||process.argv.length!==3){
    console.log('使用 --check 离线检查配置，或 --send-one 交互测试一条收费短信。');return;
  }
  let gateway;
  try{gateway=pnvs(process.env)}catch{
    console.error('本地短信配置不完整，请核对签名、模板编号、RAM 配置和服务端依赖。未联网。');process.exitCode=1;return;
  }
  if(mode==='--check'){console.log('本地参数已填写，未联网，未验证余额、权限或模板。');return}
  if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error();
  const rl=createInterface({input:process.stdin,output:new Writable({write(chunk,enc,done){done()}}),terminal:true,historySize:0});
  const ask=async text=>{process.stdout.write(text);const value=await rl.question('');console.log();return value.trim()};
  try{
    const phone=await ask('本人中国内地手机号（输入隐藏） > ');
    if(!/^1[3-9]\d{9}$/.test(phone))return console.log('号码格式无效，未发送。');
    if(await ask('将向尾号 '+phone.slice(-4)+' 发送一条收费短信，独立于站点额度。输入 SEND 确认 > ')!=='SEND')return console.log('已取消。');
    const id=randomUUID();await gateway.send(phone,id);
    const code=await ask('请求已受理。请在 5 分钟内输入短信验证码（输入隐藏） > ');
    if(!/^\d{6}$/.test(code)||!await gateway.verify(phone,id,code))throw Error();
    console.log('核验通过，未创建账号。');
  }finally{rl.close()}
}
main(process.argv[2]).catch(()=>{console.error('未完成。请检查配置、权限、余额与服务记录。若已确认发送，请先核实账单，避免重复计费。');process.exitCode=1});
