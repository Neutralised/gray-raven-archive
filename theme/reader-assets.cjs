// Compile only the fixed reader template. Catalog, account state and post HTML stay separate.
const {createHash}=require('node:crypto');
const {hash}=require('./content.cjs');
const palette=`(()=>{let p;try{p=localStorage.getItem('gray-archive.appearance')}catch{}document.documentElement.dataset.palette=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light'})()`;
function readerAssets(template,assets){
  const files=new Map();
  function bundle(name,bytes){
    const [stem,ext]=name.split('.');
    const file=`shared/${stem}.${hash(bytes).slice(0,24)}.${ext}`;
    files.set(file,Buffer.from(bytes));return file;
  }
  const map=bundle('map.webp',assets.get('art/map-bg.webp'));
  const css=[],before=[],after=[];
  const catalog='<script defer src="catalog.js"></script>';
  const end=template.indexOf('</head>');
  let scripts=before;
  const head=template.slice(0,end).replace(/<link rel="stylesheet" href="([^"]+)">|<script(?: defer)? src="([^"]+)"><\/script>/g,(tag,style,script)=>{
    if(tag===catalog){scripts=after;return tag}
    const source=assets.get(style||script);
    if(!source)throw Error('Missing reader asset: '+(style||script));
    if(style){
      let text=source.toString();
      if(style==='shared/vendor/katex.min.css')text=text.replaceAll('url(fonts/','url(vendor/fonts/');
      css.push(text.replaceAll('../art/map-bg.webp',map.slice('shared/'.length)));
    }else scripts.push(source.toString());
    return '';
  });
  if(!head.includes(catalog)||!head.includes("script-src 'self';")||!before.length||!after.length||!css.length)throw Error('Unexpected reader template');
  const digest=createHash('sha256').update(palette).digest('base64');
  const tags=[`<link rel="stylesheet" href="${bundle('reader.css',css.join('\n'))}">`,
    `<script defer src="${bundle('reader.js',before.join('\n;\n'))}"></script>`,catalog,
    `<script defer src="${bundle('navigation.js',after.join('\n;\n'))}"></script>`];
  const shell=head.replace("script-src 'self';",`script-src 'self' 'sha256-${digest}';`)
    .replace('<title>',`<script>${palette}</script>\n  <title>`)
    .replace(catalog,tags.join('\n  ')).replace(/^[ \t]+\r?\n/gm,'')+template.slice(end);
  return {shell,files};
}
module.exports={readerAssets};
