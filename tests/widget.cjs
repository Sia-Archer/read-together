'use strict'
// Synthetic host: actual widget resource and real remote tool transport, no ChatGPT account.
const {chromium}=require('playwright')
const {randomUUID}=require('node:crypto')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const {localServer}=require('../server/local.cjs')
;(async()=>{
 const password=randomUUID(),chatgpt=randomUUID()
 const existing=process.env.TEST_EXISTING_LINK==='1'
 const chatPath=existing?'/books-mcp/mcp':'/chatgpt/mcp'
 const server=localServer(':memory:',password,existing?
  {chatPath,authorize:(c,h)=>c==='chatgpt'&&h==='Bearer '+chatgpt?{write:true}:null}:{tokens:{chatgpt}})
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port
  const page=await browser.newPage({httpCredentials:{username:'reader',password,origin:url},hasTouch:true,viewport:{width:1280,height:860}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.goto(url);await page.waitForSelector('.shelfhead')
  const click=key=>page.locator('[data-act="'+key+'"]').first().click()
  await page.evaluate(()=>save(false,data=>{data.names=['禾苗','白鹭']}))
  await click('add')
  await page.fill('#title','两次下雪')
  const sample='同一句。\n'+'夜'.repeat(1050)+'\n他想，同一句。灯还亮着。'
  const second=sample.lastIndexOf('同一句')
  await page.fill('#text',sample)
  await click('import');await page.waitForSelector('.shelfhead')
  let id=0
  async function rpc(method,params={}){
   const r=await fetch(url+chatPath,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+chatgpt},
    body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params})})
   const result=await r.json()
   assert(!result.error,JSON.stringify(result.error))
   return result.result
  }
  const call=(name,args)=>rpc('tools/call',{name,arguments:args})
  const {tools}=await rpc('tools/list')
  const opener=existing?'open_books':'open_library'
  const opened=await call(opener,{})
  assert.equal(opened.structuredContent.count,1)
  const uri=tools.find(t=>t.name===opener)._meta.ui.resourceUri
  const {contents}=await rpc('resources/read',{uri})
  const deliveries=[]
  const fs=require('node:fs')
  const output=process.env.ROOM_EVIDENCE
  const limited=!!process.env.TEST_LIMITED_HOST
  assert(!contents[0].text.includes('src="sample.js"'))
  if(output&&!existing)fs.writeFileSync(output+'/widget.html',contents[0].text)
  page.on('pageerror',e=>console.error(e.message))

  let session='test-session',rejectNext=false
  await page.exposeFunction('host',async(method,params)=>{
   if(method==='ui/initialize')return {protocolVersion:'2026-01-26',hostCapabilities:{},hostContext:{}}
   if(method==='ui/message'){deliveries.push(params);if(rejectNext){rejectNext=false;return {isError:true}}return {}}
   assert.equal(method,'tools/call')
   return rpc(method,{...params,_meta:{'openai/session':session}})
  })
  // Mount in a neutral host, not over the self-hosted reader's own modal and handlers.
  await page.route(url+'/frame-test',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0">'}))
  await page.goto(url+'/frame-test')
  await page.evaluate(opened=>{
   const states=new WeakMap()
   window.protocolErrors=[]
   window.addEventListener('message',async e=>{
    if(e.source!==document.querySelector('iframe')?.contentWindow||e.data?.jsonrpc!=='2.0')return
    const {id,method,params}=e.data,frame=e.source
    const reject=reason=>window.protocolErrors.push(method+': '+reason)
    if(method?.startsWith('ui/notifications/')){
     if(Object.hasOwn(e.data,'id'))return reject('notification contains id')
     if(method==='ui/notifications/initialized'){
      if(states.get(frame)!=='ack')return reject('unexpected ready')
      states.set(frame,'ready')
      document.querySelector('iframe').dataset.ready='1'
      frame.postMessage({jsonrpc:'2.0',method:'ui/notifications/tool-result',params:opened},'*')
     }else if(states.get(frame)!=='ready')reject('before ready')
     return
    }
    if(method==='ui/initialize'){
     if(states.has(frame))return reject('duplicate handshake')
     states.set(frame,'opening')
    }else if(states.get(frame)!=='ready')return reject('before ready')
    const result=await window.host(method,params)
    if(method==='ui/initialize')states.set(frame,'ack')
    frame.postMessage({id,jsonrpc:'2.0',result},'*')
   })
  },opened)
  async function open(){
   await page.evaluate(html=>{
    document.querySelector('iframe')?.remove()
    const frame=document.createElement('iframe')
    frame.setAttribute('sandbox','allow-scripts')
    frame.style='display:block;width:393px;height:670px;border:0'
    frame.srcdoc=html
    document.body.append(frame)
   },contents[0].text)
   const frame=page.frameLocator('iframe')
   await page.waitForFunction(()=>window.protocolErrors.length||document.querySelector('iframe')?.dataset.ready)
   assert.deepEqual(await page.evaluate(()=>window.protocolErrors),[])
   await frame.locator('.shelfhead').waitFor()
   return frame
  }
  let frame=await open()
  const act=k=>frame.locator('[data-act="'+k+'"]').first().click()
  const wait=async()=>{await frame.locator('body').evaluate(async()=>{await writing});await page.waitForTimeout(330)}
  const size=async({width,height})=>page.locator('iframe').evaluate((el,[w,h])=>{el.style.width=w+'px';el.style.height=h+'px'},[width,height])
  const shot=async name=>{if(output)await page.locator('iframe').screenshot({path:output+'/'+name+'.png'})}
  const bounds=async name=>{
   const dims=await frame.locator('body').evaluate(el=>{
    const rect=s=>el.querySelector(s)?.getBoundingClientRect()
    const paper=rect('.viewport'),foot=rect('.reader footer')
    return {width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth,
     ...(paper?{page:pageNo+1,pages,body:paper.height,overlap:paper.bottom-foot.top,footer:foot.bottom-innerHeight}:{}),
     ...(sheet.open?{sheet:sheet.scrollWidth-sheet.clientWidth,base:sheet.getBoundingClientRect().bottom-innerHeight}:{})}
   })
   console.log(name,JSON.stringify(dims))
   for(const k of ['overflow','overlap','footer','sheet','base'])assert((dims[k]||0)<=1,name+' '+k)
   if(dims.body!=null)assert(dims.body>120&&dims.pages>1)
  }
  await bounds('shelf')
  await shot('shelf')
  const select=()=>frame.locator('.shelf-cards button,.fan button').first().click()
  await select()
  await frame.locator('.book-head').waitFor()
  await bounds('detail');await shot('detail')
  await act('read');await frame.locator('#paper').waitFor()
  await wait()
  // A short, sandboxed widget may have no translation engine or clipboard.
  await size({width:320,height:300});await wait()
  await frame.locator('#paper').evaluate(el=>{
   Object.defineProperty(window,'Translator',{configurable:true,value:undefined})
   const text=el.runs[0].firstChild,last=el.runs.find(run=>+run.dataset.start+run.textContent.length>=180)
   getSelection().setBaseAndExtent(text,0,last.firstChild,180-Number(last.dataset.start))
  })
  await act('translate');await wait();await bounds('translation')
  assert(!await frame.locator('#tools').isVisible())
  assert(await frame.locator('.copyPair button').last().isDisabled())
  assert(await frame.locator('.passage').evaluate(el=>el.scrollHeight>el.clientHeight))
  assert(await frame.locator('.copyPair').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))
  await shot('translation');await act('close');await wait()
  for(const [width,height] of [[320,300],[360,480],[393,852],[768,312],[768,590],[1024,768],[1280,840]]){
   await size({width,height});await wait()
   await bounds('reader')
   await shot('page-'+width+'x'+height)
   await act('seek');await wait();await bounds('seek')
   assert(await frame.locator('#seekPanel .solid').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))
   await frame.locator('#seekPercent').fill('50')
   await shot('seek-'+width+'x'+height)
   await act('close');await wait()
   const viewport=frame.locator('.viewport')
   await viewport.click();await wait()
   const menu=frame.locator('#pageMenu')
   assert(await menu.isVisible())
   assert(await menu.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth}))
   await shot('controls-'+width+'x'+height)
   await act('settings');await wait();await bounds('settings');await act('close')
  }
  await size({width:393,height:670});await wait()
  // A host can suspend an embedded card's animation clock. The jump and
  // dismissal must still complete, without blocking the next page turn.
  const seek=async n=>{
   await act('seek')
   await frame.locator('#seekPage').fill(String(n))
   await frame.locator('#sheet').evaluate(dialog=>{
    dialog.animate=(...args)=>{
     delete dialog.animate
     const animation=dialog.animate(...args)
     animation.pause()
     return animation
    }
   })
   await frame.locator('#seekPanel .solid').click()
   await frame.locator('#sheet').waitFor({state:'hidden',timeout:1500})
   await wait()
   assert.equal(await frame.locator('#paper').evaluate(()=>pageNo),n-1)
  }
  await seek(2);await seek(1)
  const edge=async x=>{const v=frame.locator('.viewport'),r=await v.boundingBox();await v.click({position:{x:r.width*x,y:12}});await wait()}
  await edge(.93)
  assert.equal(await frame.locator('#paper').evaluate(()=>pageNo),1)
  await edge(.07)
  for(let i=0;i<14&&await frame.locator('#paper').evaluate(()=>pageNo<pages-1);i++){await edge(.93)}
  assert(await frame.locator('#paper').evaluate(()=>pageNo===pages-1))
  await frame.locator('#paper').evaluate(el=>{
   const text=el.runs.at(-1).firstChild,k=text.data.lastIndexOf('同一句')
   getSelection().setBaseAndExtent(text,k,text,k+3)
  })
  await frame.locator('#tools').waitFor()
  await shot('selection')
  await act('line');await wait()
  await shot('marked')
  // Hit-test the painted column, not the layout origin of the translated text.
  const point=await frame.locator('mark').first().evaluate(el=>{
   const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
   return {x,y,hit:document.elementFromPoint(x,y)===el}
  })
  assert(point.hit)
  await page.mouse.click(point.x,point.y)
  await frame.locator('#reply').waitFor()
  assert.equal(deliveries.length,0)
  await wait()
  assert.equal(await frame.locator('#sheet [data-act=give],#sheet [data-act=refreshLine]').count(),0)
  await shot('short')
  const grip=await frame.locator('.grip').boundingBox()
  await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2)
  await page.mouse.down();await page.mouse.move(grip.x+grip.width/2,grip.y+82,{steps:8});await page.mouse.up()
  await frame.locator('#sheet').waitFor({state:'hidden'})
  assert(await frame.locator('mark').isVisible())
  await frame.locator('mark').first().evaluate(el=>{
   const text=el.firstChild
   getSelection().setBaseAndExtent(text,0,text,text.length)
  })
  await act('share')
  const feedback=()=>frame.locator('.thread + [role=status]').textContent()
  await frame.locator('#reply [data-act=send]:enabled').waitFor()
  assert.equal(await feedback(),'')
  assert.equal(await frame.locator('.replyDots i').count(),3)
  assert.equal(deliveries.length,1)
  const message=i=>deliveries.at(i).content[0].text
  const first=message(0)
  assert(first.startsWith('白鹭，看看这句。'))
  assert(!/latest_reply|selection_id|读者|reply_to_shared_line/.test(first))
  const [,book_id,selection_id]=first.match(/〔(?:书号 ([\w-]+) · )?划线 ([\w-]+)〕$/)
  assert.equal(Boolean(book_id),!existing)
  const context='他想，同一句。灯还亮着。'
  assert(first.includes('划线：同一句\n所在段落：'+context))
  const note=existing?await call('read_shared_line',{selection_id}):await call('get_discussion',{book_id,selection_id})
  assert.equal(note.structuredContent.start,second)
  await call('reply_to_shared_line',existing?{selection_id,request_id:'answer',text:'第二次下雪了'}:{book_id,selection_id,event_id:'answer',text:'第二次下雪了'})
  await frame.locator('.thread').getByText('第二次下雪了').waitFor()
  assert.equal(await frame.locator('.replyDots').count(),0)
  const original=await frame.locator('.replyLine.from1 p').last().elementHandle()
  await original.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  await wait()
  assert(await original.evaluate(p=>p.isConnected&&p.textContent==='第二次下雪了'),'same reply must not restart')
  frame=await open()
  await select()
  await frame.locator('.entry [data-act^="thread:"]').first().click()
  await frame.locator('.thread').getByText('第二次下雪了').waitFor()
  await frame.locator('#reply textarea').fill('这里等你')
  await wait();await act('send');await wait()
  await frame.locator('.thread').getByText('这里等你').waitFor()
  const sendAgain=async text=>{
   const count=deliveries.length
   await frame.locator('#reply textarea').fill(text);await act('send');await wait()
   assert.equal(deliveries.length,count+1)
   return message(-1)
  }
  const anchor='《两次下雪》 · 第3段\n划线：同一句'
  const tail=first.split('请把回复写在这句旁边。').at(-1)
  const brief=await sendAgain('接着聊')
  assert(brief.includes(anchor+'\n禾苗：接着聊'))
  assert(!brief.includes('所在段落')&&!brief.includes('这里等你'))
  assert(brief.endsWith(tail))
  session='another-session'
  const fresh=await sendAgain('换个对话')
  assert(fresh.includes(context))
  assert(fresh.includes('禾苗：接着聊\n禾苗：换个对话'))
  rejectNext=true
  await sendAgain('模拟未确认')
  assert.equal(await frame.locator('.replyDots').count(),0)
  assert.match(await feedback(),/发送状态不明/)
  assert((await sendAgain('继续')).includes('禾苗：模拟未确认'))
  assert.equal(await feedback(),'')
  session=undefined
  assert((await sendAgain('未知会话')).includes(context))
  assert((await sendAgain('仍然未知')).includes(context))
  session='another-session'
  const restored=await sendAgain('回来接着聊')
  assert(restored.includes(context+'\n…\n'))
  assert.equal(restored.match(/^禾苗：/gm).length,7)
  assert(restored.endsWith(tail))
  const all=existing?await call('read_shared_line',{selection_id}):await call('get_discussion',{book_id,selection_id})
  assert.equal(all.structuredContent.messages[0].text,'第二次下雪了')
  assert.equal(all.structuredContent.messages.at(-1).text,'回来接着聊')
  assert.equal(all.structuredContent.messages.length,9)
  console.log('PASS same session delta, session switch, failed send, missing session')
  for(const [width,height] of [[320,300],[393,650],[768,312],[1024,768]]){
   await size({width,height});await wait();await bounds('thread');await shot('thread-'+width)
  }
  await size({width:393,height:670});await wait()
  await act('origin');await wait()
  assert.equal(await frame.locator('mark').first().textContent(),'同一句')
  assert(await frame.locator('mark').first().evaluate(el=>el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth))
  if(!limited){
   await edge(.5);await act('bookmark');await wait()
   await act('exit');await act('home');await act('stats');await wait();await bounds('report');await shot('report')
  }
  assert.equal(deliveries.length,9)
  assert(message(1).includes(anchor+'\n所在段落：'+context+'\n白鹭：第二次下雪了\n禾苗：这里等你'))
  assert(message(1).endsWith(tail))
  assert.deepEqual(await page.evaluate(()=>window.protocolErrors),[])
  await page.goto(url);await page.waitForSelector('.shelfhead')
  const b=await page.evaluate(()=>db.books[0])
  assert.equal(b.notes[0].start,second)
  assert(!JSON.stringify(b).includes('第二次下雪了'))
  assert(!JSON.stringify(b).includes('这里等你'))
  assert.equal(b.offset,second)
  assert.deepEqual(errors,[])
  console.log(chatPath,'PASS web import → isolated widget → second quote → no auto-send → explicit host message → writeback → reopen → reply → origin; no fallback to web')
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
