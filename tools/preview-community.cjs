// Loopback-only. The persistent review and production archive have separate database identities.
const fs=require('node:fs');
const path=require('node:path');
const {openCommunity,previewId}=require('../server/community.cjs');
const {community}=require('../server/community-routes.cjs');
const {createServer}=require('../server/app.cjs');
const {check}=require('../server/store.cjs');
const {buildPublic,catalog}=require('../theme/render.cjs');
const {seed}=require('./preview-team.cjs');
const {discussion}=require('./review-comments.cjs');
const locked={...seed[1],id:'ridge',title:'山脊以北的观测记录',date:'2026-12-15',priority:20,
  sealed:{key:'GRAY_POST_RIDGE',hint:'本次阅读有效'},body:'## 雾散以前\n\n五点四十分，云海还在山谷里。第一缕光打在对面的山脊上，照亮了沿途最后一块路标。\n\n## 图上的距离\n\n地图的比例尺是 $1:25000$。用细线沿小径量出 $8\\,\\mathrm{cm}$，换算到实地正好是两公里。'};
function openPreview(store,fresh,{examples=true,ownerName='北辰'}={}){
  const accounts=openCommunity(store,fresh),owner=store.member('1');
  const comments=discussion(store,accounts,owner.id);
  if(fresh){
    for(const [id,name,handle] of [['1',ownerName,'owner'],['2','听风','author'],['3','林川','editor'],['4','栖川','reader']]){
      store.run('INSERT INTO accounts(id,name,handle) VALUES(?,?,?)',id,name,handle);
      if(id==='2'||id==='3')store.setMember(owner,{id,role:handle,name});
    }
  }
  if(fresh&&examples){
    accounts.notify('4','欢迎来到灰域档案。你可以参与讨论，也可以在个人主页申请写作权限。');
    comments.seed('4',{post:'sample-wave',text:'如果两个音的频率不是整数倍，图上会出现什么变化？'});
    comments.seed('1',{post:'sample-wave',text:'仍然能看到两条谱线。把两个频率调得很近，还可以听到拍音。',reply:1});
    comments.seed('4',{post:'sample-maps',text:'沿着这条等高线走，就能找到山脊和河谷之间的分界。'});
    comments.seed('2',{post:'sample-maps',text:'用同一张地图对照不同的等高距，会更容易看出坡度变化。'});
    comments.seed('4',{post:'sample-wave',reply:2,text:'原来两条谱线能和拍音同时存在，谢谢解释！'});
  }
  return {accounts,comments,onMemberChange:accounts.onMemberChange,ownerName:()=>accounts.account(owner.id).name};
}
function preview(store,login,persistent){
  // Precompute the immutable example once, including its random salt and IV.
  const example=buildPublic([locked],{},{GRAY_POST_RIDGE:'ridge-0617'});
  const readCatalog=files=>JSON.parse(files.get('catalog.js').slice('const GrayPublic='.length,-1));
  let previous,site;
  return community(store,login,{
    prefix:'/review/',flags:persistent?'data-persistent':'',
    sample(id){check(['1','2','3','4'].includes(id));return store.extension.accounts.account(id)},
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
  });
}
function demo(port=8792,filename=':memory:',long=false){
  const addon=long?{id:'discussion-preview-v1',open(store,fresh){
    const extension=openPreview(store,fresh);
    if(fresh)require('./sample-discussion.cjs').populate(store,extension);
    return extension;
  }}:{id:previewId,open:openPreview};
  return createServer({origin:'http://127.0.0.1:'+port,filename,owner:'1',ownerName:'北辰',team:true,seed,addon},{},
    (store,login)=>preview(store,login,filename!==':memory:'));
}
if(require.main===module){
  const args=process.argv.slice(2),long=args.includes('--long'),persist=long||args.includes('--persist');
  const ports=args.filter(arg=>arg!=='--persist'&&arg!=='--long');
  const port=Number(ports[0]??(long?8797:persist?8795:8792));
  check(ports.length<=1&&Number.isInteger(port)&&port>0&&port<=65535,'用法 node tools/preview-community.cjs [端口] [--persist|--long]',400);
  let filename=':memory:';
  if(persist){
    const folder=path.resolve(__dirname,'../.gray',long?'discussion-preview':'community-preview');
    fs.mkdirSync(folder,{recursive:true,mode:0o700});
    filename=path.join(folder,'community.sqlite');
  }
  const server=demo(port,filename,long);
  server.listen(port,'127.0.0.1',()=>console.log((persist?'本机持久化审阅':'本机临时审阅')+' http://127.0.0.1:'+port+'/'));
  process.once('SIGINT',()=>server.close());
  process.once('SIGTERM',()=>server.close());
}
module.exports={demo,openPreview,preview};
