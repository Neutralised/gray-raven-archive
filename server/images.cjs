// Only used by HTTP uploads. Local Hexo builds and reading pages never load the codec.
const {imageData,hash}=require('../theme/content.cjs');
const {check}=require('./store.cjs');
let active=0;
function staticPng(bytes){
  for(let offset=8;offset+12<=bytes.length;){
    const kind=bytes.toString('latin1',offset+4,offset+8);
    if(kind==='acTL')return false;
    offset+=12+bytes.readUInt32BE(offset);
    if(kind==='IEND')return offset===bytes.length;
  }
  return false;
}
async function decode(src,avatar=false,crop){
  const invalid=avatar?'请上传裁剪后的 256 × 256 PNG 头像':'请上传 2 MiB 以内的静态 PNG、JPEG 或 WebP 图片';
  check(typeof src==='string'&&src.length<=(avatar?400000:2800000),invalid,400);
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(src);
  check(match&&(!avatar||match[1]==='png'),invalid,400);
  const input=Buffer.from(match[2],'base64');
  check(imageData(input)?.src===src,invalid,400);
  if(match[1]==='png')check(staticPng(input),'请上传完整的静态 PNG 图片',400);
  check(active<2,'正在处理其他图片，请稍后重试',429);
  const sharp=require('sharp');
  active++;
  try{
    const image=sharp(input,{failOn:'warning',limitInputPixels:avatar?65536:16000000});
    const {format,width,height,pages}=await image.metadata();
    check(format===match[1]&&(!pages||pages===1)&&width<=8192&&height<=8192,invalid,400);
    if(crop)check(format==='jpeg'&&width===crop[0]&&height===crop[1],'背景图片尺寸不符，请重新裁剪。',400);
    if(avatar)check(width===256&&height===256,invalid,400);
    // Decode the complete image, bake EXIF orientation into pixels, strip metadata and encode afresh.
    const bytes=await image.autoOrient().toFormat(format,format==='png'?{}:{quality:90}).toBuffer();
    check(bytes.length<=2*1024*1024,'图片处理后超过 2 MiB，请缩小图片后重试',413);
    return bytes;
  }catch(error){
    if(error.status)throw error;
    check(false,avatar?invalid:'图片损坏或超过 1600 万像素，请更换图片',400);
  }finally{active--}
}
async function uploadImage(image){return imageData(await decode(image?.src))}
async function croppedAvatar(id,src,prefix){
  if(src===null)return null;
  const data=await decode(src,true);
  return {data,url:prefix+'avatars/'+id+'/'+hash(data)+'.png'};
}
async function croppedBackground({wide,tall}){
  const landscape=await decode(wide,false,[1600,900]);
  const portrait=await decode(tall,false,[900,1600]);
  return {wide:landscape,tall:portrait,version:hash(hash(landscape)+hash(portrait))};
}
module.exports={uploadImage,croppedAvatar,croppedBackground};
