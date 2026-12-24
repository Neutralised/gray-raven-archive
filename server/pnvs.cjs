// Aliyun PNVS manages the code. Never return or log a vendor response or exception.
const {check}=require('./store.cjs');
function pnvs(env,client){
  const {GRAY_SMS_SIGN:signName,GRAY_SMS_TEMPLATE:templateCode,GRAY_SMS_SCHEME:schemeName}=env;
  check(signName?.trim()&&/^\d+$/.test(templateCode||''),'请配置赠送签名及模板编号。',400);
  const sdk=require('@alicloud/dypnsapi20170525');
  if(!client){
    const {ALIBABA_CLOUD_ACCESS_KEY_ID:accessKeyId,ALIBABA_CLOUD_ACCESS_KEY_SECRET:accessKeySecret,ALIBABA_CLOUD_SECURITY_TOKEN:securityToken}=env;
    check(accessKeyId&&accessKeySecret,'请配置号码认证专用 RAM 凭据。',400);
    client=new sdk.default({accessKeyId,accessKeySecret,securityToken,endpoint:'dypnsapi.aliyuncs.com',protocol:'https',connectTimeout:4000,readTimeout:8000});
  }
  async function call(fn){
    let body;
    try{body=(await fn()).body}catch{check(false,'号码认证暂不可用，请检查服务开通状态、权限及模板。',503)}
    check(body?.code==='OK'&&body.success===true,'号码认证请求未成功，请稍后再试。',503);
    return body.model;
  }
  const params=(phoneNumber,outId)=>({phoneNumber,outId,countryCode:'86',schemeName:schemeName||undefined});
  return {
    async send(phone,id){
      await call(()=>client.sendSmsVerifyCode(new sdk.SendSmsVerifyCodeRequest({...params(phone,id),signName,templateCode,
        templateParam:JSON.stringify({code:'##code##',min:'5'}),codeLength:6,codeType:1,validTime:300,duplicatePolicy:1,
        interval:60,returnVerifyCode:false,autoRetry:0})));
    },
    async verify(phone,id,verifyCode){
      const result=await call(()=>client.checkSmsVerifyCode(new sdk.CheckSmsVerifyCodeRequest({...params(phone,id),verifyCode})));
      return result?.verifyResult==='PASS'&&result.outId===id;
    }
  };
}
module.exports={pnvs};
