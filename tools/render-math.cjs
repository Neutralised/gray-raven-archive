// Rebuild the four preview expressions with the KaTeX installed in a Hexo project.
// Run from the preview project: node tools/render-math.cjs ../blog
const fs = require('node:fs');
const path = require('node:path');
const entry = require.resolve('katex', { paths: [path.resolve(process.argv[2] || '.')] });
const katex = require(entry);
const dist = path.dirname(entry);
const assets = path.join(__dirname,'../design','katex');
const page = path.join(__dirname,'../design','reading-preview.html');
const source = fs.readFileSync(page, 'utf8');
// Only replace marked samples. Dollar signs in code listings and ordinary prose stay literal.
const markup = source.replace(/(<!-- (\${1,2})([^$]+)\2 -->)[\s\S]*?<!-- \/tex -->/g,
  (_, marker, delimiter, tex) => marker + katex.renderToString(tex.trim(), {
    displayMode: delimiter === '$$', output: 'htmlAndMathml', throwOnError: true, trust: false
  }) + '<!-- /tex -->');
if (!markup.includes('class="katex-display"')) throw Error('Missing display math in the sample');

// Only the faces used by this sample go into the standalone review. A full blog uses the full distribution.
const fonts = new Set(['KaTeX_Main-Regular.woff2', 'KaTeX_Math-Italic.woff2', 'KaTeX_Size1-Regular.woff2']);
const license = fs.readFileSync(path.join(dist, '..', 'LICENSE'), 'utf8');
const css = fs.readFileSync(path.join(dist, 'katex.min.css'), 'utf8')
  .replace(/@font-face\{([^}]+)src:url\(fonts\/([\w-]+\.woff2)\)[^}]*\}/g, (_, descriptors, font) =>
    fonts.has(font) ? `@font-face{${descriptors}src:url(fonts/${font}) format("woff2")}` : '')
  .replace('body{counter-reset:', '#gray-archive-preview .ga-reader{counter-reset:');
if (Array.from(css.matchAll(/url\(/g)).length !== fonts.size) throw Error('Unexpected KaTeX stylesheet');
fs.mkdirSync(path.join(assets,'fonts'), {recursive:true});
for (const font of fonts) fs.copyFileSync(path.join(dist,'fonts',font), path.join(assets,'fonts',font));
fs.writeFileSync(path.join(assets,'katex.min.css'), `/* KaTeX ${katex.version} · preview fonts and scoped counter reset\n${license}*/\n${css}`);
fs.writeFileSync(page, markup);
console.log('Typeset with KaTeX', katex.version, '—', markup.match(/class="katex"/g).length, 'expressions');
