// Composite transparent Cycles subjects into the same frame as the SVG variants.
const sharp = require('sharp');
const path = require('node:path');
const covers = require('./covers.js');
const scratch = process.argv[2];
if (!scratch) throw Error('Pass the directory containing the Blender renders');
const svg = content => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 360" width="1920" height="720">${content}</svg>`);
function overlay(kind, accent) {
  const radial = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#bloom)"/>`;
  const guide = (x,y,d) => `<path d="M${x} ${y}${d}" stroke="#c0def6" stroke-opacity=".74" fill="none"/><path d="M${x-5} ${y}l5 -5 5 5 -5 5Z" fill="${accent}"/>` +
    Array.from({length:13},(_,i)=>`<path d="M${x+(x<480?1:-1)*(i*3+10)} ${y+5}v${i%4?4:8}" stroke="${accent}"/>`).join('');
  const ticks = Array.from({length:144},(_,i)=>`<path d="M480 18v${i%6?3:9}" stroke="${accent}" opacity="${i%6?.46:.84}" transform="rotate(${2.5*i} 480 180)"/>`).join('');
  return `<defs><radialGradient id="bloom"><stop stop-color="${accent}" stop-opacity=".85"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs>` + (kind === 'mechanism' ?
    `<g stroke="${accent}" opacity=".4" fill="none"><path d="M69 180H891M480 12V347M347 99V277M614 72V245" stroke-dasharray="15 5 3 5"/><path d="M259 242L396 160 702 221 561 307Z"/></g>` +
    guide(155,212,'H264L300 176H390')+guide(770,69,'H700L670 99H600')+guide(800,270,'H718L648 200H560')+
    radial(480,177,176)+radial(372,179,71)+radial(582,187,71) :
    `<g fill="none" stroke="${accent}" opacity=".35"><path d="M62 180H898M480 8V352" stroke-dasharray="23 4 3 4"/><circle cx="480" cy="180" r="154" stroke-dasharray="4 4"/><circle cx="480" cy="180" r="160"/></g>`+ticks+
    radial(480,180,180)+radial(801,241,43)+radial(245,222,35)+radial(727,62,26)+radial(162,72,22));
}
(async()=>{
  const tiles=[];
  for (const [i,kind] of ['mechanism','orbit'].entries()) {
    const post={cover_type:kind,cover_id:'studio-'+kind};
    const info=covers.describe(post);
    const bg = svg(covers.frame(info,false)+overlay(kind,info.accent));
    const image=path.join(__dirname,'art',`studio-${kind}.webp`);
    const subject=await sharp(path.join(scratch,kind+'.png')).resize(1920,720).modulate({saturation:1.23}).png().toBuffer();
    const meta=await sharp(bg).composite([{input:subject}]).webp({quality:90,effort:6}).toFile(image);
    console.log(kind,meta.size);
    for (const [j,input] of [Buffer.from(covers.svg(post)),image].entries()) {
      tiles.push({input:await sharp(input).resize(720,270).png().toBuffer(),left:12+j*732,top:12+i*282});
    }
  }
  await sharp({create:{width:1476,height:576,channels:3,background:'#e5eff8'}}).composite(tiles).png().toFile(path.join(__dirname,'studio-comparison.png'));
})();
