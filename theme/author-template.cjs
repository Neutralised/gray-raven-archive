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
  for(const slot of ['catalog','editor','management','original article','sky','brand','motion']){
    if(shell.split(`<!-- ${slot} -->`).length!==2)throw Error('Invalid studio slot '+slot);
  }
  return shell
    .replace('<!-- catalog -->',online?'<link rel="stylesheet" href="author/online.css">':'<script defer src="shared/catalog.js"></script>')
    .replace('<!-- editor -->',(online?'<script defer src="author/online.js"></script>\n  ':'')+'<script defer src="author/editor.js"></script>')
    .replace('    <!-- management -->',()=>(online?read('author/online.html')+'\n':'')+read('author/manager.html').replaceAll('\r\n','\n').trimEnd())
    .replace('<!-- original article -->',()=>online?'':piece('<template id="ga-entry-layers"','<template id="ga-browse-controls"')
      .replace(/<!-- (\$[^>]+) -->[\s\S]*?<!-- \/tex -->/g,(_,tex)=>tex))
    .replace('<!-- sky -->',piece('<div class="ga-sky"','<header class="ga-masthead"'))
    .replace('<!-- brand -->',piece('<a class="ga-brand"','<nav class="ga-navigation"').replace('#ga-home-title','site-preview.html'))
    .replace('<!-- motion -->',piece('<button class="ga-motion-toggle"','<button class="ga-search-button'));
}
module.exports={build};
