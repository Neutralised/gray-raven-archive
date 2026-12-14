// Standalone authoring prototype. No author resources are added to the blog shell.
const fs = require('node:fs');
const path = require('node:path');
const file = name => path.join(__dirname,'../design',name);
const read = name => fs.readFileSync(file(name), 'utf8');
function vendor(folder) {
  const paths=[path.resolve(folder)];
  const md=path.dirname(require.resolve('markdown-it/package.json',{paths}));
  const tex=path.dirname(require.resolve('katex',{paths}));
  const lib='shared/vendor/';
  fs.mkdirSync(file(lib+'fonts'),{recursive:true});
  const copy=(src,target)=>fs.copyFileSync(src,file(lib+target));
  copy(path.join(md,'dist/markdown-it.min.js'),'markdown-it.min.js');
  copy(path.join(md,'LICENSE'),'markdown-it.LICENSE');
  copy(path.join(tex,'katex.min.js'),'katex.min.js');
  copy(path.join(tex,'../LICENSE'),'katex.LICENSE');
  const css=fs.readFileSync(path.join(tex,'katex.min.css'),'utf8')
    .replace(/@font-face\{([^}]+)src:url\(fonts\/([\w-]+\.woff2)\)[^}]*\}/g, (_,face,name)=>{
      const source=path.join(tex,'fonts',name);
      const shared=file('katex/fonts/'+name);
      const reuse=fs.existsSync(shared) && fs.readFileSync(source).equals(fs.readFileSync(shared));
      if (!reuse) copy(source,'fonts/'+name);
      return `@font-face{${face}src:url(${reuse?'../../katex/':''}fonts/${name}) format("woff2")}`;
    });
  fs.writeFileSync(file(lib+'katex.min.css'),css);
}
function build() {
  const template=read('reading-preview.html').replaceAll('\r\n','\n');
  const piece=(start,end)=>{
    const from=template.indexOf(start), to=template.indexOf(end,from);
    if (from===-1 || to===-1) throw Error('Missing template element '+start);
    return template.slice(from,to).trim();
  };
  return read('author/template.html').replaceAll('\r\n','\n')
    .replace('    <!-- management -->',()=>read('author/manager.html').replaceAll('\r\n','\n').trimEnd())
    .replace('<!-- original article -->',()=>piece('<template id="ga-entry-layers"','<template id="ga-browse-controls"')
      .replace(/<!-- (\$[^>]+) -->[\s\S]*?<!-- \/tex -->/g,(_,tex)=>tex))
    .replace('<!-- sky -->',piece('<div class="ga-sky"','<header class="ga-masthead"'))
    .replace('<!-- brand -->',piece('<a class="ga-brand"','<nav class="ga-navigation"').replace('#ga-home-title','site-preview.html'))
    .replace('<!-- motion -->',piece('<button class="ga-motion-toggle"','<button class="ga-search-button'));
}
if (require.main===module) {
  if(process.argv[2]) vendor(process.argv[2]);
  fs.writeFileSync(file('author-preview.html'),build());
}
module.exports={build};
