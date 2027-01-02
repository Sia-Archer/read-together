'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {localServer}=require('../server/local.cjs')
const {randomUUID}=require('node:crypto')
const {sectionBook}=require('../server/sections.js')
const make=(width,count)=>Array.from({length:count},(_,i)=>
 ((i%60===0?'第'+(i/60+1)+'章':'')+String(i).padStart(5,'〇')+'晚风穿过树梢，带来远处列车的汽笛声。'.repeat(6)).slice(0,width)).join('\n')
const books=[make(24,51000),make(80,17800),'星'.repeat(6143)+'🌙'+'风吹过雨巷。'.repeat(175000)]
;(async()=>{
 const password=randomUUID(),server=localServer(':memory:',password)
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const origin='http://127.0.0.1:'+server.address().port,url=origin+'/room'
  const headers={authorization:'Basic '+Buffer.from('reader:'+password).toString('base64')}
  const tag=(await fetch(url,{headers})).headers.get('etag')
  const activity={progress:0,group:'',status:0,visits:[],finished:[],marks:[],trash:false,offset:0}
  const seed=books.map((text,i)=>({id:'A'+i,activity,lines:[],create:{title:'合成试读'+i,author:'合成',text}}))
  for(const text of books){
   const b={text,notes:[],marks:[]};sectionBook(b)
   const {edges}=b.flow
   assert.equal(edges[0],0);assert.equal(edges.at(-1),text.length)
   for(let i=1;i<edges.length;i++){
    assert(edges[i]>edges[i-1]&&edges[i]-edges[i-1]<=6145)
    assert(!/[\uDC00-\uDFFF]/.test(text[edges[i]]))
   }
  }
  assert.equal((await fetch(url,{method:'PATCH',headers:{...headers,origin,'Content-Type':'application/json','If-Match':tag},body:JSON.stringify({books:seed})})).status,204)
  assert.equal((await fetch(origin+'/passage?id=A0&start=0&end=10')).status,401)
  const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,httpCredentials:{username:'reader',password,origin}})
  p.setDefaultTimeout(6500)
  const cdp=await p.context().newCDPSession(p)
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
  const errors=[],requests=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(r.url().includes('/passage?'))requests.push(new URL(r.url()).searchParams)})
  const touch=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:330,id:1}]:[]})
  const swipe=async(dir=1)=>{
   const t=Date.now()
   const prior=await p.evaluate(()=>startOfPage(pageNo))
   const step=x=>dir===1?x:390-x
   await touch('touchStart',step(305))
   for(const x of [278,225,172,133,94,56])await touch('touchMove',step(x))
   await touch('touchEnd')
   await p.waitForFunction(({prior,dir})=>!$('.leaf').busy&&(startOfPage(pageNo)-prior)*dir>0,{prior,dir})
   const state=await p.evaluate(()=>{
    const r=document.createRange(),paper=$('#paper'),at=startOfPage(pageNo)
    const run=paper.runs.findLast(x=>Number(x.dataset.start)<=at)
    r.setStart(run.firstChild,at-Number(run.dataset.start));r.setEnd(run.firstChild,at-Number(run.dataset.start)+1)
    const box=r.getBoundingClientRect()
    return {left:box.left,top:box.top,at,offset:current().offset,sample:selectedText(at,at+10),nodes:$$('.para').length,partIndex:paper.partIndex,parts:$$('.folio').length}
   })
   assert(state.top>=0&&state.top<844&&state.left>=0&&state.left<390,JSON.stringify(state))
   assert.equal(state.offset,state.at);assert(state.nodes<=300&&state.parts<=3)
   return {...state,ms:Date.now()-t}
  }
  await p.goto(origin);await p.waitForSelector('.shelfhead')
  await p.evaluate(()=>setting('rt:turn','swipe'))
  assert(await p.evaluate(()=>db.books.every(b=>!b.text&&b.flow)))
  for(const [i,text] of books.entries()){
   const times=[]
   await p.evaluate(async i=>{selectBook('A'+i);await read(0)},i)
   await p.waitForFunction(()=>$('.leaf').parts.size===2)
   for(let k=0;k<9;k++){
    const s=await swipe(k===7?-1:1);times.push(s.ms)
    assert.equal(s.sample,text.slice(s.at,s.at+10))
   }
   await p.evaluate(async()=>{await read(0);await $('.leaf').load(1);pageNo=pages-1;flip(0)})
   const end=await p.evaluate(()=>$('#paper').end)
   const next=await swipe()
   assert.equal(next.at,end);assert.equal(next.partIndex,1)
   assert.equal(next.sample,text.slice(end,end+10))
   assert.equal((await swipe(-1)).partIndex,0)
   await swipe()
   await p.evaluate(async()=>{await commands.bookmark();await writing})
   await p.reload();await p.waitForSelector('.shelfhead')
   await p.evaluate(async i=>{selectBook('A'+i);await read()},i)
   assert.deepEqual(await p.evaluate(()=>[startOfPage(pageNo),pageMark(),current().status]),[end,end,0])
   if(!i){
    const selection=await p.evaluate(async end=>{
     await read(end-4)
     await $('.leaf').load(1)
     const choose=(at,count)=>{
      const run=$('#paper').runs.findLast(el=>Number(el.dataset.start)<=at)
      const r=document.createRange(),local=at-Number(run.dataset.start)
      r.setStart(run.firstChild,local);r.setEnd(run.firstChild,local+count)
      showTools(r)
     }
     choose(end-4,3);commands.across();choose(end,4)
     const [left,right]=chosen
     const excerpt=selectedText(...chosen)
     await commands.line();await writing
     return {left,right,excerpt}
    },end)
    assert.deepEqual(selection,{left:end-4,right:end+4,excerpt:text.slice(end-4,end+4)})
    await p.reload();await p.waitForSelector('.shelfhead')
    assert.equal(await p.evaluate(async end=>{
     selectBook('A0');await read(end);await $('.leaf').load(0)
     const b=current()
     if($$('.folio mark').length!==2)throw Error('missing selection')
     return quote(b,b.notes[0])
    },end),selection.excerpt)
    await p.evaluate(async()=>{await commands.chapter(current().flow.toc[45].offset)})
    assert(await p.evaluate(()=>$('#paper').begin===current().flow.toc[45].offset))
   }
   await p.evaluate(()=>{commands.seek();const t=$('#seekTrack');t.value=70;t.oninput();$('#seekPanel .solid').click()})
   await p.waitForFunction(()=>$('#paper')&&current().pos[0]===70)
   assert(await p.evaluate(()=>pageAt(Math.floor(current().flow.length*.7))===pageNo))
   await p.evaluate(async()=>{await read(current().flow.length-1);flip(0,100);await writing})
   assert(await p.evaluate(()=>current().status===2&&pageNo===pages-1))
   console.log('PASS',Buffer.byteLength(text),'bytes; touch ms',times,'cross/reverse/reopen/seek/end')
  }
  assert(requests.length&&requests.every(q=>q.get('end')-q.get('start')<=6145))
  assert.deepEqual(errors,[])
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
