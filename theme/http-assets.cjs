const path=require('node:path');
const zlib=require('node:zlib');
const {promisify}=require('node:util');
const {createHash}=require('node:crypto');
const types={'.ico':'image/x-icon','.xml':'application/xml; charset=utf-8','.svg':'image/svg+xml','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.html':'text/html; charset=utf-8',
  '.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2'};
const mime=file=>types[path.extname(file)]||'text/plain; charset=utf-8';
const gzip=promisify(zlib.gzip),brotli=promisify(zlib.brotliCompress);
const encode={br:bytes=>brotli(bytes,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:4}}),gzip};
const fontPolicy='public, max-age=604800';
const cachePolicy=file=>file.endsWith('.woff2')?fontPolicy:'public, no-cache';
function encoding(header,canCompress){
  const q=new Map();
  for(const item of (header||'').toLowerCase().split(',')){
    const match=/^\s*(br|gzip|identity|\*)(?:\s*;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/.exec(item);
    if(match)q.set(match[1],Number(match[2]??1));
  }
  const weight=name=>q.get(name)??(name==='identity'?(q.get('*')===0?0:0.001):(q.get('*')??0));
  return (canCompress?['br','gzip','identity']:['identity']).filter(key=>weight(key)>0).sort((a,b)=>weight(b)-weight(a))[0];
}
// Only fixed assets may share compressed variants. Never retain private responses.
function delivery(){
  const cache=new Map(),pending=new Map(),digests=new WeakMap();
  let size=0;
  function variant(key,bytes,method){
    if(!key)return encode[method](bytes);
    if(cache.has(key))return cache.get(key);
    if(pending.has(key))return pending.get(key);
    const task=encode[method](bytes).then(result=>{
      if(result.length<=1024*1024){
        cache.set(key,result);size+=result.length;
        while(size>4*1024*1024||cache.size>128){
          const oldest=cache.keys().next().value;
          size-=cache.get(oldest).length;cache.delete(oldest);
        }
      }
      return result;
    }).finally(()=>pending.delete(key));
    pending.set(key,task);return task;
  }
  return async function deliver(req,res,file,data,cacheable){
    const bytes=Buffer.isBuffer(data)?data:Buffer.from(data);
    const compressible=/\.(?:html|css|js|json|svg)$/.test(file)&&bytes.length>=1024;
    const method=encoding(req.headers['accept-encoding'],compressible);
    const memberOnly=cacheable==='private';
    res.setHeader('Vary',memberOnly?'Accept-Encoding, Cookie':'Accept-Encoding');
    if(!method){res.writeHead(406,{'Cache-Control':'no-store'});return res.end()}
    let digest;
    if(cacheable){
      digest=digests.get(bytes)||createHash('sha256').update(bytes).digest('base64url');
      digests.set(bytes,digest);
      res.setHeader('Cache-Control',memberOnly?'private, no-cache':cacheable==='immutable'?'public, max-age=31536000, immutable':cachePolicy(file));
      res.setHeader('ETag',`W/"${digest}"`);
      if((req.headers['if-none-match']||'').split(',').some(tag=>['*',`"${digest}"`].includes(tag.trim().replace(/^W\//,'')))){
        res.writeHead(304);return res.end();
      }
    }
    let body=bytes;
    if(method!=='identity'){
      body=await variant(digest&&digest+'-'+method,bytes,method);
      res.setHeader('Content-Encoding',method);
    }
    res.writeHead(200,{'Content-Type':mime(file),'Content-Length':body.length});
    res.end(req.method==='HEAD'?undefined:body);
  };
}
module.exports={delivery,mime,fontPolicy};
