commands.faces=()=>{
 const faces=db.faces.slice()
 readerSheet('头像和名字',`<form id="profiles">${people.slice(0,2).map((role,i)=>`
  <div class="profile-edit">
   <label class="choose-face">${avatar(i)}<small>换照片</small><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="更换${role}头像" data-face="${i}"></label>
   <label><small>${role}</small><input data-name="${i}" type="text" maxlength="20" aria-label="${role}名字" autocomplete="off" placeholder="${role}" value="${html(db.names?.[i]||'')}"></label>
  </div>`).join('')}
  ${demo?'<small>头像和名字仅在当前页面预览，刷新后恢复默认。</small>':''}
  <small role="alert"></small><button type="submit" class="solid">${demo?'预览':'保存'}</button>
 </form>`)
 const form=$('#profiles'),submit=form.querySelector('button'),error=form.querySelector('[role=alert]')
 let pending=0
 $$('[data-face]').forEach(el=>el.onchange=async()=>{
  const f=el.files[0];if(!f)return
  el.value='';pending++;submit.disabled=el.disabled=true;error.textContent=''
  let bmp
  try{
   bmp=await createImageBitmap(f)
   const c=document.createElement('canvas'),s=Math.min(bmp.width,bmp.height)
   c.width=c.height=192;c.getContext('2d').drawImage(bmp,(bmp.width-s)/2,(bmp.height-s)/2,s,s,0,0,192,192)
   const i=+el.dataset.face
   faces[i]=c.toDataURL('image/jpeg',.9)
   el.parentElement.querySelector('.face').outerHTML=avatar(i,faces[i])
  }catch{error.textContent='照片未能打开，请选择另一张图片。'}
  finally{bmp?.close();el.disabled=false;submit.disabled=--pending>0}
 })
 form.onsubmit=async e=>{
  e.preventDefault()
  if(pending||submit.disabled)return
  const names=$$('[data-name]').map(input=>input.value.trim())
  if(demo)Object.assign(db,{faces,names})
  else{
   submit.disabled=true
   const ok=await save(false,data=>Object.assign(data,{faces,names}))
   submit.disabled=false
   if(!ok){saveError('资料未保存');return}
  }
  for(let i=0;i<2;i++)$('[data-act="person:'+i+'"]').innerHTML=identity(i)
  closeSheet()
 }
}
if(demo){
 // Keep the original entry points, but never register upload, preview or import handlers.
 commands.add=commands.paste=commands.exportInfo=()=>menu('仅限样书','<p>添加书籍、导入读书笔记和导出共读记录仅在自部署版可用。</p><small>这里可以划线、写批注、体验预设回复。试读记录仅保存在本机浏览器。</small>')
}
