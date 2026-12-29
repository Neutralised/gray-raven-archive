// Standalone authoring prototype. No author resources are added to the blog shell.
const fs = require('node:fs');
const path = require('node:path');
const file = name => path.join(__dirname,'../design',name);
const read = name => fs.readFileSync(file(name), 'utf8');
function build({online=false}={}) {
  const template=read('reading-preview.html').replaceAll('\r\n','\n');
  const piece=(start,end)=>{
    const from=template.indexOf(start), to=template.indexOf(end,from);
    if (from===-1 || to===-1) throw Error('Missing template element '+start);
    return template.slice(from,to).trim();
  };
  const shell=read('author/template.html').replaceAll('\r\n','\n');
  for(const slot of ['catalog','editor','markdown','management','original article','sky','brand','motion']){
    if(shell.split(`<!-- ${slot} -->`).length!==2)throw Error('Invalid studio slot '+slot);
  }
  const scripts=online?'<link rel="preload" as="fetch" href="/api/library" crossorigin="use-credentials">\n  ':'';
  return shell
    .replace('<script src="shared/appearance.js">',scripts+'<script src="shared/appearance.js">')
    .replace('  <!-- markdown -->',online?'':'  <script defer src="shared/vendor/markdown-it.min.js"></script>\n  <script defer src="shared/markdown.js"></script>')
    .replace('<!-- catalog -->',online?'<link rel="stylesheet" href="author/online.css">':'<script defer src="shared/catalog.js"></script>')
    .replace('<!-- editor -->',(online?'<script defer src="author/online.js"></script>\n  ':'')+'<script defer src="author/editor.js"></script>')
    .replace('    <!-- management -->',()=>(online?read('author/online.html')+'\n':'')+read('author/manager.html').replaceAll('\r\n','\n').trimEnd())
    .replace('<!-- original article -->',()=>online?'':piece('<template id="ga-entry-layers"','<template id="ga-browse-controls"')
      .replace(/<!-- (\$[^>]+) -->[\s\S]*?<!-- \/tex -->/g,(_,tex)=>tex))
    .replace('<!-- sky -->',piece('<div class="ga-sky"','<header class="ga-masthead"'))
    .replace('<!-- brand -->',piece('<a class="ga-brand"','<nav class="ga-navigation"').replace('#ga-home-title','site-preview.html'))
    .replace('<!-- motion -->',piece('<button class="ga-motion-toggle"','<button class="ga-search-button'));
}
// Keep the original script order and CSS cascade. Bundle only fixed, authenticated
// files in a sibling directory so ../art/ and import('./compare.js') still work.
function bundleStudio(html,files,shared){
  const css=[],js=[];
  const head=html.slice(0,html.indexOf('</head>')).replace(/<link rel="stylesheet" href="([^"/][^"]*)">|<script defer src="([^"/][^"]*)"><\/script>/g,(tag,style,script)=>{
    const name=style||script;
    const bytes=files.get(name)||shared(name);
    if(!bytes)throw Error('Unknown studio asset '+name);
    const group=style?css:js;
    group.push(bytes);
    if(group.length>1)return '';
    return style?'<link rel="stylesheet" href="author/workspace.css">':'<script defer src="author/workspace.js"></script>';
  });
  if(!css.length||!js.length)throw Error('Missing studio assets');
  files.set('author/workspace.css',Buffer.from(css.join('\n')));
  files.set('author/workspace.js',Buffer.from(js.join('\n;\n')));
  return head+html.slice(html.indexOf('</head>'));
}
module.exports={build,bundleStudio};
