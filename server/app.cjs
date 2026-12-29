const http=require('node:http');
const path=require('node:path');
const fs=require('node:fs');
const {check,openStore}=require('./store.cjs');
const {uploadImage}=require('./images.cjs');
const {reading,credential}=require('./reading.cjs');
const {auth,github}=require('./auth.cjs');
const {describe}=require('./audit.cjs');
const {personalize,read,isThemeAsset,isReaderBundle}=require('../theme/render.cjs');
const {delivery,mime}=require('../theme/http-assets.cjs');
const privateFiles=['shared/library.js','author/editor.js','author/manager.js','author/metadata.js','author/editor.css','author/manager.css',
  'author/online.js','author/compare.js','author/online.css','shared/vendor/katex.min.js'];
function studio(){
  return require('../theme/author-template.cjs').build({online:true})
    .replace("default-src 'none';", "default-src 'none'; connect-src 'self';")
    .replaceAll('site-preview.html','/')
    .replace('<title>',require('../theme/page-meta.cjs').icons()+'<meta name="robots" content="noindex"><title>')
    .replace('</head>','  <link rel="stylesheet" href="/shared/sheet.css">\n  <script defer src="/shared/dialog.js"></script>\n</head>')
    .replace('<button id="publish"','<button id="schedule" class="aw-btn" aria-haspopup="dialog" hidden>定时发布</button><button id="protection" class="aw-btn" aria-haspopup="dialog">阅读权限 · 公开</button><button id="undo-review" class="aw-btn" hidden>退回</button><button id="publish"')
    .replace('placeholder="搜索标题、分类或标签"','placeholder="搜索标题、分类、标签或作者"')
    .replace('示例草稿 · 仅本地','正在载入文章…').replace('更新博客预览','发布文章').replace('已展示 <b>','已发布 <b>')
    .replace('<button data-filter="trash">','<button data-filter="review" hidden>待审核 <b></b></button><button data-filter="trash">')
    .replace('<small>MARKDOWN</small>','<button id="insert-image">图片</button><input type="file" id="upload" accept="image/jpeg,image/png,image/webp" hidden>')
    .replace(/<footer class="aw-foot">.*?<\/footer>/,'<footer class="aw-foot">工作稿自动保存到服务器。发布或通过审核后，访客才能看到新版本。</footer>');
}
async function body(req,origin){
  check(req.headers.origin===origin&&req.headers['content-type']?.split(';')[0]==='application/json'&&req.headers['x-gray-studio']==='1');
  let size=0;const bytes=[];
  for await(const chunk of req){size+=chunk.length;check(size<=7000000,'请求过大',413);bytes.push(chunk)}
  let input;
  try{input=JSON.parse(Buffer.concat(bytes).toString())}catch{check(false,'无法读取请求',400)}
  check(input&&typeof input==='object'&&!Array.isArray(input),'请求格式无效',400);
  return input;
}
function createServer(options,provider=github(options),setup){
  const {origin}=options;
  const store=openStore(options),login=auth(origin,provider,store,options);
  const access=reading(store,login,options);
  const extension=setup?.(store,login);
  const deliver=delivery();
  const resources=new Map();
  // Callers supply only literal names or entries from the public asset allowlist.
  function publicAsset(req,res,file){
    if(!resources.has(file))resources.set(file,read(file));
    return deliver(req,res,file,resources.get(file),true);
  }
  const scripts=new Map(privateFiles.map(file=>[file,read(file)]));
  const shell=require('../theme/author-template.cjs').bundleStudio(studio(),scripts,file=>isThemeAsset(file)&&store.site().get(file));
  const desk=extension?.studio?extension.studio(shell):shell;
  // One classic script preserves Markdown-it's UMD global and renderer order.
  scripts.set('author/preview.js',Buffer.concat([read('shared/vendor/markdown-it.min.js'),Buffer.from('\n;\n'),read('shared/markdown.js')]));
  const album=options.album||require('../theme/album-art.cjs').albumCache(path.join(path.dirname(options.filename),'albums'));
  let snapshot;
  const previews=new Map();
  async function previewCover(id){
    const current=store.site();
    if(snapshot!==current){previews.clear();snapshot=current}
    if(!previews.has(id)){
      if(previews.size>=64)previews.delete(previews.keys().next().value);
      const pending=store.blurredCover(id);
      previews.set(id,pending);
      pending.catch(()=>{if(previews.get(id)===pending)previews.delete(id)});
    }
    const svg=await previews.get(id);
    check(current===store.site(),'封面已更新，请刷新页面。',409);
    return svg;
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    function send(file,data,status=200){
      res.writeHead(status,{'Content-Type':mime(file)});res.end(data);
    }
    const json=(obj,status)=>send('data.json',JSON.stringify(obj),status);
    // No shared digest or compressed variant for any user-specific response.
    const privateJson=data=>deliver(req,res,'data.json',JSON.stringify(data),false);
    const go=location=>{res.writeHead(303,{Location:location});res.end()};
    try {
      check(req.headers.host===new URL(origin).host,'不支持的站点地址',400);
      const url=new URL(req.url,origin),route=url.pathname;
      check(url.origin===origin);
      const post=req.method==='POST';
      store.extension?.audit?.begin(req,res,route,login.accountId(req));
      check(post||req.method==='GET'||req.method==='HEAD','不支持的请求方法',405);
      const handled=extension?.before?.(req,res,route,send,publicAsset);
      if(handled)return await handled;
      if(extension?.handles(route)){
        const input=post?await body(req,origin):null;
        describe(req.audit,route,input);
        return await extension.handle({req,res,url,route,post,input,json,go,send,publicAsset,canRead:info=>access.allowed(req,info)});
      }
      if(route==='/auth/login'||route==='/auth/callback'){
        check(req.method==='GET','请求方法不正确',405);
        if(route==='/auth/login')return go(login.start(res,req));
        await login.finish(req,res,url.searchParams);return go('/studio/');
      }
      if(route.startsWith('/api/')){
        const input=post?await body(req,origin):null;
        describe(req.audit,route,input);
        if(route.startsWith('/api/read/'))return await access.handle({req,res,route,post,input,json,send});
        const user=login.current(req);check(user,'请重新登录后再试',401);
        if(post&&input?.studioUser!==undefined)check(input.studioUser===user.id,'登录账号已变化，请先导出草稿并刷新。',409);
        if(route==='/api/media')return json(post?store.removeMedia(user,input.name):store.mediaList(user,url.searchParams.get('before')));
        if(!post&&route==='/api/library')return await privateJson(store.list(user));
        if(!post&&route==='/api/article')return await privateJson(store.detail(user,url.searchParams.get('id')));
        if(!post&&route==='/api/article-cover'){
          const {file,bytes}=store.draftCover(user,url.searchParams.get('id'),url.searchParams.get('v'));
          return send(file,bytes);
        }
        if(!post&&route==='/api/history')return json(store.history(user,url.searchParams.get('id'),url.searchParams.get('version')));
        if(post&&route==='/api/logout'){login.logout(req,res);return json({ok:true})}
        if(post&&(route==='/api/change'||route==='/api/upload')){
          const upload=route==='/api/upload';
          if(!upload&&input.action==='protection'){
            const key=input.value==='password'?await credential(input.password):null;
            const current=login.current(req);check(current?.id===user.id,'请重新登录后再试',401);
            return json(store.change(current,input,key));
          }
          const cover=input.data?.style==='custom'&&input.data.image&&!store.sameCover(user,input.data);
          if(upload||cover){
            const image=await uploadImage(upload?input.image:input.data.image);
            // Recheck the same session after asynchronous decoding, before entering a synchronous transaction.
            const current=login.current(req);check(current?.id===user.id,'请重新登录后再试',401);
            if(upload)return json({name:store.upload(current,image),storage:store.storage(current.id)});
            input.data.image=image;
            return json(store.change(current,input));
          }
          return json(store.change(user,input));
        }
        if(post&&route==='/api/members'){
          store.changeMember(user,input);login.revoke(input.id);return await privateJson(store.list(user));
        }
        return json({error:'没有此操作'},404);
      }
      check(!post,'不支持的请求方法',405);
      const user=login.current(req);
      const cover=/^\/(studio\/)?art\/albums\/(\d{1,18})\.jpg$/.exec(route);
      if(cover){
        const [,studio,id]=cover;
        const allowed=()=>studio?!!login.current(req):store.hasAlbum(id);
        check(allowed(),'未找到这张专辑封面',404);
        const bytes=await album(id);
        check(allowed(),'未找到这张专辑封面',404);
        if(!bytes){res.writeHead(204);return res.end()}
        return send('album.jpg',bytes);
      }
      if(route==='/studio')return go('/studio/');
      if(route.startsWith('/studio/')){
        if(!user&&route==='/studio/')return go(extension?.loginPage||'/auth/login');
        check(user,'请先登录',401);
        const file=route.slice(8);
        if(!file)return await deliver(req,res,'index.html',desk,false);
        if(scripts.has(file))return await deliver(req,res,file,scripts.get(file),'private');
        if(/^media\/[a-f0-9]{64}\.(png|webp|jpg)$/.test(file))return send(file,store.image(user,file.slice(6)));
        if(isThemeAsset(file))return await deliver(req,res,file,store.site().get(file),'private');
      }
      if(route==='/shared/sheet.js')return await publicAsset(req,res,'shared/sheet.js');
      if(/^\/\d{4}\//.test(route)){
        let decoded;
        try{decoded=decodeURIComponent(route)}catch{check(false,'地址格式错误',400)}
        const target=store.redirect(require('../theme/legacy.cjs').legacyPath(decoded));
        if(target){res.writeHead(302,{Location:target+url.search});return res.end()}
      }
      const file=route.slice(1)+(route.endsWith('/')?'index.html':'');
      const content=(extension?.site?.()||store.site()).get(file);
      if(content!=null){
        const page=extension?.page||personalize;
        // The public URL alone is insufficient. Posts can be withdrawn or locked at any time.
        if(isReaderBundle(file))return await deliver(req,res,file,content,'immutable');
        if(isThemeAsset(file))return await deliver(req,res,file,content,true);
        if(file==='404.html')return send(file,content,404);
        if(file.endsWith('.html')){
          if(req.method==='GET'&&store.extension?.operations)res.once('finish',()=>{
            if(res.statusCode===200)store.extension.operations.record();
          });
          return await deliver(req,res,file,page(content,user,user&&store.editable(user)),false);
        }
        if(file==='catalog.js'||file==='search.json')return await deliver(req,res,file,content,false);
        return send(file,content);
      }
      const thumbnail=/^art\/protected\/([a-z0-9-]{1,80})\.svg$/.exec(file);
      if(thumbnail)return send(file,await previewCover(thumbnail[1]));
      if(req.headers.accept?.includes('text/html'))return send('404.html',store.site().get('404.html'),404);
      send('error.txt','找不到该页面',404);
    }catch(error){
      const message=error.status?error.message:'操作未完成，已保留原有版本，请重试';
      if(req.url.startsWith('/api/')||req.url.startsWith('/review/')||req.url.startsWith('/account/'))json({error:message},error.status||500);
      else send('error.txt',message,error.status||500);
    }
  });
  if(store.extension?.audit){
    const timer=setInterval(()=>{
      try{store.extension.audit.prune();store.extension.phones?.prune()}catch{console.error('Audit retention job failed')}
    },86400000);
    timer.unref();server.on('close',()=>clearInterval(timer));
  }
  if(store.extension?.operations){
    const flush=()=>{try{store.extension.operations.flush()}catch{console.error('Page count flush failed')}};
    const timer=setInterval(flush,60000);timer.unref();
    server.on('close',()=>{clearInterval(timer);flush()});
  }
  const publisher=setInterval(()=>{
    try{store.publishDue()}catch{console.error('Scheduled publication unavailable')}
  },15000);
  publisher.unref();server.on('close',()=>clearInterval(publisher));
  server.on('close',store.close);
  return server;
}
if(require.main===module){
  const env=process.env;
  const {origin,port}=require('./connection.cjs').connection(env,8787);
  check([undefined,'0','1'].includes(env.GRAY_TEAM),'GRAY_TEAM 仅接受 0 或 1',400);
  const folder=path.resolve(env.GRAY_DATA||'.gray');fs.mkdirSync(folder,{recursive:true,mode:0o700});
  createServer({origin,owner:env.GRAY_OWNER,ownerName:env.GRAY_NAME,title:env.GRAY_TITLE,userCards:env.GRAY_USER_CARDS==='1',team:env.GRAY_TEAM==='1',trustProxy:env.GRAY_TRUST_PROXY==='1',
    filename:path.join(folder,'archive.sqlite'),clientId:env.GITHUB_CLIENT_ID,secret:env.GITHUB_CLIENT_SECRET})
    .listen(port,'127.0.0.1',()=>console.log('灰域档案 '+origin));
}
module.exports={createServer};
