// Display plain Markdown, never render historical HTML. Bound both diff memory and DOM size.
export function compare(previous,current,coverChanged){
  const panel=document.createElement('section');panel.className='gs-diff';
  let added=0,removed=0,shown=0;
  const stats=document.createElement('p');panel.append(stats);
  function line(kind,text){
    if(kind==='+')added++;else if(kind==='−')removed++;
    if(++shown>240)return;
    const item=document.createElement('div');item.dataset.kind=kind;
    item.textContent=kind+'  '+(text.length>800?text.slice(0,800)+'…':text||'（空行）');panel.append(item);
  }
  for(const [key,label] of Object.entries({title:'标题',description:'摘要',category:'分类',tags:'标签',style:'封面',visible:'显示封面'})){
    const value=p=>Array.isArray(p[key])?p[key].join('、'):typeof p[key]==='boolean'?(p[key]?'是':'否'):p[key]||'未设置';
    if(value(previous)!==value(current)){
      line('−',label+' · '+value(previous));line('+',label+' · '+value(current));
    }
  }
  if(coverChanged)line('·','自定义封面图片有变化');
  const a=previous.body.split('\n'),b=current.body.split('\n');
  let i=0,j=0,n=a.length,m=b.length;
  while(i<n&&j<m&&a[i]===b[j]){i++;j++}
  while(n>i&&m>j&&a[n-1]===b[m-1]){n--;m--}
  const cols=m-j+1,base=i,size=(n-i+1)*cols;
  const table=size<=500000?new Uint32Array(size):null;
  if(table)for(let x=n-1;x>=i;x--)for(let y=m-1;y>=j;y--){
    const k=(x-base)*cols+y-base;
    table[k]=a[x]===b[y]?1+table[k+cols+1]:Math.max(table[k+cols],table[k+1]);
  }
  while(i<n||j<m){
    const k=(i-base)*cols+j-base;
    if(table&&i<n&&j<m&&a[i]===b[j]){i++;j++;continue}
    if(i<n&&(j===m||!table||table[k+cols]>=table[k+1]))line('−',`${i+1}  ${a[i++]}`);
    else line('+',`${j+1}  ${b[j++]}`);
  }
  stats.textContent=(shown?`历史版本 → 当前工作稿　−${removed}　+${added}`:'与工作稿内容相同')+
    (!table?' · 长文按变更区间展示':'')+(shown>240?' · 仅展示前 240 项':'');
  return panel;
}
