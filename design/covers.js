// Same code runs in the file preview and in a static site build. All geometry is
// local to a single SVG image. Only controlled numbers, constants and colours
// enter the markup. Titles and paths never become SVG text or element IDs.
const GrayCovers = (() => {
  const commonJS = typeof module !== 'undefined' && !!module.exports;
  const mechanism = commonJS ? require('./cover-mechanism.js') : drawMechanism;
  const orbit = commonJS ? require('./cover-orbit.js') : drawOrbit;
  const families = {
    terrain:   ['地形图',   'TERRAIN',   '#102c34','#71e6d0','#e0fff7', terrain],
    mechanism: ['机械结构', 'ASSEMBLY',  '#102235','#6ac5ff','#e3f3ff', mechanism],
    signal:    ['信号图',   'SIGNAL',    '#182342','#77e7ff','#edfaff', signal],
    blueprint: ['工程图纸', 'BLUEPRINT', '#143362','#83baff','#e3f2ff', blueprint],
    orbit:     ['空间结构', 'ORBIT',     '#191c38','#b7b3ff','#edeeff', orbit],
    document:  ['文档结构', 'DOCUMENT',  '#382932','#ffb685','#ffead7', documentStack]
  };
  const kinds = Object.keys(families);
  const rules = [
    ['terrain', /随笔|地形|旅行|记录|地图|journal|travel/i],
    ['signal', /算法|信号|数据分析|采样|频谱|algorithm|signal/i],
    ['orbit', /数学|理论|几何|空间|math|theory/i],
    ['document', /写作|文档|总结|读书|笔记整理|writing|notes/i],
    ['blueprint', /教程|设计|图纸|排版|design|tutorial/i],
    ['mechanism', /工程|开发|编程|硬件|hexo|coding|dev/i]
  ];
  const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('');
  const round = n => Math.round(n * 10) / 10;
  function hash(text) {
    let h = 2166136261;
    for (let i=0; i<text.length; i++) h = Math.imul(h ^ text.charCodeAt(i),16777619);
    return (h ^ h >>> 16) >>> 0;
  }
  function generator(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let n = Math.imul(seed ^ seed >>> 15, 1 | seed);
      n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
      return ((n ^ n >>> 14) >>> 0) / 4294967296;
    };
  }
  function describe(post) {
    const id = [post.cover_id,post.path,post.slug,post.title].find(s=>typeof s==='string' && s.trim());
    if (!id) throw new TypeError('生成封面需要文章标识、路径、别名或标题');
    const key = id.trim().normalize('NFC').replaceAll(String.fromCharCode(92),'/');
    const seed = hash(key);
    const category = post.category || post.tag || '';
    const kind = kinds.includes(post.cover_type) ? post.cover_type :
      rules.find(([,match])=>match.test(category))?.[0] || kinds[seed % kinds.length];
    const [label,code,ink,accent,paper,draw] = families[kind];
    const manual = typeof post.cover === 'string' && post.cover.trim() || '';
    return {kind,label,code,seed,serial:seed.toString(16).padStart(8,'0').toUpperCase(),ink,accent,paper,draw,manual};
  }
  function frame({code,ink,paper,accent,serial},compact) {
    const cross = 'M-7 0H7M0 -7V7';
    const corners = '<path d="M26 55V26H55M905 26H934V55M934 305V334H905M55 334H26V305"/>';
    const scale = repeat(27,i=>`M${25+i*5} 324v-${i%5?5:10}`);
    return `<defs>
      <radialGradient id="wash" cx="51%" cy="48%" r="65%"><stop stop-color="${accent}" stop-opacity=".26"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></radialGradient>
      <pattern id="mesh" width="96" height="96" patternUnits="userSpaceOnUse"><path d="M0 0V96M0 0H96" stroke="${paper}" stroke-opacity=".13"/><path d="${cross}" stroke="${paper}" opacity=".38" transform="translate(48 48)"/></pattern>
      <pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle r="1.1" cx="8" cy="8" fill="${paper}" opacity=".22"/></pattern>
      <pattern id="stripe" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(30)"><path d="M2 0V7" stroke="${accent}" stroke-width="2"/></pattern>
    </defs>
    <rect width="960" height="360" fill="${ink}"/><rect width="960" height="360" fill="url(#wash)"/>
    <rect width="960" height="360" fill="url(#mesh)"/>
    ${compact ? '' : `<rect width="960" height="360" fill="url(#dots)"/><g stroke="${paper}" fill="none" opacity=".62" stroke-width="1.5">${corners}<path d="${scale}" transform="translate(20 -4)"/></g>
      <path d="M42 40H56V54H42Z" fill="${accent}"/><path d="M842 41H914V52H842Z" fill="url(#stripe)" opacity=".8"/>
      <g fill="${paper}" font-family="Consolas,monospace" font-size="16" letter-spacing="2"><text x="67" y="53">${code}</text><text x="915" y="319" text-anchor="end">${serial.slice(0,4)} · ${serial.slice(4)}</text></g>`}`;
  }
  function terrain({random, ink, accent, paper, compact}) {
    const rise = random() > .5 ? 1 : -1;
    const cx = Math.round(422 + random()*118), cy = Math.round(180 - rise*(42 + 28*random()));
    const ridge = (x,y,index) => {
      const angle = Math.round(random()*146-73);
      const scale = round(random()*.3+.75);
      const offset = Math.round(26 + random()*34);
      // One continuous, irregular loop per ridge. Reuse at different scales,
      // then offset alternate levels slightly to vary the contour spacing.
      const d = `M-188 -122 C-252 -82 -206 -3 -239 63 S-205 193 -105 154 S-35 109 57 152 S185 181 203 93 S178 35 246 -56 S183 -209 65 -160 S-79 -188 -188 -122Z`;
      const step = compact ? 2 : 1;
      const lines = repeat(Math.ceil(30/step),j=>{
        const n = 30-j*step, k=Math.round((n*.073+.05)*100)/100;
        return `<use href="#hill${index}" transform="translate(${round((n-10)*offset*.066)} 0) scale(${k})" fill="${accent}" fill-opacity=".012" stroke-opacity="${n%5 ? .32 : .68}" stroke-width="${round((compact?2.1:n%5?1:1.8)/k)}"/>`;
      });
      return `<defs><path id="hill${index}" d="${d}"/></defs><g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale} .75)" stroke="${accent}">${lines}</g>`;
    };
    const y1 = 180+Math.round(60*rise*random()+30*rise), y2 = 180+Math.round(50*rise*random()+28*rise);
    const mid1 = Math.round((cy+y1)/2), mid2 = Math.round((cy+y2)/2);
    const route = [[104,y1],[249,mid1],[cx,cy],[713,y2],[850,mid2]];
    const d=route.map(([x,y],i)=>i ? `H${round((route[i-1][0]+x-Math.abs(y-route[i-1][1]))/2)}l${Math.abs(y-route[i-1][1])} ${y-route[i-1][1]}H${x}` : `M${x} ${y}`).join('');
    const pin = (x,y,i) => `<g transform="translate(${x} ${y})"><path d="M0 -59V59M-55 0H55" stroke="${paper}" stroke-dasharray="2 6" opacity=".76"/>
    ${i===2 ? `<circle r="71" fill="${ink}" fill-opacity=".35" stroke="${accent}" stroke-dasharray="60 9 19 9"/><circle r="58" fill="${accent}" fill-opacity=".15" stroke="${paper}" stroke-width="6" stroke-dasharray="1.5 6.1"/><circle r="44" fill="${ink}" stroke="${accent}" stroke-width="3"/><path d="M0 -30L30 0L0 30L-30 0Z" fill="${accent}"/><path d="M0 -16L16 0L0 16L-16 0Z" fill="${paper}"/>` : `<path d="M0 -15L15 0L0 15L-15 0Z" fill="${ink}" stroke="${paper}" stroke-width="3"/><path d="M0 -8L8 0L0 8L-8 0Z" fill="${accent}"/>`}</g>`;
    return `${ridge(109,180-155*rise,0)}${ridge(842,180+193*rise,1)}
      <g fill="none"><path d="${d}" stroke="${ink}" stroke-width="11"/><path d="${d}" stroke="${paper}" stroke-width="${compact?6:3.4}"/><path d="M0 ${y1}H104M850 ${mid2}H960" stroke="${paper}" stroke-dasharray="4 9" stroke-width="2"/></g>${route.map(([x,y],i)=>pin(x,y,i)).join('')}`;
  }
  function signal({random,accent,paper,compact}) {
    const frequency = 14+random()*9, phase = random()*Math.PI*2, centre = .4+random()*.23;
    const amplitude = 89+random()*25, bands = compact ? 10 : 19;
    const envelope = t=>Math.exp(-((t-centre)**2)*17)*amplitude+14;
    const sample = (t,b)=>180+envelope(t)*Math.sin(t*frequency+phase+b*2.6)*(.82+.16*Math.cos(t*22-b*5)) + 18*Math.sin(b*5+8*t);
    const bars = repeat(125,i=>{
      const t=i/124, y=round(envelope(t)*(.19+random()*.92));
      return `M${108+i*6} ${180-y}V${round(180+y)}`;
    });
    const curves = repeat(bands,i=>{
      const b = i/(bands-1), steps = compact?40:78;
      const point = j=>[round(39+j*882/steps),round(sample(j/steps,b))];
      const path = 'M'+point(0)+repeat(steps,j=>{
        const a=point(j),c=point(j+1);
        return `Q${a} ${round((a[0]+c[0])/2)},${round((a[1]+c[1])/2)}`;
      });
      return `<path stroke="${i===0?paper:accent}" stroke-width="${i===0?compact?5:3:compact?2.2:1.5}" stroke-opacity="${round(1-b*.69)}" d="${path}"/>`;
    });
    return `<defs><linearGradient id="bars" x2="0" y2="1"><stop stop-color="${accent}"/><stop offset=".5" stop-color="#ac92ff"/><stop offset="1" stop-color="${accent}"/></linearGradient></defs>
      <g fill="none"><path d="M0 180H960M74 80V280M886 80V280" stroke="${paper}" opacity=".58" stroke-dasharray="6 8"/>
      <path d="${bars}" stroke="url(#bars)" stroke-width="3" opacity=".55"/>${curves}</g>
      ${[.15,centre,.84].map(t=>`<g transform="translate(${round(39+t*882)} ${round(sample(t,0))})"><path d="M0 -125V125" stroke="${paper}" opacity=".65" stroke-dasharray="3 5"/><circle r="14" stroke="${paper}" fill="none"/><circle r="7" fill="${paper}"/></g>`).join('')}`;
  }
  function blueprint({random,seed,accent,paper,ink,compact}) {
    // A plan and a side elevation with matching dimensions, centre marks and
    // section hatching. Keep the centres level even when the part changes size.
    const r = Math.round(95+random()*19), bore = Math.round(32+random()*22);
    const count = 6+2*Math.floor(3*random()), a = Math.floor(random()*40);
    const variant = (seed >>> 1) % 3;
    const x = variant===2 ? 602 : 358, h = 46+Math.floor(random()*24);
    const path = (d,w=1,alpha=.75)=>`<path d="${d}" stroke-width="${w}" opacity="${alpha}"/>`;
    const dim = (from,to,y,text)=>`<g transform="translate(${from} ${y})">${path(`M0 -10V10M${to-from} -10V10M0 0H${to-from}`,1.4)}<path d="M0 0l10 -4v8ZM${to-from} 0l-10 -4v8Z" fill="${accent}" stroke="none"/>${compact?'':`<text x="${(to-from)/2}" y="-7" text-anchor="middle" fill="${paper}" stroke="none" font-family="monospace" font-size="14">${text}</text>`}</g>`;
    // Mirror the drawing geometry but keep all dimension text right-reading.
    const side = variant===2 ? 310 : 650;
    const rings = [r,r-10,r-35,bore+6,bore];
    const outline = variant===1 ? '' : repeat(variant===2 ? 8 : 6,i=>{
      const n = variant===2 ? 8 : 6;
      const angle=(i-.5)*2*Math.PI/n, radius=r+12;
      return (i?'L':'M')+round(radius*Math.cos(angle))+' '+round(radius*Math.sin(angle));
    });
    let out = `<defs><pattern id="bg-cross" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 24V0H24" stroke="${accent}" fill="none" stroke-opacity=".32"/></pattern></defs>
      <rect width="960" height="360" fill="url(#bg-cross)"/>
      <g stroke="${paper}" fill="none">
      ${path(`M${x} 0V360M52 180H910M${side} 14V346M${x-r} 50V336M${x+r} 50V336`,1.2,.6)}
      ${path(`M152 ${180-r}H791M152 ${180+r}H791M${x} ${180-bore}H775M${x} ${180+bore}H775`,1,.55)}
      ${dim(x-r,x+r,322,'Ø '+2*r)}${dim(side-h,side+h,45,h*2)}
      <g transform="translate(${x} 180)"><path d="M-${r} 0a${r} ${r} 0 0 1 ${r} -${r}v${r-bore}a${bore} ${bore} 0 0 0 -${bore} ${bore}Z" fill="url(#stripe)" opacity=".75"/>
      ${outline ? `<path d="${outline}Z" stroke-width="3" fill="${accent}" fill-opacity=".22"/><path d="M-16 -${bore-4}V-${bore+16}H16V-${bore-4}" stroke-width="4"/>` : ''}
      ${rings.map((v,i)=>`<circle r="${v}" stroke-width="${i%2?1.6:compact?5:3}"/>`).join('')}
      <circle r="${r-22}" stroke="${accent}" stroke-dasharray="8 5 2 5"/>
      ${repeat(count,i=>`<g transform="rotate(${round(360*i/count+a)}) translate(${r-22} 0)"><circle r="9" fill="${ink}" stroke-width="2.5"/>${path('M-13 0H13M0 -13V13')}</g>`)}
      ${path('M-143 -143L143 143M-143 143L143 -143',1,.5)}</g>`;
    out+=`<g transform="translate(${side} 180)">${[1,-1].map(y=>`<g transform="scale(1 ${y})">
      <path d="M-${h} ${bore}H${h}v15h-14V${r}H-${h-20}V${bore+20}H-${h}Z" fill="url(#stripe)" stroke-width="${compact?5:2.8}"/>
      <rect x="${20-h}" y="${r-29}" width="${2*h-34}" height="14" stroke-width="2" fill="${ink}"/>
      ${path(`M-${h+6} ${r-22}H${h+6}M-${h} ${bore}V0M${h} ${bore}V0`,1.5)}</g>`).join('')}</g>
      <g transform="translate(791 ${180-r}) rotate(90)">${dim(0,2*r,0,2*r)}</g>${path(`M${variant===2 ? side-h : x-r+14} 123L187 76H96M${x+52} 141L490 48H532M${variant===2?x+70:692} 258L753 311H812`,1.7)}
      <path d="M93 73h6v6h-6ZM529 45h6v6h-6ZM809 308h6v6h-6Z" fill="${paper}"/></g>`;
    return out;
  }
  function documentStack({random,seed,paper,accent,ink,compact}) {
    const variant = seed % 3;
    const tilt = round([-10,2,-4][variant] + random()*4), spread = Math.floor(23+random()*13);
    const width = 290+Math.floor(random()*42), page = `M0 0H${width-32}L${width} 32V191H0Z`;
    const col = Math.round(102+random()*40), right = width-26;
    const gutter = 20 + Math.round(random()*22);
    const textRows = (x,y,w)=>repeat(6,j=>`M${x} ${y+14*j}h${Math.round(w*(.55+random()*.45))}`);
    const front = variant===2 ? `<rect x="23" y="57" width="${right-23}" height="46" fill="${ink}"/><path d="M40 71h68m-68 17h109M23 120H${right}M23 135H${right-35}M23 150H${right-12}" stroke="${accent}" stroke-width="5"/><path d="M23 120H${right}M23 135H${right-35}M23 150H${right-12}" stroke="${ink}" stroke-width="4"/>`
      : variant===1 ? `<path d="${textRows(23,61,112)}" stroke="${ink}" stroke-width="4"/><path d="M152 58v93" stroke="${ink}" stroke-width="2"/><circle cx="${right-56}" cy="103" r="45" fill="${ink}"/><path d="M${right-56} 103v-46a46 46 0 0 1 42 65Z" fill="${accent}" stroke="${paper}" stroke-width="3"/>` : '';
    const sheet = i=>{
      const lines = repeat(6,j=>`M${col+gutter} ${75+j*14}H${right-Math.round(random()*35)}`);
      return `<g transform="translate(${round(-width/2-spread*i)} ${-116+i*26})"><path d="${page}" transform="translate(-4 8)" fill="${ink}" opacity=".77"/>
      <path d="${page}" fill="${['url(#vellum)',ink,accent][i]}" fill-opacity="${i===2 ? .62 : 1}" stroke="${paper}" stroke-width="2.5"/>
      <path d="M${width-32} 0v32h32" fill="${accent}" stroke="${ink}" stroke-width="1.5"/>
      <path d="M23 26H83M23 43H${width-50}M23 168H${right}" fill="none" stroke="${i?paper:ink}" stroke-width="3"/>
      ${i===0?front || `<rect x="23" y="57" width="${col-22}" height="95" fill="${ink}"/>
        <path d="M23 152L${col*.57} 72L${col} 152Z" fill="${accent}"/><path d="M${col*.52} 152L${col} 96V152Z" fill="${paper}" opacity=".74"/>
        <path d="M${col+gutter} 60H${right}M${col+gutter} 151H${col+gutter+44}" stroke="${ink}" stroke-width="6"/>
        <path d="${lines}" stroke="${ink}" stroke-width="3.6" opacity=".6"/>
        <path d="M${width-75} -6H${width-48}V38L${width-61} 28L${width-75} 38Z" fill="#b85539"/>`:''}</g>`;
    };
    return `<defs><linearGradient id="vellum" x1=".15" x2="1" y2=".65"><stop stop-color="${paper}"/><stop offset=".48" stop-color="#fff5e9"/><stop offset="1" stop-color="${accent}"/></linearGradient></defs>
      <g stroke="${accent}" fill="none" opacity=".6"><path d="M114 99H840M114 262H840M267 49V312M694 49V312" stroke-dasharray="12 7 2 7"/>
      <path d="M108 196H208l56 -56h67M626 219h82l70 -70h72" stroke-width="${compact?3:1.7}"/></g>
      <path d="M103 190l6 6 -6 6 -6 -6ZM850 143l6 6 -6 6 -6 -6Z" fill="${accent}"/>
      <g transform="translate(510 171) rotate(${tilt}) skewX(${[-21,-12,14][variant]}) scale(1 ${compact ? .83 : .92})">${sheet(2)}${sheet(1)}${sheet(0)}</g>`;
  }
  function svg(post,{compact=false}={}) {
    const info = describe(post);
    const spec = {...info,compact,random:generator(info.seed)};
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 360" width="960" height="360"><title>${info.label} · ${info.serial}</title>${frame(info,compact)}${info.draw(spec)}</svg>`;
  }
  function source(post,options) {
    return describe(post).manual || 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(post,options));
  }
  // Offline renders use the same registration marks as the generated covers.
  return {describe,svg,source,kinds,frame};
})();
if (typeof module !== 'undefined') module.exports = GrayCovers;
