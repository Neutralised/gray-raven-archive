const {isIP}=require('node:net');
const {check}=require('./store.cjs');
const {limiter,passwords}=require('./identity.cjs');
const {hash,raster}=require('../theme/content.cjs');
const {read}=require('../theme/render.cjs');
const {assess}=require('../tools/comment-policy.cjs');
const field=(value,max)=>{
  check(typeof value==='string'&&value.trim()&&value.length<=max,`请填写 1 至 ${max} 个字符`,400);
  return value.trim();
};
// Only the square canvas export crosses the wire. Keep image bytes out of profile and comment JSON.
function croppedAvatar(id,src,prefixPath){
  if(src===null)return null;
  const prefix='data:image/png;base64,';
  check(typeof src==='string'&&src.startsWith(prefix)&&src.length<=400000,'请上传裁剪后的 PNG 头像',400);
  const data=Buffer.from(src.slice(prefix.length),'base64');
  check(data.length>=45&&raster(data)==='png'&&data.readUInt32BE(16)===256&&data.readUInt32BE(20)===256,
    '头像尺寸应为 256 × 256 像素',400);
  return {data,url:prefixPath+'avatars/'+id+'/'+hash(data)+'.png'};
}
function nickname(value){
  const name=field(value,16);check(!assess(name),'请换一个适合公开展示的昵称。',422);return name;
}
function community(store,login,{prefix='/account/',flags='',sample,site,trustProxy=false}={}){
  const {accounts,comments,identity}=store.extension;
  const limit=limiter(),auth=passwords(accounts,identity,limit);
  function address(req){
    const ip=req.socket.remoteAddress;
    if(!trustProxy||ip!=='127.0.0.1')return ip;
    const real=req.headers['x-real-ip'];
    return typeof real==='string'&&isIP(real)?real:ip;
  }
  const role=a=>store.member(a.id)?.role||'reader';
  function session(a){
    if(!a)return null;
    const reviewCount=a.id==='1'?comments.reported():0;
    const unread=accounts.unread(a.id)+reviewCount+(a.id==='1'?accounts.pendingCount():0);
    return {...a,role:role(a),unread,reviewCount};
  }
  function details(a){
    return {user:session(a),request:accounts.request(a.id),...accounts.stats(a.id),comments:comments.count(a)};
  }
  function inbox(a){
    const notes=comments.readNotes(a.id);
    return {user:session(a),notes,requests:a.id==='1'?accounts.pending():[]};
  }
  const assets=['community/account.js','community/account.css','community/comments.js','community/crop.js','community/activity.js'];
  if(identity)assets.push('community/security.js');
  const menu='<div class="gu-account" data-account></div>';
  const head=`<link rel="stylesheet" href="${prefix}community/account.css"><link rel="stylesheet" href="/shared/sheet.css"><script type="module" src="${prefix}community/account.js"></script></head>`;
  const panels=read('community/panels.html').toString();
  return {
    loginPage:'/#login',site,
    page(html,user,ids){
      return html.replace('</head>',head).replace('<!-- workspace -->',menu)
        .replace('data-public ',`data-public data-community ${flags} data-editable="${ids||''}" `)
        .replace('</main>',panels+'</main>')
        .replace('<footer class="ga-end">','<section class="gu-comments" hidden aria-label="文章评论"></section><footer class="ga-end">');
    },
    studio(html){
      return html.replace('</head>',head).replace('data-author ', 'data-author '+flags+' ').replace('<button id="manage-toggle"',menu+'<button hidden id="manage-toggle"')
        .replaceAll('GitHub 数字 ID','站内编号')
        .replace('按站内编号授权。','按个人主页上的站内编号授权。')
        .replace('<button class="aw-btn" id="logout"','<button hidden class="aw-btn" id="logout"');
    },
    handles(route){return route.startsWith(prefix)||route.startsWith('/auth/')||['/shared/sheet.css','/shared/sheet.js'].includes(route)},
    async handle({req,res,url,route,post,input,json,go,send}){
      if(!post&&route.startsWith('/shared/'))return send(route,read(route.slice(1)));
      if(route.startsWith('/auth/')){
        if(!identity)return go('/#login');
        check(!post&&req.method==='GET','请求方法不正确',405);
        if(route==='/auth/login'){
          limit('github:'+address(req),30);return go(login.start(res,req));
        }
        check(route==='/auth/callback','找不到该页面',404);
        try{await login.finish(req,res,url.searchParams)}catch(error){
          const reason=error.status===403?'unbound':error.status===409?'conflict':'expired';
          return go('/?signin='+reason+(login.accountId(req)?'#me':'#login'));
        }
        return go('/#me');
      }
      const key=route.slice(prefix.length);
      if(!post&&assets.includes(key))return send(key,read(key));
      check(!key.startsWith('community/'),'找不到该页面',404);
      if(!post&&key.startsWith('avatars/')){
        const image=accounts.avatar(route);check(image,'头像已更新',404);
        return send('avatar.png',image);
      }
      const a=accounts.account(login.accountId(req));
      if(!post&&key==='session')return json(session(a));
      if(!post&&key==='comments')return json(comments.thread(url.searchParams.get('post'),a));
      if(post&&key==='sample'&&sample){
        const user=sample(input.id);login.issue(req,res,user.id);return json(session(user));
      }
      if(post&&(key==='join'||key==='login')){
        const join=key==='join';
        const user=await auth.sign(address(req),join,input,join?nickname(input.name):null);
        login.issue(req,res,user.id);return json(session(user));
      }
      if(post&&key==='logout'){login.logout(req,res);return json(null)}
      if((!identity&&key==='security')||(!sample&&key==='sample'))check(false,'没有此操作',404);
      check(a,'请先登录',401);
      if(identity){
        if(!post&&key==='security'){
          const info=identity.info(a.id);
          return json({handle:info.local?info.handle:null,github:info.subject,sessions:login.list(req)});
        }
        if(post&&key==='sessions'){
          login.endOthers(req,input.ref);return json({ok:true});
        }
        if(post&&['password','link','unlink'].includes(key)){
          await auth.confirm(a.id,input,key==='password',()=>login.accountId(req)===a.id);
          if(key==='link'){
            check(!identity.info(a.id).subject,'已经绑定 GitHub',409);
            return json({url:login.start(res,req,true)});
          }
          if(key==='unlink')identity.unlink(a.id);
          login.revoke(a.id);login.issue(req,res,a.id);
          return json({ok:true});
        }
      }
      if(!post&&key==='me')return json(details(a));
      if(!post&&key==='my-comments')return json({user:session(a),items:comments.history(a)});
      if(!post&&key==='moderation')return json({user:session(a),items:comments.review(a)});
      check(post,'没有此操作',404);
      if(key==='comment')return json(comments.add(a.id,input));
      if(key==='remove')return json(comments.remove(a,input));
      if(key==='report')return json(comments.report(a,input));
      if(key==='moderate')return json(comments.decide(a,input));
      if(key==='seen')return json(inbox(a));
      if(key==='avatar'){
        accounts.saveAvatar(a.id,croppedAvatar(a.id,input.image,prefix));
      }else if(key==='profile'){
        accounts.rename(a.id,nickname(input.name));
      }else if(key==='apply'){
        accounts.apply(a.id,input.withdraw?null:field(input.text,240));
      }else if(key==='decide'){
        accounts.decide(a.id,input.id,input.approve);
        return json(inbox(a));
      }else check(false,'没有此操作',404);
      return json(details(accounts.account(a.id)));
    }
  };
}
module.exports={community};
