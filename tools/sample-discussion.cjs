// Fictional listening notes for the local long-thread review only.
const messages=[
  '关掉混响后，频谱里两条线分得更清楚了。',
  '我把时间轴拉长，终于看清了慢慢变化的包络。',
  '戴上耳机，拍音的起伏比外放更容易听出来。',
  '同一段录音换成对数坐标后，高次谐波也能看清。',
  '用钢琴和音叉各录一次，对比音色特别直观。',
  '刚试了文中的例子，音量减半后，频率的位置没有变。',
  '把两段录音对齐再叠加，能看出起始相位的影响。',
  '换了一个安静的房间，底噪明显低了很多。',
  '频差只有两赫兹时，每秒正好听到两次起伏。',
  '我给横轴标了单位，才注意到这里比较的是秒和毫秒。',
  '短音的频谱看上去更宽，和观察窗口有关系吗？',
  '试着把观察时长加倍，主峰附近的细节会更明显。',
  '我截取了中间最稳定的两秒，结果和图里很像。'
];
function populate(store,{comments}){
  const at=Date.now();
  for(let i=0;i<72;i++){
    const id=i%3===2?'1':'4',reply=i%3===2?1:i%3===1?2:null;
    const text=i===71?'回到最开始的问题，试试听 440 Hz 和 442 Hz 同时响起时的变化。':messages[i%messages.length];
    comments.seed(id,{post:'sample-wave',text,reply});
  }
  for(let i=0;i<28;i++){
    const {no}=comments.seed('2',{post:'sample-maps',text:'路线记录 '+(i+1)+'　·　沿山脊向北，注意观察相邻两条等高线的间距。'});
    store.run('INSERT INTO reports(no,account,reason,created) VALUES(?,?,?,?)',no,'3','其他',at);
    if(i<4)store.run("UPDATE comments SET state='hidden' WHERE no=?",no);
  }
  store.run('UPDATE comments SET at=?-(106-no)*900000',at);
  store.run('UPDATE notes SET at=COALESCE((SELECT at FROM comments WHERE comments.no=notes.no),?)',at-106*900000);
}
module.exports={populate};
