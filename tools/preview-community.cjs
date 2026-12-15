// Loopback-only, disposable review. Never loaded by the production entry point.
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
function community(store,login){
  const owner=store.member('1');
  const accounts=new Map();
  function add(id,name,handle,credentials){
    const account={id,name,avatar:null,handle,credentials,notes:[],request:''};
    accounts.set(id,account);return account;
  }
  add('1','北辰','owner');add('2','听风','author');add('3','林川','editor');add('4','栖川','reader');
  for(const id of ['2','3'])store.changeMember(owner,{id,role:id==='2'?'author':'editor',name:accounts.get(id).name});
  const notify=(a,message)=>a.notes.unshift({...(typeof message==='string'?{text:message}:message),at:Date.now(),unread:true});
  notify(accounts.get('4'),'欢迎来到灰域档案。你可以参与讨论，也可以在个人主页申请写作权限。');
  const profile=a=>({id:a.id,name:a.name,avatar:a.avatar?.url||null});
  const comments=discussion({store,accounts,notify,profile,owner:owner.id});
  comments.add('4',{post:'sample-wave',text:'如果两个音的频率不是整数倍，图上会出现什么变化？'},true);
  comments.add('1',{post:'sample-wave',text:'仍然能看到两条谱线。把两个频率调得很近，还可以听到拍音。',reply:1},true);
  comments.add('4',{post:'sample-maps',text:'沿着这条等高线走，就能找到山脊和河谷之间的分界。'},true);
  comments.add('2',{post:'sample-maps',text:'用同一张地图对照不同的等高距，会更容易看出坡度变化。'},true);
  comments.add('4',{post:'sample-wave',reply:2,text:'原来两条谱线能和拍音同时存在，谢谢解释！'},true);
  const role=a=>store.member(a.id)?.role||'reader';
  const pending=()=>[...accounts.values()].filter(a=>a.request&&role(a)==='reader');
  function session(a){
    if(!a)return null;
    const reviewCount=a.id===owner.id?comments.reported():0;
    const unread=a.notes.filter(n=>n.unread).length+reviewCount+(a.id===owner.id?pending().length:0);
    return {...profile(a),role:role(a),unread,reviewCount};
  }
  function details(a){
    const user=store.member(a.id);
    const own=user?store.list(user).items.filter(r=>r.mine&&!r.deleted):[];
    return {user:session(a),request:a.request,published:own.filter(r=>r.preview).length,
      drafts:own.filter(r=>!r.preview).length,comments:comments.count(a)};
  }
  function inbox(a){
    const notes=a.notes.map(comments.note);
    for(const n of a.notes)n.unread=false;
    return {user:session(a),notes,requests:a.id===owner.id?pending().map(b=>({...profile(b),text:b.request})):[]};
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
        .replace('data-public ',`data-public data-community data-editable="${ids||''}" `)
        .replace('</main>',panels+'</main>')
        .replace('<footer class="ga-end">','<section class="gu-comments" hidden aria-label="文章评论"></section><footer class="ga-end">');
    },
    studio(html){
      return html.replace('</head>',head).replace('<button id="manage-toggle"',menu+'<button hidden id="manage-toggle"')
        .replace('<button class="aw-btn" id="logout"','<button hidden class="aw-btn" id="logout"');
    },
    handles(route){return route.startsWith('/review/')||route.startsWith('/auth/')},
    async handle({req,res,url,route,post,input,json,go,send}){
      if(route.startsWith('/auth/'))return go('/#login');
      const key=route.slice(8);
      if(!post&&assets.includes(key))return send(key,read(key));
      if(!post&&key.startsWith('avatars/')){
        const image=accounts.get(key.split('/')[1])?.avatar;
        check(image&&image.url===route,'头像已更新',404);
        return send('avatar.png',image.data);
      }
      const a=accounts.get(login.accountId(req));
      if(!post&&key==='session')return json(session(a));
      if(!post&&key==='comments')return json(comments.thread(url.searchParams.get('post'),a));
      if(post&&['join','login','sample'].includes(key)){
        let user;
        if(key==='sample'){
          check(['1','2','3','4'].includes(input.id));user=accounts.get(input.id);
        }else{
          const handle=field(input.handle,32).toLowerCase();
          check(/^[a-z0-9_-]{3,32}$/.test(handle),'账号请用 3 至 32 位字母、数字、下划线或短横线',400);
          check(typeof input.password==='string'&&input.password.length>=8&&input.password.length<=128,'试用密码需要 8 至 128 个字符',400);
          const find=()=>[...accounts.values()].find(b=>b.handle===handle);
          user=find();
          const salt=user?.credentials?.salt||randomBytes(16),hash=await derive(input.password,salt,32);
          if(key==='join'){
            check(!find(),'该账号已注册',409);
            user=add(String(1000+accounts.size),nickname(input.name),handle,{salt,hash});
            notify(user,'注册成功。你可以发表评论，或在个人主页申请成为作者。');
          }else check(user?.credentials&&timingSafeEqual(user.credentials.hash,hash),'账号或密码不正确',401);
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
        a.avatar=croppedAvatar(a.id,input.image);
      }else if(key==='profile'){
        a.name=nickname(input.name);
        const member=store.member(a.id);
        if(member&&a.id!=='1')store.changeMember(owner,{...member,name:a.name});
      }else if(key==='apply'){
        check(role(a)==='reader');
        if(input.withdraw)a.request='';
        else{check(!a.request,'已经提交申请',409);a.request=field(input.text,240)}
      }else if(key==='decide'){
        check(a.id==='1');const applicant=accounts.get(input.id);
        check(applicant?.request&&role(applicant)==='reader','申请已处理或已撤回',409);
        if(input.approve===true)store.changeMember(owner,{id:applicant.id,name:applicant.name,role:'author'});
        applicant.request='';
        notify(applicant,input.approve===true?'站长已批准写作申请。现在可以从头像菜单进入写作台，投稿后由编辑审核。':'本次写作申请未通过，你可以补充写作方向后重新申请。');
        return json(inbox(a));
      }else check(false,'没有此操作',404);
      return json(details(a));
    }
  };
}
function demo(port=8792){
  return createServer({origin:`http://127.0.0.1:${port}`,filename:':memory:',owner:'1',ownerName:'北辰',team:true,seed},{},community);
}
if(require.main===module){
  const port=Number(process.argv[2]||8792);
  demo(port).listen(port,'127.0.0.1',()=>console.log('本机审阅 http://127.0.0.1:'+port+'/'));
}
module.exports={demo};
