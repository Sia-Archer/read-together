'use strict'
// Chromium. Use a blank, isolated library, not a user's data directory.
const {chromium}=require('playwright')
const {once}=require('node:events')
const {randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const {localServer}=require('../server/local.cjs')
const {parse}=require('../server/import.cjs')

;(async()=>{
 const password=randomUUID(),server=localServer(':memory:',password)
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const p=await browser.newPage({viewport:{width:393,height:852},httpCredentials:{username:'reader',password,origin}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(6500)
  const text=['　　两格原有缩进。','雪落在窗沿。','他递给我一张手绘的车票，背面是一盏亮着的小灯。它指引我穿过长长的街道，回到熟悉的房间。','雪落在窗沿。','  两枚半角空格。','','没有缩进的段落。','雨停了。🌙','窗前还亮着灯。'.repeat(250)].join('\n')
  const quote='雪落在窗沿。\n  两枚半角空格。'
  const at=text.indexOf(quote)
  for(const file of ['story.txt','story.md'])assert.equal((await parse(Buffer.from(text),file)).text,text)
  const click=k=>p.locator('[data-act="'+k+'"]').first().click()
  await p.goto(origin)
  await click('add')
  await p.setInputFiles('#file',{name:'夜车.txt',mimeType:'text/plain',buffer:Buffer.from(text)})
  await p.waitForFunction(()=>document.querySelector('#text').value.includes('亮着灯'))
  await click('import')
  await p.waitForFunction(()=>db.books.length===1&&!sheet.open)
  await p.reload();await p.waitForSelector('.shelf-cards button')
  await p.locator('.shelf-cards button').click()
  await click('read');await p.waitForSelector('#paper')
  assert.equal(await p.textContent('#paper'),text)
  await p.evaluate(({at,quote})=>{
   const point=i=>{
    const el=[...document.querySelectorAll('#paper [data-start]')].findLast(el=>+el.dataset.start<=i)
    return [el.firstChild,i-Number(el.dataset.start)]
   }
   getSelection().setBaseAndExtent(...point(at),...point(at+quote.length))
  },{at,quote})
  await click('write')
  assert.equal(await p.textContent('#sheet q'),quote)
  await p.fill('#write textarea','第二次读到这句话。')
  await click('saveNote');await p.waitForFunction(()=>!sheet.open&&current().notes.length===1)
  await p.evaluate(()=>writing)
  await p.reload();await p.waitForSelector('.fan')
  await click('read');await p.waitForSelector('#paper')
  for(const [width,font] of [[320,14],[393,17],[620,21],[1024,27]]){
   await p.setViewportSize({width,height:850})
   const m=await p.evaluate(font=>{
    const paper=document.querySelector('#paper')
    paper.style.fontSize=font+'px';room.resize()
    const paras=[...paper.children],base=paper.getBoundingClientRect().left
    function glyph(i,k=0){
     const el=paras[i].firstChild.firstChild,r=document.createRange()
     r.setStart(el,k);r.setEnd(el,k+1)
     const box=r.getBoundingClientRect()
     return [box.left-base,box.top]
    }
    const [x,top]=glyph(2)
    const wrapped=Array.from(paras[2].textContent,(_,i)=>glyph(2,i)).find(([,y])=>y>top+5)
    const n=current().notes[0]
    return {x,wrap:wrapped[0],manual:glyph(0,2)[0],marked:glyph(3)[0],
     gap:glyph(2)[1]-glyph(1)[1],dot:paper.querySelectorAll('.inkEnd').length,
     text:paper.textContent,location:[n.start,n.end],quote:current().text.slice(n.start,n.end),
     pageOK:pageAt(n.start)===pageNo}
   },font)
   assert.equal(m.text,text);assert.equal(m.quote,quote);assert.deepEqual(m.location,[at,at+quote.length])
   assert.equal(m.dot,1);assert(m.pageOK)
   assert(Math.abs(m.x-2*font)<1&&Math.abs(m.marked-m.x)<1)
   assert(Math.abs(m.wrap)<1&&m.manual<=2.2*font)
   assert(Math.abs(m.gap-2.8*font)<2)
   console.log('PASS',width,font,'indent/continuation/manual/marked/gap',m.x,m.wrap,m.manual,m.marked,m.gap)
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/flow-'+width+'.png'})
  }
  const pagesOK=await p.evaluate(()=>{
   const text=current().text
   for(let page=1;page<pages;page++){
    const i=startOfPage(page)
    if(!i||pageAt(i)!==page||pageAt(i-1)>=page||/[\uDC00-\uDFFF]/.test(text[i]))return {page,i}
   }
   return true
  })
  assert.equal(pagesOK,true)
  assert.deepEqual(errors,[])
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
