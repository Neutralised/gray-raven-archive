(() => {
  // Listen before routing, even when the sample session is still loading.
  let current,render=()=>{};
  document.addEventListener('ga:article',e=>{current=e.detail;render()},true);
  document.addEventListener('ga:view',e=>{if(e.detail.view!=='reading')current=null;render()},true);
  document.addEventListener('DOMContentLoaded',async()=>{
    const root=document.querySelector('#gray-archive-preview');
    if(root.hasAttribute('data-author'))return recovery(root);
    const user=await fetch('/review/session').then(r=>r.json());
    const key='gray.review.reading.'+(user?.id||'guest');
    const articles=GrayPublic.articles;
    const sample={ 'sample-wave':{percent:46,chapter:'叠加两段声音',fraction:.13},'sample-maps':{saved:true} };
    let records;
    try{records=JSON.parse(sessionStorage.getItem(key))}catch{}
    records??=(!user||user.id==='1')?sample:{};
    const persist=()=>{try{sessionStorage.setItem(key,JSON.stringify(records))}catch{}};
    const one=s=>root.querySelector(s),prose=one('[data-reading-prose]');
    const bar=document.createElement('div');bar.className='gc-bar';
    one('.ga-reading-header').append(bar);
    const shelf=document.createElement('section');shelf.className='gc-shelf';
    shelf.innerHTML='<header><h2>我的书架</h2><small>READING　/　SHELF</small></header><div class="gc-tabs"><button>继续阅读</button><button>我的收藏</button></div><div class="gc-list" aria-live="polite"></div>';
    one('.gu-profile').after(shelf);
    const tabs=[...shelf.querySelectorAll('button')];let savedOnly=false;
    tabs.forEach((b,i)=>b.onclick=()=>{savedOnly=!!i;list()});
    function list(){
      const items=Object.entries(records).filter(([id])=>Object.hasOwn(articles,id)&&!articles[id].locked);
      const groups=[items.filter(([,r])=>r.percent),items.filter(([,r])=>r.saved)];
      tabs.forEach((b,i)=>{b.setAttribute('aria-pressed',!!i===savedOnly);b.textContent=(i?'我的收藏':'继续阅读')+'　'+groups[i].length});
      const target=one('.gc-list');target.replaceChildren();
      for(const [id,r] of groups[+savedOnly].sort((a,b)=>(b[1].time||0)-(a[1].time||0))){
        const row=document.createElement('div');row.className='gc-row';
        row.innerHTML='<a><strong></strong><span></span></a><button></button>';
        const link=row.firstChild;link.href=articles[id].url;link.firstChild.textContent=articles[id].title;
        link.lastChild.textContent=r.percent?`${r.percent}%　${r.chapter||'正文'}　↗`:`${articles[id].tag}　↗`;
        if(r.percent)link.href+='?resume=1';
        row.lastChild.textContent=savedOnly?'取消收藏':'移除进度';
        row.lastChild.onclick=()=>{if(savedOnly)delete r.saved;else delete r.percent;persist();list();tabs[+savedOnly].focus()};
        target.append(row);
      }
      if(!target.children.length)target.textContent=savedOnly?'在文章标题下点击收藏，稍后可以从这里打开。':'暂时没有未读完的文章。';
    }
    const chapterName=h=>h?.textContent.slice(h.querySelector(':scope > a[data-jump] > span:first-child')?.textContent.length||0).trim()||'';
    let timer,active;
    function record(){
      if(!active||one('.ga-reader').hidden)return;
      const percent=parseInt(one('[data-percentage]').textContent,10);
      if(!percent)return;
      const r=records[active];
      if(percent>=100)delete r.percent;
      else{
        const line=Math.min(innerHeight*.22,145);
        const headings=[...prose.querySelectorAll('h2,h3')];
        const h=headings.findLast(el=>el.getBoundingClientRect().top<=line+1);
        const top=h?.getBoundingClientRect().top??0;
        const end=(headings[headings.indexOf(h)+1]||prose).getBoundingClientRect();
        r.chapter=chapterName(h);r.fraction=Math.max(0,(line-top)/Math.max(1,(end.top>top?end.top:end.bottom)-top));
        r.percent=percent;r.time=Date.now();
      }
      persist();
    }
    window.addEventListener('scroll',()=>{clearTimeout(timer);if(active)timer=setTimeout(record,180)},{passive:true});
    window.addEventListener('pagehide',record);
    render=()=>{
      clearTimeout(timer);active=null;bar.replaceChildren();bar.hidden=true;
      if(!current)return list();
      const {name,article,comment}=current;
      if(article.locked||!name.startsWith('sample-'))return;
      active=comment||location.hash?null:name;const r=records[name]??={};
      bar.hidden=false;
      bar.innerHTML='<div><small></small><strong></strong></div><button class="gc-go">继续阅读</button><button class="gc-reset">从头读</button><button class="gc-save"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2h12v16l-6-4-6 4Z"/></svg><span></span></button>';
      const save=one('.gc-save');
      function label(){save.setAttribute('aria-pressed',!!r.saved);save.lastChild.textContent=r.saved?'已收藏':'收藏'}
      label();save.onclick=()=>{r.saved=!r.saved;label();persist()};
      const resume=r.percent&&active;
      one('.gc-bar small').textContent=resume?`上次读到　${r.percent}%`:(user?'我的书架':'本次浏览');
      one('.gc-bar strong').textContent=resume?r.chapter||'正文':(user?'在个人主页查看收藏':'登录后可在个人主页查看书架');
      one('.gc-go').hidden=one('.gc-reset').hidden=!resume;
      one('.gc-reset').onclick=()=>{delete r.percent;persist();render();one('.gc-save').focus({preventScroll:true})};
      const go=()=>{
        const hs=[...prose.querySelectorAll('h2,h3')],h=hs.find(el=>chapterName(el)===r.chapter);
        const box=prose.getBoundingClientRect(),top=h?.getBoundingClientRect().top;
        const next=hs[hs.indexOf(h)+1]?.getBoundingClientRect().top??box.bottom;
        const line=Math.min(innerHeight*.22,145);
        const y=h?top+(next-top)*(r.fraction||0):box.top+(box.height-innerHeight+line)*r.percent/100;
        if(h){h.tabIndex=-1;h.focus({preventScroll:true})}
        window.scrollBy({top:y-line,behavior:root.hasAttribute('data-still')?'instant':'smooth'});
      };
      one('.gc-go').onclick=go;
      if(resume&&new URLSearchParams(location.search).has('resume')){
        history.replaceState(history.state,'',location.pathname);
        document.fonts.ready.then(()=>{if(active===name)requestAnimationFrame(go)});
      }
    };
    render();
  });
  function recovery(root){
    const banner=document.createElement('div');banner.className='gc-bar gc-recovery';
    banner.innerHTML='<div><small>断网恢复演示</small><strong role="status">发现一份未同步的草稿</strong></div><button type="button">对比版本</button>';
    root.querySelector('.aw-top').after(banner);
    const button=banner.lastChild,status=banner.querySelector('strong');
    const server='潮水退去之后，沙滩上留下两条平行的水线。';
    let local=server+'\n我沿着较浅的那一条，走到灯塔脚下。',copy;
    button.onclick=async()=>{
      const {sheet}=await import('/shared/sheet.js');
      if(copy!==undefined){
        const text=await sheet(root,{title:'潮汐笔记 · 副本',caption:'仅在本页模拟保存，刷新后重置。',content:'<textarea name="body" aria-label="副本正文" rows="5"></textarea>',setup:f=>{f.elements.body.value=copy},confirm:'模拟同步',submit:data=>data.body});
        if(text!==undefined){copy=text;status.textContent='副本已同步 · 演示'}return;
      }
      const choice=await sheet(root,{title:'恢复草稿',caption:'《潮汐笔记》断网后有改动。恢复会生成副本，保留云端原稿。',
        content:'<div class="gc-compare"><section><small>云端原稿　14:32</small><p></p></section><section><small>本机未同步　14:36</small><p></p></section></div><button type="button" class="gc-discard">舍弃本机版本</button>',
        setup:(form,finish)=>{const paragraphs=form.querySelectorAll('.gc-compare p');paragraphs[0].textContent=server;paragraphs[1].textContent=local;
          form.querySelector('.gc-discard').onclick=()=>finish('discard')},cancel:'稍后处理',confirm:'恢复为副本',submit:()=> 'copy'});
      if(choice==='copy'){copy=local;status.textContent='副本待同步 · 云端原稿已保留';button.textContent='编辑副本';button.click()}
      if(choice==='discard'){
        const yes=await sheet(root,{title:'舍弃本机版本？',caption:'仅移除本次演示中的未同步改动。',confirm:'确认舍弃',submit:()=>true});
        if(yes){local='';status.textContent='已保留云端原稿';button.remove()}
      }
    };
  }
})();
