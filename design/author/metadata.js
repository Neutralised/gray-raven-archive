// The featured study is hand-typeset. Reuse its actual text and formula sources.
function featuredMarkdown(fragment) {
  function convert(node){
    if(node.nodeType===3)return node.textContent.trim()?node.textContent:'';
    if(node.nodeType!==1)return '';
    const content=()=>[...node.childNodes].map(convert).join('');
    switch(node.localName){
      case 'h2': case 'h3': case 'h4': return '#'.repeat(+node.localName[1])+' '+content()+'\n\n';
      case 'pre':return '```'+node.dataset.language.toLowerCase()+'\n'+node.textContent+'\n```\n\n';
      case 'code':return '`'+content()+'`';
      case 'b': case 'strong':return '**'+content()+'**';
      case 'a':return node.hasAttribute('href')?'['+content()+']('+node.getAttribute('href')+')':content();
      case 'p':return content()+'\n\n';
      case 'blockquote':case 'aside':return '> '+content().trim()+'\n\n';
      case 'ol':case 'ul':return [...node.children].map((li,i)=>(node.localName==='ul'?'- ':`${i+1}. `)+li.textContent).join('\n')+'\n\n';
      case 'figure':{
        const image=node.querySelector('img');
        return `![${image.alt}](${image.getAttribute('src')||'art/diagram.webp'})\n\n${node.querySelector('figcaption').textContent}\n\n`;
      }
      case 'table':{
        const rows=[...node.rows].map(row=>'| '+[...row.cells].map(cell=>cell.textContent).join(' | ')+' |');
        rows.splice(1,0,'| --- '.repeat(node.rows[0].cells.length)+'|');
        return node.caption.textContent+'\n\n'+rows.join('\n')+'\n\n';
      }
      case 'div':if(node.matches('.ga-equation'))return node.textContent.match(/\$\$[\s\S]*?\$\$/)?.[0]+'\n\n';
    }
    return content();
  }
  return [...fragment.children].map(convert).join('').trim();
}

function attachSuggestions(input,library,field,accept,excluded=()=>[]){
  const list=document.getElementById(input.id+'-options');
  const normalize=GrayLibrary.keyOf;
  input.setAttribute('role','combobox');
  input.setAttribute('aria-controls',list.id);
  input.setAttribute('aria-autocomplete','list');
  let index=-1,choices=[];
  function close(){
    index=-1;list.hidden=true;
    input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
  }
  function score(value,q){
    const s=normalize(value);
    if(!q || q===s)return 0;
    if(s.startsWith(q))return 1;
    if(s.includes(q))return 2;
    let at=0;
    for(const c of q){at=s.indexOf(c,at);if(at<0)return 99;at++}
    return 3;
  }
  function show(){
    close();
    const name=field();
    if(!name)return;
    const counts=new Map();
    for(const {working,deleted} of library.rows.values()){
      if(deleted)continue;
      for(const value of [].concat(working[name]))if(value)counts.set(value,(counts.get(value)||0)+1);
    }
    const used=excluded().map(normalize);
    const query=normalize(input.value);
    choices=GrayLibrary.tags([...counts.keys(),...library.terms[name]])
      .filter(s=>!used.includes(normalize(s))&&score(s,query)<99)
      .sort((a,b)=>score(a,query)-score(b,query)||(counts.get(b)||0)-(counts.get(a)||0)).slice(0,6);
    list.replaceChildren();
    for(const [i,value] of choices.entries()){
      const option=document.createElement('div');
      option.id=list.id+'-'+i;option.setAttribute('role','option');option.textContent=value;
      const n=document.createElement('small');n.textContent=counts.has(value)?counts.get(value)+' 篇':'曾用';option.append(n);
      option.onpointerdown=e=>e.preventDefault();option.onclick=()=>pick(i);list.append(option);
    }
    list.hidden=!choices.length;input.setAttribute('aria-expanded',String(!list.hidden));
  }
  function pick(i){accept(choices[i]);close()}
  close();input.addEventListener('focus',show);input.addEventListener('blur',close);
  input.addEventListener('input',e=>{if(!e.isComposing)show()});input.addEventListener('compositionend',show);
  input.addEventListener('keydown',e=>{
    if(e.isComposing||e.keyCode===229)return;
    if(e.key==='Escape'&&!list.hidden){e.preventDefault();close();return}
    if(e.key==='Enter'&&!list.hidden&&index>=0){e.preventDefault();pick(index);return}
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    if(list.hidden)show();if(list.hidden)return;
    e.preventDefault();
    index=index<0?(e.key==='ArrowUp'?choices.length-1:0):(index+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length;
    [...list.children].forEach((option,i)=>option.setAttribute('aria-selected',String(i===index)));
    input.setAttribute('aria-activedescendant',list.children[index].id);
    list.children[index].scrollIntoView({block:'nearest'});
  });
  return close;
}

function tagEditor(library,change){
  const input=document.getElementById('tags'),box=document.getElementById('chips');
  let tags=[];
  function set(values){
    input.value='';tags=GrayLibrary.tags(values);box.replaceChildren();
    for(const value of tags){
      const chip=document.createElement('button');chip.textContent=value+'  ×';chip.setAttribute('aria-label','移除标签 '+value);
      chip.onclick=()=>{set(tags.filter(t=>t!==value));change()};box.append(chip);
    }
  }
  function add(value){set([...tags,...GrayLibrary.tags(value)]);close();change()}
  const close=attachSuggestions(input,library,()=>'tags',add,()=>tags);
  input.addEventListener('keydown',e=>{
    if(e.isComposing||e.defaultPrevented)return;
    if(e.key==='Enter'){e.preventDefault();add(input.value)}
    if(e.key==='Backspace'&&!input.value&&tags.length){set(tags.slice(0,-1));change()}
  });
  input.oninput=e=>{if(!e.isComposing&&/[,，、;；]/.test(input.value))add(input.value)};
  input.addEventListener('blur',()=>{if(input.value.trim())add(input.value)});
  return {set,get:()=>GrayLibrary.tags([...tags,...GrayLibrary.tags(input.value)]),flush:()=>{if(input.value.trim())add(input.value)}};
}
