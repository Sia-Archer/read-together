const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
 try{
 for(const width of [390,620,1280,320]){
  const page=await browser.newPage({viewport:{width,height:844},hasTouch:true})
  page.setDefaultTimeout(4500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const tap=k=>page.locator('[data-act="'+k+'"]').first().tap()
  const tab=k=>page.locator('#room [data-tab="'+k+'"]').tap()
  const shot=async key=>{
   await page.waitForTimeout(300)
   // Check the active surface, including buttons without a visible background.
   const misses=await page.evaluate(()=>{
    const surface=document.querySelector('dialog[open]')||document, failures=[]
    for(const el of surface.querySelectorAll('button,summary,input,textarea,select')){
     const hit=el.matches('[type=checkbox]')?el.closest('label'):el
     const r=hit.getBoundingClientRect()
     if(!r.width||!r.height||getComputedStyle(hit).visibility!=='visible')continue
     if(r.width<43.95||r.height<43.95||getComputedStyle(el).outlineStyle!=='none')
      failures.push([el.id||el.dataset.act||el.className||el.tagName,r.width,r.height])
    }
    return failures
   })
   assert.deepEqual(misses,[],key)
   if(process.env.SHOTS&&width===390)await page.screenshot({path:process.env.SHOTS+'/library'+key+'.png'})
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),key)
  }
  await page.goto('http://127.0.0.1:41862/')
  await page.waitForSelector('.fan')
  if(width===390)await tap('theme')
  await shot('Home')
  assert(await page.locator('.note q').isVisible())
  assert(await page.locator('.note time').isVisible())
  assert.match(await page.innerText('.note'),/2 条回复/)
  assert(!/你有过翻开/.test(await page.innerText('.note')))
  if(width===390&&process.env.SHOTS)await page.locator('.note').screenshot({path:process.env.SHOTS+'/recentNote.png'})
  assert(await page.evaluate(()=>{
   const b={...current(),pos:[0,0],minutes:0,visits:[],notes:[]}
   return description(b).includes('开始阅读')&&description({...b,visits:[[1,1000]]}).includes('继续阅读')
  }))
  const tapEdge=async(locator,right=false)=>{
   await locator.scrollIntoViewIfNeeded()
   const {width:w,height:h}=await locator.boundingBox()
   assert(w>=44&&h>=44)
   await locator.tap({position:{x:right?w-3:3,y:h/2}})
  }
  const dismissSearch=async(id,value)=>{
   const field=page.locator(id),key=page.locator(id+' + [aria-label="收起键盘"]')
   await field.tap()
   assert(await field.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16))
   assert.equal(await page.evaluate(()=>visualViewport.scale),1)
   if(value)await field.fill(value)
   if(id==='#kw')assert(!await page.locator('[data-act=clearQuery]').isVisible())
   await tapEdge(key,true)
   if(id==='#kw')assert(await page.locator('[data-act=clearQuery]').isVisible())
   assert(await field.isVisible()&&!await key.isVisible())
   assert.equal(await field.inputValue(),value)
   assert(!await field.evaluate(el=>el===document.activeElement))
  }
  await tapEdge(page.locator('[data-act=search]'),true)
  await dismissSearch('#kw','')
  assert.equal(await page.locator('dialog[open]').count(),0)
  await dismissSearch('#kw','月亮')
  await tab(1)
  await shot('Search')
  assert.equal(await page.locator('.shelf-cards button').count(),1)
  await page.locator('.shelf-cards button').first().tap()
  await shot('Moon')
  assert.match(await page.innerText('.book-head'),/月亮旅店/)
  assert.equal(await page.locator('.pair strong').count(),2)
  await tap('bookmenu');await shot('More')
  await tap('paste');await tap('close')
  await tap('home');await tap('clearQuery')
  await tapEdge(page.locator('[data-act=stats]'))
  await page.locator('.books button').first().tap()
  await shot('Volume')
  assert(await page.locator('#sheet .grip').isVisible())
  assert(await page.locator('.volumeInfo+.solid').isVisible())
  await tapEdge(page.locator('#sheet .grip'),true);await tap('home')
  await tap('manage');await shot('Manage')
  await tap('paste');await tap('close')
  await tab(2);await shot('Done')
  await tab(0);await tap('detail');await shot('Notes')
  const expected=await page.evaluate(()=>{
   const b=current()
   b.notes.sort((a,b)=>a.at-b.at)
   b.notes[0].messages.push({by:1,at:Date.now(),text:'更晚的回复'})
   detail()
   return b.notes.map(n=>'thread:'+n.id).reverse()
  })
  const rows=where=>page.locator(where+' [data-act^="thread:"]').evaluateAll(els=>els.map(el=>el.dataset.act))
  assert(expected.length>1)
  assert.deepEqual(await rows('#entries'),expected)
  await dismissSearch('#filterNotes','')
  await dismissSearch('#filterNotes','更晚的回复')
  assert.deepEqual(await rows('#entries'),expected.slice(-1))
  assert(await page.locator('#entries .replyList').isVisible())
  await page.fill('#filterNotes','不存在的测试文本')
  assert.equal(await page.locator('.entry').count(),0)
  await page.fill('#filterNotes','')
  await shot('NoteSearch')
  await page.press('#filterNotes','Enter')
  assert(!await page.locator('#filterNotes').evaluate(el=>el===document.activeElement))
  assert.deepEqual(await rows('#entries'),expected)
  assert.deepEqual(await page.evaluate(()=>current().notes.map(n=>'thread:'+n.id)),expected.slice().reverse())
  await tab(0);await tab(1)
  assert(await page.locator('.entry').count())
  await page.locator('.entry [data-act^="source:"]').first().tap()
  await page.waitForSelector('#paper')
  // The same selection must survive opening the sheet, not the floating toolbar.
  const translate=async()=>{
   const quote=await page.evaluate(()=>{
    const el=$('#paper').runs.find(el=>el.textContent.trim()&&pageAt(+el.dataset.start)===pageNo)
    const t=el.firstChild,end=Math.min(14,t.length)
    getSelection().setBaseAndExtent(t,0,t,end)
    return t.data.slice(0,end).trim()
   })
   await tap('translate')
   await page.locator('#translatePanel').waitFor()
   assert.equal(await page.locator('#tools').isVisible(),false)
   assert.equal(await page.locator('#sheet [data-act=close]').count(),1)
   assert(await page.locator('#sheet .grip').isVisible())
   assert.equal(await page.textContent('.passage q'),quote)
   return quote
  }
  await page.evaluate(()=>{
   Object.defineProperty(window,'Translator',{configurable:true,value:{create:async({targetLanguage,signal})=>({
    translate:async()=>targetLanguage==='ja'?new Promise(resolve=>{window.delayed=resolve;window.pending=signal}):'The rain lasted all night.'
   })}})
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:s=>window.copied=s}})
  })
  const original=await translate()
  await shot('Translate')
  assert(await page.locator('#translatePanel').evaluate(el=>getComputedStyle(el).borderTopWidth==='0px'))
  const copies=page.locator('.copyPair button'),target=page.locator('.languagePair button').last()
  assert.equal(await target.textContent(),'英语')
  assert.equal(await page.locator('#sheet').evaluate(el=>el.scrollWidth>el.clientWidth),false)
  for(const [i,value] of [original,'The rain lasted all night.'].entries()){
   await copies.nth(i).tap()
   assert.equal(await page.evaluate(()=>window.copied),value)
  }
  await target.tap();await page.locator('.languageList [value=ja]').tap()
  assert(await copies.last().isDisabled())
  await target.tap();await page.locator('.languageList [value=en]').tap()
  assert(await page.evaluate(()=>{delayed('stale');return pending.aborted}))
  assert.equal(await page.textContent('#translation'),'The rain lasted all night.')
  await tap('close');await page.locator('dialog[open]').waitFor({state:'hidden'})
  await page.evaluate(()=>{window.Translator=undefined;delete navigator.clipboard})
  await translate()
  assert.match(await page.innerText('#translation'),/无法在本机翻译/)
  assert(await copies.last().isDisabled())
  await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'hidden'})
  await page.evaluate(()=>{delete window.Translator})
  const area=page.locator('.viewport')
  const center=async()=>await area.tap({position:{x:(await area.boundingBox()).width/2,y:2}})
  // Tap the center of the page, outside any existing highlighted passage.
  await center()
  assert(await page.locator('#pageMenu').isVisible())
  await shot('Menu')
  const inset=await page.locator('#pageMenu').evaluate(menu=>{
   const right=s=>menu.querySelector(s).getBoundingClientRect().right
   return right('[data-act=contents] svg')-right('[data-act=settings] span')
  })
  assert(Math.abs(inset)<1,'目录图标与 Aa 应右对齐')
  const before=await page.evaluate(()=>pageNo)
  await page.locator('.viewport').tap({position:{x:4,y:20}})
  assert.equal(await page.evaluate(()=>pageNo),before)
  assert.equal(await page.locator('#pageMenu').count(),0)
  await center();await tap('bookmark')
  assert.equal(await page.locator('#pageMenu [data-act=bookmark]').getAttribute('aria-pressed'),'true')
  await tap('bookmark');assert.equal(await page.locator('.ribbon').count(),0)
  await tap('bookmark')
  for(const key of ['settings','contents','notes']){
   if(key!=='settings')await center()
   await tap(key)
   const heading=await page.locator('#sheet h2').boundingBox()
   assert(Math.abs(heading.x+heading.width/2-width/2)<1)
   if(key==='settings'){
    assert.equal(await page.locator('.papers button').count(),4)
    assert.equal(await page.locator('#typePanel').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px')
   }
   if(key!=='notes')await tap('close')
  }
  assert.deepEqual(await rows('#sheet .menu'),expected)
  await shot('ReaderNotes')
  const list=page.locator('#sheet .entry')
  assert.equal(await list.count(),expected.length)
  const replies=list.last().locator('summary')
  await tapEdge(replies,true)
  assert.equal(await replies.evaluate(el=>getComputedStyle(el).outlineStyle),'none')
  assert.match(await list.last().innerText(),/更晚的回复/)
  await list.first().locator('[data-act^="source:"]').tap()
  assert(!await page.locator('dialog').isVisible())
  assert(await page.locator('#paper').isVisible())
  await center();await tap('notes')
  await page.locator('#sheet [data-tab="0"]').tap()
  await page.locator('#sheet [data-act^="jump:"]').first().tap()
  await tap('exit');await tab(0)
  await page.locator('[data-act^="markPage:"]').first().tap()
  await page.waitForSelector('#paper')
  const result=await page.evaluate(()=>{
   const b=current(),old=b.text
   const body='花开的时候我们一起读书。'.repeat(6)
   const at=Math.floor($('#paper').clientWidth/17.68)
   const text=body.slice(0,at)+'\n'+body
   b.text=text
   const note={id:'one',by:0,at:1,start:0,end:at+1,messages:[{by:0,text:'旁注',at:1}]}
   const notes=b.notes
   b.notes=[note,{...note,id:'two',by:1,messages:[]}]
   read(0)
   const mark=$('mark.inked')
   const ok=$('#paper').textContent===text&&note.end===at+1&&mark.textContent===text.slice(0,at)&&!mark.childElementCount
    &&document.querySelectorAll('.inkEnd').length===1&&getComputedStyle(mark).backgroundImage.includes('radial-gradient')
   b.text=old;b.notes=notes
   return ok
  })
  assert(result,'双人批注只给文字上色，不插入标记，不改正文或偏移')
  await page.evaluate(()=>{
   const b=current()
   b.text='第一章 夜车\n'+Array.from({length:112},(_,i)=>'第'+(i+1)+'盏灯，窗外的星星一直亮着。'.repeat(6)).join('\n')
   b.notes=[];b.marks=[];b.pos[0]=0
   setting('rt:turn','swipe');read(0)
  })
  const track=page.locator('#seekTrack'),go=page.locator('#seekPanel .solid')
  const closed=()=>page.locator('dialog[open]').waitFor({state:'hidden'})
  const total=await page.evaluate(()=>pages)
  const state=()=>page.evaluate(()=>[pageNo,...current().pos,current().status,current().finished.length])
  const initialState=await state()
  const count=page.locator('#count')
  const noFrame=async el=>assert(await el.evaluate(n=>getComputedStyle(n).outlineStyle==='none'))
  const hit=await count.boundingBox(),body=await page.locator('.viewport').boundingBox()
  assert(hit.width>=112&&hit.height>=44&&body.y+body.height<=hit.y+1)
  await page.mouse.click(hit.x-5,hit.y+20)
  await page.touchscreen.tap(hit.x-30,hit.y+20)
  assert(!await page.locator('#pageMenu,dialog[open]').count())
  await count.tap({position:{x:3,y:3}})
  await page.locator('#seekPanel').waitFor()
  assert(await page.evaluate(()=>[...document.querySelectorAll('#seekPanel input,#seekPanel button,.grip')].every(el=>el.offsetHeight>=44&&el.offsetWidth>=44)))
  await track.tap({position:{x:30,y:4}})
  await noFrame(track)
  const tapped=Number(await track.inputValue())
  assert(tapped>0&&tapped<20)
  await track.press('ArrowRight');await noFrame(track)
  assert.equal(Number(await track.inputValue()),tapped+1)
  await page.keyboard.press('Escape');await closed()
  await count.focus();await noFrame(count)
  await count.tap({position:{x:hit.width-3,y:hit.height-3}});await shot('Seek')
  assert.equal(await page.locator('#pageMenu').count(),0)
  assert.equal(await page.inputValue('#seekPage'),'1')
  await page.fill('#seekPage',String(total+1));assert(await go.isDisabled())
  await page.fill('#seekPage',String(total));assert.equal(await track.inputValue(),'100')
  await page.locator('#seekPage+.hideKeys').tap()
  await tap('close');await closed()
  assert.deepEqual(await state(),initialState,'cancel must not change either reader or finish the book')
  await tap('seek');await page.fill('#seekPercent','101');assert(await go.isDisabled())
  await page.fill('#seekPercent','40')
  assert.equal(await page.inputValue('#seekPage'),String(Math.ceil(total*.4)))
  await shot('SeekEdit')
  const bar=await track.boundingBox()
  await page.mouse.move(bar.x+bar.width*.4,bar.y+bar.height/2)
  await page.mouse.down();await page.mouse.move(bar.x+bar.width*.7,bar.y+bar.height/2,{steps:6});await page.mouse.up()
  await noFrame(track);await shot('SeekDrag')
  const progress=Number(await track.inputValue())
  assert(progress>=69&&progress<=73)
  assert.deepEqual(await state(),initialState)
  await go.tap();await closed()
  await noFrame(count);await shot('SeekReturn')
  const to=Math.ceil(total*progress/100)-1
  assert.deepEqual(await state(),[to,progress,...initialState.slice(2)])
  await page.evaluate(()=>read())
  assert.equal(await page.evaluate(()=>pageNo),to)
  await tap('seek');await page.fill('#seekPage','1');await page.press('#seekPage','Enter');await closed()
  assert.equal(await page.evaluate(()=>pageNo),0)
  // The toolbar follows the painted selection, including on translated columns.
  const checkTools=async edge=>{
   const ok=await page.evaluate(edge=>{
    const t=$('#tools'),box=t.getBoundingClientRect(),page=room.getBoundingClientRect()
    const selected=getSelection().getRangeAt(0),r=selected.getBoundingClientRect()
    const inPage=box.left>=page.left+7&&box.right<=page.right-7&&box.top>=page.top&&box.bottom<=page.bottom
    if(!inPage||t.scrollWidth>t.clientWidth+1)return false
    if(edge==='top')return box.top>r.bottom&&box.top-r.bottom<15
    if(box.bottom>=r.top||r.top-box.bottom>15)return false
    if(edge==='center')return Math.abs(box.left+box.width/2-r.left-r.width/2)<1
    if(edge==='left')return Math.abs(box.left-page.left-8)<1
    if(edge==='right')return Math.abs(page.right-box.right-8)<1
    return true
   },edge)
   assert(ok,'selection menu: '+edge)
  }
  const pick=async(edge)=>{
   await page.evaluate(edge=>{
    unselect()
    const start=startOfPage(pageNo),runs=$('#paper').runs
    function point(i){
     const run=runs.findLast(el=>+el.dataset.start<=i)
     return [run.firstChild,i-Number(run.dataset.start)]
    }
    const range=document.createRange(),r=$('.viewport').getBoundingClientRect()
    const points=[]
    for(let i=start;i<Math.min(current().text.length,start+400);i++){
     range.setStart(...point(i));range.setEnd(...point(i+1))
     const box=range.getBoundingClientRect()
     if(box.width&&box.left>=r.left&&box.right<=r.right&&box.top>r.top+90&&box.bottom<r.bottom-80)points.push([i,box.left])
    }
    const sorted=points.sort((a,b)=>a[1]-b[1])
    const middle=sorted.find(([i,x])=>x>=r.left+r.width/2-15)
    const i=edge==='top'?start:edge==='center'?middle[0]:edge==='right'?sorted.at(-1)[0]:sorted[0][0]
    getSelection().setBaseAndExtent(...point(i),...point(i+(edge==='multi'?45:1)))
   },edge)
   await page.locator('#tools').waitFor()
   await checkTools(edge)
   await page.evaluate(()=>unselect())
  }
  for(const edge of ['top','left','center','right','multi'])await pick(edge)
  const v=await page.locator('.viewport').boundingBox(),x=v.x+v.width*.75,y=v.y+v.height*.45
  const cdp=await page.context().newCDPSession(page)
  const touch=(type,dx)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:dx==null?[]:[{x:x+dx,y}]})
  const positions=()=>page.evaluate(()=>['.leaf>header','#paper','#count'].map(s=>$(s).getBoundingClientRect().left))
  const initial=await positions()
  await touch('touchStart',0);await touch('touchMove',-v.width/2)
  await page.waitForSelector('.near',{state:'attached'})
  const half=await positions()
  assert(half.every((val,i)=>Math.abs(val-initial[i]+v.width/2)<1),'页眉、正文和页码必须同时跟手')
  await shot('WholePage')
  await touch('touchEnd');await page.waitForTimeout(340)
  assert.equal(await page.evaluate(()=>pageNo),1)
  assert(Math.abs((await positions())[1]-initial[1]+v.width)<1)
  await pick('left');await pick('right')
  await touch('touchStart',0);await touch('touchMove',15);await touch('touchEnd')
  await page.waitForTimeout(340)
  assert.equal(await page.evaluate(()=>pageNo),1,'轻拖回弹')
  await page.evaluate(()=>setting('rt:turn','tap'))
  await page.locator('.viewport').tap({position:{x:20,y:80}})
  await page.waitForTimeout(270)
  assert.equal(await page.evaluate(()=>pageNo),0)
  assert.equal(await page.evaluate(()=>getComputedStyle($('#paper')).transitionDuration),'0s','点按不能横移文字')
  assert.deepEqual(errors,[]);console.log(width,'library OK')
  await page.close()
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
