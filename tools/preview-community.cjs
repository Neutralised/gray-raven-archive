// Loopback-only. The persistent review and production archive have separate database identities.
const fs=require('node:fs');
const path=require('node:path');
const {openCommunity,previewId}=require('../server/community.cjs');
const {randomBytes,scrypt,timingSafeEqual}=require('node:crypto');
const derive=require('node:util').promisify(scrypt);
const {createServer}=require('../server/app.cjs');
const {check}=require('../server/store.cjs');
const {hash,raster}=require('../theme/content.cjs');
const {buildPublic,read,catalog}=require('../theme/render.cjs');
const {seed}=require('./preview-team.cjs');
const {discussion}=require('./review-comments.cjs');
const {assess}=require('./comment-policy.cjs');
const locked={...seed[1],id:'ridge',title:'山脊以北的观测记录',date:'2026-12-15',priority:20,
  sealed:{key:'GRAY_POST_RIDGE',hint:'本次阅读有效'},body:'## 雾散以前\n\n五点四十分，云海还在山谷里。第一缕光打在对面的山脊上，照亮了沿途最后一块路标。\n\n## 图上的距离\n\n地图的比例尺是 $1:25000$。用细线沿小径量出 $8\\,\\mathrm{cm}$，换算到实地正好是两公里。'};
const field=(value,max)=>{
  check(typeof value==='string'&&value.trim()&&value.length<=max,`请填写 1 至 ${max} 个字符`,400);
  return value.trim();
};
// Only the square canvas export crosses the wire. Keep image bytes out of profile and comment JSON.
function croppedAvatar(id,src){
  if(src===null)return null;
  const prefix='data:image/png;base64,';
  check(typeof src==='string'&&src.startsWith(prefix)&&src.length<=400000,'请上传裁剪后的 PNG 头像',400);
  const data=Buffer.from(src.slice(prefix.length),'base64');
  check(data.length>=45&&raster(data)==='png'&&data.readUInt32BE(16)===256&&data.readUInt32BE(20)===256,
    '头像尺寸应为 256 × 256 像素',400);
  return {data,url:'/review/avatars/'+id+'/'+hash(data)+'.png'};
}
function nickname(value){
  const name=field(value,16);check(!assess(name),'请换一个适合公开展示的昵称。',422);return name;
}
function openPreview(store,fresh){
  const accounts=openCommunity(store,fresh),owner=store.member('1');
  const comments=discussion(store,accounts,owner.id);
  if(fresh){
    for(const [id,name,handle] of [['1','北辰','owner'],['2','听风','author'],['3','林川','editor'],['4','栖川','reader']]){
      store.run('INSERT INTO accounts(id,name,handle) VALUES(?,?,?)',id,name,handle);
      if(id==='2'||id==='3')store.setMember(owner,{id,role:handle,name});
    }
    accounts.notify('4','欢迎来到灰域档案。你可以参与讨论，也可以在个人主页申请写作权限。');
    comments.seed('4',{post:'sample-wave',text:'如果两个音的频率不是整数倍，图上会出现什么变化？'});
    comments.seed('1',{post:'sample-wave',text:'仍然能看到两条谱线。把两个频率调得很近，还可以听到拍音。',reply:1});
    comments.seed('4',{post:'sample-maps',text:'沿着这条等高线走，就能找到山脊和河谷之间的分界。'});
    comments.seed('2',{post:'sample-maps',text:'用同一张地图对照不同的等高距，会更容易看出坡度变化。'});
    comments.seed('4',{post:'sample-wave',reply:2,text:'原来两条谱线能和拍音同时存在，谢谢解释！'});
  }
  return {accounts,comments,onMemberChange:accounts.onMemberChange,ownerName:()=>accounts.account(owner.id).name};
}
function community(store,login,persistent){
  const {accounts,comments}=store.extension;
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
  const menu='<div class="gu-account" data-account></div>';
  const head=`<link rel="stylesheet" href="/review/community/account.css"><link rel="stylesheet" href="/shared/sheet.css"><script type="module" src="/review/community/account.js"></script></head>`;
  // Precompute the immutable example once, including its random salt and IV.
  const example=buildPublic([locked],{},{GRAY_POST_RIDGE:'ridge-0617'});
  const readCatalog=files=>JSON.parse(files.get('catalog.js').slice('const GrayPublic='.length,-1));
  const panels=read('community/panels.html').toString();
  let previous,site;
  return {
    site(){
      if(previous!==store.site()){
        previous=store.site();
        site=new Map([...example,...previous]);
        const data=readCatalog(previous);
        data.articles={...readCatalog(example).articles,...data.articles};
        site.set('catalog.js',catalog(data));
      }
      return site;
    },
    page(html,user,ids){
      return html.replace('</head>',head).replace('<!-- workspace -->',menu)
        .replace('data-public ',`data-public data-community ${persistent?'data-persistent ':''}data-editable="${ids||''}" `)
        .replace('</main>',panels+'</main>')
        .replace('<footer class="ga-end">','<section class="gu-comments" hidden aria-label="文章评论"></section><footer class="ga-end">');
    },
    studio(html){
      return html.replace('</head>',head).replace('<button id="manage-toggle"',menu+'<button hidden id="manage-toggle"')
        .replaceAll('GitHub 数字 ID','站内编号')
        .replace('按站内编号授权。','按个人主页上的站内编号授权。')
        .replace('<button class="aw-btn" id="logout"','<button hidden class="aw-btn" id="logout"');
    },
    handles(route){return route.startsWith('/review/')||route.startsWith('/auth/')},
    async handle({req,res,url,route,post,input,json,go,send}){
      if(route.startsWith('/auth/'))return go('/#login');
      const key=route.slice(8);
      if(!post&&assets.includes(key))return send(key,read(key));
      if(!post&&key.startsWith('avatars/')){
        const image=accounts.avatar(route);check(image,'头像已更新',404);
        return send('avatar.png',image);
      }
      const a=accounts.account(login.accountId(req));
      if(!post&&key==='session')return json(session(a));
      if(!post&&key==='comments')return json(comments.thread(url.searchParams.get('post'),a));
      if(post&&['join','login','sample'].includes(key)){
        let user;
        if(key==='sample'){
          check(['1','2','3','4'].includes(input.id));user=accounts.account(input.id);
        }else{
          const handle=field(input.handle,32).toLowerCase();
          check(/^[a-z0-9_-]{3,32}$/.test(handle),'账号请用 3 至 32 位字母、数字、下划线或短横线',400);
          check(typeof input.password==='string'&&input.password.length>=8&&input.password.length<=128,'试用密码需要 8 至 128 个字符',400);
          const saved=accounts.credentials(handle);
          const salt=saved?.salt||randomBytes(16),digest=await derive(input.password,salt,32);
          if(key==='join')user=accounts.register(handle,nickname(input.name),salt,digest);
          else{
            check(saved?.digest&&timingSafeEqual(saved.digest,digest),'账号或密码不正确',401);
            user=accounts.account(saved.id);
          }
        }
        login.issue(req,res,user.id);return json(session(user));
      }
      if(post&&key==='logout'){login.logout(req,res);return json(null)}
      check(a,'请先登录',401);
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
        accounts.saveAvatar(a.id,croppedAvatar(a.id,input.image));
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
function demo(port=8792,filename=':memory:'){
  const addon={id:previewId,open:openPreview};
  return createServer({origin:'http://127.0.0.1:'+port,filename,owner:'1',ownerName:'北辰',team:true,seed,addon},{},
    (store,login)=>community(store,login,filename!==':memory:'));
}
if(require.main===module){
  const args=process.argv.slice(2),persist=args.includes('--persist');
  const ports=args.filter(arg=>arg!=='--persist');
  const port=Number(ports[0]??(persist?8795:8792));
  check(ports.length<=1&&Number.isInteger(port)&&port>0&&port<=65535,'用法 node tools/preview-community.cjs [端口] [--persist]',400);
  let filename=':memory:';
  if(persist){
    const folder=path.resolve(__dirname,'../.gray/community-preview');
    fs.mkdirSync(folder,{recursive:true,mode:0o700});
    filename=path.join(folder,'community.sqlite');
  }
  const server=demo(port,filename);
  server.listen(port,'127.0.0.1',()=>console.log((persist?'本机持久化审阅':'本机临时审阅')+' http://127.0.0.1:'+port+'/'));
  process.once('SIGINT',()=>server.close());
  process.once('SIGTERM',()=>server.close());
}
module.exports={demo};
