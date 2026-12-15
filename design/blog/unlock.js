import {sheet} from '../shared/sheet.js';
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const encode=s=>new TextEncoder().encode(s);
async function decrypt({salt,iv,data,version},id,password){
  if(version!==1)throw Error('请更新阅读器后再试');
  const base=await crypto.subtle.importKey('raw',encode(password),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:bytes(salt)},base,
    {name:'AES-GCM',length:256},false,['decrypt']);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:encode('gray-v1/'+id)},key,bytes(data));
  const content=document.createElement('template');
  content.innerHTML=new TextDecoder().decode(plain);
  return content.content;
}
export function unlock(root,article,base){
  let envelope;
  return sheet(root,{title:'请输入文章口令',caption:`《${article.title}》${article.hint?'　·　'+article.hint:''}`,
    content:'<input name="key" type="password" aria-label="文章口令" placeholder="输入口令" autocomplete="off" required autofocus>',
    confirm:'解锁阅读',async submit({key},form){
      if(!crypto.subtle)throw Error('请使用 HTTPS 或本机回环地址访问。');
      if(!envelope){
        try{
          const response=await fetch(base+'sealed/'+article.slug+'.json');
          if(!response.ok)throw Error();
          envelope=await response.json();
        }catch{throw Error('密文载入失败，请检查网络后重试。')}
      }
      try{return await decrypt(envelope,article.slug,key)}
      catch{form.elements.key.select();throw Error('口令不正确或文章已损坏，请重试。')}
    }});
}
