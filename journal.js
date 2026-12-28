const dayKey=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()].join('/')
const timeOf=ms=>{const n=Math.floor(ms/60000);return (n>=60?Math.floor(n/60)+' 时 ':'')+(ms>0&&!n?'不足 1':n%60)+' 分'}
const sumTime=b=>b.visits.reduce((n,[l,r])=>n+r-l,b.minutes*60000)
const periods=['周报','月报','年报','全部'],metrics=['阅读时长','划线','批注','回复']
let period=0,date,person=0,metric=0,allDays,picked=-1;
function collect(){
 let days=new Map()
 function row(t,b){
  const d=new Date(t),key=dayKey(d)
  if(!days.has(key))days.set(key,{date:new Date(d.getFullYear(),d.getMonth(),d.getDate()),ms:0,counts:[[0,0,0,0],[0,0,0,0]],books:new Map(),done:new Set(),late:-1})
  const r=days.get(key);if(!r.books.has(b))r.books.set(b,0);return r
 }
 for(const b of db.books.filter(b=>!b.trash)){
  const spans=person===0?b.visits:person===1?b.aiVisits||[]:b.visits.concat(b.aiVisits||[])
  for(let [s,end] of spans){
   while(s<end){
    const midnight=new Date(s);midnight.setHours(24,0,0,0)
    const e=Math.min(+midnight,end),r=row(s,b),d=new Date(e-1)
    r.ms+=e-s;r.books.set(b,r.books.get(b)+e-s)
    const clock=(d.getHours()+19)%24*3600+d.getMinutes()*60+d.getSeconds()
    if(clock>r.late){r.late=clock;r.stop=new Date(e);r.last=b}
    s=e
   }
  }
  if(person!==1)for(const t of b.finished)row(t,b).done.add(b)
  for(const n of b.notes){
   row(n.at,b).counts[n.by][1]++
   const root=rootOf(n)
   for(const m of n.messages)row(m.at,b).counts[m.by][m===root?2:3]++
  }
 }
 return [...days.values()].sort((a,b)=>a.date-b.date)
}
function bounds(){
 const y=date.getFullYear(),m=date.getMonth(),d=date.getDate(),mon=d-(date.getDay()+6)%7
 const t=(mo,da=1)=>new Date(y,mo,da)
 return [[t(m,mon),t(m,mon+7)],[t(m),t(m+1)],[t(0),t(12)],[new Date(0),new Date(8640000000000000)]][period]
}
function count(r,k=metric,who=person){return !r?0:k===0?r.ms:who===2?r.counts[0][k]+r.counts[1][k]:r.counts[who][k]}
function stats(){
 show('stats');period=metric=person=0;date=new Date();if(demo&&!db.activeWeek)date.setDate(date.getDate()-(date.getDay()||7))
 allDays=collect()
 room.innerHTML=roomBar('共读记录','home',action('faces','编辑头像和名字','profileEdit'))+segments(periods,period)+'<div id="report"></div>'
 const choose=bindSegment(period,k=>{
  const day=period===1&&k===0&&picked>=0?new Date(date.getFullYear(),date.getMonth(),picked+1):null
  if(k===0)date=day||new Date()
  period=k
  renderReport(day?(day.getDay()+6)%7:-1)
 })
 swipe($('#report'),delta=>choose(Math.max(0,Math.min(3,period+delta))),'canvas, .grid, .metrics')
 renderReport()
}
const md=d=>(d.getMonth()+1)+' 月 '+d.getDate()+' 日'
function renderReport(selected=-1){
 const [from,to]=bounds(),y=from.getFullYear(),m=from.getMonth()
 const last=new Date(+to-1)
 const rows=allDays.filter(r=>r.date>=from&&r.date<to)
 const sum=new Map(),finished=new Set()
 for(const r of rows){for(const [b,t] of r.books)sum.set(b,(sum.get(b)||0)+t);for(const b of r.done)finished.add(b)}
 if(period===3)for(const b of db.books.filter(b=>!b.trash)){sum.set(b,(person===1?0:sumTime(b))+(person===0?0:(b.aiVisits||[]).reduce((n,[s,e])=>n+e-s,0)));if(person!==1&&b.status===2)finished.add(b)}
 const list=[...sum].sort((a,b)=>b[1]-a[1])
 const total=list.reduce((v,[b,n])=>v+n,0)
 function peak(title,get,format,which){
  const r=rows.filter(a=>get(a)>0).sort((a,b)=>get(b)-get(a))[0]
  if(!r)return ''
  const b=which?which(r):[...r.books].sort((a,b)=>b[1]-a[1])[0][0]
  return `<div class="row peak"><div>${title}<small>${md(r.date)} · ${html(b.title)}</small></div><i></i>${format(r)}</div>`
 }
 const notes=r=>count(r,2,2)
 $('#report').innerHTML=`<div class="row range"><b>${[md(from)+' – '+md(last),y+' 年 '+(m+1)+' 月',y+' 年','全部时间'][period]}</b><i></i>${period===3?'':action('earlier','上一期','prev')+action('later','下一期','next')}</div>
 <div class="layout"><div><div class="row measures"><div><small>阅读时长</small>${timeOf(total)}</div><div><small>阅读天数</small>${rows.filter(r=>r.ms).length} 天</div><div><small>读完</small>${finished.size} 本</div></div>
 <section class="chart"><div id="authors"></div><div id="plot"></div></section></div>
 <div><section class="volumes"><div class="row"><b>${['本周','本月','年度','全部'][period]}书目</b><i></i><small>${list.length} 本</small></div>
 <div class="books">${list.map(([b,t])=>`<button data-act="volume:${b.id}">${cover(b)}<b>${html(b.title)}</b><small>${t?timeOf(t):finished.has(b)?'已读完':b.notes.length?'有划线或批注':'暂无时长'}</small></button>`).join('')}</div>${list.length?'':'<p class="empty">暂无阅读记录</p>'}</section>
 ${rows.length?'<section><b>特别的日子</b>'+peak('读得最久',r=>r.ms,r=>timeOf(r.ms))+peak('读到最晚',r=>r.late+1,r=>r.stop.toTimeString().slice(0,5),r=>r.last)+peak('批注最多',notes,r=>notes(r)+' 条')+'</section>':''}</div></div>
 <div class="row bottom"><i></i><small>Read Together　/　Sia-Archer</small></div>`
 if(period!==3)$('[data-act="later"]').disabled=to>new Date()
 function alignDot(){
  const active=$('.metrics .active')
  dot.style.transform='translateX('+(active.offsetLeft-1)+'px)'
 }
 function normalized(k,values){
  // Keep the scale stable across both readers, including the combined view.
  const ceiling=k?Math.max(1,...rows.map(r=>count(r,k,2))):Math.max(75,Math.ceil(Math.max(...values)/900000)*15)*60000
  return values.map(v=>v/ceiling)
 }
 picked=selected
 let showDay, series, levels, animateTo, repaint, moving=0, canvas, dot;
 function plot(){
  const who=$('#authors')
  if(!who.children.length){
   who.innerHTML='<div class="people row">'+people.map((s,i)=>'<button data-act="person:'+i+'">'+(i<2?identity(i):s)+'</button>').join('')+'</div><div class="row metrics"><i></i>'+metrics.map((s,k)=>'<button data-act="metric:'+k+'">'+s+'<span></span></button>').join('')+'</div>'
  }
  $$('.people button').forEach((b,i)=>b.setAttribute('aria-pressed',i===person))
  $$('.metrics button').forEach((b,k)=>{
   b.classList.toggle('active',k===metric);b.setAttribute('aria-pressed',k===metric)
   b.firstElementChild.textContent=k?' '+rows.reduce((v,r)=>v+count(r,k),0):''
  })
  dot=$('.metrics i')
  alignDot()
  const values=[],labels=[],packs=[];
  let offset=0;
  if(period<2){
   offset=(from.getDay()+6)%7
   for(let d=new Date(from);d<to;d.setDate(d.getDate()+1)){
    const item=rows.find(r=>+r.date===+d)
    labels.push(period?d.getDate():'一二三四五六日'[(d.getDay()+6)%7]);values.push(count(item));packs.push(item?[item]:[])
   }
  }else{
   const years=[...new Set(rows.map(r=>r.date.getFullYear()))]
   for(const k of period===2?Array.from({length:12},(_,j)=>j+1):years){
    const pack=rows.filter(r=>(period===2?r.date.getMonth()+1:r.date.getFullYear())===k)
    labels.push(k+(period===2?' 月':' 年'));packs.push(pack);values.push(pack.reduce((a,r)=>a+count(r),0))
   }
  }
  const max=Math.max(1,...values),val=v=>metric?String(v):timeOf(v),el=$('#plot')
  if(!el.children.length){
   el.innerHTML=(period===0?'<canvas aria-label="一周趋势"></canvas>':'')+'<div class="grid p'+period+'">'+(period===1?[...'一二三四五六日'].map(s=>'<small>'+s+'</small>').join('')+'<i></i>'.repeat(offset):'')+labels.map((v,i)=>'<button data-act="day:'+i+'">'+v+'<small></small></button>').join('')+'</div><div id="peek"></div>'
  }
  const grid=$('.grid'),buttons=[...grid.querySelectorAll('button')];
  buttons.forEach((b,i)=>{
    b.style.setProperty('--a',values[i]/max);b.title=val(values[i])
    b.querySelector('small').textContent=values[i]?val(values[i]):'–'
  })
  function pointAt(index){
   picked=index
   grid.style.setProperty('--at',Math.max(0,index));grid.classList.toggle('picking',index>=0)
   buttons.forEach((b,i)=>{b.setAttribute('aria-pressed',i===index);b.classList.toggle('sel',i===index)})
   if(index<0){$('#peek').textContent='';return}
   const pack=packs[index],titles=new Set(pack.flatMap(r=>[...r.books.keys()].map(b=>b.title)))
   const d=new Date(from);d.setDate(d.getDate()+index)
   $('#peek').textContent=(period===0?md(d):labels[index])+'　'+metrics[metric]+' '+val(values[index])+'　'+[...titles].join(' · ')
  }
  showDay=pointAt
  commands.day=k=>{pointAt(+k===picked?-1:+k);repaint?.(picked)}
  if(picked>=0)pointAt(picked)
  if(period!==0)return
  series=k=>normalized(k,packs.map(pack=>count(pack[0],k)))
  const target=normalized(metric,values)
  if(!canvas){
   canvas=$('#plot canvas')
   const reduced=matchMedia('(prefers-reduced-motion: reduce)')
   levels=target.slice()
   let center=-1,amount=0,anim=null,spot=null
   function paint(now){
    moving=0
    if(!canvas.isConnected)return
    if(anim){
     const t=Math.min(1,Math.max(0,(now-anim.time)/420)),mix=t*t*(3-2*t)
     levels=anim.to.map((v,i)=>anim.prev[i]+(v-anim.prev[i])*mix)
     if(t===1)anim=null
    }
    if(spot){
     const t=Math.min(1,Math.max(0,(now-spot.time)/160)),mix=1-(1-t)**3
     center=spot.x+(spot.to-spot.x)*mix;amount=spot.a+(spot.goal-spot.a)*mix
     if(t===1)spot=null
    }
    wave(canvas,levels,center,amount)
    if(anim||spot)queue()
   }
   function queue(){if(!moving)moving=requestAnimationFrame(paint)}
   animateTo=(to,direct=false)=>{
    if(direct||reduced.matches){levels=to;anim=null}
    else anim={time:performance.now(),prev:levels.slice(),to}
    queue()
   }
   repaint=(i,follow=false)=>{
    if(center===-1||amount===0)center=i
    const to=i<0?center:i,goal=i<0?0:1
    if(follow||reduced.matches){center=to;amount=goal;spot=null}
    else spot={x:center,to,a:amount,goal,time:performance.now()}
    queue()
   }
   const track=e=>{
    const r=canvas.getBoundingClientRect(),u=Math.min(6,Math.max(0,7*(e.clientX-r.left)/r.width-.5))
    if(Math.round(u)!==picked)showDay(Math.round(u))
    repaint(u,true)
   }
   let origin
   el.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||!e.target.closest('canvas,.grid'))return
    origin={x:e.clientX,y:e.clientY,drag:false}
    if(e.target===canvas){canvas.setPointerCapture(e.pointerId);track(e)}
   }
   el.onpointermove=e=>{
    if(!origin||!e.isPrimary)return
    const dx=Math.abs(e.clientX-origin.x),dy=Math.abs(e.clientY-origin.y)
    if(!origin.drag&&dy>dx&&dy>6){origin=null;return}
    if(dx<4&&!origin.drag)return
    if(!origin.drag&& !canvas.hasPointerCapture(e.pointerId))el.setPointerCapture(e.pointerId)
    origin.drag=true;track(e)
   }
   el.onpointerup=el.onpointercancel=()=>{origin=null;repaint(picked)}
   canvas.ondblclick=()=>{showDay(-1);repaint(-1)}
   room.resize=()=>{if(canvas.isConnected){alignDot();queue()}}
   paint(performance.now())
  }else animateTo(target)
 }
 commands.person=k=>{person=+k;allDays=collect();renderReport(picked)}
 commands.metric=k=>{metric=+k;plot()}
 plot()
 if(period!==0)room.resize=alignDot
 const bar=$('.metrics'),tabs=$$('.metrics button')
 let drag
 bar.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return
  drag={x:e.clientX,y:e.clientY,index:metric,stops:tabs.map(b=>b.offsetLeft)}
 }
 bar.onpointermove=e=>{
  if(!drag||!e.isPrimary)return
  const dx=e.clientX-drag.x
  if(!bar.hasPointerCapture(e.pointerId)||!bar.classList.contains('drag')){
   if(Math.abs(dx)<6)return
   if(Math.abs(dx)<Math.abs(e.clientY-drag.y)){drag=null;return}
   bar.setPointerCapture(e.pointerId)
   bar.classList.add('drag')
   if(canvas)drag.series=metrics.map((_,k)=>k===metric?levels.slice():series(k))
  }
  const s=drag.stops,x=Math.max(s[0],Math.min(s[3],s[metric]+dx))
  const i=Math.min(2,s.findLastIndex(left=>left<=x)),t=(x-s[i])/(s[i+1]-s[i])
  drag.index=i+Math.round(t)
  dot.style.transform='translateX('+(x-1)+'px)'
  if(drag.series){
   const a=drag.series[i],b=drag.series[i+1]
   animateTo(a.map((v,j)=>v+(b[j]-v)*t),true)
  }
 }
 bar.onpointerup=bar.onpointercancel=e=>{
  if(!drag||!e.isPrimary)return
  if(bar.classList.contains('drag')){
   bar.classList.remove('drag')
   commands.metric(e.type==='pointercancel'?metric:drag.index)
  }
  drag=null
 }
}
window.addEventListener('resize',()=>{if(view==='stats')room.resize?.()})
function wave(c,levels,focus,power){
 const w=c.clientWidth,h=c.clientHeight,d=Math.min(3,devicePixelRatio||1),g=c.getContext('2d')
 if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){
  c.width=Math.round(w*d);c.height=Math.round(h*d)
 }
 g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);g.fillStyle=getComputedStyle(c).color
 const gap=w/77
 const v=i=>levels[i]||0
 function tangent(i){
  const a=v(i)-v(i-1),b=v(i+1)-v(i)
  return a*b<=0?0:2*a*b/(a+b)
 }
 function height(p){
  const i=Math.floor(p),t=p-i
  return v(i)+(v(i+1)-v(i))*t*t*(3-2*t)+t*(1-t)*((1-t)*tangent(i)-t*tangent(i+1))
 }
 for(let j=0;j<77;j++){
  const x=(j+.5)*gap,p=(j-5)/11,z=height(p),cells=z*(h-14)*.83/gap
  if(cells<=0)continue
  const tilt=.24*(height(p-.36)-height(p+.36)),light=1-.55*power*Math.min(1,Math.abs(focus-p))
  for(let y=0;y<=Math.ceil(cells);y++){
   const edge=Math.min(1,cells-y+.22);if(edge<=0)break
   const t=y/Math.max(cells,1),core=Math.exp(-(((t-.78-tilt)/.43)**2))
   const tone=Math.min(1,.23+.22*t+(.28+.4*Math.sqrt(z))*core)
   const size=gap*(.31+.39*tone)*Math.sqrt(edge)
   g.globalAlpha=(.12+.85*tone)*light*Math.min(1,cells)
   g.fillRect(x-size/2,h-4-y*gap-size/2,size,size)
  }
 }
}
function shift(dir){
 const [s]=bounds();date=new Date(s)
 if(period===0)date.setDate(s.getDate()+7*dir)
 if(period===1)date.setMonth(s.getMonth()+dir)
 if(period===2)date.setFullYear(s.getFullYear()+dir)
 renderReport()
}
Object.assign(commands,{stats,earlier:()=>shift(-1),later:()=>shift(1),
 volume(id){
  const b=db.books.find(b=>b.id===id)
  readerSheet(html(b.title),`<div class="menu volumeInfo">
   <div class="profile">${cover(b)}<div>${[0,1].map(i=>`<p>${html(readerName(i))} · ${b.pos[i]}%<progress max="100" value="${b.pos[i]}"></progress></p>`).join('')}<small>累计 ${timeOf(sumTime(b))}</small></div></div>
   ${newestNotes(b).slice(0,2).map(n=>'<div><p>'+html(quote(b,n))+'</p>'+noteAuthor(n)+'</div>').join('')}
  </div>${action('open:'+id,'打开这本书','','solid')}`)
 }
})
