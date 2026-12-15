const {randomBytes,pbkdf2Sync,createCipheriv}=require('node:crypto');

// Each build gets fresh keys and IVs. The reader authenticates the article ID too.
function seal(id,html,password){
  if(typeof password!=='string'||!password.trim())throw Error(`文章 ${id} 缺少构建口令，已停止生成`);
  const salt=randomBytes(16),iv=randomBytes(12);
  const key=pbkdf2Sync(password,salt,600000,32,'sha256');
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from('gray-v1/'+id));
  const data=Buffer.concat([cipher.update(html,'utf8'),cipher.final(),cipher.getAuthTag()]);
  return JSON.stringify({version:1,salt:salt.toString('base64'),iv:iv.toString('base64'),data:data.toString('base64')});
}
module.exports={seal};
