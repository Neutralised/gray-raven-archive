// Administrative preflight. No destination, message, code or caller-controlled API actions.
// Missing-parameter errors are not proof of delivery. Never print raw SDK errors.
const sdk=require(require.resolve('@alicloud/dypnsapi20170525',{paths:[require('node:path').resolve(__dirname,'../server')]}));
async function checkRam(client,log=console.log){
  let ready=true;
  for(const [operation,request] of [
    ['sendSmsVerifyCode',new sdk.SendSmsVerifyCodeRequest({countryCode:'86'})],
    ['checkSmsVerifyCode',new sdk.CheckSmsVerifyCodeRequest({countryCode:'86'})]
  ]){
    let code,status;
    try{code=(await client[operation](request)).body?.code}
    catch(error){code=error.code;status=error.statusCode}
    const action='dypns:'+operation[0].toUpperCase()+operation.slice(1);
    if(status===403||code==='Forbidden.NoPermission'){
      log(action+' 请求被拒绝，请核对该 RAM 用户的账号级授权。');ready=false;
    }else if(/^(MissingParameter|InvalidParameter|MissingPhoneNumber|isv\.MOBILE_NUMBER_ILLEGAL)(\.|$)/i.test(code||'')){
      log(action+' 返回参数校验错误，本次未提供手机号。');
    }else{
      log(action+' 未能确认权限，请查看云侧诊断记录。');ready=false;
    }
  }
  return ready;
}
async function main(){
  const {ALIBABA_CLOUD_ACCESS_KEY_ID:accessKeyId,ALIBABA_CLOUD_ACCESS_KEY_SECRET:accessKeySecret,ALIBABA_CLOUD_SECURITY_TOKEN:securityToken}=process.env;
  if(!accessKeyId||!accessKeySecret)throw Error();
  const client=new sdk.default({accessKeyId,accessKeySecret,securityToken,endpoint:'dypnsapi.aliyuncs.com',protocol:'https',connectTimeout:4000,readTimeout:8000});
  if(!await checkRam(client))process.exitCode=1;
}
if(require.main===module)main().catch(()=>{console.error('请核对 RAM 配置与服务端依赖。');process.exitCode=1});
module.exports={checkRam};
