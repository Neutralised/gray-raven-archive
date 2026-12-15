const {check}=require('./store.cjs');
const size=20;
// Only identifiers and counts are read outside the requested range. Load the joined text and avatars last.
function windowOf({one,query},{from,params=[],key,desc=true,select,counts,filter=0},input={}){
  const position=['after','before','at','target','tail'].filter(k=>input[k]!=null);
  const mode=position[0],anchor=mode?Number(input[mode]):0;
  check(position.length<=1&&(!mode||(['string','number'].includes(typeof input[mode])&&Number.isSafeInteger(anchor)&&anchor>0)),
    '分页位置无效',400);
  const count=where=>one('SELECT COUNT(*) AS n '+from+where,...params,...(where?[anchor]:[])).n;
  const total=counts?counts[filter]:count('');
  const forward=desc?'<':'>',backward=desc?'>':'<';
  let reverse=mode==='before'||mode==='tail';
  let test=mode==='before'?backward:mode==='after'?forward:mode==='at'?forward+'=':'';
  let offset=0;
  if(mode==='target'){
    // Locate a permanent ID even if other posts, deleted comments or hidden rows leave gaps.
    offset=Math.floor(count(' AND '+key+backward+'?')/size)*size;
    if(offset>=total)offset=0;
  }
  function ids(){
    const where=test?' AND '+key+test+'?':'';
    const order=desc!==reverse?' DESC':' ASC';
    return query('SELECT '+key+' AS k '+from+where+' ORDER BY '+key+order+' LIMIT ? OFFSET ?',
      ...params,...(test?[anchor]:[]),size,offset).map(row=>row.k);
  }
  let keys=ids();
  if(!keys.length&&total){ // The last visible item might have been removed between requests.
    reverse=mode!=='before';test='';keys=ids();
  }
  if(reverse)keys.reverse();
  const first=keys[0],last=keys.at(-1);
  const start=first?one('SELECT COUNT(*)+1 AS n '+from+' AND '+key+backward+'?',...params,first).n:0;
  const end=start?start+keys.length-1:0;
  const items=keys.length?select(keys.map(()=>'?').join(','),keys):[];
  return {items,page:{total,start,end,first,last,counts,filter}};
}
function filterIndex(input){
  const key=input.filter??'0';
  check(['0','1','2'].includes(key),'筛选条件无效',400);
  return Number(key);
}
module.exports={windowOf,filterIndex};
