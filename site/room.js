'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const room=$('#room'), sheet=$('#sheet'), demo=document.documentElement.dataset.place==='demo';
// Never read, overwrite or reset the old trial library: it may contain private imports.
const embedded=document.documentElement.dataset.place==='chatgpt'
// WebKit also fires native pinch gestures. Keep single-touch scrolling intact.
document.addEventListener('gesturestart',e=>e.preventDefault(),{passive:false})
const prefs=embedded?new Map():null
function setting(key,value){
 if(embedded)return value===undefined?prefs.get(key):prefs.set(key,value)
 return value===undefined?localStorage.getItem(key):localStorage.setItem(key,value)
}
const demoKey='rt:demo:samples:v1'
const html=s=>String(s??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';');
const paths={
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
 duplicate:'M9 7h6l4 4v10H9zM15 7v4h4M6 17H4V3h7l3 3',
 refresh:'M20 10a8 8 0 1 0-2 7M20 4v6h-6',
 upload:'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 bin:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 check:'M4 12l5 5L20 6',down:'M6 9l6 6 6-6',
 profileEdit:'M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM11 20H3v-1a6 6 0 0 1 6-6h2q1.3 0 2.3.5M14 18l5.7-5.7a1.4 1.4 0 0 1 2 2L16 20l-2.6.6zM18.6 13.4l2 2',
 back:'M20 12H4m7-7-7 7 7 7',next:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',plus:'M12 4v16M4 12h16',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',stats:'M4 20V11h3v9z M11 20V4h3v16z M18 20V8h3v12z',send:'M3 11 21 3l-8 18-2-8zM11 13 21 3',close:'M5 5l14 14M19 5 5 19',mark:'M6 21V4h12v17l-6-5z',more:'M4 12h.2m7.7 0h.2m7.7 0h.2'};
function icon(key){return `<svg aria-hidden="true" viewBox="0 0 24 24" style="stroke-width:${key==='more'?3:1.65}"><path d="${paths[key]}"/></svg>`}
function action(a,label,key='',cls=''){return `<button class="${cls}" data-act="${a}" aria-label="${html(label)}">${key?icon(key):cls==='palette'?'':html(label)}</button>`}
const UID=()=>crypto.randomUUID(), people=['读者','共读者','一起'], filters=['在读','未读','已读'];
let db,focusID,tab=0,view='shelf',revision,writing=Promise.resolve(),blocked=false,group='',lastTimer;
const current=()=>db.books.find(b=>b.id===focusID);
const pic=s=>/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(s||'')?s:'';
const readerName=i=>db.names?.[i]?.trim()||people[i]
function avatar(i,src=db.faces[i]){return `<span class="face face${i}">${pic(src)?'<img src="'+src+'" alt="">':''}</span>`}
function identity(i){return avatar(i)+'<bdi>'+html(readerName(i))+'</bdi>'}
function cover(b){let src=pic(b.cover)||(Number.isInteger(b.art)?'covers/'+b.art+'.png':'');return `<div class="cover">${src?`<img alt="${html(b.title)}" src="${src}">`:`<div class="paper">${html(b.title)}<small>${html(b.author)}</small></div>`}</div>`}
function book(title,author,text){return {id:UID(),title,author,text,status:1,pos:[0,0],minutes:0,visits:[],notes:[],marks:[],finished:[],group:''}}
function seed(){
 const books=sample.map(r=>Object.assign(book(r.title,r.author,r.text),r));
 const base=new Date();base.setDate(base.getDate()-(base.getDay()||7)-7);
 const at=(d,h)=>new Date(base.getFullYear(),base.getMonth(),base.getDate()+d,h).getTime();
 const rose=books[2],start=rose.text.indexOf('她把玫瑰夹进书里');
 rose.notes.push({id:UID(),start,end:rose.text.indexOf('。',start)+1,by:1,at:at(7,21),messages:[
 {by:1,at:at(7,21),text:'你有过翻开一本旧书，才发现里面还藏着一朵花的时候吗？'},
 {by:0,at:at(7,21)+120000,text:'我也夹过花，后来忘了夹在哪本书里。'},
 {by:1,at:at(7,21)+180000,text:'那你每次翻旧书，都有可能撞见一个春天。'}]});
 for(let d=-92;d<=7;d++){
  if(d<1&&d%4===0)continue;
  let i=(d+97)%7,b=books[[0,1,0,2,1,2,0][i]],t=at(d,19);
  let m=d>0?[12,38,65,16,44,32,18][i]:12+Math.abs(d*7)%43;
  b.visits.push([t,t+m*60000]);
  if(d<=0||b===rose)continue;
  for(let k=0;k<[1,3,4,1,2,1,2][i];k++){
    const a=b.text.split('\n').filter(s=>s.length>8),fragment=a[(d+k*4)%a.length],pos=b.text.indexOf(fragment);
    b.notes.push({id:UID(),start:pos,end:pos+fragment.length,by:k%2,at:t+k*60000,messages:(d+k)%3===0?[]:[{by:k%2,at:t+k*60000,text:['这个细节值得再读一次。','这里的时间好像走得慢一点。','下次读到这里，记得告诉我。'][k%3]}]})
  }
 }
 for(let i of [0,1,2]){books[i].status=0;books[i].pos=[[63,49],[30,22],[8,36]][i]}
 books[0].finished=[at(5,19)];books[3].status=2;books[3].pos=[100,100];
 // Stable sample IDs let a failed first draft reopen even before the first library save.
 for(const b of books){b.id='sample-'+b.art;b.notes.forEach((n,i)=>n.id=b.id+'-'+i)}
 return {books:[books[0],books[2],books[1],...books.slice(3)],faces:['',''],groups:[]}
}
function toast(s){clearTimeout(lastTimer);$('#notice').textContent=s;lastTimer=setTimeout(()=>$('#notice').textContent='',2400)}
function demoState({books,faces,names,...settings}){
 // Persist activity, not book content. The bundled samples supply all text and covers.
 return {...settings,books:books.map(({art,id,status,pos,offset,minutes,visits,notes,marks,finished,group,extraGroups,trash})=>
  ({art,id,status,pos,offset,minutes,visits,notes,marks,finished,group,extraGroups,trash}))}
}
function loadDemo(){
 const saved=JSON.parse(localStorage.getItem(demoKey)||'null')
 if(!saved)return seed()
 const state=demoState(saved)
 state.faces=['','']
 const sources=new Map(sample.map(src=>[src.art,src]))
 state.books=state.books.filter(b=>sources.has(b.art)).map(b=>({...b,...sources.get(b.art)}))
 if(new Set(state.books.map(b=>b.art)).size!==sample.length||state.books.length!==sample.length)throw Error('样书记录不完整')
 // Remove only legacy trial profiles. Keep reading activity and unrelated keys.
 if('faces' in saved||'names' in saved){
  delete saved.faces;delete saved.names
  try{localStorage.setItem(demoKey,JSON.stringify(saved))}catch{}
 }
 return state
}
// Only send new texts, changed reader activity and changed human annotations.
let synced
// Older servers only return ETag. Never promote a weak tag to a strong one.
const roomRevision=r=>r.headers.get('X-Room-Revision')||r.headers.get('ETag')
function changesFor(next){
 const prefs={},books=[],prior=new Map(synced.books.map(b=>[b.id,b]))
 const different=(a,b)=>JSON.stringify(a)!==JSON.stringify(b)
 for(const k of ['names','faces','groups'])if(different(next[k],synced[k]))prefs[k]=next[k]
 function activity({pos,group,extraGroups=[],status,visits,finished,marks,trash=false,offset=0}){
  return {progress:pos[0],group,extraGroups,status,visits,finished,marks,trash,offset}
 }
 for(const b of next.books){
  const old=prior.get(b.id),item={id:b.id,lines:[]}
  if(!old)item.create={title:b.title,author:b.author,text:b.text,cover:b.cover,chapters:b.chapters}
  if(!old||different(activity(b),activity(old)))item.activity=activity(b)
  const existing=new Map(old?.notes.map(n=>[n.id,n]))
  for(const n of b.notes){
   const prior=existing.get(n.id)
   if(prior&&!different(n.messages.filter(m=>!m.by),prior.messages.filter(m=>!m.by)))continue
   const {excerpt,...line}=n
   item.lines.push({...line,messages:n.messages.filter(m=>m.by===0&&!m.archived)})
  }
  if(item.activity||item.lines.length)books.push(item)
 }
 return {prefs,books}
}
// Explicit edits are staged separately. A later heartbeat must never save a failed edit.
function save(updateWeek=true,edit){
 async function write(){
  try{
   const next=edit?structuredClone(db):db
   if(edit)edit(next)
   if(demo){
    const state=demoState(next)
    if(updateWeek)state.activeWeek=Date.now()
    localStorage.setItem(demoKey,JSON.stringify(state))
    if(updateWeek)db.activeWeek=state.activeWeek
   }else{
    if(blocked)throw Error('conflict')
    const snapshot=structuredClone(next)
    const delta=changesFor(snapshot)
    if(embedded){
     await host.save(delta.books)
     synced=snapshot
    }else{
    const r=await fetch('/room',{method:'PATCH',headers:{'Content-Type':'application/json','If-Match':revision},body:JSON.stringify(delta)})
    if(r.status===409||r.status===412)blocked=true
    if(!r.ok)throw Error('write')
    revision=roomRevision(r);synced=snapshot
    }
   }
   if(edit)edit(db)
   return true
  }catch(e){
   const why=blocked?'书房有新记录，请保留草稿，刷新后重试':demo?'本机存储不可用或空间不足，请腾出空间后重试':'未能连接或保存，请重试'
   if(!edit)toast('未保存 · '+why)
   return false
  }
 }
 if(demo)return write()
 return writing=writing.then(write)
}
function saveBook(b,edit){return save(true,data=>edit(data.books.find(item=>item.id===b.id)))}
function saveError(text){
 const message=blocked?'未保存 · 书房已更新，请先保留草稿再刷新。':text+' · '+(demo?'请检查本机存储空间后重试':'请检查连接后重试')
 if(!sheet.open){toast(message);return}
 let el=sheet.querySelector('.save-error')
 if(!el){el=document.createElement('small');el.className='save-error';el.setAttribute('role','alert');sheet.append(el)}
 el.textContent=message
}
const drafts=new Map(),draftPrefix='rt:draft:'+document.documentElement.dataset.place+':'
function draftFor(field,id){
 const key=draftPrefix+id
 try{field.value=drafts.get(key)??sessionStorage.getItem(key)??''}catch{field.value=drafts.get(key)||''}
 if(field.value)drafts.set(key,field.value)
 function remember(value){
  if(value)drafts.set(key,value);else drafts.delete(key)
  try{if(value)sessionStorage.setItem(key,value);else sessionStorage.removeItem(key)}catch{}
 }
 field.oninput=()=>{if(drafts.has(key))remember(field.value)}
 return remember
}
const nightPaper=matchMedia('(prefers-color-scheme: dark)')
function applyPaper(){
 const key=setting('rt:paper')||'night'
 document.documentElement.dataset.theme=key==='auto'?(nightPaper.matches?'night':'ivory'):key
}
nightPaper.addEventListener('change',()=>{if(setting('rt:paper')==='auto')applyPaper()})
async function boot(){
 try{
  applyPaper()
  if(demo){
   db=loadDemo()
   $('#edition').innerHTML='互动试读 · 仅限样书 · 预设回复'+action('reset','重置');
   focusID=db.books.find(b=>b.art===2)?.id
  }else if(embedded){
   $('#edition').hidden=true
   db=await host.load();synced=structuredClone(db)
  }else{
   $('#edition').hidden=true;const r=await fetch('/room',{cache:'no-store',headers:{'X-Reader-Mode':'chapters'}});if(!r.ok)throw Error('无法打开书房')
   db=await r.json();synced=structuredClone(db);revision=roomRevision(r)
  }
  tab=[0,1,2].find(t=>db.books.some(b=>!b.trash&&b.status===t))??0
  shelf()
 }catch{room.innerHTML='书房暂时打不开。'+(embedded?action('reload','重新加载书架'):'请刷新重试。')}
}
function roomBar(title,back,right=''){return `<header>${back==='theme'?action('theme','切换纸张颜色','', 'palette'):action(back,'返回','back')}<b>${title}</b>${right||'<span></span>'}</header>`}
function modal(content){sheet.classList.remove('floating','leaving');sheet.innerHTML=content; if(!sheet.open)sheet.showModal()}
function menu(label,contents){readerSheet(label,`<div class="menu options">${contents}</div>`)}
function segments(list,index){return `<div class="seg" style="--n:${list.length};--x:${index}"><i></i>${list.map((s,i)=>`<button data-tab="${i}" aria-pressed="${index===i}">${s}</button>`).join('')}</div>`}
function bindSegment(index,change,bar=$('.seg')){
 const buttons=[...bar.querySelectorAll('button')],n=buttons.length;
 let start,slide=false;
 const move=x=>bar.style.setProperty('--x',x);
 function choose(k){
  move(k);buttons.forEach((b,i)=>b.setAttribute('aria-pressed',k===i));
  if(index!==k){index=k;change(k)}
 }
 bar.onclick=e=>{if(!slide&&e.target.dataset.tab!=null)choose(+e.target.dataset.tab)};
 bar.onpointerdown=e=>{slide=false;start=e.clientX}
 bar.onpointermove=e=>{
  if(start==null||Math.abs(e.clientX-start)<6&&!slide)return;
  slide=true;bar.setPointerCapture(e.pointerId);bar.classList.add('drag');
  const r=bar.getBoundingClientRect();move(Math.max(0,Math.min(n-1,(e.clientX-r.left)/r.width*n-.5)))
 };
 bar.onpointerup=()=>{start=null;bar.classList.remove('drag');if(slide)choose(Math.round(+bar.style.getPropertyValue('--x')));setTimeout(()=>slide=false,0)};
 bar.onpointercancel=()=>{start=null;bar.classList.remove('drag');move(index)}
 return choose
}
function swipe(el,onSwipe,ignore=''){
 let xy;
 function suppress(e){e.stopPropagation();e.preventDefault()}
 el.addEventListener('pointerdown',e=>{el.removeEventListener('click',suppress,true);xy=!e.isPrimary||(ignore&&e.target.closest(ignore))?null:[e.clientX,e.clientY]});
 el.addEventListener('pointercancel',()=>xy=null)
 el.addEventListener('pointerup',e=>{
  if(!xy)return;
  const dx=e.clientX-xy[0],dy=e.clientY-xy[1];xy=null;
  if(Math.abs(dx)<38||Math.abs(dx)<1.6*Math.abs(dy))return;
  el.addEventListener('click',suppress,{capture:true,once:true,signal:AbortSignal.timeout(320)});
  onSwipe(dx<0?1:-1)
 })
}
function show(where){room.readerFetch?.abort();room.readerFetch=null;room.resize=()=>{};sheet.onclose=null;view=where;sheet.close();room.className=where;window.scrollTo(0,0)}
const activeBooks=()=>db.books.filter(b=>!b.trash)
const visible=()=>activeBooks().filter(b=>!group||b.group===group||b.extraGroups?.includes(group))
let shelfQuery=''
const matches=(text,term)=>text.toLocaleLowerCase().includes(term.trim().toLocaleLowerCase())
const shelfList=()=>visible().filter(b=>b.status===tab&&matches(b.title+' '+b.author,shelfQuery))
paths.keyboard='M3 4h18v12H3z M6 8h.2M10 8h.2M14 8h.2M18 8h.2M8 12h8M9 19l3 2 3-2'
function keyboardKey(field){
 const key=document.createElement('button')
 key.type='button';key.className='hideKeys';key.setAttribute('aria-label','收起键盘')
 key.innerHTML=icon('keyboard')
 key.onmousedown=e=>e.preventDefault()
 key.onclick=()=>{field.blur();key.blur()}
 field.after(key)
}
function searchField(id){
 const field=$('#'+id)
 keyboardKey(field)
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)field.blur()}
 return field
}
function searchBox(id,title){
 return `<div class="book-search">${icon('search')}<input id="${id}" aria-label="${title}" placeholder="${title}" autocomplete="off" enterkeyhint="search">${id==='kw'?action('clearQuery','关闭搜索','close'):''}</div>`
}
function shelf(){
 show('shelf')
 room.innerHTML=roomBar('BOOKS','theme',embedded?action('reload','刷新书架','refresh'):action('add','添加书籍','plus'))+`<div class="row shelfhead"><strong>${html(group||'书房')}</strong><small>${visible().length} 本书</small><i></i>${action('search','搜索书籍','search')}${action('stats','共读记录','stats')}</div>
 <div id="shelf-search" hidden>${searchBox('kw','书名或作者')}</div>
 <div class="row">${segments(filters,tab)}<i></i><button data-act="manage">管理 ${icon('next')}</button></div><div class="spread"></div>`
 const input=searchField('kw')
 input.value=shelfQuery
 const toggle=on=>{
  $('#shelf-search').hidden=!on
  $('[data-act="search"]').setAttribute('aria-expanded',on)
  if(!on&&shelfQuery){input.value=shelfQuery='';spread()}
 }
 commands.search=()=>{toggle($('#shelf-search').hidden);if(!$('#shelf-search').hidden)input.focus()}
 commands.clearQuery=()=>toggle(false)
 input.oninput=()=>{shelfQuery=input.value;spread()}
 input.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing)toggle(false)})
 toggle(!!shelfQuery)
 bindSegment(tab,k=>{tab=k;spread()});spread()
}
function spread(){
 const list=shelfList(),host=$('.spread')
 host.turn=null
 host.classList.toggle('shelf-grid',tab!==0||!list.length)
 if(tab||!list.length){
  const msg=shelfQuery?'没有找到这本书':'暂无书籍'
  host.innerHTML=(tab?`<div class="row"><small>${tab===1?'尚未开始':'已经读完'}</small><i></i><small>${list.length} 本</small></div>`:'')+
   (list.length?'<div class="shelf-cards">'+list.map(b=>`<button data-act="open:${b.id}">${cover(b)}<b>${html(b.title)}</b><small>${html(b.author)}</small><small class="row">${tab===2?'已读':'未开始'}<i></i>${tab===2?'100%':''}</small><progress value="${tab===2?100:0}" max="100"></progress></button>`).join('')+'</div>':'<p class="empty">'+msg+'</p>')
  return
 }
 let i=Math.max(0,list.findIndex(b=>b.id===focusID));focusID=list[i].id
 host.innerHTML=`<div class="rack"><div class="fan">${list.map((b,j)=>`<button data-id="${b.id}" aria-label="${html(b.title)}" data-act="pick">${cover(b)}</button>`).join('')}</div><div class="dots" role="slider" tabindex="0" aria-label="切换在读书籍" aria-valuemin="1" aria-valuemax="${list.length}"></div></div><div class="info"></div>`
 const fan=$('.fan'),cards=[...fan.children],dots=$('.dots')
 // A single continuous target, not tiny individual buttons.
 dots.innerHTML='<span></span>'.repeat(list.length)
 function scrub(x){
  let k=0
  while(k<list.length-1&&x>dots.children[k].getBoundingClientRect().right)k++
  if(k!==i)turn(k)
 }
 dots.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return
  dots.setPointerCapture(e.pointerId);scrub(e.clientX)
 }
 dots.onpointermove=e=>{if(e.isPrimary&&dots.hasPointerCapture(e.pointerId))scrub(e.clientX)}
 dots.onkeydown=e=>{
  const target={Home:0,End:list.length-1,ArrowUp:i+1,ArrowDown:i-1,ArrowLeft:i-1,ArrowRight:i+1}[e.key]
  if(target==null)return
  e.preventDefault();e.stopPropagation();turn(target)
 }
 function position(delta){
  for(const [k,el] of cards.entries()){
   const d=k-i+delta,z=Math.abs(d)
   el.style.setProperty('--d',d);el.style.setProperty('--z',z)
   el.hidden=z>2.2
   el.style.pointerEvents=z>=1.6?"none":""
  }
 }
 function turn(j){
  i=Math.min(list.length-1,Math.max(0,j));focusID=list[i].id
  cards.forEach((el,k)=>{
   el.tabIndex=k===i?0:-1
   el.setAttribute('aria-current',k===i)
   dots.children[k].classList.toggle('here',k===i)
  })
  dots.setAttribute('aria-valuenow',i+1)
  dots.setAttribute('aria-valuetext',(i+1)+' / '+list.length+' · '+list[i].title)
  const dot=dots.children[i]
  if(dots.scrollWidth>dots.clientWidth)dots.scrollLeft=dot.offsetLeft-dots.firstElementChild.offsetLeft+(dot.offsetWidth-dots.clientWidth)/2
  position(0)
  $('.info').innerHTML=description(list[i])
 }
 let drag
 fan.onpointerdown=e=>{
  if(!e.isPrimary&&drag){drag=null;fan.classList.remove('moving');position(0);return}
  if(e.isPrimary&&e.button===0)drag={id:e.pointerId,x:e.clientX,y:e.clientY}
 }
 fan.onpointermove=e=>{
  if(e.pointerId!==drag?.id)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!drag.active){
   if(Math.max(Math.abs(dx),Math.abs(dy))<7)return
   fan.setPointerCapture(e.pointerId)
   if(Math.abs(dy)>Math.abs(dx)){drag=null;return}
   drag.active=true
   fan.classList.add('moving')
  }
  const edge=i===0&&dx>0||i===list.length-1&&dx<0
  position(dx*(edge ? .34 : 1)/132)
 }
 fan.onpointercancel=fan.onpointerup=fan.onlostpointercapture=e=>{
  if(e.pointerId!==drag?.id)return
  const {active,x}=drag;drag=null
  if(!active)return
  fan.classList.remove('moving')
  const dx=e.clientX-x
  if(e.type==='pointerup'&&Math.abs(dx)>42)turn(i-Math.sign(dx))
  else position(0)
 }
 host.turn=turn;turn(i)
}
function description(b){
 const last=n=>n.messages.at(-1)?.at||n.at
 const annotated=b.notes.filter(rootOf)
 const recent=annotated.reduce((a,n)=>!a||last(n)>last(a)?n:a,null)
 const started=b.pos[0]>0||b.visits.length>0||b.minutes>0
 return `<button class="title" data-act="detail"><strong>${html(b.title)}</strong><small>${html(b.author)}</small></button>
 <div class="reading"><div class="row"><b>阅读进度</b><i></i><small>${started?b.pos[0]+'%':'未开始'}</small></div><progress max="100" value="${b.pos[0]}"></progress>
 <small>${html(readerName(0))} · ${b.pos[0]}%<br>${html(readerName(1))} · ${b.pos[1]}%</small><div class="row"><small>共读 ${timeOf(sumTime(b))}</small><i></i>${action('read',started?'继续阅读':'开始阅读','','solid')}</div></div>
 <div class="row"><b>最近批注</b><i></i>${action('detail',annotated.length?'查看全部 · '+annotated.length:'查看全部')}</div>
 ${recent?`<button class="note" data-act="thread:${recent.id}"><q>${html(quote(b,recent))}</q>
 <small class="byline">${identity(recent.by)}<time>${stamp(last(recent))}</time>${repliesOf(recent).length} 条回复</small></button>`:'<small>暂无批注</small>'}`
}
function stamp(t){
 const d=new Date(t)
 return (d.getMonth()+1)+'/'+d.getDate()+' '+d.toTimeString().slice(0,5)
}
const newestNotes=book=>book.notes.slice().sort((a,b)=>b.at-a.at)
// A reply to a bare underline can be the first message, even by its creator.
function rootOf(n){
 const first=n.messages[0]
 return first?.by===n.by&&!first.local&&first.kind!=='reply'?first:null
}
const repliesOf=n=>n.messages.slice(rootOf(n)?1:0)
function noteCard(b,n,sections,query=''){
 const chapter=sections.findLast(ch=>ch.offset<=n.start)?.title
 const root=rootOf(n),replies=repliesOf(n)
 const expand=query&&replies.some(m=>matches(m.text,query))
 const conversation=replies.length?`<details${expand?' open':''}><summary>${replies.length} 条回复 ${icon('down')}</summary>
  <div class="replyList">${replies.map(m=>`<p><bdi>${html(readerName(m.by))}</bdi>${html(m.text)}</p>`).join('')}</div></details>`:''
 return `<article class="entry"><div class="row"><small>${chapter?html(chapter)+' · ':''}${stamp(n.at)}</small><i></i><button data-act="source:${n.id}">看原文${icon('next')}</button></div>
  <button data-act="thread:${n.id}"><q>${html(quote(b,n))}</q>${root?`<span class="byline from${root.by}">${identity(root.by)}<span>${html(root.text)}</span></span>`:'<small>划线</small>'}</button>${conversation}</article>`
}
function detail(){
 if(embedded&&current().text==null)return host.prepare(current(),detail)
 show('detail')
 const b=current(),last=b.visits.at(-1)?.[1],duration=sumTime(b)
 const progress=b.pos.map((p,i)=>{
  const at=i?null:last
  return `<div><div>${html(readerName(i))} · 上次读到 <strong>${p}%</strong></div><small>${at?'上次 '+stamp(at):p?'时间未记录':'尚未开始'}</small></div>`
 }).join('')
 room.innerHTML=roomBar('BOOKS','home',action('bookmenu','更多书籍操作','more'))+`
 <div class="book-head">${cover(b)}<div>
 <div class="row"><strong>${html(b.title)}</strong><button data-act="statusMenu">${['在读','未开始','已读'][b.status]} ${icon('down')}</button></div>
 <small>${html(b.author)}</small>${action('read','阅读')}</div></div>
 <div class="book-history"><b>共读记录</b><div class="pair">${progress}</div>
 <small>共读 ${duration?timeOf(duration):'尚未记录'}　 最近翻开 ${last?stamp(last):b.pos[0]?'时间未记录':'还没开始'}</small></div>
 ${segments(['书签','批注'],1)}${searchBox('filterNotes','搜索批注、引文、回复…')}<div id="entries"></div>`
 const search=searchField('filterNotes'),entries=$('#entries'),ordered=newestNotes(b),sections=contents(b)
 let notes=true
 function renderEntries(){
  const q=search.value
  const items=notes?ordered.filter(n=>matches([quote(b,n),...n.messages.map(m=>m.text)].join(' '),q)).map(n=>noteCard(b,n,sections,q)):b.marks.map(p=>action('markPage:'+p,markLabel(b,p)+'　›','','entry'))
  entries.innerHTML=items.join('')||'<small>'+(!notes?'暂无书签':q?'没有匹配的批注':'暂无批注')+'</small>'
 }
 search.oninput=renderEntries
 bindSegment(1,k=>{notes=!!k;search.parentElement.hidden=!notes;renderEntries()})
 commands.markPage=k=>{if(!demo)return read(+k);read();pageNo=Math.min(pages-1,+k);flip(0)}
 sheet.onclose=()=>{if(view==='detail'&&entries.isConnected)renderEntries()}
 renderEntries()
}
function floating(key,content){
 const rect=$('[data-act="'+key+'"]').getBoundingClientRect()
 sheet.classList.add('floating')
 sheet.innerHTML=content
 if(!sheet.open)sheet.showModal()
 sheet.style.setProperty('--right',Math.max(12,innerWidth-rect.right)+'px')
 sheet.style.setProperty('--top',Math.max(10,Math.min(rect.bottom+6,innerHeight-sheet.offsetHeight-12))+'px')
}
function option(key,text,glyph='',tail=''){
 return `<button data-act="${key}">${glyph?icon(glyph):'<i></i>'}<span>${html(text)}</span><small>${tail}</small></button>`
}
function transfers(single){
 const lock=demo?'<span role="img" aria-label="仅自部署版可用">'+icon('lock')+'</span>':''
 return option('paste','导入读书笔记','upload',lock)+
  option(demo?'exportInfo':'export',single?'导出本书共读记录':'导出全部共读记录','download',lock)
}
function manage(){
 const books=activeBooks()
 floating('manage','<small>分组</small>'+option('group','全部分组',group?'':'check',books.length)+db.groups.map((g,i)=>option('group:'+i,g,group===g?'check':'',books.filter(b=>b.group===g||b.extraGroups?.includes(g)).length)).join('')+option('newGroup','新建分组','plus')+'<hr>'+transfers(false)+option('bin','回收站','bin'))
}
function bookMenu(){
 const groups=db.groups.map((g,i)=>option('assign:'+i,'移至 '+g,current().group===g?'check':'')).join('')
 floating('bookmenu',groups+transfers(true)+'<hr>'+option('trash','移到回收站','bin'))
}
function selectBook(id){focusID=id;tab=current().status;if(group!==current().group&&!current().extraGroups?.includes(group))group='';detail()}
function listBooks(){
 menu('回收站',db.books.filter(b=>b.trash).map(b=>action('restore:'+b.id,'恢复 · '+b.title)).join('')||'<small>回收站是空的</small>')
}
const commands={reload:()=>boot(),home:shelf,detail,manage,bookmenu:bookMenu,close:()=>closeSheet(),bin:listBooks,
 statusMenu(){floating('statusMenu',filters.map((s,i)=>option('status:'+i,s,current().status===i?'check':'')).join(''))},
 reset(){if(demo&&confirm('清空本机的样书试读记录，恢复示例？')){readingBook=null;localStorage.removeItem(demoKey);for(const k of Object.keys(sessionStorage))if(k.startsWith(draftPrefix))sessionStorage.removeItem(k);location.reload()}},
 pick(k,el){if(el.dataset.id===focusID)detail();else $('.spread').turn(shelfList().findIndex(b=>b.id===el.dataset.id))},
 group(k){shelfQuery='';group=db.groups[k]||'';shelf()},
 newGroup(){
  const books=activeBooks()
  const rows=books.map(b=>`<label><input type="checkbox" value="${html(b.id)}"><span>${html(b.title)}</span><small>${filters[b.status]}</small></label>`).join('')
  readerSheet('新建分组',`<form id="groupEditor">
   <div class="groupBody"><label for="groupName">分组名称</label>
    <div class="withKeys"><input id="groupName" autocomplete="off" placeholder="例如：睡前读" maxlength="32" enterkeyhint="done"></div>
    ${rows?`<div class="row">选择书籍<i></i>可多选</div><div class="groupBooks">${rows}</div>`:''}
   </div>
   <button data-act="saveGroup" type="submit" disabled>创建分组</button>
  </form>`,books.length?'groupList':'')
  const form=$('#groupEditor'),field=$('#groupName'),done=form.querySelector('[type=submit]')
  keyboardKey(field)
  field.oninput=()=>{done.disabled=!field.value.trim();sheet.querySelector('.save-error')?.remove()}
  form.onsubmit=async e=>{
   e.preventDefault()
   const g=field.value.trim()
   if(!g||done.disabled)return
   if(db.groups.includes(g))return saveError('这个分组名已经用过了')
   const ids=new Set([...form.querySelectorAll(':checked')].map(el=>el.value))
   form.inert=done.disabled=true
   const ok=await save(false,data=>{
    data.groups.push(g)
    for(const b of data.books)if(!b.trash&&ids.has(b.id)){
     if(b.group)(b.extraGroups??=[]).push(g)
     else b.group=g
    }
   })
   if(!form.isConnected||!sheet.open)return
   if(ok)return manage()
   form.inert=done.disabled=false;saveError('分组未保存')
  }
 },
 async assign(k){if(await saveBook(current(),b=>{b.group=db.groups[k];b.extraGroups=[]}))detail();else saveError('分组未保存')},
 open:selectBook,async restore(id){if(await saveBook(db.books.find(b=>b.id===id),b=>b.trash=false)){shelf();listBooks()}else saveError('恢复失败')},
 async trash(){if(await saveBook(current(),b=>b.trash=true))shelf();else saveError('未移到回收站')},
 async status(k){
  const at=Date.now()
  if(!await saveBook(current(),b=>{if(+k===2&&b.status!==2)b.finished.push(at);b.status=+k}))return saveError('状态未保存')
  tab=+k;detail()
 }
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act]');if(!el)return;
 const [name,key]=el.dataset.act.split(':');commands[name]?.(key,el)
})
document.addEventListener('keydown',e=>{
 if(sheet.open||e.target.matches('input,textarea,select')||!['ArrowLeft','ArrowRight'].includes(e.key))return;
 const d=e.key==='ArrowLeft'?-1:1;
 if(view==='shelf')$('.spread').turn?.(shelfList().indexOf(current())+d)
 if(view==='reader'&&$('#paper')&&!$('.leaf').busy)flip(d)
})
sheet.addEventListener('click',e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)closeSheet()}})

commands.theme=()=>{
 const next={night:'pink',pink:'ivory',ivory:'night'}
 setting('rt:paper',next[document.documentElement.dataset.theme]||'night')
 applyPaper()
}
