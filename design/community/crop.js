// Loaded on demand. The original image and any embedded metadata stay on the device.
export function cropAvatar(root,user,{sheet,api,avatar}){
  let bitmap,request=0;
  const release=()=>{request++;bitmap?.close();bitmap=null};
  return sheet(root,{title:'更换头像',confirm:'保存头像',content:`
    <div class="gu-crop">
      <div class="gu-frame">
        <div data-current-avatar></div>
        <canvas width="256" height="256" tabindex="0" aria-label="裁剪预览，拖动或用方向键调整位置" hidden></canvas>
      </div>
      <div class="gu-crop-tools">
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="选择头像文件">
        <div class="gu-buttons"><button type="button" class="aw-btn" data-pick autofocus>选择图片</button>
          <button type="button" class="aw-btn" data-default>恢复默认</button></div>
        <p>支持 JPG、PNG、WebP，最大 10 MiB。</p>
        <label>缩放 <output>100%</output><input type="range" min="100" max="400" step="1" value="100" disabled aria-label="缩放头像"></label>
        <p data-crop-help>选择图片后，可拖动或用方向键调整位置。</p>
      </div>
    </div>`,
    setup(form){
      const find=s=>form.querySelector(s),canvas=find('canvas'),ctx=canvas.getContext('2d');
      const input=find('[type=file]'),zoom=find('[type=range]'),output=find('output');
      const preview=find('[data-current-avatar]'),reset=find('[data-default]');
      const save=find('[type=submit]'),error=find('.gs-error'),help=find('[data-crop-help]');
      form.classList.add('gu-crop-form');
      preview.append(avatar(user));save.disabled=true;reset.disabled=!user.avatar;
      let cx,cy,drag,restoreDefault=false;
      // Store the crop centre in source pixels so resizing the dialog cannot shift the selection.
      const side=()=>Math.min(bitmap.width,bitmap.height)*100/zoom.valueAsNumber;
      function paint(){
        const length=side(),half=length/2;
        cx=Math.max(half,Math.min(bitmap.width-half,cx));
        cy=Math.max(half,Math.min(bitmap.height-half,cy));
        ctx.clearRect(0,0,256,256);ctx.imageSmoothingQuality='high';
        ctx.drawImage(bitmap,cx-half,cy-half,length,length,0,0,256,256);
        output.value=zoom.value+'%';
      }
      function move(dx,dy){
        const scale=side()/canvas.getBoundingClientRect().width;
        cx-=dx*scale;cy-=dy*scale;paint();
      }
      zoom.oninput=paint;
      canvas.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0)return;
        canvas.setPointerCapture(e.pointerId);drag=e;
      };
      canvas.onpointermove=e=>{
        if(!drag||drag.pointerId!==e.pointerId)return;
        move(e.clientX-drag.clientX,e.clientY-drag.clientY);drag=e;
      };
      canvas.onlostpointercapture=()=>{drag=null};
      canvas.onkeydown=e=>{
        const by=e.shiftKey?12:2;
        const offsets={ArrowLeft:[-by,0],ArrowRight:[by,0],ArrowUp:[0,-by],ArrowDown:[0,by]};
        if(Object.hasOwn(offsets,e.key)){e.preventDefault();move(...offsets[e.key])}
      };
      reset.onclick=()=>{
        release();drag=null;error.textContent='';
        preview.replaceChildren(avatar({...user,avatar:null}));
        preview.hidden=false;canvas.hidden=zoom.disabled=reset.disabled=true;
        restoreDefault=Boolean(user.avatar);
        zoom.value='100';output.value='100%';save.disabled=!restoreDefault;
        help.textContent='默认头像会随昵称首字更新。';
      };
      find('[data-pick]').onclick=()=>input.click();
      input.onchange=async()=>{
        const file=input.files[0];input.value='';if(!file)return;
        const ticket=++request;
        save.disabled=true;error.textContent='';
        try{
          if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)
            throw Error('请选择 10 MiB 以内的 JPG、PNG 或 WebP 图片。');
          const image=await createImageBitmap(file).catch(()=>{throw Error('图片无法读取，请重新选择。')});
          if(ticket!==request||!form.isConnected){image.close();return}
          if(image.width*image.height>32000000){image.close();throw Error('图片超过 3200 万像素，请缩小后再试。')}
          bitmap?.close();bitmap=image;restoreDefault=false;drag=null;cx=image.width/2;cy=image.height/2;
          preview.hidden=true;canvas.hidden=zoom.disabled=reset.disabled=save.disabled=false;
          zoom.value='100';paint();
          help.textContent='拖动图片或按方向键调整位置。仅上传裁剪后的 256 × 256 像素头像。';
        }catch(e){if(ticket===request){error.textContent=e.message;save.disabled=!bitmap&&!restoreDefault}}
      };
    },
    async submit(_,form){
      // Keep the selection consistent with the image that is being saved.
      const dialog=form.closest('dialog'),panel=dialog.querySelector('.gs-panel');
      const hold=e=>{e.preventDefault();e.stopImmediatePropagation()};
      dialog.addEventListener('cancel',hold,true);panel.inert=true;
      try{return await api('avatar',{image:bitmap?form.querySelector('canvas').toDataURL('image/png'):null})}
      finally{panel.inert=false;dialog.removeEventListener('cancel',hold,true)}
    }
  }).finally(release);
}
