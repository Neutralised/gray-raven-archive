// Loaded on demand. The original image and any embedded metadata stay on the device.
export function cropAvatar(root,user,{sheet,api,avatar}){
  return cropImage(root,user,{sheet,api,avatar});
}
export function cropBackground(root,{sheet,api}){
  return cropImage(root,null,{sheet,api});
}
function cropImage(root,user,{sheet,api,avatar}){
  const archive=!user,version=root.dataset.background;
  const custom=archive?!!version:!!user.avatar;
  const views=archive?[{w:1600,h:900},{w:900,h:1600}]:[{w:256,h:256}];
  let bitmap,request=0,view=views[0];
  function draw(target,{w,h,x,y,scale}){
    const ctx=target.getContext('2d');
    ctx.clearRect(0,0,target.width,target.height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,x-w*scale/2,y-h*scale/2,w*scale,h*scale,0,0,target.width,target.height);
  }
  const release=()=>{request++;bitmap?.close();bitmap=null};
  return sheet(root,{title:archive?'时间线背景':'更换头像',confirm:archive?'保存背景':'保存头像',content:`
    <div class="gu-crop">
      <div class="gu-frame">
        <div data-current-avatar></div>
        <canvas width="256" height="256" tabindex="0" aria-label="裁剪预览，拖动或用方向键调整位置" hidden></canvas>
      </div>
      <div class="gu-crop-tools">
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="选择图片文件">
        <div class="gu-buttons"><button type="button" class="aw-btn" data-pick autofocus>选择图片</button>
          <button type="button" class="aw-btn" data-default>恢复默认</button></div>
        <p>支持 JPG、PNG、WebP，最大 10 MiB。</p>
        ${archive?`<div class="gu-buttons"><button type="button" class="aw-btn" data-shape="0">横屏 16∶9</button><button type="button" class="aw-btn" data-shape="1">竖屏 9∶16</button></div>`:''}
        <label>缩放 <output>100%</output><input type="range" min="100" max="400" step="1" value="100" disabled aria-label="缩放图片"></label>
        <p data-crop-help>选择图片后，可拖动或用方向键调整位置。</p>
      </div>
    </div>`,
    setup(form){
      const find=s=>form.querySelector(s),canvas=find('canvas');
      const input=find('[type=file]'),zoom=find('[type=range]'),output=find('output');
      const preview=find('[data-current-avatar]'),reset=find('[data-default]');
      const save=find('[type=submit]'),error=find('.gs-error'),help=find('[data-crop-help]');
      form.classList.add('gu-crop-form');
      save.disabled=true;reset.disabled=!custom;
      let drag,restoreDefault=false;
      function paint(){
        output.value=zoom.value+'%';
        if(!bitmap)return;
        view.zoom=zoom.valueAsNumber;
        view.scale=Math.min(bitmap.width/view.w,bitmap.height/view.h)*100/view.zoom;
        const dx=view.w*view.scale/2,dy=view.h*view.scale/2;
        view.x=Math.max(dx,Math.min(bitmap.width-dx,view.x));
        view.y=Math.max(dy,Math.min(bitmap.height-dy,view.y));
        draw(canvas,view);
      }
      function shape(index){
        view=views[index];drag=null;
        if(archive){
          form.classList.add('gu-landscape');form.toggleAttribute('data-tall',index===1);
          for(const b of form.querySelectorAll('[data-shape]')){
            b.setAttribute('aria-pressed',String(+b.dataset.shape===index));b.onclick=()=>shape(+b.dataset.shape);
          }
          canvas.width=view.w/2;canvas.height=view.h/2;
          if(version&&!restoreDefault&&!bitmap){
            const image=new Image();image.alt='当前背景';
            image.src=new URL('../backgrounds/'+version+'/'+(index?'tall':'wide')+'.jpg',import.meta.url);
            preview.replaceChildren(image);
          }else preview.textContent='默认背景';
        }else preview.replaceChildren(avatar(restoreDefault?{...user,avatar:null}:user));
        zoom.value=bitmap?view.zoom:100;paint();
      }
      shape(0);
      function move(dx,dy){
        if(!bitmap)return;
        const scale=view.w*view.scale/canvas.getBoundingClientRect().width;
        view.x-=dx*scale;view.y-=dy*scale;paint();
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
        preview.hidden=false;canvas.hidden=zoom.disabled=reset.disabled=true;
        restoreDefault=custom;shape(0);
        zoom.value='100';output.value='100%';save.disabled=!restoreDefault;
        help.textContent=archive?'保存后恢复渐变三角面与等高线。':'默认头像会随昵称首字更新。';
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
          bitmap?.close();bitmap=image;restoreDefault=false;drag=null;
          for(const v of views)Object.assign(v,{x:image.width/2,y:image.height/2,zoom:100,scale:Math.min(image.width/v.w,image.height/v.h)});
          preview.hidden=true;canvas.hidden=zoom.disabled=reset.disabled=save.disabled=false;
          zoom.value='100';paint();
          help.textContent=archive?'横竖屏可分别拖动、用方向键移动和缩放。仅公开两份裁剪图，蒙层仅用于展示。':'拖动图片或按方向键调整位置。仅上传裁剪后的 256 × 256 像素头像。';
        }catch(e){if(ticket===request){error.textContent=e.message;save.disabled=!bitmap&&!restoreDefault}}
      };
    },
    async submit(_,form){
      // Keep the selection consistent with the image that is being saved.
      const dialog=form.closest('dialog'),panel=dialog.querySelector('.gs-panel');
      const hold=e=>{e.preventDefault();e.stopImmediatePropagation()};
      dialog.addEventListener('cancel',hold,true);panel.inert=true;
      try{
        if(archive){
          if(!bitmap)return await api('background',{version,reset:true});
          const output=document.createElement('canvas');
          const [wide,tall]=views.map(v=>{
            output.width=v.w;output.height=v.h;draw(output,v);
            return output.toDataURL('image/jpeg',.88);
          });
          return await api('background',{version,wide,tall});
        }
        return await api('avatar',{image:bitmap?form.querySelector('canvas').toDataURL('image/png'):null})}
      finally{panel.inert=false;dialog.removeEventListener('cancel',hold,true)}
    }
  }).finally(release);
}
