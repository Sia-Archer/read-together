'use strict'
// Public reports #1 and #2. All books, photos and edits are local test data.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {localServer}=require('../server/local.cjs')

;(async()=>{
 const password=randomUUID(),mcp=randomUUID(),server=localServer(':memory:',password,{tokens:{mcp}})
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+server.address().port,url=origin+'/room'
  const headers={authorization:'Basic '+Buffer.from('reader:'+password).toString('base64')}
  const initial=await fetch(url,{headers}),tag=initial.headers.get('etag')
  assert.match(initial.headers.get('cache-control'),/no-transform/)
  assert.equal(initial.headers.get('x-room-revision'),tag)
  const put=(version,body)=>fetch(url,{method:'PATCH',headers:{...headers,origin,
   'Content-Type':'application/json','If-Match':version},body:JSON.stringify(body)})
  assert.equal((await put('W/'+tag,{books:[]})).status,412)
  const create={title:'翻页测试',author:'合成',text:('翻页测试。'.repeat(8)+'\n').repeat(2000)}
  const activity={progress:0,group:'',status:0,visits:[],finished:[],marks:[],trash:false,offset:0}
  const lines=[{id:'L',start:0,end:4,at:1,by:0,messages:[{by:0,text:'标记',at:1}]}]
  const seed=await put(tag,{books:[{id:'A',create,activity,lines}]})
  assert.equal(seed.status,204)
  const stale=seed.headers.get('etag')
  const p=await browser.newPage({viewport:{width:420,height:800},httpCredentials:{username:'reader',password,origin}})
  p.setDefaultTimeout(5500)
  await p.clock.install()
  // Model a CDN which weakens GET validators and strips them from 204 responses.
  await p.route(url,async route=>{
   const response=await route.fetch(),h=response.headers()
   if(route.request().method()==='GET')h.etag='W/'+h.etag
   else delete h.etag
   await route.fulfill({response,headers:h})
  })
  const click=k=>p.locator('[data-act="'+k+'"]').first().click()
  await p.goto(origin)
  await click('stats')
  for(const name of ['初次','再次']){
   await click('faces')
   await p.fill('[data-name="0"]',name)
   if(name==='初次'){
    const buffer=await p.locator('#profiles .face0').screenshot()
    await p.setInputFiles('[data-face="0"]',{name:'test.png',mimeType:'image/png',buffer})
    await p.waitForSelector('#profiles .face0 img')
   }
   await p.click('#profiles button')
   await p.waitForSelector('#sheet',{state:'hidden'})
  }
  assert.equal((await put(stale,{books:[],prefs:{names:['旧窗口','旧名字']}})).status,412)
  await p.reload();await p.waitForSelector('.fan')
  assert.equal(await p.evaluate(()=>db.names[0]),'再次')
  assert(await p.evaluate(()=>db.faces[0].startsWith('data:image/jpeg;base64,')))
  console.log('PASS weak GET, stripped PATCH, profile save twice, reload and stale write rejection')
  await p.evaluate(()=>thread('L'))
  await p.fill('#reply textarea','未发送的草稿')
  const reply=await fetch(origin+'/mcp',{method:'POST',headers:{authorization:'Bearer '+mcp,'content-type':'application/json'},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'reply_to_shared_line',
    arguments:{book_id:'A',selection_id:'L',event_id:'event',text:'收到'}}})})
  assert(!(await reply.json()).result.isError)
  const loads=[]
  const track=req=>{if(req.url()===url&&req.method()==='GET')loads.push(req.url())}
  p.on('request',track)
  const poll=p.waitForResponse(origin+'/replies')
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  const response=await poll
  assert.deepEqual(response.request().postDataJSON(),{book_id:'A',selection_id:'L'})
  assert.deepEqual((await response.json()).messages.map(m=>m.text),['收到'])
  await p.waitForFunction(()=>document.querySelector('.replyLine p')?.textContent==='收到')
  p.off('request',track)
  assert.deepEqual(loads,[])
  assert.equal(await p.inputValue('#reply textarea'),'未发送的草稿')
  assert.equal(await p.textContent('#sheet [role=status]'),'')
  await click('close')
  await click('read')
  const before=await p.evaluate(()=>revision)
  await p.clock.fastForward(12000)
  assert(await p.evaluate(()=>writing))
  assert.notEqual(await p.evaluate(()=>revision),before)
  assert((await (await fetch(url,{headers})).json()).books[0].visits.length)
  console.log('PASS reply poll and 12-second reading activity save')
  for(const width of [390,390.375,390.625]){
   const result=await p.evaluate(async width=>{
    room.style.width=width+'px'
    const errors=[],edges=current().flow.edges
    let total=0
    for(const offset of edges.slice(0,-1)){
     await read(offset)
     const paper=document.querySelector('#paper')
     if(paper.begin!==offset||paper.textContent.length!==paper.end-offset)throw Error('wrong section')
     const left=paper.parentElement.getBoundingClientRect().left+22
     for(const n of [0,1,100,200,...(paper.end===edges.at(-1)?[total+pages-1]:[])]){
      const i=n-total
      if(i<0||i>=pages)continue
      pageNo=i;flip(0)
      const start=startOfPage(i)
      const rects=[...paper.querySelectorAll('.para')].flatMap(el=>[...el.getClientRects()])
      errors.push(Math.min(...rects.map(r=>Math.abs(r.left-left))))
      if(pageAt(start)!==i||i&&pageAt(start-1)>=i)throw Error('wrong text offset on page '+n)
     }
     total+=pages
    }
    return {pages:total,errors}
   },width)
   console.log('width',width,result)
   assert(result.pages>201&&result.errors.length===5&&result.errors.every(dx=>dx<.1))
  }
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
