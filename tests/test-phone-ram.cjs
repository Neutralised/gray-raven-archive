const assert=require('node:assert/strict');
const {checkRam}=require('../tools/check-phone-ram.cjs');
async function test(){
  const calls=[],output=[];
  async function denied(input){
    calls.push(input.constructor.name);
    assert.equal(input.phoneNumber,undefined);assert.equal(input.verifyCode,undefined);
    throw Object.assign(Error('private details'),{statusCode:403,code:'Forbidden.NoPermission'});
  }
  const log=line=>output.push(line);
  assert.equal(await checkRam({sendSmsVerifyCode:denied,checkSmsVerifyCode:denied},log),false);
  assert.deepEqual(calls,['SendSmsVerifyCodeRequest','CheckSmsVerifyCodeRequest']);
  assert(output.every(line=>line.includes('RAM')&&!line.includes('private')));
  const missing=async()=>({body:{code:'MissingParameter.PhoneNumber'}});
  assert(await checkRam({sendSmsVerifyCode:missing,checkSmsVerifyCode:missing},log));
  assert(!await checkRam({sendSmsVerifyCode:missing,checkSmsVerifyCode:async()=>({body:{code:'OK'}})},log));
  console.log('RAM preflight: no recipient, both actions checked, errors redacted');
}
test().catch(e=>{console.error(e);process.exitCode=1});
