// All paths derive from the configured publication root, never the request Host.
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function icons(root='/'){
  return `<link rel="icon" href="${root}favicon.ico" sizes="16x16 32x32 48x48">
  <link rel="icon" href="${root}art/favicon.svg" type="image/svg+xml" sizes="any">
  <link rel="apple-touch-icon" href="${root}art/apple-touch-icon.png">
  <meta name="theme-color" content="#eaf1f8">`;
}
function publication(root,title,origin){
  if(origin&&(!/^https?:\/\//.test(origin)||new URL(origin).origin!==origin))throw Error('请提供不带路径的站点源地址');
  const urls=[];
  function head(page,path,description,cover){
    const url=origin&&origin+path;
    if(url)urls.push(url);
    const label=page===null?title:page+' · '+title;
    const brief=String(description).replace(/\s+/g,' ').trim().slice(0,160);
    const meta=(name,value)=>`<meta property="og:${name}" content="${escape(value)}">`;
    return [icons(root),`<meta name="description" content="${escape(brief)}">`,meta('type',page===null?'website':'article'),
      meta('site_name',title),meta('title',label),meta('description',brief),
      ...(url?[`<link rel="canonical" href="${escape(url)}">`,meta('url',url),meta('image',origin+(cover||root+'art/apple-touch-icon.png'))]:[])].join('\n  ');
  }
  function index(files){
    if(origin)files.set('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(url=>`\n<url><loc>${escape(url)}</loc></url>`).join('')}\n</urlset>`);
    if(root==='/')files.set('robots.txt','User-agent: *\nDisallow: /studio/\nDisallow: /api/\nDisallow: /account/\nDisallow: /auth/\n'+(origin?`Sitemap: ${origin}/sitemap.xml\n`:''));
  }
  return {head,index};
}
function missing(root,title){
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">${icons(root)}
  <title>页面未找到 · ${escape(title)}</title><link rel="stylesheet" href="${root}shared/missing.css"><script defer src="${root}shared/appearance.js"></script></head>
  <body><main><a class="brand" href="${root}"><img src="${root}art/favicon.svg" width="32" height="32" alt="">${escape(title)}</a>
  <div><b aria-hidden="true">404</b><section><small>404　/　PAGE NOT FOUND</small><h1>没有找到这一页</h1>
  <p>链接可能已经变更。可以回到首页，或者在归档中查找文章。</p><nav><a href="${root}">返回首页 →</a><a href="${root}#archive">浏览归档 →</a></nav></section></div></main></body></html>`;
}
module.exports={icons,publication,missing};
