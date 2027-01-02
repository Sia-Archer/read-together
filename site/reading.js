const quote=(b,n)=>b.text==null?n.excerpt:b.text.slice(n.start,n.end);
function noteAuthor(n){
 const first=rootOf(n)
 return `<small class="byline">${identity(first?.by??n.by)}<span>· ${html(first?.text||'划线')}</span></small>`
}
let pageNo=0,pages=1,chapters=[],anchor=null,chosen=null,lastBeat=0,readingBook;
let pageStride
// Offsets refer to the exact imported text, not a screen page or the first matching phrase.
function pageAt(offset,p=$('#paper')){
 const runs=p.runs
 let lo=0,hi=runs.length
 while(lo<hi){
  const mid=(lo+hi)>>>1
  if(+runs[mid].dataset.start<=offset)lo=mid+1
  else hi=mid
 }
 const target=runs[lo-1]
 if(!target)return 0
 const range=document.createRange(),i=offset-Number(target.dataset.start)
 range.setStart(target.firstChild,i)
 range.setEnd(target.firstChild,Math.min(i+1,target.firstChild.length))
 const rect=range.getClientRects()[0]
 return rect?Math.max(0,Math.min(p.count-1,Math.floor((rect.left-p.getBoundingClientRect().left+1)/pageStride))):0
}
function startOfPage(page,p=$('#paper')){
 if(page===0)return p.begin
 if(p.starts.has(page))return p.starts.get(page)
 let l=p.begin,r=p.end-1
 while(l<r){
  const m=Math.floor((l+r)/2)
  if(pageAt(m,p)<page)l=m+1
  else r=m
 }
 if(l&&/[\uDC00-\uDFFF]/.test(p.source[l-p.begin]))l--
 p.starts.set(page,l)
 return l
}
const markLabel=(b,p)=>demo?'第 '+(p+1)+' 页':html((b.markLabels?.[p]??b.text?.slice(p,p+20)??"").trim()||'书签')
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
function pageTitle(index,p=$('#paper')){
 const offset=current().flow?p.begin:chapters.length>1?startOfPage(index,p):0
 return chapters.findLast(ch=>ch.offset<=offset)?.title||current().title
}
// An embedded reader may stop getting frames. Don't leave a modal or a
// page turn locked waiting for an animation event that may never arrive.
function playMotion(el,frames,options,done){
 if(document.hidden||!el.animate)return done()
 const animation=el.animate(frames,options)
 let timer=setTimeout(finish,options.duration+80)
 function finish(){
  if(timer==null)return
  clearTimeout(timer);timer=null
  animation.onfinish=animation.oncancel=null
  animation.cancel()
  done()
 }
 animation.onfinish=animation.oncancel=finish
}
function targetPage(index){
 const leaf=$('.leaf'),step=index<0?-1:index>=pages?1:0
 const paper=leaf.parts.get(leaf.index+step)
 if(paper)return {paper,index:step<0?paper.count-1:step>0?0:index}
}
function tapTurn(delta){
 const leaf=$('.leaf')
 if(!leaf||leaf.busy)return
 if(!targetPage(pageNo+delta))return flip(delta)
 if(reduced())return flip(delta)
 leaf.busy=true
 playMotion(leaf,{opacity:[1,0]},{duration:85,easing:'ease-out'},()=>{
  if(!leaf.isConnected)return
  flip(delta)
  playMotion(leaf,{opacity:[0,1]},{duration:105,easing:'ease-out'},()=>{leaf.busy=false})
 })
}
// Move one page strip; neighboring pages use the same live text columns.
function bindTurn(leaf){
 const area=leaf.querySelector('.viewport')
 let start,drag=0,step,previous=0,timer
 const allowed=()=>!leaf.busy&&!chosen&&!sheet.open&&setting('rt:turn')==='swipe'&&getSelection().isCollapsed
 function move(dx){
  const direction=dx<0?1:-1,index=pageNo+direction
  const can=targetPage(index)
  if(!drag){
   step=pageStride
   $('#pageMenu')?.remove()
  }
  if(direction!==previous){
   leaf.querySelector('.near')?.remove()
   previous=direction
   if(can){
    const near=document.createElement('div')
    near.className='near';near.inert=true;near.style.left=direction*100+'%'
    near.innerHTML=roomBar(html(pageTitle(can.index,can.paper)),'exit')+'<footer>'+(can.index+1)+' / '+can.paper.count+'</footer>'
    near.querySelector('button').removeAttribute('data-act')
    near.querySelector('span').classList.toggle('ribbon',pageMark(can.index,can.paper)!=null)
    leaf.append(near)
   }
  }
  drag=can?Math.max(-step,Math.min(step,dx)):dx*.26
  leaf.style.transform='translateX('+drag+'px)'
 }
 function finish(velocity=0,cancel=false){
  start=null
  if(!previous)return
  const dist=Math.abs(drag)
  const turn=!cancel&&(dist>Math.max(42,step*.14)||dist>18&&velocity>450)?previous:0
  const delta=turn&&targetPage(pageNo+turn)?turn:0
  leaf.busy=true
  const done=()=>{
   leaf.style.transform=''
   leaf.querySelector('.near')?.remove()
   drag=previous=0;leaf.busy=false
   if(turn&&leaf.isConnected)flip(turn)
  }
  if(reduced())return done()
  playMotion(leaf,{transform:[leaf.style.transform,'translateX('+(-delta*step)+'px)']},
   {duration:260,easing:'cubic-bezier(.22,.72,.16,1)'},done)
 }
 area.onpointerdown=e=>{
  if(!e.isPrimary){if(start)finish(0,true);return}
  if(e.button===0&&allowed()&&!timer)start=e
 }
 area.onpointermove=e=>{
  if(e.pointerId!==start?.pointerId)return
  const dx=e.clientX-start.clientX,dy=e.clientY-start.clientY
  if(!previous){
   if(Math.hypot(dx,dy)<=8)return
   if(Math.abs(dx)<=Math.abs(dy)*1.2||!allowed()){start=null;return}
   area.setPointerCapture(e.pointerId)
  }
  move(dx)
 }
 area.onpointerup=area.onpointercancel=e=>{
  if(e.pointerId!==start?.pointerId)return
  if(previous)area.addEventListener('click',ev=>{ev.stopPropagation();ev.preventDefault()},{capture:true,once:true,signal:AbortSignal.timeout(300)})
  finish(Math.abs(e.clientX-start.clientX)*1000/Math.max(1,e.timeStamp-start.timeStamp),e.type==='pointercancel')
 }
 area.addEventListener('wheel',e=>{
  if(e.ctrlKey||Math.abs(e.deltaX)<=1.2*Math.abs(e.deltaY)||setting('rt:turn')!=='swipe')return
  e.preventDefault()
  if(start||!allowed())return
  move(drag-e.deltaX)
  clearTimeout(timer)
  timer=setTimeout(()=>{timer=null;finish()},85)
 },{passive:false})
}
function positionStrip(leaf){
 for(const p of leaf.parts.values()){
  const shift=p.partIndex<leaf.index?-p.count:p.partIndex>leaf.index?pages:0
  p.style.transform='translateX('+((shift-pageNo)*pageStride)+'px)'
 }
}
function percentAt(p,index){
 const b=current(),last=index===p.count-1&&p.end===b.flow.length
 return last?100:Math.min(99,Math.round(100*startOfPage(index,p)/b.flow.length))
}
function flip(delta,progress){
 const leaf=$('.leaf'),dest=targetPage(pageNo+delta)
 if(!dest){
  const i=leaf.index+Math.sign(delta)
  if(!leaf.busy&&i>=0&&i<leaf.total){
   leaf.busy=true
   const from=pageNo
   leaf.load(i).then(p=>{
    leaf.busy=false
    if(!leaf.isConnected)return
    if(!p)return toast('本节加载失败，请再翻一次')
    if(!sheet.open&&pageNo===from)flip(delta)
   })
  }
  return
 }
 if(delta&&chosen)unselect()
 $('#pageMenu')?.remove()
 const p=dest.paper,b=current()
 if(p.partIndex!==leaf.index){
  const old=$('#paper')
  if(anchor!=null)leaf.selection.set(old.begin,old.source)
  else leaf.selection.clear()
  old.removeAttribute('id');old.inert=true
  p.id='paper';p.inert=false
  leaf.index=p.partIndex
  leaf.prefetch()
 }
 pageNo=dest.index;pages=p.count
 positionStrip(leaf)
 if((delta||progress!=null)&&!(embedded&&host.readOnly)){
  b.pos[0]=progress??(b.flow?percentAt(p,pageNo):Math.round((pageNo+1)/pages*100))
  b.offset=startOfPage(pageNo)
  if(pageNo===pages-1&&leaf.index===leaf.total-1&&b.status!==2&&(progress==null||progress===100)){b.finished.push(Date.now());b.status=tab=2}
  save()
 }
 $('.leaf>header b').textContent=pageTitle(pageNo)
 $('#count').disabled=anchor!=null
 $('#count').textContent=anchor!=null?'点选结束处':(pageNo+1)+' / '+pages
 refreshMark()
}
function beat(){
 if(!readingBook||embedded&&!host.activity)return;
 const t=Date.now();
 if(lastBeat&&t>lastBeat&&t-lastBeat<=30000){
  const v=readingBook.visits;
  if(v.at(-1)?.[1]===lastBeat)v.at(-1)[1]=t;else v.push([lastBeat,t])
  save()
 }
 lastBeat=document.hidden?0:t
}
setInterval(beat,12000)
document.addEventListener('visibilitychange',beat)
window.addEventListener('pagehide',beat)
async function passage(book,start,end,signal){
 const url='/passage?'+new URLSearchParams({id:book.id,start,end})
 const response=await fetch(url,{cache:'no-store',signal})
 if(!response.ok)throw Error('passage')
 const {text}=await response.json()
 if(typeof text!=='string'||text.length!==end-start)throw Error('incomplete passage')
 return text
}
function selectedText(start,end){
 const b=current()
 if(!b.flow)return b.text.slice(start,end)
 const leaf=$('.leaf'),parts=new Map(leaf.selection)
 for(const p of leaf.parts.values())parts.set(p.begin,p.source)
 return [...parts].sort(([a],[b])=>a-b).map(([at,t])=>t.slice(Math.max(0,start-at),Math.max(0,end-at))).join('')
}
function buildPaper(b,part,begin,text){
 const p=document.createElement('article')
 p.className='folio'
 Object.assign(p,{partIndex:part,begin,end:begin+text.length,source:text})
 const starts=new Map(),active=new Set()
 // Keep the quote intact; don't paint a trailing line break from an older selection.
 const bounds=new Set([0,text.length])
 for(const n of b.notes){
  if(n.end<=begin||n.start>=p.end)continue
  const start=Math.max(0,n.start-begin)
  let end=Math.min(text.length,n.end-begin)
  while(end>start&&/\s/.test(text[end-1]))end--
  if(end<=start)continue
  if(!starts.has(start))starts.set(start,[])
  starts.get(start).push({...n,start,end,tail:n.end<=p.end})
  bounds.add(start);bounds.add(end)
 }
 // Break only at source newlines. Retain each newline in its original text
 // node so DOM ranges, notes and bookmarks still use the same UTF-16 offsets.
 for(let i=text.indexOf('\n');i>=0;i=text.indexOf('\n',i+1))bounds.add(i+1)
 const cuts=[...bounds].sort((a,b)=>a-b)
 const flow=document.createDocumentFragment()
 p.runs=[]
 let paragraph
 for(let i=1;i<cuts.length;i++){
  const left=cuts[i-1],right=cuts[i]
  if(left===0||text[left-1]==='\n'){
   paragraph=document.createElement('div')
   paragraph.className='para'
   if(text[left]==='\n')paragraph.classList.add('blank')
   else if((left||!b.flow?.continued.includes(begin))&&!/\s/.test(text[left]))paragraph.classList.add('indent')
   flow.append(paragraph)
  }
  for(const n of starts.get(left)||[])active.add(n)
  const notes=[...active].sort((a,b)=>(a.end-a.start)-(b.end-b.start)||a.at-b.at)
  const ink=notes.find(n=>rootOf(n)?.text.trim())
  const n=ink||notes[0]
  let el=document.createElement(n?'mark':'span');el.textContent=text.slice(left,right);el.dataset.start=begin+left
  if(n){
   el.dataset.note=n.id;el.className='by'+n.by
   if(ink)el.classList.add('inked')
   if(ink?.tail&&ink.end===right)el.classList.add('inkEnd')
   for(const item of notes)if(item.end===right)active.delete(item)
  }
  paragraph.append(el)
  p.runs.push(el)
 }
 p.append(flow)
 bindPaint(p)
 return p
}
function measure(p){
 const style=$('#paper')?.style
 p.style.lineHeight=style?.lineHeight||setting('rt:leading')||'1.9'
 p.style.fontSize=style?.fontSize||(+setting('rt:font')||17)+'px'
 const gap=parseFloat(getComputedStyle(p).columnGap)
 pageStride=p.getBoundingClientRect().width+gap
 p.count=Math.max(1,Math.round((p.scrollWidth+gap)/pageStride))
 p.starts=new Map()
}
function read(at){
 const b=current()
 if(embedded&&b.text==null)return host.prepare(b,()=>read(at))
 clearPaint();show('reader');readingBook=b;lastBeat=Date.now();anchor=null;chosen=null
 if(b.status===1&&!(embedded&&host.readOnly)){b.status=tab=0;save()}
 room.innerHTML='<div class="leaf">'+roomBar(html(b.title),'exit')+'<div class="viewport"></div><footer><button disabled id="count" data-act="seek" aria-label="调整页码和阅读进度">加载中…</button></footer></div><div id="tools" hidden></div>'
 const leaf=$('.leaf'),area=$('.viewport'),pending=new Map()
 const edges=b.flow?.edges??[0,b.text.length]
 const offset=at??b.offset??Math.floor((edges.at(-1)-1)*b.pos[0]/100)
 const index=Math.max(0,edges.findLastIndex(x=>x<=offset&&x<edges.at(-1)))
 Object.assign(leaf,{index,parts:new Map(),selection:new Map(),total:edges.length-1})
 chapters=contents(b)
 room.resize=()=>{}
 function mount(i,text){
  if(!leaf.isConnected||Math.abs(i-leaf.index)>1)return
  const p=buildPaper(b,i,edges[i],text)
  p.inert=i!==leaf.index
  area.append(p);leaf.parts.set(i,p)
  if(p.inert){measure(p);positionStrip(leaf)}
  return p
 }
 leaf.load=i=>{
  if(leaf.parts.has(i))return Promise.resolve(leaf.parts.get(i))
  if(!pending.has(i)){
   const task=passage(b,edges[i],edges[i+1],leaf.abort.signal)
    .then(text=>mount(i,text)).catch(()=>null).finally(()=>pending.delete(i))
   pending.set(i,task)
  }
  return pending.get(i)
 }
 leaf.abort=room.readerFetch=new AbortController()
 leaf.prefetch=()=>{
  for(const [i,p] of leaf.parts)if(Math.abs(i-leaf.index)>1){p.remove();leaf.parts.delete(i)}
  for(const i of [leaf.index+1,leaf.index-1])if(i>=0&&i<leaf.total)leaf.load(i)
 }
 function open(p){
  if(!leaf.isConnected)return
  if(!p){
   const button=$('#count')
   button.textContent='加载失败，点此重试';button.disabled=false
   button.removeAttribute('data-act');button.onclick=()=>read(at)
   return
  }
  p.id='paper'
  if(at!=null)b.offset=at
  room.resize=()=>{
   const active=$('#paper'),tools=$('#tools')
   for(const paper of leaf.parts.values())measure(paper)
   pages=active.count
   pageNo=Number.isInteger(b.offset)||b.flow?pageAt(b.offset??offset):Math.max(0,Math.ceil(pages*b.pos[0]/100)-1)
   if(!tools.hidden)pageNo=pageAt(tools.start)
   flip(0)
   if(!tools.hidden)placeTools(tools)
   if(sheet.open)$('#seekPanel')?.layout()
  }
  room.resize()
  if(embedded&&at!=null&&!host.readOnly)save()
  bindTurn(leaf)
  leaf.prefetch()
  return p
 }
 if(b.flow)return leaf.load(index).then(open)
 open(mount(0,b.text))
}
room.addEventListener('click',e=>{
 if(view!=='reader'||!$('#paper')||e.target.closest('button,footer,#tools,#pageMenu'))return
 if($('#pageMenu')){$('#pageMenu').remove();return}
 if(!getSelection().isCollapsed)return
 if(chosen){unselect();return}
 const note=e.target.closest('mark')
 if(note)return thread(note.dataset.note)
 const rect=$('.viewport').getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width
 if(setting('rt:turn')!=='swipe'&&(x<.30||x>.70))tapTurn(x<.30?-1:1)
 else pageMenu()
})
document.addEventListener('keydown',e=>{
 if(view==='reader'&&e.key==='Escape'&&!sheet.open)$('#pageMenu')?.remove()
})
window.addEventListener('resize',()=>{if(view==='reader')room.resize()})
function clearPaint(){
 CSS.highlights?.delete('paint')
 for(const h of $$('.paintGrip'))h.remove()
}
function unselect(){
 const tools=$('#tools')
 clearPaint();getSelection().removeAllRanges();tools.hidden=true;tools.range=null;anchor=chosen=null
}
document.addEventListener('selectionchange',()=>{
 const sel=getSelection(),p=$('#paper')
 if(!p||sheet.open||!sel.rangeCount||sel.isCollapsed||!p.contains(sel.anchorNode)||!p.contains(sel.focusNode))return
 showTools(sel.getRangeAt(0))
})
function showTools(r){
 $('#pageMenu')?.remove()
 const before=r.cloneRange()
 before.selectNodeContents($('#paper'));before.setEnd(r.startContainer,r.startOffset)
 const selected=r.toString()
 if(!selected.trim())return unselect()
 const left=$('#paper').begin+before.toString().length+selected.length-selected.trimStart().length,right=left+selected.trim().length
 chosen=[Math.min(anchor??left,left),Math.max(anchor??right,right)]
 const tools=$('#tools')
 tools.innerHTML=action('share','给'+readerName(1)+'看')+action('write','写一句')+action('line','划线')+action('copy','复制')+action('translate','翻译')+action('across',anchor==null?'跨页':'取消跨页')
 tools.range=r;tools.start=left
 tools.hidden=false
 placeTools(tools)
}
function placeTools(tools){
 const page=room.getBoundingClientRect()
 const rects=Array.from(tools.range.getClientRects()).filter(r=>r.width>0&&r.right>page.left&&r.left<page.right)
 if(!rects.length)return unselect()
 const first=rects[0],last=rects.at(-1),handles=$$('.paintGrip')
 handles.forEach((h,i)=>{
  h.style.left=(i?last.right:first.left)+'px'
  h.style.top=(i?last.bottom:first.top)+'px'
 })
 const {width,height}=tools.getBoundingClientRect()
 const gap=handles.length?22:9,top=Math.max(0,page.top)+6,bottom=Math.min(innerHeight,page.bottom)-6
 const above=first.top-gap-height,below=last.bottom+gap
 const up=above>=top||(below+height>bottom&&first.top-top>=bottom-last.bottom)
 // A line can contain several spans (highlights and plain text).
 const edge=up?first:last
 const line=rects.filter(r=>r.top<edge.bottom&&r.bottom>edge.top)
 const mid=(Math.min(...line.map(r=>r.left))+Math.max(...line.map(r=>r.right)))/2
 tools.style.left=Math.max(page.left+8,Math.min(mid-width/2,page.right-width-8))+'px'
 tools.style.top=Math.max(top,Math.min(up?above:below,bottom-height))+'px'
}
// A live range paints without splitting the text nodes used by pagination.
function bindPaint(p){
 if(!CSS.highlights||!window.Highlight||!(document.caretPositionFromPoint||document.caretRangeFromPoint))return
 let hold,origin,range,edge
 function hit(x,y){
  const c=document.caretPositionFromPoint?.(x,y),r=!c&&document.caretRangeFromPoint?.(x,y)
  const node=c?.offsetNode||r?.startContainer,k=c?.offset??r?.startOffset
  if(node?.nodeType!==3||!p.contains(node))return
  const glyph=document.createRange(),str=node.data
  let i=Math.min(k,str.length-1)
  if(i<0)return
  const bounds=()=>{
   if(i>0&&/[\uDC00-\uDFFF]/.test(str[i]))i--
   glyph.setStart(node,i);glyph.setEnd(node,i+(str.codePointAt(i)>65535?2:1))
   return glyph.getBoundingClientRect()
  }
  let b=bounds()
  if(i>0&&(x<b.left||y<b.top-3)){i--;b=bounds()}
  if(y>=b.top-15&&y<=b.bottom+15&&x>=b.left-18&&x<=b.right+18)return glyph
 }
 function stop(){clearTimeout(hold?.timer);hold=null}
 p.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return
  const native=e.pointerType==='mouse'&&setting('rt:turn')!=='swipe'
  p.classList.toggle('painting',!native)
  if(native){clearPaint();return}
  const timer=setTimeout(()=>{
   if(!p.isConnected||p.inert||sheet.open||$('.leaf').busy)return
   const point=hit(e.clientX,e.clientY)
   if(!point)return
   clearPaint();getSelection().removeAllRanges();$('#pageMenu')?.remove()
   $('#tools').hidden=true;hold=null;edge=null
   origin=point;range=point.cloneRange()
   CSS.highlights.set('paint',new Highlight(range))
  },380)
  hold={timer,x:e.clientX,y:e.clientY}
 }
 p.oncontextmenu=e=>{if(p.classList.contains('painting'))e.preventDefault()}
 p.onpointermove=e=>{
  if(!e.isPrimary)return
  if(hold&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>8)stop()
  if(!origin)return
  e.stopPropagation()
  const g=hit(e.clientX,e.clientY+(edge===0?15:edge===1?-15:0))
  if(!g)return
  const left=g.compareBoundaryPoints(Range.START_TO_START,origin)<0
  if(edge===0&&!left||edge===1&&left)return
  const a=left?g:origin,b=left?origin:g
  range.setStart(a.startContainer,a.startOffset);range.setEnd(b.endContainer,b.endOffset)
 }
 p.onpointerup=p.onpointercancel=e=>{
  if(!e.isPrimary)return
  stop()
  if(!origin)return
  if(e.type==='pointerup'&&edge!=null)p.onpointermove(e)
  e.stopPropagation();origin=null
  if(e.type==='pointercancel'||range.collapsed){unselect();return}
  for(const h of $$('.paintGrip'))h.remove()
  for(let i=0;i<2;i++){
   const h=document.createElement('button')
   h.className='paintGrip';h.dataset.edge=i
   h.setAttribute('aria-label',i?'调整选区终点':'调整选区起点')
   h.onpointerdown=ev=>{
    if(!ev.isPrimary||ev.button!==0)return
    edge=i;origin=range.cloneRange();origin.collapse(i===1)
    p.setPointerCapture(ev.pointerId);$('#tools').hidden=true
    for(const el of $$('.paintGrip'))el.style.visibility='hidden'
   }
   room.append(h)
  }
  showTools(range)
  room.addEventListener('click',ev=>{if(ev.target.closest('#paper,.paintGrip'))ev.stopPropagation()},{capture:true,once:true,signal:AbortSignal.timeout(340)})
 }
}
const shareEvents=new Map()
function readerSheet(title,body,kind=''){
 modal(`<button data-act="close" class="grip" aria-label="关闭"></button>${title?`<h2>${title}</h2>`:''}${body}`)
 const grip=sheet.querySelector('.grip')
 if(kind)grip.classList.add(kind)
 pullHandle(grip)
}
const reduceSheets=matchMedia('(prefers-reduced-motion: reduce)')
function settleSheet(from,to,close=false){
 const grip=sheet.querySelector('.grip')
 const finish=()=>{if(close&&grip.isConnected)sheet.close()}
 if(reduceSheets.matches)return finish()
 playMotion(sheet,[{translate:'0 '+from},{translate:'0 '+to}],{
  duration:close?200:285,easing:close?'cubic-bezier(.36,0,.68,.28)':'cubic-bezier(.2,.82,.24,1)'},finish)
}
function closeSheet(){
 if(!sheet.querySelector('.grip')||reduceSheets.matches)return sheet.close()
 const from=sheet.getBoundingClientRect().top-sheet.offsetTop
 if(sheet.classList.contains('leaving'))return
 sheet.classList.add('leaving')
 sheet.style.translate=''
 settleSheet(from+'px','calc(100% + 48px)',true)
}
sheet.addEventListener('cancel',e=>{
 if(sheet.querySelector('.grip')){e.preventDefault();closeSheet()}
})
function pullHandle(grip){
 let start,dy=0
 const canGrow=grip.matches('.bookmarks,.chapters,.groupList')
 sheet.classList.remove('leaving')
 sheet.scrollTop=0
 settleSheet('calc(100% + 48px)','0px')
 grip.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||sheet.classList.contains('leaving'))return
  start=e.clientY;dy=0;grip.setPointerCapture(e.pointerId)
 }
 grip.onpointermove=e=>{
  if(start==null)return
  dy=e.clientY-start
  const grow=canGrow&&!grip.classList.contains('large')
  const limit=grow?Math.min(0,sheet.offsetHeight-innerHeight*.92):0
  sheet.style.translate='0 '+(dy<limit?limit+(dy-limit)*.12:dy)+'px'
 }
 grip.onpointercancel=grip.onpointerup=e=>{
  if(start==null)return
  start=null
  const up=e.type==='pointerup',large=grip.classList.contains('large')
  if(up&&dy>=46&&(!large||dy>innerHeight*.42))return closeSheet()
  if(!dy)return
  const top=sheet.getBoundingClientRect().top
  if(up&&canGrow&&Math.abs(dy)>36)grip.classList.toggle('large',dy<0)
  sheet.style.translate=''
  settleSheet((top-sheet.getBoundingClientRect().top)+'px','0px')
 }
 grip.onclick=e=>{if(e.detail&&Math.abs(dy)>5){e.stopPropagation();dy=0}}
}
function threadMessage(m,root){
 const name=`<bdi>${html(readerName(m.by))}</bdi>`,time=`<time>${stamp(m.at)}</time>`
 return `<div class="msg ${root?'rootNote':'replyLine'} from${m.by}" role="group" aria-label="${root?'批注':'回复'}">
  ${root?avatar(m.by):''}<div><small class="byline">${!root&&!m.by?time+name:name+time}</small><p>${html(m.text)}</p></div></div>`
}
const replyDots='<span class="replyDots" role="status" aria-label="等待回复"><i></i><i></i><i></i></span>'
// Only the visible paragraph changes. Storage, exports and context always use the whole reply.
function showReply(box,p,delay){
 if(reduceSheets.matches||!p.textContent)return
 const text=p.textContent
 const chars=Intl.Segmenter?Array.from(new Intl.Segmenter('zh').segment(text),s=>s.segment):Array.from(text)
 const start=performance.now()+delay,step=Math.min(46,4200/chars.length)
 // Reserve short replies so wrapping doesn't keep pushing the sheet up.
 if(p.offsetHeight<120)p.style.minHeight=p.offsetHeight+'px'
 if(delay)p.innerHTML=replyDots
 else p.textContent=''
 let shown=0
 function tick(now){
  if(!p.isConnected||!sheet.open)return
  const count=reduceSheets.matches?chars.length:Math.min(chars.length,1+Math.floor((now-start)/step))
  if(count>shown){
   const follow=box.scrollHeight-box.scrollTop-box.clientHeight<32
   if(!shown)p.textContent=''
   p.append(chars.slice(shown,count).join(''))
   if(follow)box.scrollTop=box.scrollHeight
   shown=count
  }
  if(shown<chars.length)requestAnimationFrame(tick)
  else{p.textContent=text;p.style.minHeight=''}
 }
 requestAnimationFrame(tick)
}
function thread(id,{preset=false}={}){
 const b=current(),n=b.notes.find(x=>x.id===id)
 if(!n)return;
 readerSheet('',`<div class="excerpt from${n.by}"><q>${html(quote(b,n))}</q><button data-act="origin">看原文${icon('next')}</button></div><div class="thread"></div>
 <form id="reply" novalidate><textarea placeholder="回复…" aria-label="回复" rows="1" required></textarea>${action('send','发送','send')}</form>`)
 commands.origin=()=>read(n.start)
 const box=$('.thread')
 const active=()=>box.isConnected&&sheet.open
 const keyOf=m=>m.at+':'+m.text
 const seen=new Set()
 let waiting,expiry,previous
 function waitForReply(on){
  clearTimeout(expiry)
  waiting?.remove()
  if(!on||!active())return
  const follow=box.scrollHeight-box.scrollTop-box.clientHeight<32
  box.insertAdjacentHTML('beforeend',replyDots)
  waiting=box.lastElementChild
  if(follow)box.scrollTop=box.scrollHeight
  expiry=setTimeout(()=>waitForReply(false),41000)
 }
 const render=()=>{
  if(!active())return
  const snapshot=JSON.stringify(n.messages)
  if(previous===snapshot)return
  previous=snapshot
  const top=box.scrollTop,follow=box.scrollHeight-top-box.clientHeight<32
  const root=rootOf(n),replies=repliesOf(n)
  const latest=replies.findLast(m=>m.by&&!seen.has(keyOf(m)))
  if(latest)waitForReply(false)
  for(const m of replies)if(m.by)seen.add(keyOf(m))
  box.innerHTML=(root?threadMessage(root,true):`<small>划线 · ${stamp(n.at)}</small>`)+
   (replies.length?`<div class="replies">${replies.map(m=>threadMessage(m,false)).join('')}</div>`:'')
  if(latest){
   const p=box.querySelectorAll('.replyLine p')[replies.indexOf(latest)]
   showReply(box,p,preset?760:0)
   preset=false
  }
  box.scrollTop=follow?box.scrollHeight:top
 }
 if(!preset)for(const m of repliesOf(n))if(m.by)seen.add(keyOf(m))
 render()
 sheet.addEventListener('close',()=>waitForReply(false),{once:true})
 if(demo)box.presetSaved=(note,ok)=>{
  if(note!==n||!active())return
  if(ok)render()
  else{waitForReply(false);saveError('你的回复已保存，预设回复未保存')}
 }
 const form=$('#reply'),area=form.querySelector('textarea'),send=form.querySelector('[data-act=send]')
 keyboardKey(area)
 const draft=draftFor(area,b.id+':'+n.id)
 let sendReply
 if(embedded)area.placeholder='回复到当前对话…'
 if(!demo){
  const hint=document.createElement('small')
  hint.setAttribute('role','status')
  form.before(hint)
  const refresh=async()=>{
   try{
    if(embedded){
     const notes=await host.notes(b)
     if(active()){
      const messages=notes.find(x=>x.selection_id===host.id(n)).messages
      n.messages=n.messages.filter(m=>!m.by).concat(messages.filter(m=>m.by)).sort((a,b)=>a.at-b.at)
      render()
     }
     return
    }
    const r=await fetch('/replies',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({book_id:b.id,selection_id:n.id})})
    if(!r.ok&&r.status!==404)throw Error()
    if(!active())return
    const saved=r.ok?await r.json():null
    if(!active())return
    if(!saved||!revision||roomRevision(r)!==revision){waitForReply(false);hint.textContent='书房在别处有新修改，刷新页面后查看。';return}
    // Only merge AI replies; do not overwrite a draft or a concurrent reader edit.
    const local=n.messages.filter(m=>!m.by)
    n.messages=local.concat(saved.messages.filter(m=>m.by)).sort((a,b)=>a.at-b.at)
    render()
   }catch{waitForReply(false);hint.textContent='刷新失败，原来的笔记还在。'}
  }
  let checking=false
  async function checkReply(){
   if(checking||!form.isConnected||!sheet.open||document.hidden)return
   checking=true
   try{await refresh()}finally{checking=false}
  }
  if(embedded)checkReply()
  const resume=()=>{if(form.isConnected)checkReply()}
  document.addEventListener('visibilitychange',resume)
  sheet.addEventListener('close',()=>document.removeEventListener('visibilitychange',resume),{once:true})
  const watch=()=>{for(const ms of [1700,4800,11000,22000,40000])setTimeout(checkReply,ms)}
  const give=async reply_at=>{
   if(send.disabled)return
   send.disabled=true
   const last=n.messages.filter(m=>!m.by).at(-1)
   const key=b.id+':'+n.id+':'+(last?.at||n.at)
   const event_id=shareEvents.get(key)||UID()
   shareEvents.set(key,event_id)
   hint.textContent=''
   waitForReply(true)
   let watching=false
   try{
    if(embedded){
     await host.share(b,n,reply_at)
     watching=true
     watch()
     return
    }
    const res=await fetch('/share',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({book_id:b.id,selection_id:n.id,event_id,reply_at})})
    if(!res.ok)throw Error()
    const {state}=await res.json()
    hint.textContent=({model_auth:'模型密钥或权限有误',model_route:'请核对模型地址和名称',model_busy:'模型繁忙或额度不足',model_error:'模型未返回有效回答，请检查接入设置',model_unsaved:'模型已回答，未能写入原句',model_unknown:'模型连接中断或超时，未自动重发',unconfigured:last?.local?'回复已保存，未发送给'+readerName(1):'已保存 · 未连接聊天，未发送',rejected:'消息桥拒收',pending:'等待收件确认',unknown:'收件状态不明，请先检查目标聊天',accepted:'消息桥已接收，尚未确认送达',delivered:'',replied:''})[state]??'发送状态不明，请先检查目标聊天'
    if(state==='replied')await refresh()
    else if(['accepted','delivered'].includes(state)){
     watching=true
     watch()
    }
   }catch{hint.textContent='已保存，发送状态不明，请先检查目标聊天。'}
   finally{send.disabled=false;if(!watching)waitForReply(false)}
  }
  commands.give=give
  sendReply=give
 }
 const append=async m=>{
  const saved=await saveBook(b,copy=>copy.notes.find(item=>item.id===n.id).messages.push(m))
  const info=$('.shelf .info')
  if(saved&&info&&current()===b)info.innerHTML=description(b)
  return saved
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  const text=area.value.trim()
  if(!text||send.disabled)return
  send.disabled=true
  const raw=area.value
  draft(raw)
  const at=Date.now()
  const saved=await append({by:0,text,at,local:true})
  send.disabled=false
  if(!saved){
   draft(area.value)
   if(form.isConnected&&sheet.open){saveError('回复未保存');send.setAttribute('aria-label','重试发送');area.focus()}
   return
  }
  if(area.value===raw)area.value=''
  draft(area.value)
  if(form.isConnected&&sheet.open){
   sheet.querySelector('.save-error')?.remove()
   send.setAttribute('aria-label','发送')
   render()
  }
  // Use this thread even if the sheet was closed or replaced during the save.
  if(sendReply)await sendReply(at)
  if(!demo)return
  waitForReply(true)
  setTimeout(async()=>{
   const ok=await append({by:1,text:'我在这句话旁边留个记号。下次翻到这里，我们再接着说。',at:Date.now()})
   sheet.querySelector('.thread')?.presetSaved?.(n,ok)
  },530)
 }
 if(embedded){send.type='button';send.onclick=form.onsubmit}
}
let savingNote=false
async function finish(kind,text,draft,selection=chosen){
 if(savingNote||!selection)return
 const b=current(),[start,end]=selection
 if(kind==='share'&&!demo){
  const prior=b.notes.find(n=>n.start===start&&n.end===end)
  if(prior){unselect();thread(prior.id);await commands.give();return true}
 }
 const n={id:UID(),start,end,at:Date.now(),by:0,messages:[]}
 if(b.flow)n.excerpt=selectedText(start,end)
 if(text)n.messages.push({by:0,text,at:n.at})
 if(kind==='share'&&demo){
  n.shared=true
  n.messages.push({by:1,text:'我也在这里停了一下。要是把这一页折起来，过几年再打开，你最先想起的会是什么？',at:n.at})
 }
 savingNote=true
 const ok=await saveBook(b,copy=>copy.notes.unshift(n))
 savingNote=false
 if(!ok){saveError(text?'批注未保存':'划线未保存');return false}
 draft?.('')
 if(view==='reader'&&b===current()){
  unselect();beat();read(n.start);if(kind==='share'){thread(n.id,{preset:demo});if(!demo)await commands.give()}
 }
 return true
}
Object.assign(commands,{
 read:()=>read(),exit(){beat();readingBook=null;detail()},thread,
 source:id=>read(current().notes.find(n=>n.id===id).start),

 line:()=>finish('line'),share:()=>finish('share'),
 write(){
  const selection=chosen
  if(!selection)return
  unselect()
  readerSheet('',`<q>${html(selectedText(...selection))}</q><form id="write" novalidate><textarea placeholder="写点什么…" aria-label="写一句" required></textarea>${action('saveNote','保存批注','send')}</form>`)
  const field=$('#write textarea'),draft=draftFor(field,current().id+':write:'+selection.join('-'))
  const button=field.form.querySelector('[data-act=saveNote]')
  keyboardKey(field)
  field.focus()
  $('#write').onsubmit=async e=>{
   e.preventDefault()
   if(savingNote||!field.value.trim())return
   draft(field.value);field.readOnly=true
   if(!await finish('write',field.value,draft,selection)){
    field.readOnly=false;button.setAttribute('aria-label','重试保存');field.focus()
   }
  }
  if(embedded){button.type='button';button.onclick=field.form.onsubmit}
 },
 across(){$('.leaf').selection.clear();const pos=anchor==null?chosen[0]:null;unselect();anchor=pos;flip(pos==null?0:1)},
 async copy(){try{await navigator.clipboard.writeText(selectedText(...chosen));toast('已复制');unselect()}catch{toast('请使用系统复制')}},
 seek:seekPage,notes:pageNotes,settings:readingSettings,
 async bookmark(_,el){
  const b=current(),old=pageMark(),at=old??(demo?pageNo:startOfPage(pageNo))
  if(el)el.disabled=true
  const ok=await saveBook(b,copy=>{
   if(old==null)copy.marks.push(at)
   else copy.marks=copy.marks.filter(x=>x!==at)
  })
  if(el)el.disabled=false
  if(!ok)return saveError('书签未保存')
  if(b.flow&&old==null)b.markLabels[at]=selectedText(at,at+20)
  if(readingBook===b&&$('#paper'))refreshMark()
 },
 jump(k){sheet.close();if(current().flow)return read(+k);pageNo=demo?Math.min(+k,pages-1):pageAt(+k);if(!demo)current().offset=+k;flip(0)},
 fontUp:()=>resizeType('font',1),fontDown:()=>resizeType('font',-1),
 taller:()=>resizeType('leading',.1),shorter:()=>resizeType('leading',-.1),
 paper(k){setting('rt:paper',k);applyPaper();updateSettings()}
})
function pageMark(index=pageNo,p=$('#paper')){
 return current().marks.find(at=>demo?at===index:at>=p.begin&&at<p.end&&pageAt(at,p)===index)
}
function refreshMark(){
 const marked=pageMark()!=null,button=$('#pageMenu [data-act=bookmark]')
 $('.reader header span').classList.toggle('ribbon',marked)
 if(!button)return
 button.setAttribute('aria-label',marked?'取下书签':'夹上书签')
 button.setAttribute('aria-pressed',marked)
 const b=current()
 $('#pageMenu small').textContent=b.marks.length+' 书签 · '+b.notes.length+' 批注'
}
paths.contents='M4 6h.5M4 12h.5M4 18h.5M9 6h12M9 12h12M9 18h12'
paths.minus='M4 12h16'
function seekPage(){
 if($('.leaf').busy||anchor!=null)return
 $('#pageMenu')?.remove()
 if(chosen)unselect()
 const b=current()
 readerSheet(b.flow?'本节页码 · 全书进度':'阅读进度',`<div id="seekPanel">
  <div class="seekValues">
   <div><input id="seekPage" aria-label="页码" inputmode="numeric" enterkeyhint="go" autocomplete="off"> / <span></span> 页</div>
   <div><input id="seekPercent" aria-label="进度百分比" inputmode="numeric" enterkeyhint="go" autocomplete="off"> %</div>
  </div>
  <input type="range" id="seekTrack" min="0" max="100" aria-label="调整阅读进度">
  <button class="solid">跳转</button>
 </div>`)
 const panel=$('#seekPanel'),page=$('#seekPage'),pct=$('#seekPercent'),track=$('#seekTrack'),go=panel.querySelector('.solid')
 const p=$('#paper')
 const atPct=value=>Math.min(b.flow.length-1,Math.floor(value*b.flow.length/100))
 const fromPct=value=>{
  if(!b.flow)return Math.max(1,Math.ceil(value*pages/100))
  const at=atPct(value)
  return at>=p.begin&&at<p.end?pageAt(at)+1:''
 }
 const fromPage=n=>b.flow?percentAt(p,n-1):n===pages?100:n===1?0:Math.min(99,Math.round(n*100/pages))
 function preview(n,value){
  page.value=n;pct.value=track.value=value
  track.style.setProperty('--fill',value+'%')
  track.setAttribute('aria-valuetext',`第 ${n} 页，${value}%`)
  go.disabled=false
 }
 let total
 panel.layout=()=>{
  if(total===pages)return
  total=pages
  panel.querySelector('span').textContent=pages
  const n=pageNo+1,value=b.pos[0]
  if(!page.value)preview(n,fromPct(value)===n?value:fromPage(n))
  else if(!go.disabled)preview(fromPct(+pct.value),+pct.value)
 }
 panel.layout()
 track.oninput=()=>preview(fromPct(+track.value),+track.value)
 for(const field of [page,pct]){
  field.onfocus=()=>field.select()
  field.oninput=()=>{
   const n=Number(field.value)
   go.disabled=!/^\d+$/.test(field.value)||(field===page?n<1||n>pages:n>100)
   if(go.disabled)return
   if(field===page)preview(n,fromPage(n))
   else preview(fromPct(n),n)
  }
  field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)go.click()}
 }
 keyboardKey(page)
 keyboardKey(pct)
 go.onclick=()=>{
  const target=+page.value-1,progress=+pct.value
  closeSheet()
  if(b.flow&&target<0){
   const at=atPct(progress)
   return read(at).then(paper=>{
    if(paper&&paper===$('#paper'))flip(0,progress)
   })
  }
  if(target!==pageNo||progress!==b.pos[0])flip(target-pageNo,progress)
 }
}
function pageMenu(){
 const prior=$('#pageMenu')
 if(prior)return prior.remove()
 const progress=Math.max(0,Math.min(100,Math.round(current().pos[0])))
 room.insertAdjacentHTML('beforeend',`<nav id="pageMenu" aria-label="阅读操作">
  <button data-act="contents" style="--progress:${progress}%"><span>目录 <em>· ${progress}%</em></span>${icon('contents')}</button>
  <button data-act="notes">书签与批注<small></small></button>
  <button data-act="settings">主题与设置<span>Aa</span></button>
  ${action('bookmark','夹上书签','mark')}
 </nav>`)
 refreshMark()
 $('#pageMenu').onclick=e=>{if(e.target.closest('button:not([data-act=bookmark])'))$('#pageMenu').remove()}
}
function pageNotes(){
 const b=current()
 readerSheet('书签与批注',segments(['书签','批注'],1)+'<div class="menu"></div>','bookmarks')
 const list=$('#sheet .menu')

 function display(i){
  list.scrollTop=0
  list.innerHTML=i?newestNotes(b).map(n=>noteCard(b,n,chapters)).join('')||'<small>暂无批注</small>':
   b.marks.map(p=>action('jump:'+p,markLabel(b,p))).join('')||'<small>暂无书签</small>'
 }
 bindSegment(1,display);display(1)
}
function readingSettings(){
 const colors=['auto','ivory','pink','night'].map((key,i)=>`<button data-act="paper:${key}" data-theme="${key}">${['跟随','日记','淡粉','夜间'][i]}</button>`).join('')
 const step=(label,less,more)=>`<div class="row">${label}<i></i>${action(less,'减小'+label,'minus')}<output></output>${action(more,'增大'+label,'plus')}</div>`
 readerSheet('阅读设置',`<section id="typePanel"><small>主题</small><div class="papers">${colors}</div>
 <small>字体</small><p>读到这一页，刚好想起你。</p>
 ${step('字号','fontDown','fontUp')}${step('行距','shorter','taller')}
 <div class="row turn">翻页<i></i>${segments(['左右滑动','两侧点按'],setting('rt:turn')==='swipe'?0:1)}</div></section>`)
 bindSegment(setting('rt:turn')==='swipe'?0:1,i=>setting('rt:turn',i?'tap':'swipe'))
 updateSettings()
}
function updateSettings(){
 const panel=$('#typePanel')
 if(!panel)return
 const p=$('#paper'),preview=panel.querySelector('p')
 preview.style.fontSize=p.style.fontSize;preview.style.lineHeight=p.style.lineHeight
 const values=panel.querySelectorAll('output')
 values[0].textContent=parseInt(p.style.fontSize);values[1].textContent=p.style.lineHeight
 for(const el of panel.querySelectorAll('[data-theme]'))el.setAttribute('aria-pressed',el.dataset.theme===(setting('rt:paper')||document.documentElement.dataset.theme))
 panel.querySelector('.papers').style.setProperty('--selected',[...panel.querySelectorAll('[data-theme]')].findIndex(el=>el.ariaPressed==='true'))
}
function resizeType(key,step){
 const p=$('#paper'),font=key==='font',prop=font?'fontSize':'lineHeight'
 const n=Math.round((parseFloat(p.style[prop])+step)*10)/10
 const val=font?Math.max(14,Math.min(27,n)):Math.max(1.4,Math.min(2.5,n))
 setting('rt:'+key,val);p.style[prop]=val+(font?'px':'')
 room.resize();updateSettings()
}
function contents(b){
 if(b.flow)return b.flow.toc
 const entries=[]
 if(b.chapters?.length){
  let offset=0,seq=0
  for(const ch of b.chapters){
   while(seq<ch.baseSeq){offset=b.text.indexOf('\n',offset)+1;seq++}
   entries.push({offset,title:ch.title})
  }
 }else{
  for(const match of b.text.matchAll(/^(?:#{1,4} +|第[零〇一二三四五六七八九十百千万\d]+[章回卷节]|chapter\s+\d+).{0,100}$/gim))
   entries.push({offset:match.index,title:match[0]})
 }
 if(!entries.length||entries[0].offset!==0)entries.unshift({offset:0,title:b.chapter||(entries.length?'开篇':b.title)})
 return entries
}
commands.contents=()=>{
 const text=current().flow??current().text,at=startOfPage(pageNo)
 const rows=chapters.map((c,i)=>{
  const end=chapters[i+1]?.offset??text.length
  return `<button data-act="chapter:${c.offset}" aria-current="${at>=c.offset&&at<end}"><span>${html(c.title)}</span><small>${end-c.offset} 字</small></button>`
 })
 readerSheet('目录','<div class="menu">'+rows.join('')+'</div>','chapters')
 sheet.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})
}
commands.chapter=async k=>{
 const b=current()
 if(b.flow){
  const paper=await read(+k)
  if(paper&&paper===$('#paper')){b.pos[0]=Math.min(99,Math.round(100*(+k)/b.flow.length));await save()}
  return
 }
 read(+k)
 if(!demo&&!(embedded&&host.readOnly)){b.offset=+k;b.pos[0]=Math.round(100*(+k)/b.text.length);await save()}
}
commands.translate=()=>{
 if(!chosen)return
 const text=selectedText(...chosen)
 unselect()
 const languages={zh:'简体中文',en:'英语',ja:'日语',ko:'韩语',fr:'法语',de:'德语'}
 const source=/[\u3040-\u30ff]/.test(text)?'ja':/[\uac00-\ud7af]/.test(text)?'ko':/[\u4e00-\u9fff]/.test(text)?'zh':'en'
 const pair=[source,source==='zh'?'en':'zh']
 readerSheet('',`<section id="translatePanel" aria-label="本机翻译">
  <div class="languagePair"><button aria-expanded="false"></button><span aria-hidden="true">→</span><button aria-expanded="false"></button></div>
  <div class="languageList" hidden></div>
  <div class="passage"><q>${html(text)}</q><div id="translation" role="status"></div></div>
  <div class="copyPair"><button>${icon('duplicate')}复制原文</button><button disabled>${icon('duplicate')}复制译文</button></div>
 </section>`)
 const pane=$('#translation'),list=$('.languageList'),labels=$$('.languagePair button'),copy=$$('.copyPair button')
 let request
 sheet.addEventListener('close',()=>request.abort(),{once:true})
 async function translate(){
  request?.abort()
  request=new AbortController()
  const {signal}=request
  const timer=setTimeout(()=>{pane.textContent='翻译超时，请稍后再试。';request.abort()},30000)
  signal.onabort=()=>clearTimeout(timer)
  copy[1].disabled=true
  pane.textContent='正在准备本机翻译…'
  pane.parentElement.scrollTop=0
  labels.forEach((button,i)=>{
   button.innerHTML=languages[pair[i]]+icon('down')
   button.setAttribute('aria-label',(i?'译文语言：':'原文语言：')+languages[pair[i]])
  })
  let engine
  try{
   engine=await Translator.create({sourceLanguage:pair[0],targetLanguage:pair[1],signal})
   if(signal.aborted)return
   pane.textContent='正在翻译…'
   const result=await engine.translate(text,{signal})
   if(signal.aborted)return
   pane.textContent=result
   copy[1].disabled=false
  }catch{
   if(!signal.aborted)pane.textContent='当前无法在本机翻译，可复制原文后使用系统翻译。'
  }finally{clearTimeout(timer);engine?.destroy?.()}
 }
 labels.forEach((button,i)=>button.onclick=()=>{
  list.hidden=button.getAttribute('aria-expanded')==='true'
  labels.forEach(el=>el.setAttribute('aria-expanded',String(el===button&&!list.hidden)))
  if(list.hidden)return
  list.innerHTML=Object.entries(languages).map(([code,name])=>`<button value="${code}" aria-pressed="${pair[i]===code}">${name}</button>`).join('')
  list.onclick=e=>{
   const lang=e.target.value
   if(!lang)return
   list.hidden=true
   button.setAttribute('aria-expanded','false')
   button.focus({preventScroll:true})
   if(lang===pair[i])return
   if(lang===pair[1-i])pair.reverse()
   else pair[i]=lang
   translate()
  }
 })
 copy.forEach((button,i)=>button.onclick=async()=>{
  const label=i?'复制译文':'复制原文'
  try{await navigator.clipboard.writeText(i?pane.textContent:text);button.lastChild.data='已复制'}
  catch{button.lastChild.data='请长按复制'}
  setTimeout(()=>button.lastChild.data=label,1600)
 })
 translate()
}
