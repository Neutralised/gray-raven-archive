// Pack a review copy with the same artwork, styles and interactions as the local page.
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname,'../design',file), 'utf8');
const covers = process.argv.includes('--covers');
const reader = covers || process.argv.includes('--reader');
const motion = reader || process.argv.includes('--motion');
const source = covers ? 'cover-preview.html' : reader ? 'reading-preview.html' : motion ? 'motion-preview.html' : 'timeline-window-proposal.html';
const markup = read(source).split('<body>')[1].split('</body>')[0].replace(/<a class="ga-write"[^>]*>[\s\S]*?<\/a>/g,'').trim();
const output = process.argv[2];
const allowed = covers ? ['gray-archive-covers.html'] : reader ? ['gray-archive-reader.html','gray-archive-typeset.html','gray-archive-continuous.html'] : motion ? ['gray-archive-motion.html','gray-archive-background.html','gray-archive-phases.html','gray-archive-baseline.html'] : ['gray-archive-route.html'];
if (!output || !allowed.includes(path.basename(output))) throw Error('Specify ' + allowed.join(' or '));
// A bounded reading viewport keeps sticky navigation and actual scroll progress usable in auto-sized embeds.
const focus = path.basename(output)==='gray-archive-continuous.html' ? ' data-start="ga-offset"' : path.basename(output)==='gray-archive-typeset.html' ? ' data-start="ga-dimensions"' : '';
const stage = reader ? '<div id="ga-reader-stage"' + focus + ' role="region" aria-label="灰域档案长文阅读">' + markup + '</div>' : markup;
const mathCss = reader ? read('katex/katex.min.css').replace(/fonts\/[\w-]+\.woff2/g, file =>
  'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname,'../design','katex',file)).toString('base64')) : '';
// The v0.6 demo replaces the seven static thumbnails with the drawing functions.
const scripts = covers ? require('./build-covers.cjs').js.map(read) : [];
const embedArt = file => {
  if (covers && !['art/map-bg.webp','art/diagram.webp','art/route-study.webp'].includes(file)) return file;
  return 'data:image/webp;base64,' + fs.readFileSync(path.join(__dirname,'../design',file)).toString('base64');
};
// Reuse the image already in the markup for both the sample catalog and the reader.
const scriptsText = [read('shared/dialog.js'),...scripts,reader?read('blog/reader.js'):'',read('shared/catalog.js'),read('blog/proposal.js'),motion?read('shared/motion.js'):''].join('\n')
  .replaceAll("'art/diagram.webp'", "document.querySelector('#gray-archive-preview .ga-figure img').src");
let fragment = [stage, '<style>', read('shared/proposal.css').replaceAll('../art/','art/'),motion?read('shared/motion.css'):'',mathCss,reader?read('blog/reader.css'):'',covers?read('blog/cover-preview.css'):'',
  read('shared/sheet.css'),'</style>', '<script>',scriptsText,'</script>'].join('\n')
  .replace(/art\/[\w-]+\.webp/g,embedArt);
async function pack(){
  // Only the old self-contained reader with all seven thumbnails needs a smaller WebP.
  if (Buffer.byteLength(fragment)>1000000) {
    const sharp=require('node:module').createRequire(path.join(__dirname,'../server/package.json'))('sharp');
    const file='art/diagram.webp';
    const image=await sharp(path.join(__dirname,'../design',file)).webp({quality:88,effort:5}).toBuffer();
    fragment=fragment.replace(embedArt(file),'data:image/webp;base64,'+image.toString('base64'));
  }
  if (fragment.includes('\\n') || fragment.includes('\\"') || Buffer.byteLength(fragment)>1000000) throw Error('Invalid markup or file size: ' + Buffer.byteLength(fragment));
  fs.writeFileSync(output,fragment);
  console.log(output,Buffer.byteLength(fragment));
}
pack().catch(error=>{console.error(error);process.exitCode=1});
