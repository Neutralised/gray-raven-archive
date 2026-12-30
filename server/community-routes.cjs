const {clientAddress}=require('./connection.cjs');
const {check}=require('./store.cjs');
const {limiter,passwords}=require('./identity.cjs');
const {croppedAvatar,croppedBackground}=require('./images.cjs');
const {read}=require('../theme/render.cjs');
const {assess}=require('./comment-policy.cjs');
const field=(value,max)=>{
  check(typeof value==='string'&&value.trim()&&value.length<=max,`请填写 1 至 ${max} 个字符`,400);
  return value.trim();
};
function nickname(value){
  const name=field(value,16);check(!assess(name),'请换一个适合公开展示的昵称。',422);return name;
}
function community(store,login,{branding,prefix='/account/',flags='',sample,site,trustProxy=false,previewMail}={}){
  const {accounts,comments,identity,recovery,phones,cards}=store.extension;
  const {policy}=accounts;
  if(cards)flags+=' data-user-cards'+(cards.bio?' data-card-bio':'');
  const restricted=!!branding?.ownerOnly;
  const restriction='本站仅限站长管理，公众注册及互动暂未开放。';
  if(store.extension.operations)flags+=' data-operations';
  if(phones)flags+=' data-phone-enabled';
  if(phones&&!restricted)flags+=' data-phone-signup';
  if(recovery)flags+=' data-verification';
  if(previewMail)flags+=' data-mail-preview';
  const limit=limiter(branding?.clock),auth=passwords(accounts,identity,limit);
  const lifecycle=phones&&!restricted&&require('./phone-actions.cjs').lifecycle(store.extension,login,auth,limit);
  const address=req=>clientAddress(req,trustProxy);
  const role=a=>store.member(a.id)?.role||'reader';
  function session(a){
    if(!a)return null;
    const reviewCount=a.id==='1'?comments.reported()+(cards?.count()||0):0;
    const unread=accounts.unread(a.id)+reviewCount+(a.id==='1'?accounts.pendingCount():0);
    return {...a,...(cards?{publicId:cards.profile(a.id)}:{}),role:role(a),unread,reviewCount};
  }
  function details(a){
    return {...(cards?.bio?{bio:cards.getBio(a.id)}:{}),user:session(a),storage:store.storage(a.id),request:accounts.request(a.id),...accounts.stats(a.id),comments:comments.count(a)};
  }
  function inbox(a,input,canRead){
    const result=comments.readNotes(a.id,input,canRead);
    cards?.project(result.notes,a.id);
    return {...result,user:session(a),requests:a.id==='1'?accounts.pending():[],remaining:accounts.unread(a.id)};
  }
  const assets=['community/settings.js','community/settings.css','community/account.js','community/account.css','community/comments.js','community/crop.js','community/activity.js'];
  if(cards)assets.push('extensions/card.js','extensions/card.css');
  if(phones)assets.push('community/phone.js');
  if(identity)assets.push('community/security.js');
  if(recovery)assets.push('community/verification.js');
  const menu='<div class="gu-account" data-account></div>';
  const head=`<link rel="stylesheet" href="${prefix}community/account.css"><script type="module" src="${prefix}community/account.js"></script></head>`;
  const panels=read('community/panels.html').toString();
  const {brand,footer,links}=require('./public-identity.cjs').publicIdentity(branding);
  const maintenance=read('community/maintenance.html').toString().replace('</main>',()=>`</main>${links?`<footer>${brand}　${links}</footer>`:''}`);
  return {
    loginPage:'/#login',site,
    before(req,res,route,send,publicAsset){
      if(branding?.police&&route==='/account/community/police.png'&&['GET','HEAD'].includes(req.method)){
        return publicAsset(req,res,'community/police.png');
      }
      const p=policy.current();
      if(!p.indexing||p.maintenance){
        res.setHeader('X-Robots-Tag','noindex, nofollow');
        if(route==='/robots.txt'){send('robots.txt','User-agent: *\nDisallow: /\n',200);return true}
        if(route==='/sitemap.xml'){send('error.txt','找不到该页面',404);return true}
      }
      if(!p.maintenance||login.accountId(req)==='1')return false;
      if(identity&&(route==='/auth/login'||route==='/auth/callback'))return false;
      if(route===prefix+'logout'||route==='/api/logout')return false;
      res.setHeader('Retry-After','300');
      if(route.startsWith('/api/')||route.startsWith(prefix))send('error.json',JSON.stringify({error:'站点维护中，请稍后再试。'}),503);
      else send('maintenance.html',maintenance,503);
      return true;
    },
    page(html,user,ids){
      const p=policy.current();
      const access='data-registration="'+p.registration+'" data-discussion="'+p.comments+'" data-applications="'+p.applications+'" data-github="'+p.github+'"';
      return html.replace('</head>',head).replace('<!-- workspace -->',menu)
        .replace(/(<div id="gray-archive-preview"[^>]*?data-site )data-public /,(_,start)=>`${start}${access} data-public data-community data-background="${accounts.backgroundVersion()}" data-background-base="${prefix}backgrounds/" ${restricted?'data-owner-only ':''}${flags} data-editable="${ids||''}" `)
        .replace(/<footer class="ga-wrap ga-footer"><span>[^<]*(?:<!-- account -->)?[^<]*<\/span>/,match=>match+footer)
        .replace('</main>',panels+'</main>')
        .replace('<footer class="ga-end">','<section class="gu-comments" hidden aria-label="文章评论"></section><footer class="ga-end">');
    },
    studio(html){
      return html.replaceAll('灰域档案',()=>brand).replace('</head>',head).replace('data-author ', 'data-author data-community '+flags+' ').replace('<button id="manage-toggle"',menu+'<button hidden id="manage-toggle"')
        .replaceAll('GitHub 数字 ID','站内编号')
        .replace('按站内编号授权。','按个人主页上的站内编号授权。')
        .replace('<button class="aw-btn" id="logout"','<button hidden class="aw-btn" id="logout"');
    },
    handles(route){return route.startsWith(prefix)||route.startsWith('/auth/')},
    async handle({req,res,url,route,post,input,json,go,send,publicAsset,canRead}){
      if(route.startsWith('/auth/')){
        if(!identity)return go('/#login');
        check(!post&&req.method==='GET','请求方法不正确',405);
        if(route==='/auth/login')return go(login.start(res,req));
        check(route==='/auth/callback','找不到该页面',404);
        try{if(await login.finish(req,res,url.searchParams)==='register')return go('/?signin=register#login')}catch(error){
          if(req.audit)req.audit.failure=error.status||500;
          const reason=error.blocked?'blocked':error.status===403?(policy.current().github==='owner'?'restricted':'unbound'):error.status===409?'conflict':'expired';
          return go('/?signin='+reason+(login.accountId(req)?'#me':'#login'));
        }
        return go('/#me');
      }
      const key=route.slice(prefix.length);
      if(!post&&assets.includes(key))return publicAsset(req,res,key);
      check(!key.startsWith('extensions/')&&!key.startsWith('community/'),'找不到该页面',404);
      const crop=/^backgrounds\/([a-f0-9]{64})\/(wide|tall)\.jpg$/.exec(key);
      if(!post&&crop){
        const bytes=accounts.background(crop[1],crop[2]);check(bytes,'背景已更新',404);
        return send('background.jpg',bytes);
      }
      if(!post&&key.startsWith('avatars/')){
        const image=accounts.avatar(route);check(image,'头像已更新',404);
        return send('avatar.png',image);
      }
      const a=accounts.account(login.accountId(req));
      if(cards&&!post&&key==='card')return json(cards.read(url.searchParams.get('id'),a?.id));
      if(cards&&!post&&key.startsWith('portrait/')){
        const ref=/^portrait\/([a-f0-9-]{36})\.png$/.exec(key)?.[1];
        const bytes=cards.image(ref,a?.id,url.searchParams.get('v'));return send('avatar.png',bytes,bytes?200:204);
      }
      if(!post&&phones&&key==='github-registration'){
        const {ref,remote}=login.registration(req);return json({ref,subject:remote});
      }
      if(!post&&key==='session')return json(session(a));
      if(restricted&&post){
        check(!['join','invite','link','login','phone-code','mail-code','reset','like','comment','apply'].includes(key),restriction);
      }
      if(post&&a&&['comment','like','apply','profile','avatar','bind-phone-code','bind-phone','link'].includes(key)){
        check(store.extension.readerState?.(a.id)!=='limited','账号互动已受限，可通过页脚邮箱申诉。',403);
      }
      if(post&&key==='like'&&input.liked===true)check(policy.current().comments==='members','互动已暂停。',403);
      if(lifecycle&&post&&['phone-action-code','phone-action'].includes(key)){
        return json(await lifecycle.handle({req,res,input,a,send:key==='phone-action-code',ip:address(req)}));
      }
      if(phones&&post&&['bind-phone-code','bind-phone'].includes(key)){
        check(a&&(!restricted||a.id==='1'),'请先登录。',401);
        const session=login.list(req).find(s=>s.current);
        check(session&&Date.now()-session.created<15*60000,'为保护账号，请退出并重新登录后再绑定。',403);
        check(!phones.linked(a.id),'此账号已完成绑定。',409);
        if(key==='bind-phone-code'){
          limit('phone:'+address(req),4);
          return json(await phones.issue(input,address(req),a.id));
        }
        const attach=await phones.verify(input,a.id);
        check(login.accountId(req)===a.id,'请重新登录。',401);
        phones.bind(a.id,attach);
        return json({ok:true});
      }
      if(phones&&post){
        if(key==='settings')check(input.registration!=='open','短信试点仅支持邀请制或关闭。',400);
        if(key==='join'||key==='phone-code'){
          check(policy.current().registration==='invite','手机注册试点尚未开放。');
          if(input.githubRef!==undefined)login.registration(req,input.githubRef);
          policy.checkJoin(input.invite);
          if(key==='phone-code'){
            limit('phone:'+address(req),4);
            return json(await phones.issue(input,address(req)));
          }
        }
        if(['comment','like','apply'].includes(key))check(a&&phones.linked(a.id),'此操作需要先完成手机号验证。');
      }
      const params=Object.fromEntries(url.searchParams);
      if(!post&&key==='likes')return json(comments.rating(params.post,a,canRead));
      if(!post&&key==='comments'){
        const result=comments.thread(params.post,a,params,canRead);
        cards?.thread(result.items,a?.id,params.post);
        return json(params.window==='1'?result:result.items);
      }
      if(post&&key==='sample'&&sample){
        const user=sample(input.id);login.issue(req,res,user.id);return json(session(user));
      }
      if(post&&previewMail&&key==='preview-inbox')return json(previewMail(req,res,input.challenge));
      if(post&&recovery&&key==='mail-code'){
        limit('mail:'+address(req),8);
        if(input.purpose==='join')policy.checkJoin(input.invite);
        if(previewMail)check(input.email===previewMail(req,res).email,'请使用当前浏览器的模拟邮箱。',400);
        return json(recovery.issue(input,a?.id));
      }
      if(post&&recovery&&key==='reset'){
        limit('reset:'+address(req),12);
        const id=await auth.reset(recovery.verify('reset',input),input.next);
        if(req.audit)req.audit.actor=id;
        login.revoke(id);return json({ok:true});
      }
      if(post&&(key==='join'||key==='login')){
        const join=key==='join';
        if(join)policy.checkJoin(input.invite);
        const attach=verified=>id=>{
          if(phones)check(policy.current().registration==='invite','注册设置已变化，请重试。');
          policy.checkJoin(input.invite,true);verified?.(id);
          if(phones&&input.githubRef)identity.attach(id,login.registration(req,input.githubRef).remote);
        };
        const user=await auth.sign(address(req),join,input,join?nickname(input.name):null,
          join&&!phones?attach(recovery?.verify('join',input)):undefined,
          join&&phones?async()=>attach(await phones.verify(input)):undefined);
        login.issue(req,res,user.id);return json(session(user));
      }
      if(post&&key==='logout'){login.logout(req,res);return json(null)}
      if((!identity&&key==='security')||(!sample&&key==='sample'))check(false,'没有此操作',404);
      check(a,'请先登录',401);
      if(cards?.bio&&post&&['bio','report-bio','decide-bio'].includes(key)){
        if(key==='decide-bio'){
          check(a.id==='1','仅站长可处理举报。');cards.decide(input);return json({ok:true});
        }
        check(!restricted||a.id==='1',restriction);
        check(store.extension.readerState(a.id)==='normal','账号互动已受限。');
        limit(key+':'+a.id,6);
        if(key==='report-bio'){cards.report(input.publicId,a.id,input.body);return json({ok:true})}
        if(phones&&input.bio)check(phones.linked(a.id),'请先绑定手机。');
        if(input.publicId!==undefined)check(input.publicId===cards.profile(a.id),'登录账号已更改，请刷新页面。',409);
        cards.save(a.id,input.bio);return json(input.publicId?{ok:true}:details(a));
      }
      if(key==='readers' &&store.extension.readers){
        check(a.id==='1','仅站长可管理读者。');
        if(!post)return json(store.extension.readers.list(params.before));
        store.extension.readers.change(input);
        if(input.state!=='limited')login.revoke(input.id);
        return json({ok:true});
      }
      if(key==='operations'&&store.extension.operations){
        check(a.id==='1','仅站长可以查看运营数据。');
        if(post)return json(policy.revoke(input.ref,input.revision));
        return json({...store.extension.operations.overview(),invites:policy.history()});
      }
      if(key==='settings'||key==='invite'||key==='background'){
        check(a.id==='1','仅站长可以管理站点设置。');
        if(key==='background'){
          check(post,'请从站点设置保存背景。',405);
          const image=input.reset===true?null:await croppedBackground(input);
          check(login.accountId(req)===a.id,'请重新登录。',401);
          return json(accounts.saveBackground(input.version,image));
        }
        if(key==='settings'){
          if(post)check(!input.maintenance||(identity&&!flags.includes('data-simulated')),'此体验站没有真实站长登录入口，无法启用维护模式。',400);
          return json(post?policy.save(input):policy.current());
        }
        check(post,'请使用站点设置生成邀请码。',405);
        return json(policy.invite(input.revision));
      }
      if(identity){
        if(!post&&key==='security'){
          const info=identity.info(a.id),phoneActions=!!lifecycle&&lifecycle.allowed(a.id);
          return json({phoneActions,canClose:phoneActions&&store.extension.readers.eligible(a.id),phoneVerified:phones?.linked(a.id),handle:info.local?info.handle:null,github:info.subject,email:info.local?recovery?.masked(a.id):undefined,sessions:login.list(req)});
        }
        if(post&&recovery&&key==='bind-email'){
          const attach=recovery.verify('bind',input,a.id);
          await auth.confirm(a.id,input,false,()=>login.accountId(req)===a.id);
          attach();return json({ok:true});
        }
        if(post&&key==='sessions'){
          login.endOthers(req,input.ref);return json({ok:true});
        }
        if(post&&['password','link','unlink'].includes(key)){
          await auth.confirm(a.id,input,key==='password',()=>login.accountId(req)===a.id);
          if(key==='link'){
            check(policy.current().github==='linked','站长已暂停 GitHub 绑定。');
            check(!identity.info(a.id).subject,'已经绑定 GitHub',409);
            return json({url:login.start(res,req,true)});
          }
          if(key==='unlink')identity.unlink(a.id);
          login.revoke(a.id);login.issue(req,res,a.id);
          return json({ok:true});
        }
      }
      if(!post&&key==='me')return json(details(a));
      if(!post&&key==='my-comments')return json({user:session(a),...comments.history(a,params,canRead)});
      if(!post&&key==='moderation')return json({user:session(a),...comments.review(a,params,canRead),...(cards?.bio&&a.id==='1'?{introductions:cards.reports()}:{})});
      check(post,'没有此操作',404);
      if(key==='like')return json(comments.like(a,input,canRead));
      if(key==='comment'){
        check(policy.current().comments==='members','暂时停止评论和回复。');
        const result=comments.add(a.id,input,canRead);
        if(req.audit)req.audit.target=input.post+'#'+result.no;
        return json(result);
      }
      if(key==='remove')return json(comments.remove(a,input,canRead));
      if(key==='report')return json(comments.report(a,input,canRead));
      if(key==='moderate')return json(comments.decide(a,input,canRead));
      if(key==='seen')return json(inbox(a,input,canRead));
      if(key==='avatar'){
        const image=await croppedAvatar(a.id,input.image,prefix);
        check(login.accountId(req)===a.id,'请重新登录后再试',401);
        accounts.saveAvatar(a.id,image);
      }else if(key==='profile'){
        accounts.rename(a.id,nickname(input.name));
      }else if(key==='apply'){
        check(input.withdraw||policy.current().applications,'暂时停止接收写作申请。');
        accounts.apply(a.id,input.withdraw?null:field(input.text,240));
      }else if(key==='decide'){
        accounts.decide(a.id,input.id,input.approve);
        return json({user:session(a)});
      }else check(false,'没有此操作',404);
      return json(details(accounts.account(a.id)));
    }
  };
}
module.exports={community};
