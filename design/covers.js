// Same code runs in the file preview and in a static site build. All geometry is
// local to a single SVG image. Only controlled numbers, constants and colours
// enter the markup. Titles and paths never become SVG text or element IDs.
const GrayCovers = (() => {
  const families = {
    terrain: ['地形图', 'TERRAIN', '#103945','#f9cf79','#f3fff9', terrain],
    signal: ['信号图', 'SIGNAL', '#15162f','#95e7ff','#fff4ee', signal],
    blueprint: ['工程图纸', 'BLUEPRINT', '#103569','#8bcfff','#f2faff', blueprint]
  };
  const kinds = Object.keys(families);
  const rules = [
    ['terrain', /随笔|地形|旅行|记录|地图|写作|文档|总结|读书|journal|travel|writing|notes/i],
    ['signal', /算法|信号|数据|采样|频谱|数学|理论|algorithm|signal|math|theory/i],
    ['blueprint', /教程|设计|图纸|排版|工程|开发|编程|硬件|几何|空间|hexo|coding|dev|design|tutorial/i]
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
    const category = [post.category,post.categories,post.tag,post.tags].flat().filter(Boolean).join(' ');
    const kind = kinds.includes(post.cover_type) ? post.cover_type :
      rules.find(([,match])=>match.test(category))?.[0] || kinds[seed % kinds.length];
    const [label,code,ink,accent,paper,draw] = families[kind];
    const manual = typeof post.cover === 'string' && post.cover.trim() || '';
    return {kind,label,code,seed,serial:seed.toString(16).padStart(8,'0').toUpperCase(),ink,accent,paper,draw,manual};
  }
  function frame({code,ink,paper,accent,serial},compact,art) {
    const cross = 'M-7 0H7M0 -7V7';
    const corners = '<path d="M26 55V26H55M905 26H934V55M934 305V334H905M55 334H26V305"/>';
    const scale = repeat(27,i=>`M${25+i*5} 324v-${i%5?5:10}`);
    return `<defs>
      <radialGradient id="wash" cx="51%" cy="48%" r="65%"><stop stop-color="${accent}" stop-opacity=".26"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></radialGradient>
      <pattern id="mesh" width="96" height="96" patternUnits="userSpaceOnUse"><path d="M0 0V96M0 0H96" stroke="${paper}" stroke-opacity=".13"/><path d="${cross}" stroke="${paper}" opacity=".38" transform="translate(48 48)"/></pattern>
      <pattern id="stripe" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(30)"><path d="M2 0V7" stroke="${accent}" stroke-width="2"/></pattern>
    </defs>
    <rect width="960" height="360" fill="${ink}"/><rect width="960" height="360" fill="url(#wash)"/>
    <rect width="960" height="360" fill="url(#mesh)"/>
    ${art}
    ${compact ? '' : `<path d="M29 28H211V65H29ZM757 293H930V331H757Z" fill="${ink}" opacity=".77"/><g stroke="${paper}" fill="none" opacity=".62" stroke-width="1.5">${corners}<path d="${scale}" transform="translate(20 -4)"/></g>
      <path d="M42 40H56V54H42Z" fill="${accent}"/><path d="M842 41H914V52H842Z" fill="url(#stripe)" opacity=".8"/>
      <g fill="${paper}" font-family="Consolas,monospace" font-size="16" letter-spacing="2"><text x="67" y="53">${code}</text><text x="915" y="319" text-anchor="end">${serial.slice(0,4)} · ${serial.slice(4)}</text></g>`}`;
  }
  // Filled relief bands, fine survey contours and a single plotted traverse.
  function terrain({random,seed,compact}) {
    const warm = ['#ffb362','#fcdf80','#ff9164'][seed%3];
    const x = Math.round(408+random()*172), y = Math.round(89+random()*67);
    const flip = random()<.5;
    const banks = [
      'M-280 -220H424C416 -128 251 -81 310 -20C362 23 245 44 292 99S220 154 218 198S139 200 87 262S8 255 -10 292S-97 406 -280 460Z',
      'M1260 -105C1085 -98 1050 22 975 31C837 47 909 148 792 146S734 195 668 206S623 271 555 265S472 369 359 380S272 497 64 620H1260Z'
    ];
    const strata = [
      ['#174456','#1b5964','#207278','#278587','#43a29a','#75b8a3','#b3d5af'],
      ['#113854','#164366','#226382','#2d79a2','#509fb1','#7dbeba','#d4e8c9'],
      ['#13434a','#18595a','#176a68','#23847a','#519d82','#90b790','#d0ca96']
    ][(seed>>>4)%3];
    const bank = (d,index)=>{
      const shift = Math.round(80*random());
      const sign = index ? 1 : -1;
      const levels=compact?7:28;
      return `<defs><path id="bank${index}" d="${d}"/></defs>`+repeat(levels,i=>{
        const j=compact?i*4:i, level=Math.floor(j/4);
        const dx=round(sign*(j*10-shift-72+12*Math.cos(j*.34)));
        const dy=round(sign*(j*6-60+10*Math.sin(j*.39)));
        return `<use href="#bank${index}" transform="translate(${dx} ${dy})" fill="${j%4?'none':strata[level]}" stroke="#b3f6d6" stroke-opacity="${j%4?.31:.8}" stroke-width="${j%4?.84:1.7}"/>`;
      });
    };
    const base=176+(seed%57);
    const track=[[74,base+65],[205,base+65],[273,base],[x-72,base],[x,y],[x+77,y],[725,234],[876,234]];
    const line=track.map(p=>p.join(',')).join(' ');
    const a=round(12+random()*42);
    return `<defs><linearGradient id="deep" x2=".42" y2="1"><stop stop-color="#113946"/><stop offset="1" stop-color="#062734"/></linearGradient>
      <pattern id="soundings" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.1" fill="#7fe0d0" opacity=".28"/></pattern></defs>
      <rect width="960" height="360" fill="url(#deep)"/><rect width="960" height="360" fill="url(#soundings)"/>
      <g transform="${flip?'translate(960) scale(-1 1)':'translate(0)'}">${banks.map(bank).join('')}
      <g transform="translate(${x} ${y})" fill="none" stroke="${warm}">
        <circle r="115" opacity=".38" stroke-dasharray="2 6" stroke-width="2"/><circle r="81" opacity=".56"/>
        <path d="M0 -173V270M-159 0H156" stroke-dasharray="15 4 2 4" opacity=".7"/>
        <g transform="rotate(${a})"><path d="M0 -81A81 81 0 0 1 74 33L0 0Z" fill="${warm}" fill-opacity=".16"/><path d="M0 -81A81 81 0 0 1 74 33" stroke-width="5"/></g>
      </g>
      <polyline points="${line}" fill="none" stroke="#092b36" stroke-width="8" opacity=".5"/><polyline points="${line}" fill="none" stroke="#fff5d1" stroke-width="${compact?5:3}"/>
      ${track.map(([cx,cy],i)=>i===4?'':`<circle cx="${cx}" cy="${cy}" r="${i%3?6:10}" fill="#173946" stroke="#fffbd9" stroke-width="3"/>`).join('')}
      <g transform="translate(${x} ${y}) rotate(45)"><rect x="-24" y="-24" width="48" height="48" fill="#163841" stroke="${warm}" stroke-width="2"/><rect x="-16" y="-16" width="32" height="32" fill="${warm}"/><rect x="-6" y="-6" width="12" height="12" fill="#163841"/></g></g>`;
  }
  // Two families of Bézier curves fold through one another. The same control
  // points feed both sizes, so the card is recognisable in the article header.
  function signal({random,seed,compact}) {
    const peak=Math.round(508+random()*165), high=Math.round(26+random()*58);
    const h=Math.round(64+random()*70), offset=Math.round(20+random()*83);
    const palette=[['#4deee5','#bcb3ff','#ff816c'],['#54dcff','#ffd7ac','#fa6074'],['#53c5fa','#d7a5ff','#ff927d']][seed%3];
    const [a,b,c]=palette;
    const strands=compact?13:27;
    function wave(t,second) {
      const i=second?-1:1;
      const p=round(peak+t*68*(second?-1:1));
      const mid=round(180+i*(h-19*t));
      const top=round(180+i*(high-180+51*t));
      const y=round(175+t*59*i);
      return `M-20 ${y}C86 ${round(271-106*t)} ${115+offset} ${round(40+t*160)} ${210+offset} ${round(146+t*24)}S${p-162} ${mid} ${p-130} ${mid}C${p-40} ${mid} ${p-77} ${top} ${p} ${top}S${p+74} ${round(290-t*79)} ${p+161} ${round(222-t*87)}S905 ${round(141+t*117)} 983 ${round(169+t*22)}`;
    }
    const ribbon = second=>repeat(strands,i=>{
      const t=i/(strands-1);
      return `<path d="${wave(t,second)}" opacity="${i===0?1:round(.84-.5*t)}" stroke-width="${i===0?(compact?4:2.8):compact?1.9:1.1}"/>`;
    });
    const columns=repeat(compact?80:160,i=>{
      const x=i*(compact?12:6);
      const height=Math.round((18+105*Math.exp(-Math.pow((x-peak)/175,2)))*(.21+.83*random()));
      return `M${x} ${180-height}v${2*height}`;
    });
    return `<defs>
      <linearGradient id="chroma"><stop stop-color="${a}"/><stop offset=".42" stop-color="${b}"/><stop offset=".68" stop-color="${c}"/><stop offset="1" stop-color="#ffdfa4"/></linearGradient>
      <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#ffdda6"/><stop offset=".41" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".05"/></linearGradient>
      <radialGradient id="air"><stop stop-color="${c}" stop-opacity=".42"/><stop offset="1" stop-color="#511b5b" stop-opacity="0"/></radialGradient>
      <pattern id="scan" patternUnits="userSpaceOnUse" width="5" height="5"><path d="M0 0H5" stroke="#111833" stroke-width="1.5"/></pattern></defs>
      <g transform="${seed%2?'translate(960) scale(-1 1)':'translate(0)'}">
      <circle cx="${peak}" cy="160" r="317" fill="url(#air)"/>
      <g transform="translate(${peak} 159)"><circle r="103" fill="url(#sun)"/><circle r="103" fill="url(#scan)"/>
      <g fill="none" stroke="#fedac6"><circle r="128" stroke-dasharray="2 6" opacity=".8"/><circle r="136" opacity=".28"/><path d="M0 -159V201M-125 0H125" stroke-dasharray="5 7" opacity=".52"/></g></g>
      <g fill="none" stroke="url(#chroma)"><path d="${columns}" stroke-width="${compact?3:2}" opacity=".42"/>
        <path d="M0 180H960" stroke="#fbfbff" opacity=".58" stroke-dasharray="12 5 2 5"/>
        <g opacity=".58">${ribbon(true)}</g>${ribbon(false)}
        <path d="${wave(0,false)}" stroke="#fffbf0" stroke-width="${compact?3:1.7}"/>
        <circle cx="${peak}" cy="${high}" r="13" stroke="#ffefe7"/><circle cx="${peak}" cy="${high}" r="6" fill="#fffdf3"/>
      </g></g>`;
  }
  // A cyanotype construction drawing. The intersections are plotted from two
  // circles of equal radius, and the ivory arcs share their exact endpoints.
  function blueprint({random,seed,compact}) {
    const x=Math.round(342+random()*241), r=Math.round(98+random()*28);
    const n=seed%3+4, tilt=Math.round(random()*67-34), side=seed%2?1:-1;
    const w=round(.5*r), h=round(Math.sqrt(3)*w);
    const point=(a,s)=>`${round(Math.cos(a)*s)} ${round(Math.sin(a)*s)}`;
    const polygon=(s,delta=0)=>'M'+repeat(n,i=>point((i*2*Math.PI/n)+delta,s)+' ')+'Z';
    const ivory='#fff2c9', mint='#aee9ff';
    const steps=compact?36:90;
    return `<defs><pattern id="minor" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 24V0H24" fill="none" stroke="#8acfef" opacity=".19"/></pattern>
      <linearGradient id="foil" x2="1" y2="1"><stop stop-color="#81daff" stop-opacity=".18"/><stop offset="1" stop-color="#39b4fc" stop-opacity=".67"/></linearGradient></defs>
      <rect width="960" height="360" fill="url(#minor)"/>
      <g transform="translate(${x} 180) scale(${side} 1)" stroke="${mint}" fill="none">
        <path d="M-650 0H650M0 -180V180M-560 -${h}H560M-560 ${h}H560" stroke-dasharray="19 5 2 5" opacity=".65"/>
        <path d="M-250 -180V180M250 -180V180M-165 -180V180M165 -180V180M-440 -140H440M-440 140H440" opacity=".47"/>
        <g opacity=".63"><circle r="206"/><circle r="285" stroke-dasharray="6 7"/><circle r="368"/><circle r="371"/><path d="M-510 142L510 -142M-510 -142L510 142"/></g>
        <g transform="rotate(${tilt})"><circle r="152" stroke-dasharray="1 4"/><circle r="142"/><circle r="147" stroke="${ivory}" stroke-width="5" stroke-dasharray="101 211"/>
          <g stroke-width="${compact?2:1}">${repeat(steps,i=>`<path d="M0 -156v-${i%5?5:15}" transform="rotate(${round(360*i/steps)})"/>`)}</g>
          <path d="${polygon(r+15,.19)}" fill="url(#foil)" stroke="#d4f1ff" stroke-width="2"/>
          <path d="${polygon(r+15,Math.PI/n+.19)}" fill="url(#stripe)" stroke="#ceefff" stroke-width="2.5"/>
          <path d="${polygon(r*.77,.19)}" fill="#154a87" stroke-width="2"/>
        </g>
        <g stroke="${ivory}" stroke-width="${compact?3:1.7}">
          <circle cx="${-w}" r="${r}"/><circle cx="${w}" r="${r}"/>
          <path d="M0 -${h}L${-w} 0 0 ${h} ${w} 0Z"/>
          <path d="M0 -${h}A${r} ${r} 0 0 1 0 ${h}A${r} ${r} 0 0 1 0 -${h}Z" fill="${ivory}" fill-opacity=".18"/>
          <path d="M0 -${h}V${h}"/><circle r="20"/><circle r="8" fill="${ivory}"/>
          <path d="M-290 -${h}H-167M-290 ${h}H-167M-266 -${h}V${h}M-271 -${h-8}l5 -8 5 8M-271 ${h-8}l5 8 5 -8"/>
          <path d="M0 -${h}L210 -53H342M0 ${h}L210 53H313"/>
          ${[[0,h],[0,-h],[-w,0],[w,0],[342,-53],[313,53]].map(([a,b])=>`<circle cx="${a}" cy="${b}" r="5" fill="${ivory}"/>`).join('')}
        </g>
        <g transform="translate(250 0)"><circle r="38" fill="url(#stripe)"/><circle r="53"/><path d="M-60 0H58M0 -70V70" stroke-width="2"/></g>
      </g>`;
  }
  function svg(post,{compact=false}={}) {
    const info = describe(post);
    const spec = {...info,compact,random:generator(info.seed)};
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 360" width="960" height="360"><title>${info.label} · ${info.serial}</title>${frame(info,compact,info.draw(spec))}</svg>`;
  }
  function source(post,options) {
    return describe(post).manual || 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(post,options));
  }
  return {describe,svg,source,kinds};
})();
if (typeof module !== 'undefined') module.exports = GrayCovers;
