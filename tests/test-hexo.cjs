const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {buildPublic}=require('../theme/render.cjs');
const {importHexo}=require('../theme/content.cjs');
const root=path.resolve(__dirname,'..');
const host=path.resolve(process.env.GRAY_HEXO||path.join(root,'../blog'));
async function check(){
  const hexoModule=require.resolve('hexo',{paths:[host,root]});
  const Hexo=require(hexoModule);
  // Use the installed Hexo in the disposable project without a second npm install.
  process.env.NODE_PATH=[path.dirname(path.dirname(require.resolve('hexo/package.json',{paths:[host,root]}))),process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
  require('node:module').Module._initPaths();
  const temp=path.join(root,'.gray');fs.mkdirSync(temp,{recursive:true});
  const fixture=fs.mkdtempSync(path.join(temp,'hexo-'));
  function write(file,body){const dest=path.join(fixture,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,body)}
  write('_config.yml','title: 实际站名\ngray_legacy_dir: old-public\ntheme: gray-archive\nurl: https://example.org/blog/\nroot: /blog/\npost_asset_folder: true\n');
  write('package.json','{"name":"test-site","hexo":{"version":"8.1.1"}}');
  write('themes/gray-archive/_config.yml','# test');
  write('themes/gray-archive/scripts/gray.js',fs.readFileSync(path.join(root,'scripts/gray.js'),'utf8').replaceAll('../theme/',root.replaceAll('\\','/')+'/theme/'));
  write('source/_posts/hello.md','---\ntitle: 真实文章\ndate: 2024-05-01\ncategories: 开发\ntags: [公式, 记录]\npriority: 3\ncover: first.webp\n---\n\n## 内容\n\n正文 $x^2$\n\n![资源](first.webp)\n\n<figure><img alt="来自正文" src="first.webp"><figcaption>图注</figcaption></figure>\n\n~~~html\n<img src="first.webp">\n~~~');
  write('source/_posts/hello/first.webp',fs.readFileSync(path.join(root,'design/art/map.webp')));
  write('source/_posts/hidden.md','---\ntitle: secret-title\npassword: secret-code\n---\nexcluded');
  write('source/_posts/hidden/private.png','excluded');
  write('source/_drafts/unlisted.md','---\ntitle: excluded\n---\nexcluded');
  write('source/_posts/no-header.md','excluded');
  write('source/_posts/disabled.md','---\ntitle: excluded\npublished: false\n---\nexcluded');
  write('source/_posts/later.md','---\ntitle: excluded\ndate: 2099-01-01\n---\nexcluded');
  write('source/private.txt','excluded');
  process.env.GRAY_POST_TEST_FIXTURE='review-only-one-use-test';
  write('source/_posts/protected.md','---\ntitle: 保密样本\nid: protected\ndate: 2024-05-01\nencrypt: gray-v1\npassword_env: GRAY_POST_TEST_FIXTURE\npassword_hint: 公开提示\ndescription: SUPPRESSED_DESCRIPTION\ntags: [SUPPRESSED_TAG]\ncover: secret.webp\n---\n## SUPPRESSED_HEADING\n\nSUPPRESSED_BODY $x^2$ ![SUPPRESSED_ALT](secret.webp)');
  write('source/_posts/protected/secret.webp',fs.readFileSync(path.join(root,'design/art/diagram.webp')));
  write('source/_posts/broken.md','---\ntitle: SUPPRESSED_BROKEN\npassword_env: GRAY_POST_TEST_FIXTURE\n---\nSUPPRESSED_CLOSED');
  write('old-public/2024/05/01/hello/index.html','<title>真实文章 · 旧站</title><h2 id="旧章节">内容</h2>');
  write('old-public/2024/05/01/protected/index.html','<title>保密样本</title><h2 id="SUPPRESSED_HEADING">已隐藏</h2>');
  const hexo=new Hexo(fixture,{silent:true});
  await hexo.init();
  hexo.extend.renderer.register('md','html',data=>data.text,true);
  await hexo.load();
  const routes=hexo.route.list();
  assert(routes.includes('catalog.js'));assert.equal(routes.filter(r=>r.startsWith('posts/')).length,2);
  assert.equal(routes.filter(r=>r.startsWith('media/')).length,1);
  assert(!routes.some(r=>/private|studio|author/.test(r)));
  const read=async n=>{const bytes=[];for await(const chunk of hexo.route.get(n))bytes.push(Buffer.from(chunk));return Buffer.concat(bytes).toString()};
  const catalog=await read('catalog.js');assert.match(catalog,/真实文章/);assert.match(catalog,/实际站名/);
  const index=await read('search.json');
  assert(!/excluded|secret-/.test(catalog+index));assert(!catalog.includes('正文'));assert(index.includes('正文'));
  assert(!index.includes('protected'));assert.match(catalog,/公开提示/);assert.match(catalog,/\/blog\/posts\/protected\//);
  assert(routes.includes('sealed/protected.json')&&routes.includes('blog/unlock.js'));
  for(const name of routes){
    assert(!/SUPPRESSED_|GRAY_POST_TEST_FIXTURE|review-only-one-use-test|secret\.webp/.test(name+await read(name)),name);
  }
  const {posts}=importHexo(fixture,{allowSealed:true}),sealed=posts.find(p=>p.sealed);
  const thumbnail=await read('art/protected/protected.svg');
  assert.match(thumbnail,/opacity="\.64"/);assert(!thumbnail.includes(sealed.image.src));
  assert.match(thumbnail,/data:image\/webp;base64|feGaussianBlur/);
  const fallback=require('../theme/locked-cover.cjs').fallback(sealed);
  assert.match(fallback,/feGaussianBlur stdDeviation="15"/);assert.match(fallback,/opacity="\.64"/);
  assert(!fallback.includes(sealed.image.src));
  assert(!importHexo(fixture).posts.some(p=>p.id==='protected'));
  assert.throws(()=>buildPublic([sealed],{},{}),/缺少构建口令/);
  const sealedSite=buildPublic([sealed]);assert(![...sealedSite.keys()].some(n=>n.startsWith('media/')));
  const envelope=JSON.parse(await read('sealed/protected.json'));
  assert.notEqual(envelope.salt,JSON.parse(sealedSite.get('sealed/protected.json')).salt);
  const {pbkdf2Sync,createDecipheriv}=require('node:crypto');
  const decode=s=>Buffer.from(s,'base64');
  const key=pbkdf2Sync(process.env.GRAY_POST_TEST_FIXTURE,decode(envelope.salt),600000,32,'sha256');
  function decrypt(id){
    const d=createDecipheriv('aes-256-gcm',key,decode(envelope.iv)),data=decode(envelope.data);
    d.setAuthTag(data.subarray(-16));d.setAAD(Buffer.from('gray-v1/'+id));
    return Buffer.concat([d.update(data.subarray(0,-16)),d.final()]).toString();
  }
  const plain=decrypt('protected');assert.match(plain,/SUPPRESSED_BODY/);assert.match(plain,/data-sealed-cover/);assert.match(plain,/data:image\/webp;base64,/);
  assert.throws(()=>decrypt('different-id'));
  const page=await read(routes.find(n=>n.startsWith('posts/')&&!n.includes('protected')));
  for(const file of ['shared/dialog.js','shared/sheet.css']){
    assert(routes.includes(file));assert(page.includes('"/blog/'+file+'"'));
  }
  assert.match(page,/<figure><img [^>]+src="\/blog\/media\/[^\"]+" alt="来自正文"><figcaption>图注<\/figcaption><\/figure>/);
  assert.match(page,/&lt;img src=&quot;first.webp&quot;&gt;/);
  assert.match(page,/data-legacy-anchor="旧章节"/);
  const alias=await read('2024/05/01/hello/index.html');
  assert.match(alias,/href="\/blog\/posts\/post-[a-f0-9]+\/"/);assert.match(alias,/src="\/blog\/blog\/legacy.js"/);
  assert.match(await read('blog/legacy.js'),/location\.search\+location\.hash/);
  assert(!routes.includes('2024/05/01/protected/index.html'));
  assert.match(page,/class="katex"/);assert.match(page,/src="\/blog\/media\//);assert(!page.includes('author-preview'));
  await hexo.exit();
  console.log('Hexo generated',routes.length,'allowlisted routes in an isolated project');
  if(process.env.GRAY_HEXO){
    const {posts,skipped}=importHexo(host);const site=buildPublic(posts);
    console.log('Read-only compatibility build:',posts.length,'eligible,',skipped.length,'excluded,',site.size,'routes');
    console.log('Home / catalog / search bytes:',...['index.html','catalog.js','search.json'].map(n=>Buffer.byteLength(site.get(n))));
  }
}
check();
