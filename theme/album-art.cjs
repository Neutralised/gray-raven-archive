// Public song metadata and a small JPEG only. The browser never contacts the
// provider to fetch a sleeve. Failed attempts are cached across restarts.
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const success=7*86400000, cooldown=30*60000, maxBytes=384*1024;
const valid=bytes=>bytes?.length>4&&bytes.length<=maxBytes&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217;
async function readLimited(response,limit){
  if(!response.ok||!response.body||Number(response.headers.get('content-length'))>limit){
    await response.body?.cancel();throw Error('Album resource unavailable');
  }
  const chunks=[];let size=0;
  for await(const chunk of response.body){
    size+=chunk.length;
    if(size>limit)throw Error('Album resource too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,size);
}
async function download(id,request,signal){
  const options={signal,redirect:'error',credentials:'omit'};
  const response=await request('https://music.163.com/song?id='+id,options);
  const html=(await readLimited(response,768*1024)).toString();
  const tag=html.match(/<meta\s+[^>]*\bproperty\s*=\s*["']og:image["'][^>]*>/i)?.[0];
  const src=tag?.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1];
  const match=/^(?:https?:)?\/\/(p\d+\.music\.126\.net\/[\w=-]+\/\d+\.jpg)(?:\?[^#]*)?$/i.exec(src);
  if(!match)return null;
  const image=await request('https://'+match[1]+'?param=256y256',{...options,headers:{Accept:'image/jpeg'}});
  const bytes=await readLimited(image,maxBytes);
  return valid(bytes)?bytes:null;
}
function albumCache(folder,{request=fetch,now=Date.now,timeout=3000}={}){
  const pending=new Map(),misses=new Map();
  let active=0;
  async function resolve(id,deadline){
    const file=path.join(folder,id+'.jpg');
    try{
      const {size,mtimeMs}=await fs.stat(file);
      if(!size&&now()-mtimeMs<cooldown)return null;
      if(size&&size<=maxBytes&&now()-mtimeMs<success){
        const bytes=await fs.readFile(file);
        if(valid(bytes))return bytes;
      }
    }catch{ /* Cold cache or read-only build. */ }
    const remaining=Math.min(timeout,deadline-now());
    if(remaining<=0||active>=6)return null;
    // The two requests share one deadline. There is no retry loop.
    const signal=AbortSignal.timeout(remaining);
    active++;
    const bytes=await download(id,request,signal).catch(()=>null).finally(()=>active--);
    if(!bytes){
      if(misses.size>=1024)misses.delete(misses.keys().next().value);
      misses.set(id,now()+cooldown);
    }
    try{
      await fs.mkdir(folder,{recursive:true,mode:0o700});
      const temp=file+'.'+randomUUID();
      await fs.writeFile(temp,bytes||Buffer.alloc(0),{flag:'wx',mode:0o600});
      await fs.rename(temp,file);
    }catch{ /* An unavailable cache must not block publication or reading. */ }
    return bytes;
  }
  return function get(id,deadline=Infinity){
    if(!/^\d{1,18}$/.test(id)||misses.get(id)>now())return Promise.resolve(null);
    if(pending.has(id))return pending.get(id);
    if(pending.size>=128)return Promise.resolve(null);
    const work=resolve(id,deadline).catch(()=>null).finally(()=>pending.delete(id));
    pending.set(id,work);
    return work;
  };
}
module.exports={albumCache};
