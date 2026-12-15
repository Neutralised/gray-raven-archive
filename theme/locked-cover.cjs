const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const covers=require('../design/shared/covers.js');
const template=fs.readFileSync(path.join(__dirname,'../design/art/protected.svg'),'utf8');
const width=160,height=60,sigma=2.5;
function compose(background,light=false){
  return template.replace('#f7fcff',light?'#102a3e':'#f7fcff').replace('<!-- blurred background -->',()=>background);
}
function generated(post){
  return covers.svg({cover_id:post.id,cover_type:post.style,category:post.category,tags:post.tags},{compact:true});
}
// Dependency-free static fallback. Only generated geometry may be embedded in an SVG filter.
function fallback(post){
  const art=generated(post).replace(/^<svg[^>]*><title>.*?<\/title>/,'').replace(/<\/svg>$/,'');
  return compose(`<defs><filter id="fog"><feGaussianBlur stdDeviation="${sigma*960/width}"/></filter></defs>`+
    '<g filter="url(#fog)" transform="translate(-48 -18) scale(1.1)">'+art+'</g>');
}
async function lockedCover(post){
  try{
    const sharp=createRequire(path.join(__dirname,'../server/package.json'))('sharp');
    // Never embed an uploaded image or its address. The output contains only newly encoded, blurred pixels.
    const input=post.style==='custom'&&post.image?Buffer.from(post.image.src.split(',')[1],'base64'):Buffer.from(generated(post));
    const pixels=await sharp(input,{limitInputPixels:16000000,failOn:'warning'}).autoOrient()
      .resize(width,height,{fit:'cover'}).flatten({background:'#30485b'}).toColourspace('srgb').blur(sigma).raw().toBuffer();
    let light=0;
    for(let y=20;y<40;y++)for(let x=70;x<90;x++){
      const i=(y*width+x)*3;light+=.213*pixels[i]+.715*pixels[i+1]+.072*pixels[i+2];
    }
    const blur=await sharp(pixels,{raw:{width,height,channels:3}}).webp({quality:88}).toBuffer();
    return compose('<image width="960" height="360" href="data:image/webp;base64,'+blur.toString('base64')+'"/>',light/400>145);
  }catch{
    // Missing optional decoder or an unreadable image must never expose the input.
    return fallback(post);
  }
}
module.exports={lockedCover,fallback};
