// Isolated design review. No production entry point or persistent store.
const fs=require('node:fs');
const path=require('node:path');
const {createServer}=require('../server/app.cjs');
const {previewId}=require('../server/community.cjs');
const {openPreview,preview}=require('./preview-community.cjs');
const {seed}=require('./preview-team.cjs');
const extra=`

## 从声音里找出节拍

把两把吉他放在一起，分别拨响同一根弦。音高很接近时，耳朵会捕捉到一种缓慢的起伏，像潮水一层层漫过沙滩。

如果一根弦每秒振动 440 次，另一根振动 442 次，每秒就能听见两次强弱交替。调音时，起伏越慢，两根弦的音高越接近。

## 看见声音的轮廓

在同一张图上标出两道波峰。开始时它们重合，几次振动之后就会渐渐错开，直到一条曲线的波峰碰上另一条曲线的波谷。

> 试着只听声音的起伏，暂时忽略音高。数一数十秒之内出现了几个清晰的重音。

## 给频谱留一扇窗

一小段录音里，声音可能刚刚开始，也可能正在消散。截取的时间越长，越容易区分相邻的频率，却也越难说清楚某个音是在哪一刻响起的。

把窗口沿时间轴平移，每次都记录一列频谱。依次排开这些细窄的切片，时间与频率就落在了同一幅图上。

## 余音消失之前

钢琴的最后一个音落下以后，先别关掉录音。房间里的反射声还在继续，短促的高音先退去，最后留下低沉而柔软的尾音。

回到第一幅波形图，再听一遍这段录音。此时那些细密的线条，也有了可以辨认的形状。`;
function demo(port=18915){
  const files=new Map(['review.js','review.css'].map(file=>['/continuity/'+file,fs.readFileSync(path.resolve(__dirname,'../design/continuity',file))]));
  const inject=html=>html.replace('</head>','<link rel="stylesheet" href="/continuity/review.css"><script src="/continuity/review.js"></script></head>');
  return createServer({origin:`http://127.0.0.1:${port}`,owner:'1',ownerName:'北辰',team:true,filename:':memory:',
    seed:seed.map((post,i)=>i?post:{...post,body:post.body+extra}),addon:{id:previewId,open:openPreview}}, {},(store,login)=>{
    const base=preview(store,login,false);
    return {...base,page:(...args)=>inject(base.page(...args)),studio:html=>inject(base.studio(html)),
      handles:route=>files.has(route)||base.handles(route),
      handle:ctx=>files.has(ctx.route)?ctx.send(ctx.route,files.get(ctx.route)):base.handle(ctx)};
  });
}
if(require.main===module)demo().listen(18915,'127.0.0.1',()=>console.log('http://127.0.0.1:18915/posts/sample-wave/'));
module.exports={demo};
