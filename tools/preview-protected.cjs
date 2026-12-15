// Local-only fixtures. Neither these credentials nor sample identities are used by the community site.
const fs=require('node:fs');
const path=require('node:path');
const {imageData,hash}=require('../theme/content.cjs');
const {createServer}=require('../server/app.cjs');
const {credential}=require('../server/reading.cjs');
const {seed}=require('./preview-team.cjs');
const {openPreview,preview}=require('./preview-community.cjs');
const password='valley-0617';
async function demo(port=8799,filename=':memory:',clock=Date.now){
  const picture=name=>imageData(fs.readFileSync(path.join(__dirname,'../design/art',name+'.webp')));
  const image=picture('map'),figure=picture('diagram'),name=hash(figure.src)+'.'+figure.ext;
  const post={id:'valley',title:'山谷里的第二条路径',date:'2026-12-15',priority:30,
    description:'沿溪流向上走三百米，地图上那条很淡的虚线就出现在眼前。',
    category:'路线手记',tags:['坡度测量','野外笔记'],visible:true,style:'custom',image,assets:{[name]:figure},
    readingCredential:await credential(password),body:[
      '## 过水点以北','溪流在一片白桦林旁拐弯。我们沿着河岸多走了一小段，找到了旧桥的石墩。',
      '## 从图上估计坡度','两条等高线之间相差 $20\\,\\mathrm{m}$。山径横穿三段等高距，水平距离约为 $500\\,\\mathrm{m}$。',
      '$$\n\\tan \\theta = \\frac{3\\times20}{500} = 0.12\n$$',
      '![路线记录示意图](/media/'+name+')',
      '## 记录转折点','把每一段的爬升和水平距离分别记下，就可以比较两条路线。',
      '~~~js\nconst slope = (rise, run) => 100 * rise / run;\nslope(60, 500);\n~~~'
    ].join('\n\n')};
  const addon={id:'protected-preview-v1',open(store,fresh){
    const extension=openPreview(store,fresh);
    if(fresh){
      const {no}=extension.comments.seed('4',{post:post.id,text:'过桥以后，还能沿着溪边的小路走吗？'});
      extension.comments.seed('1',{post:post.id,reply:no,text:'可以，沿岸有一排蓝色路标，第三个路标处向左转。'});
    }
    return extension;
  }};
  return createServer({origin:'http://127.0.0.1:'+port,filename,owner:'1',ownerName:'北辰',team:true,
    seed:[post,...seed],addon,clock},{},(store,login)=>preview(store,login,filename!==':memory:'));
}
if(require.main===module){
  const folder=path.resolve(__dirname,'../.gray/protected-preview');
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  demo(8799,path.join(folder,'community.sqlite')).then(server=>{
    server.listen(8799,'127.0.0.1',()=>console.log('密码保护审阅 http://127.0.0.1:8799/'));
    process.once('SIGINT',()=>server.close());process.once('SIGTERM',()=>server.close());
  });
}
module.exports={demo,password};
