// Isolated loopback review. The production entry point never loads this module.
const {createServer}=require('../server/app.cjs');
const {randomUUID}=require('node:crypto');

const seed=[
  ['sample-wave','听见一段波形的颜色','信号处理','一段纯音、一段和弦，频谱上的线条会有什么不同？','signal'],
  ['sample-maps','在等高线之间找到方向','视觉设计','山脊、河谷与留白。','terrain'],
  ['sample-structure','从纸面到坐标系','开发笔记','用一张网格理解相对位置。','blueprint'],
  ['sample-path','穿过河谷的路','旅行记录','把转弯的地方记下来。','terrain'],
  ['sample-chord','频率之间的距离','信号处理','比较两段波形。','signal'],
  ['sample-draw','给网格标上刻度','开发笔记','一份简单的排版记录。','blueprint']
].map(([id,title,category,description,style],i)=>({id,title,category,description,style,visible:true,priority:i?0:10,
  tags:[category,'随笔'],date:`2026-12-${String(14-i).padStart(2,'0')}`,image:null,body:i?`## ${category}\n\n${description}`:
  '## 先听一段纯音\n\n当琴弦每秒振动 $440$ 次，听到的就是标准音 A。把振幅记为 $A$，时间记为 $t$，就得到这段声音的波形。\n\n$$\nx(t)=A\\sin(2\\pi f t)\n$$\n\n## 叠加两段声音\n\n如果再加入一个高八度的音，频谱中就会出现另一条线。\n\n| 分量 | 频率 |\n| --- | ---: |\n| 基音 | 440 Hz |\n| 泛音 | 880 Hz |'}));
function demo(port=8791,team=true){
  const origin=`http://127.0.0.1:${port}`;
  const choices=team?{'1':'站长','2':'作者','3':'编辑'}:{'1':'站长'};
  const codes=new Map();
  const server=createServer({origin,owner:'1',ownerName:'站长',team,filename:':memory:',seed}, {
    authorize(state){return origin+'/demo?state='+state},
    identify(code){const id=codes.get(code);codes.delete(code);return id}
  },store=>{
    if(!team)return;
    const owner=store.member('1');
    store.changeMember(owner,{id:'2',name:'听风',role:'author'});
    store.changeMember(owner,{id:'3',name:'林川',role:'editor'});
    const data={...seed[1],id:'submission',title:'山脊上的观察笔记',date:'2026-12-15'};
    store.change(store.member('2'),{action:'save',targets:[{id:data.id,version:0}],data});
    store.change(store.member('2'),{action:'submit',targets:[{id:data.id,version:1}]});
  });
  const handle=server.listeners('request')[0];
  server.removeListener('request',handle);
  server.on('request',(req,res)=>{
    const url=new URL(req.url,origin);
    if(url.pathname!=='/demo'||req.headers.host!==new URL(origin).host)return handle(req,res);
    const state=encodeURIComponent(url.searchParams.get('state'));
    codes.clear();
    const items=Object.entries(choices).map(([id,label])=>{
      const code=randomUUID();codes.set(code,id);
      return `<a href="/auth/callback?state=${state}&code=${code}">${label}<span>↗</span></a>`;
    });
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
    res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>选择身份 · 本机审阅</title>
      <style>body{font:16px system-ui;margin:0;display:grid;min-height:100svh;place-items:center;background:linear-gradient(118deg,#bad2eb77 32%,transparent 32%),linear-gradient(60deg,#eaf1f8 70%,#d8e5f1 70%);color:#1a3448}main{width:min(460px,80vw);border-top:4px solid #215a88;padding:28px;background:#f9fcffe8}small{color:#195f99;letter-spacing:.14em}p{line-height:1.9;font-size:14px}a{display:flex;justify-content:space-between;padding:14px 20px;border:1px solid #9ebacf;background:#eef6fd;color:#164f7b;text-decoration:none;margin-top:10px;font-weight:650}a:hover,a:focus{background:#d6ebff;outline:2px solid #247abe}</style>
      <main><small>GRAY ARCHIVE　/　LOCAL</small><h1>选择审阅身份</h1><p>本机演示使用虚构账号。退出后可切换身份，重启服务会清空本次修改。</p>${items.join('')}<a href="/">返回公开博客<span>←</span></a></main></html>`);
  });
  return server;
}
if(require.main===module){
  for(const [port,team] of [[8790,false],[8791,true]]){
    demo(port,team).listen(port,'127.0.0.1',()=>console.log((team?'邀请协作':'私人后台')+' http://127.0.0.1:'+port+'/'));
  }
}
module.exports={demo,seed};
