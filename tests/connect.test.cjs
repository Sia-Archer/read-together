'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {join}=require('node:path')
const http=require('node:http'),{once}=require('node:events')
const {spawnSync}=require('node:child_process')
const {randomUUID}=require('node:crypto')
const {setup}=require('./fixture.cjs')
const {upgrade}=require('../upgrade.cjs')
const {localServer}=require('../server/local.cjs')
const {openLibrary}=require('../server/library.cjs')
const {settings}=require('../server/connect.cjs')
const {rpc}=require('../server/mcp.cjs')
const msg=(method,params={})=>({jsonrpc:'2.0',id:1,method,params})
async function listen(t,s){
 s.listen(0,'127.0.0.1');await once(s,'listening')
 t.after(()=>new Promise(resolve=>s.close(resolve)))
 return 'http://127.0.0.1:'+s.address().port
}
function seed(t){
 const {src,dest,file}=setup(t);upgrade(src,dest,()=>{})
 return file
}
test('stdio client and HTTP tool calls use the same database, with different AI records',async t=>{
 const file=seed(t),tokens={chatgpt:randomUUID(),mcp:randomUUID()}
 const origin=await listen(t,localServer(file,randomUUID(),{tokens}))
 const request=(path,token,message)=>fetch(origin+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify(message)})
 const init=msg('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'integration',version:'1'}})
 assert.equal((await request('/chatgpt/mcp',tokens.mcp,init)).status,401)
 assert.equal((await request('/mcp',tokens.chatgpt,init)).status,401)
 const g=async m=>(await (await request('/chatgpt/mcp',tokens.chatgpt,m)).json()).result
 assert.equal((await g(init)).protocolVersion,'2025-11-25')
 const list=await g(msg('tools/list'))
 const uri=list.tools.find(t=>t.name==='open_library')._meta.ui.resourceUri
 const resource=(await g(msg('resources/read',{uri}))).contents[0]
 assert.equal(resource.mimeType,'text/html;profile=mcp-app')
 assert.match(resource.text,/ui\/initialize/)
 const call=(name,args)=>msg('tools/call',{name,arguments:args})
 const line={book_id:'first',selection_id:'line',event_id:'e1',text:'页边回复'}
 const input=[init,{jsonrpc:'2.0',method:'notifications/initialized'},msg('tools/list'),
  call('search_book',{book_id:'first',query:'同一句'}),call('save_reading_position',{book_id:'first',offset:2}),
  call('read_book',{book_id:'first'}),call('reply_to_shared_line',line),call('reply_to_shared_line',line),
  call('annotate_passage',{book_id:'first',event_id:'e2',start:5,end:8,quote:'同一句',text:'主动'}),
  call('get_discussion',{book_id:'first',selection_id:'line'})]
 const result=spawnSync(process.execPath,[join(__dirname,'../server/mcp.cjs')],{
  env:{ROOM_DB:file},encoding:'utf8',input:input.map(v=>JSON.stringify(v)).join('\n')+'\n'})
 assert.equal(result.status,0,result.stderr)
 const output=result.stdout.trim().split('\n').map(s=>JSON.parse(s).result)
 assert(!output[1].tools.some(t=>t.name==='open_library'))
 assert.deepEqual(output[2].structuredContent.matches.map(m=>m.start),[0,5])
 assert.equal(output[4].structuredContent.start,2)
 assert.equal(output[4].structuredContent.reader,5)
 assert.equal(output[7].structuredContent.book_id,'first')
 assert.deepEqual(output[8].structuredContent.messages.map(x=>x.text),['笔记','codex','页边回复'])
 const gpt=(await g(call('list_annotations',{book_id:'first'}))).structuredContent
 assert.deepEqual(gpt.notes.flatMap(n=>n.messages.map(m=>m.text)),['主动批注','笔记','chatgpt'])
 assert.equal(gpt.companion,5)
 assert.equal((await g(call('reply_to_shared_line',{...line,book_id:'second'}))).isError,true)
 assert.equal((await g(call('annotate_passage',{book_id:'first',event_id:'bad',start:5,end:8,quote:'错',text:'test'}))).isError,true)
 const other=openLibrary(':memory:')
 assert(rpc(other,'mcp',call('list_books',{})).result.structuredContent.books.length===0)
 assert(rpc(other,'mcp',call('reply_to_shared_line',line),false).error)
 other.close()
})
test('webhook: explicit share only, idempotence and confirmed delivery to bound target',async t=>{
 const file=seed(t),password=randomUUID(),received=[]
 const bridge=http.createServer(async(req,res)=>{
  let text='';for await(const data of req)text+=data
  const item=JSON.parse(text);received.push(item)
  assert.equal(req.headers['idempotency-key'],item.event_id)
  res.end(JSON.stringify({target:item.target,event_id:item.event_id,delivered:true}))
 })
 const url=await listen(t,bridge)
 const origin=await listen(t,localServer(file,password,{bridge:{url,token:randomUUID(),target:'A'}}))
 const authorization='Basic '+Buffer.from('reader:'+password).toString('base64')
 const headers={origin,authorization,'content-type':'application/json'}
 const b=(await (await fetch(origin+'/room',{headers})).json()).books.at(-1)
 assert.equal(received.length,0)
 for(let i=0;i<2;i++){
  const r=await fetch(origin+'/share',{method:'POST',headers,body:JSON.stringify({book_id:b.id,selection_id:'line',event_id:'share1',target:'B'})})
  assert.equal((await r.json()).state,'delivered')
 }
 assert.equal(received.length,1)
 assert.equal(received[0].target,'A');assert.equal(received[0].quote,'同一句')
})
test('OAuth validation enforces room owner, audience, expiration, revocation and scopes',async t=>{
 const env={ROOM_PUBLIC_ORIGIN:'https://library.invalid',ROOM_ISSUER:'https://auth.invalid',
 ROOM_INTROSPECTION:'https://auth.invalid/check',ROOM_INTROSPECTION_BASIC:'example',ROOM_SUBJECT:'room1'}
 const cfg=settings(env)
 const data={active:true,exp:Date.now()/1000+99,iss:env.ROOM_ISSUER,sub:'room1',scope:'books:read',aud:env.ROOM_PUBLIC_ORIGIN+'/mcp'}
 t.mock.method(global,'fetch',async()=>Response.json(data))
 const check=(c='mcp')=>cfg.authorize(c,'Bearer test')
 assert.equal((await check()).write,false)
 assert.equal(await check('chatgpt'),undefined)
 data.scope+=' books:write'
 assert.equal((await check()).write,true)
 for(const diff of [{sub:'room2'},{exp:0},{active:false},{scope:'books:write'}]){
  const before={...data};Object.assign(data,diff);assert.equal(await check(),undefined);Object.assign(data,before)
 }
})
test('retry conflicts and a repeated quote cannot cross room or channel boundaries',async t=>{
 const api=openLibrary(seed(t))
 t.after(api.close)
 const chat=(name,args)=>rpc(api,'chatgpt',msg('tools/call',{name,arguments:args})).result
 const write={book_id:'first',selection_id:'line',event_id:'reader1',text:'只在这个入口续聊'}
 assert.equal(chat('reader_reply',write)._meta.reader.selection_id,'line')
 assert.equal(chat('reader_reply',{...write,text:'同一事件换掉内容'}).isError,true)
 const other=openLibrary(':memory:')
 assert(rpc(other,'chatgpt',msg('tools/call',{name:'reader_reply',arguments:write})).result.isError)
 other.close()
 const pick=c=>api.snapshot(c).data.books.find(b=>b.id==='first').notes.find(n=>n.id==='line')
 assert.equal(pick('chatgpt').messages.at(-1).text,write.text)
 assert(!pick('mcp').messages.some(m=>m.text===write.text))
 const end=Date.now()-100
 const args={book_id:'first',offset:3,start:end-2000,end}
 for(let i=0;i<2;i++)assert.equal(chat('save_reading_position',args).structuredContent.offset,3)
 assert.deepEqual(api.snapshot('chatgpt').data.books.at(-1).aiVisits,[[end-2000,end]])
})

test('quick start: optional chat route, masked credentials, no network during setup',async t=>{
 const {configure}=require('../start.cjs')
 const log=[]
 t.mock.method(console,'log',s=>log.push(s))
 t.mock.method(global,'fetch',()=>{throw Error('unexpected network')})
 const pass=randomUUID(),token=randomUUID(),url='http://127.0.0.1:9021/books'
 const run=async answers=>{
  const env={},hidden=[]
  await configure(env,true,async(prompt,secret=false)=>{hidden.push(secret);return answers.shift()})
  return {env,hidden}
 }
 assert.equal(settings((await run([pass,''])).env).bridge,null)
 const {env,hidden}=await run([pass,'y',url,'thread42',token])
 assert.deepEqual(hidden,[true,false,false,false,true])
 assert.deepEqual(settings(env).bridge,{url,target:'thread42',token})
 assert(!log.some(s=>s.includes(pass)||s.includes(token)))
 for(const overrides of [{ROOM_BRIDGE_URL:'http://example.org/books'},{ROOM_BRIDGE_URL:''},{ROOM_BRIDGE_TARGET:''},
  {ROOM_BRIDGE_TOKEN:'Bearer abc'},{ROOM_BRIDGE_TOKEN:pass},{ROOM_BRIDGE_TOKEN:''}])
  assert.throws(()=>settings({...env,ROOM_PASSWORD:pass,...overrides}))
})

test('chat bridge: only bound acknowledgements may write back once to the original passage',async t=>{
 const api=openLibrary(seed(t)),{share}=require('../server/connect.cjs')
 t.after(()=>api.close())
 const token=randomUUID(),target='thread42',reply='收到这行了。',seen=[]
 const url=await listen(t,http.createServer(async(req,res)=>{
  let text='';for await(const data of req)text+=data
  const item=JSON.parse(text);seen.push(item)
  assert.equal(req.headers.authorization,'Bearer '+token)
  const ack={event_id:item.event_id,target,delivered:true,reply,selection_id:'other'}
  if(item.event_id==='wrong')ack.target='other'
  if(item.event_id==='stale')ack.event_id='wrong'
  if(item.event_id==='denied')res.statusCode=403
  res.end(JSON.stringify(ack))
 }))
 const b=api.snapshot('mcp').data.books.find(b=>!b.trash)
 const send=event_id=>share(api,{url,token,target},{book_id:b.id,selection_id:'line',event_id})
 const answers=c=>api.snapshot(c).data.books.flatMap(b=>b.notes).filter(n=>n.messages.some(m=>m.text===reply))
 assert.equal((await send('wrong')).state,'accepted')
 assert.equal((await send('stale')).state,'accepted')
 assert.equal((await send('denied')).state,'rejected')
 assert.equal(answers('mcp').length,0)
 api.annotate('mcp',b.id,{line:'line',event:'note',by:0,text:'这句你看到了吗'})
 for(let i=0;i<2;i++)assert.equal((await send('ok')).state,'replied')
 assert.equal(seen.length,4)
 assert.equal(seen.at(-1).comment,'这句你看到了吗')
 const last=seen.at(-1)
 assert.equal(last.quote,'同一句')
 assert.equal(last.context,'同一句。')
 assert.deepEqual(last.annotation,{role:'reader',text:'笔记'})
 assert.deepEqual(last.history,[{role:'companion',text:'codex'}])
 assert.deepEqual(last.latest_reply,{role:'reader',text:'这句你看到了吗'})
 assert(!JSON.stringify(last).includes('chatgpt'))
 assert.equal(answers('chatgpt').length,0)
 const [n]=answers('mcp')
 assert.equal(n.id,'line')
 assert.equal(n.messages.filter(m=>m.text===reply).length,1)
})

test('share actual paragraphs by range, including repeats, long and multi-paragraph selections',()=>{
 const {selectionText}=require('../server/mcp.cjs')
 const long='雨'.repeat(1320)+'🌙同一句。'
 const text=['同一句。',long,'  同一句，下一段。','保留在书里。'].join('\n')
 const start=text.indexOf('同一句',5),end=text.lastIndexOf('同一句')+3
 assert.deepEqual(selectionText(text,{start,end:start+3}),{quote:'同一句',context:long})
 assert.deepEqual(selectionText(text,{start,end}),{quote:'同一句。\n  同一句',context:long+'\n  同一句，下一段。'})
 assert.equal(selectionText(text,{start:0,end:3}).context,'同一句。')
 assert.equal(selectionText(text,{start:text.length-2,end:text.length}).context,'保留在书里。')
})

test('long discussion: acknowledged bridge deltas, full recovery and private history',async t=>{
 const api=openLibrary(seed(t)),{share}=require('../server/connect.cjs')
 t.after(()=>api.close())
 const ref={book_id:'first',selection_id:'line'}
 let received,enabled=true
 const url=await listen(t,http.createServer(async(req,res)=>{
  let raw='';for await(const buf of req)raw+=buf
  received=JSON.parse(raw)
  const {event_id,target}=received
  res.end(JSON.stringify({target,event_id,supports_delta:enabled,delivered:event_id!=='q98'}))
 }))
 const bridge={url,target:'one',token:randomUUID()}
 const read=()=>rpc(api,'mcp',msg('tools/call',{name:'get_discussion',arguments:ref}),true).result.structuredContent
 const count=read().messages.length
 for(let i=1;i<=103;i++){
  const event_id='q'+i,text='第'+i+'句'
  api.annotate('mcp',ref.book_id,{event:event_id,line:ref.selection_id,by:0,text})
  const reply_at=read().messages.at(-1).at
  if(i===100)bridge.target='two'
  if(i===101)enabled=false
  const {state}=await share(api,bridge,{...ref,event_id,reply_at})
  assert.equal(state,i===98?'accepted':'delivered')
  assert.deepEqual(received.latest_reply,{role:'reader',text})
  if(i===1||i===99||i===100||i>=102){
   assert.equal(received.context,'同一句。')
   assert.equal(received.annotation.text,'笔记')
   if(i>1){
    assert.equal(received.has_earlier,true)
    assert.equal(received.history.length,6)
    assert.equal(received.history.at(-1).text,'第'+(i-1)+'句')
   }
  }else assert.deepEqual(received,{...ref,event_id,target:bridge.target,title:'同名',chapter:'章1',paragraph:2,
   line_key:require('node:crypto').createHash('sha256').update('first:line').digest('hex').slice(0,12),excerpt:'同一句',latest_reply:{role:'reader',text}})
 }
 const saved=read().messages
 assert.equal(saved.length,count+103)
 assert.equal(saved[count].text,'第1句')
 assert.equal(saved.at(-1).text,'第103句')
})

test('compatibility client: only explicit share and a reply wake the bridge',async t=>{
 const sent=[],password=randomUUID()
 const url=await listen(t,http.createServer(async(req,res)=>{
  let raw='';for await(const buf of req)raw+=buf
  const msg=JSON.parse(raw);sent.push(msg)
  res.end(JSON.stringify({event_id:msg.event_id,target:msg.target,delivered:true,supports_delta:true}))
 }))
 const origin=await listen(t,localServer(seed(t),password,{bridge:{url,token:randomUUID(),target:'A'}}))
 const headers={authorization:'Basic '+Buffer.from('reader:'+password).toString('base64'),
   'x-guichao-message-display':'progressive','content-type':'application/json'}
 const send=async attrs=>{
  const r=await fetch(origin+'/reading/api/margin-chat',{method:'POST',headers,body:JSON.stringify({
    bookId:'first',clientId:randomUUID(),chapter:0,paraIdx:0,startOff:0,endOff:2,...attrs})})
  assert.equal(r.status,200);return r.json()
 }
 await send({comment:''})
 const saved=await send({comment:'自己记'})
 assert.equal(sent.length,0)
 await send({action:'share',comment:''})
 await send({annotationId:saved.annotation.id,comment:'看这里'})
 assert.equal(sent.length,2)
 assert.notEqual(sent[0].line_key,sent[1].line_key)
 assert.equal(sent[1].annotation.text,'自己记')
 assert.equal(sent[1].latest_reply.text,'看这里')
 assert.equal(sent[1].paragraph,1)
 const reply={annotationId:saved.annotation.id,clientId:randomUUID(),comment:'还记得吗'}
 await send(reply);await send(reply)
 assert.equal(sent.length,3)
 assert.equal(sent[2].line_key,sent[1].line_key)
 assert.equal(sent[2].excerpt,'同一')
 assert.equal(sent[2].latest_reply.text,reply.comment)
 assert(!('context' in sent[2]))
})
test('brief excerpt counts Unicode code points, never splits an emoji',()=>{
 const {discussionContext}=require('../server/mcp.cjs')
 const quote='春'.repeat(11)+'🌙光'
 assert.equal(discussionContext({messages:[{kind:'reply',by:0,text:'这里'}]},true,quote).excerpt,'春'.repeat(11)+'🌙…')
})

test('direct model: wizard, routing, failure, retries and original selection writeback',async t=>{
 const api=openLibrary(seed(t));t.after(()=>api.close())
 const received=[],token=randomUUID(),pass=randomUUID()
 const url=await listen(t,http.createServer(async(req,res)=>{
  let raw='';for await(const part of req)raw+=part
  const msg=JSON.parse(raw)
  received.push({auth:req.headers.authorization,url:req.url,msg})
  const event=req.headers['idempotency-key']
  if(event==='deny')res.statusCode=401
  if(event==='redirect'){res.statusCode=307;res.setHeader('Location','/leak')}
  res.end(JSON.stringify({selection_id:'other',choices:[{message:{content:event==='bad'?'':'回到这里。'}}]}))
 }))
 const env={},answers=[pass,'1',url+'/v1/','model-a',token]
 const masked=[]
 await require('../start.cjs').configure(env,true,async(prompt,hidden=false)=>{masked.push(hidden);return answers.shift()})
 assert.deepEqual(masked,[true,false,false,false,true])
 assert.equal(received.length,0)
 const config={...env,ROOM_PASSWORD:pass}
 const {bridge}=settings(config)
 assert.equal(bridge.url,url+'/v1/chat/completions')
 assert.equal(settings({...config,ROOM_MODEL_URL:bridge.url}).bridge.url,bridge.url)
 assert.equal(settings({...config,ROOM_MODEL_KEY:''}).bridge.token,'')
 for(const bad of [{ROOM_MODEL_URL:'http://remote.invalid'},{ROOM_MODEL_URL:'https://remote.invalid',ROOM_MODEL_KEY:''},
  {ROOM_MODEL_KEY:pass},{ROOM_MODEL_NAME:' '},{ROOM_MODEL_URL:url+'?token=123'},{ROOM_MODEL_URL:'https://user@example.org'},
  {ROOM_BRIDGE_URL:url,ROOM_BRIDGE_TARGET:'x',ROOM_BRIDGE_TOKEN:'x'}])assert.throws(()=>settings({...config,...bad}))
 const post=event_id=>require('../server/connect.cjs').share(api,bridge,{book_id:'first',selection_id:'line',event_id})
 assert.equal((await post('deny')).state,'model_auth')
 assert.equal((await post('bad')).state,'model_error')
 assert.equal((await post('redirect')).state,'model_unknown')
 assert.equal((await post('ok')).state,'replied')
 assert.equal((await post('ok')).state,'replied')
 assert.equal(received.length,4)
 const last=received.at(-1)
 assert.equal(last.auth,'Bearer '+token)
 assert.equal(last.msg.model,'model-a');assert.equal(last.url,'/v1/chat/completions')
 const payload=JSON.parse(last.msg.messages[1].content)
 assert.equal(payload.quote,'同一句');assert.equal(payload.annotation.text,'笔记')
 assert.equal(payload.context,'同一句。')
 assert(!JSON.stringify(payload).includes('chatgpt'))
 const replies=c=>api.snapshot(c).data.books.flatMap(b=>b.notes.flatMap(n=>n.messages.filter(m=>m.text==='回到这里。').map(()=>n.id)))
 assert.deepEqual(replies('mcp'),['line']);assert.deepEqual(replies('chatgpt'),[])
})

test('sequential reads advance only the writable MCP companion by default',t=>{
 const api=openLibrary(':memory:')
 t.after(()=>api.close())
 const activity={offset:1,progress:20,status:0,group:'',marks:[],visits:[],trash:false,finished:[]}
 api.patch(api.snapshot('mcp').etag,{books:[{id:'one',create:{title:'Test',author:'',text:'abc🌙'},activity,lines:[]}]})
 const read=(args={},write=true,c='mcp')=>rpc(api,c,msg('tools/call',{name:'read_book',arguments:{book_id:'one',...args}}),write).result.structuredContent
 const hints=write=>rpc(api,'mcp',msg('tools/list'),write).result.tools.find(t=>t.name==='read_book').annotations
 assert.equal(hints(false).idempotentHint,true)
 assert.equal(hints(false).readOnlyHint,true)
 assert.equal(hints(true).readOnlyHint,false)
 assert.equal(hints(true).idempotentHint,false)
 assert.equal(read({},false).companion,0)
 assert.equal(read({},true,'chatgpt').companion,0)
 const first=read({limit:2})
 assert.equal(first.text,'ab')
 assert.equal(first.companion,2)
 assert.equal(read({offset:first.start,limit:2}).companion,2)
 assert.equal(read({offset:3}).companion,2)
 const search=rpc(api,'mcp',msg('tools/call',{name:'search_book',arguments:{book_id:'one',query:'🌙'}}))
 assert.equal(search.result.structuredContent.matches[0].start,3)
 const next=read({limit:2})
 assert.equal(next.start,first.end)
 assert.equal(next.text,'c')
 assert.equal(next.companion,3)
 // Looking up a low surrogate normalizes the excerpt, not the saved position.
 assert.equal(read({offset:4}).progress[1],60)
 const end=read()
 assert.equal(end.text,'🌙')
 assert.equal(end.finished,true)
 assert.equal(end.companion,3)
 assert.deepEqual(end.progress,[20,100])
 assert.throws(()=>api.companion('mcp','one',{offset:1,progress:20},2))
 const saved=api.snapshot('mcp').data.books[0]
 assert.equal(saved.aiOffset,3)
 assert.equal(saved.offset,1)
 assert.deepEqual(saved.aiVisits,[])
 assert.equal(api.snapshot('chatgpt').data.books[0].aiOffset,undefined)
 const locate=rpc(api,'mcp',msg('tools/call',{name:'save_reading_position',arguments:{book_id:'one',offset:1}}))
 assert.equal(locate.result.structuredContent.offset,1)
 assert.equal(read({offset:1,limit:1}).companion,2)
})
