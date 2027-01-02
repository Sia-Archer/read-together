// Served only by the authenticated shelf, never by the static demo or widget.
commands.add=()=>{
 readerSheet('添加书籍',`<form id="addBook"><div class="bookFields">
  <label class="book-file">${icon('upload')}<b>选择书籍</b><small>TXT · Markdown · EPUB · PDF · DOCX</small><input id="file" aria-label="选择书籍" type="file" accept=".txt,.md,.markdown,.epub,.pdf,.docx"></label>
  <div><label for="title">书名</label><div class="withKeys"><input id="title" placeholder="选择文件后自动识别"></div></div>
  <div><label for="author">作者</label><div class="withKeys"><input id="author" placeholder="自动识别，可补充修改"></div></div>
  <label>放进分组<span class="bookSelect"><select id="book-group"><option value="">暂不分组</option>${db.groups.map(g=>`<option ${group===g?'selected':''}>${html(g)}</option>`).join('')}</select>${icon('down')}</span></label>
  <div class="row"><span>正文预览</span><i></i><span class="bookSelect"><select id="encoding" aria-label="文件编码" hidden><option value="utf-8">UTF-8</option><option value="gb18030">GB18030</option><option value="big5">Big5</option><option value="utf-16le">UTF-16 LE</option><option value="utf-16be">UTF-16 BE</option></select>${icon('down')}</span></div>
  <div class="withKeys"><textarea id="text" rows="3" placeholder="也可以在这里粘贴正文" aria-label="正文"></textarea></div>
  <small id="warn" role="status"></small>
  </div><button type="submit" data-act="import" disabled>加入书架</button></form>`)
 const form=$('#addBook'),file=$('#file'),body=$('#text'),title=$('#title'),author=$('#author'),encoding=$('#encoding'),warn=$('#warn'),done=$('[data-act="import"]')
 for(const field of [title,author,body])keyboardKey(field)
 let bytes,extracted,loading=false,autoTitle='',autoAuthor=''
 const validate=()=>{done.disabled=loading||!body.value.trim()||!title.value.trim()}
 const decode=()=>{
  body.value=new TextDecoder(encoding.value).decode(bytes)
  const lines=body.value.slice(0,1024).split(/\r?\n/)
  if(!title.value||title.value===autoTitle)title.value=autoTitle=lines[0].match(/^#\s+(.+)/)?.[1].trim()||file.files[0].name.replace(/\.[^.]+$/,'')
  if(!author.value||author.value===autoAuthor)author.value=autoAuthor=lines.find(t=>/^作者[：:]/.test(t))?.slice(3).trim()||''
  warn.textContent='如果预览出现乱码，可切换编码。'
  validate()
 }
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return
  if(f.size>52428800||!/\.(txt|md|markdown|epub|pdf|docx)$/i.test(f.name)){warn.textContent='请选择 50 MB 以内的 TXT、Markdown、EPUB、文字层 PDF 或 DOCX。';return}
  loading=file.disabled=true;validate()
  try{
   extracted=null;body.value='';encoding.hidden=true
   if(/\.(epub|pdf|docx)$/i.test(f.name)){
    const r=await fetch('/extract?filename='+encodeURIComponent(f.name),{method:'POST',body:f})
    if(!r.ok){
     warn.textContent=r.status===503?'书房尚未安装文档解析依赖。':'无法提取正文，请检查文件是否加密、损坏或只有扫描图片。'
     return
    }
    extracted=await r.json();body.value=extracted.text
    title.value=autoTitle=extracted.title;author.value=autoAuthor=extracted.author
    form.querySelector('.book-file b').textContent=f.name
    warn.textContent='已提取正文，请确认后保存。';return
   }
   bytes=await f.arrayBuffer()
   form.querySelector('.book-file b').textContent=f.name
   encoding.hidden=false
   const prefix=new Uint8Array(bytes,0,Math.min(2,bytes.byteLength))
   encoding.value=prefix[0]===255&&prefix[1]===254?'utf-16le':prefix[0]===254&&prefix[1]===255?'utf-16be':'utf-8'
   try{new TextDecoder(encoding.value,{fatal:true}).decode(bytes)}catch{encoding.value='gb18030'}
   decode()
  }catch{warn.textContent='未能读取文件，请重新选择。'}
  finally{loading=file.disabled=false;validate()}
 }
 encoding.onchange=decode
 form.oninput=validate
 form.onsubmit=async e=>{
  e.preventDefault()
  if(done.disabled)return
  const b=book(title.value.trim(),author.value.trim()||'佚名',body.value)
  if(extracted&&b.text===extracted.text){b.chapters=extracted.chapters;b.cover=extracted.cover}
  b.group=$('#book-group').value
  loading=true;validate()
  const ok=await save(true,data=>data.books.unshift(b))
  loading=false;validate()
  if(!ok){saveError('书籍未保存');return}
  body.value='';file.value='';bytes=extracted=null
  sectionBook(b)
  const prior=synced.books.find(x=>x.id===b.id)
  if(prior&&prior!==b)sectionBook(prior)
  group=b.group;shelfQuery='';tab=1;focusID=b.id;shelf()
 }
}
function parseNotes(s){
 const records=[],input=s.replace(/[\u2002\u00a0]/g,' ').replace(/\*\*|\\(?=\n)/g,'').replace(/\r/g,'')
 for(const block of input.split(/^\s*(?:◆|[-•])\s*/m).slice(1)){
  let lines=block.trim().split(/\n/).map(x=>x.trim()).filter(x=>x&&!x.includes('来自微信读书'))
  if(!lines.length)continue
  const i=lines.findIndex(x=>/^原文[:：]/.test(x))
  if(i<0&&lines[0].includes('发表想法'))continue
  const excerpt=(i<0?lines[0]:lines[i].slice(3)).trim()
  if(excerpt)records.push({excerpt,note:i>0?lines.slice(0,i).filter(x=>!x.includes('发表想法')).join('\n'):''})
 }
 return records
}
commands.paste=()=>{
 const single=view==='detail',list=single?[current()]:activeBooks()
 if(!list.length)return menu('导入读书笔记','<p class="emptyNotes">请先把书放上书架</p>'+action('add','添加书籍'))
 let b=list.includes(current())?current():list[0]
 const picker=single||list.length===1?`<b>《${html(b.title)}》</b>`:
  `<details id="target"><summary><span>${html(b.title)}</span>${icon('down')}</summary><div>${list.map((item,i)=>`<button data-index="${i}" aria-pressed="${item===b}">${html(item.title)}<small>${html(item.author)}</small></button>`).join('')}</div></details>`
 menu('导入读书笔记',`${picker}
 <small>在微信读书复制这本书的笔记，粘贴到下方。</small><div class="withKeys"><textarea id="paste" rows="5" aria-label="微信读书笔记"></textarea></div>${action('preview','预览匹配','','solid')}<div id="results"></div>`)
 const field=$('#paste'),target=$('#target'),submit=$('[data-act=preview]')
 keyboardKey(field)
 const resetPreview=()=>{$('#results').replaceChildren();submit.disabled=!field.value.trim()}
 field.oninput=resetPreview
 resetPreview()
 if(target){
  field.onfocus=()=>target.open=false
  target.onclick=e=>{
   const button=e.target.closest('button')
   if(!button)return
   b=list[button.dataset.index]
   target.querySelector('span').textContent=b.title
   for(const el of target.querySelectorAll('button'))el.setAttribute('aria-pressed',el===button)
   target.open=false;resetPreview()
  }
 }
 const preview=async()=>{
  if(target)target.open=false
  const book=b,input=field.value
  let source=b.text
  if(source==null){
   try{source=await passage(b,0,b.flow.length)}
   catch{return toast('无法读取本书，请重试')}
   if(book!==b||field.value!==input||!field.isConnected)return
  }
  const items=parseNotes($('#paste').value),add=new Map();let ambiguous=0,missing=0,old=0
  for(const {excerpt,note} of items){
   const start=source.indexOf(excerpt),end=start+excerpt.length
   if(start<0){missing++;continue}
   if(source.indexOf(excerpt,start+1)>=0){ambiguous++;continue}
   const exists=b.notes.find(n=>n.start===start&&n.end===end&&n.by===0)
   if(exists&&(!note||exists.messages.some(m=>m.text===note&&m.by===0))){old++;continue}
   const key=start+':'+end
   if(!add.has(key))add.set(key,{start,end,excerpt,notes:new Set(),exists})
   if(note)add.get(key).notes.add(note)
  }
  $('#results').innerHTML=`<p>识别 ${items.length} 条 · 新增或补充 ${add.size} 处 · 已有 ${old} 条 · 多处匹配 ${ambiguous} 条 · 未定位 ${missing} 条</p>`+[...add.values()].slice(0,4).map(({start,end,notes})=>'<p>'+html(source.slice(start,end))+'<br><small>'+html([...notes].join(' / '))+'</small></p>').join('')+(add.size?action('confirmNotes','确认导入','','solid'):'')
  commands.confirmNotes=async()=>{
   const submit=$('[data-act="confirmNotes"]')
   if(!submit||submit.disabled)return
   submit.disabled=true
   const changes=[...add.values()].map(item=>({...item,id:item.exists?.id||UID()})),at=Date.now()
   const ok=await saveBook(book,copy=>{
    for(const {start,end,excerpt,notes,exists,id} of changes){
     const n=exists?copy.notes.find(x=>x.id===id):{id,start,end,excerpt,at,by:0,messages:[]}
     for(const text of notes)n.messages.push({by:0,text,at})
     if(!exists)copy.notes.unshift(n)
    }
   })
   submit.disabled=false
   if(!ok){saveError('笔记未保存');return}
   selectBook(book.id)
  }
 }
 commands.preview=preview
}

commands.export=()=>{
 const single=view==='detail',book=single?current():null
 const available=single?book.notes.length:activeBooks().length
 const hints=['按章节整理引文、批注和对话，保留排版，适合收藏。','纯文字，无需专用软件，方便阅读和复制。','保留划线位置、时间和逐条回复，适合数据备份。']
 readerSheet('导出共读记录',`<section id="exportPanel">
  <small>${single?'《'+html(book.title)+'》':'全部书籍 · 每本一个文件，不含回收站'}</small>
  ${segments(['Markdown','TXT','JSON'],0)}
  <small role="status"></small><button></button></section>`)
 const panel=$('#exportPanel'),button=panel.lastElementChild
 function choose(i){
  panel.querySelector('[role=status]').textContent=available?hints[i]:single?'这本书还没有共读记录。':'书房里还没有书。'
  button.textContent=single?'生成文件（.'+['md','txt','json'][i]+'）':'生成压缩包（.zip）'
  button.dataset.act='download:'+i
  button.disabled=!available
 }
 choose(0)
 bindSegment(0,choose,panel.querySelector('.seg'))
}
// UTF-8 ZIP, stored entries. Only exported notes enter the archive.
function recordsZip(files){
 const parts=[],index=[],encoder=new TextEncoder()
 let offset=0
 const le=(n,size=4)=>Uint8Array.from({length:size},(_,i)=>n>>>(8*i))
 const short=n=>le(n,2)
 for(const f of files){
  const name=encoder.encode(f.name),bin=encoder.encode(f.text)
  let crc=-1
  for(const value of bin){
   crc^=value
   for(let i=0;i<8;i++)crc=crc&1?(crc>>>1)^0xedb88320:crc>>>1
  }
  const header=[short(20),short(2048),short(0),short(0),short(33),le(~crc),le(bin.length),le(bin.length),short(name.length),short(0)]
  index.push(le(0x02014b50),short(20),...header,short(0),short(0),short(0),le(0),le(offset),name)
  parts.push(le(0x04034b50),...header,name,bin)
  offset+=30+name.length+bin.length
 }
 const count=short(files.length)
 return new Blob([...parts,...index,le(0x06054b50),le(0),count,count,le(index.reduce((a,x)=>a+x.length,0)),le(offset),short(0)],{type:'application/zip'})
}
commands.download=k=>{
 const ext=['md','txt','json'][+k],single=view==='detail'
 const files=(single?[current()]:activeBooks()).map((b,i)=>{
  const sections=contents(b)
  const notes=b.notes.slice().sort((a,b)=>a.start-b.start).map(n=>({...n,
   chapter:sections.findLast(c=>c.offset<=n.start)?.title,quote:quote(b,n),
   messages:n.messages.map(m=>({...m,author:readerName(m.by),kind:m===rootOf(n)?'note':'reply'}))}))
  const text=+k===2?JSON.stringify({title:b.title,author:b.author,progress:b.pos,notes},null,2):
   (+k?'':'# ')+b.title+' · '+b.author+'\n\n'+notes.map(n=>[n.chapter+' · '+new Date(n.at).toISOString(),(+k?'':'> ')+n.quote,
    ...n.messages.map(m=>new Date(m.at).toISOString()+' '+m.author+(m.kind==='note'?' 批注：':' 回复：')+m.text)].join('\n')).join('\n\n')
  return {name:(i+1)+'-'+b.title.replace(/[^一-龥a-zA-Z0-9 _-]/g,'_').slice(0,60)+'.'+ext,text}
 })
 if(!files.length)return toast('没有可导出的书')
 const blob=single?new Blob([files[0].text],{type:'text/plain;charset=utf-8'}):recordsZip(files)
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=single?files[0].name:'共读记录.zip'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);sheet.close()
}
