'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {once}=require('node:events')
const {setup}=require('./fixture.cjs')
const {upgrade}=require('../upgrade.cjs')
const {openLibrary}=require('../server/library.cjs')
const {rpc}=require('../server/mcp.cjs')
const {localServer}=require('../server/local.cjs')
const {settings}=require('../server/connect.cjs')
const msg=(method,params={})=>({jsonrpc:'2.0',id:1,method,params})
function room(t){
 const {src,dest,file}=setup(t)
 upgrade(src,dest,()=>{})
 const api=openLibrary(file)
 t.after(api.close)
 function call(name,args={},write=true){
  return rpc(api,'chatgpt',msg('tools/call',{name,arguments:args}),write,true).result
 }
 return {api,call}
}
test('existing tools: only 2.0 resources; widget operations are private, local and scoped',t=>{
 const {api,call}=room(t)
 const get=(method,params)=>rpc(api,'chatgpt',msg(method,params),true,true).result
 const {tools}=get('tools/list')
 assert.deepEqual(tools.filter(t=>!t._meta?.ui?.visibility).map(t=>t.name).sort(),
 ['leave_margin_note','open_books','read_book_position','read_shared_line','reply_to_shared_line','search_read_text','see_current_reading','see_library_overview'])
 const uri=tools[0]._meta.ui.resourceUri
 const current=get('resources/read',{uri}).contents[0].text
 assert.match(current,/data-linked/)
 assert.equal(current,get('resources/read',{uri:'ui://guichao-books/reader-v13.html'}).contents[0].text)
 assert.deepEqual(call('open_books').structuredContent,{opened:true,count:1})
 const ui=(path,body)=>call('books_ui_request',body?{method:'POST',path,body}:{method:'GET',path},false)
 const chapter=ui('/book/first/chapter/1')
 assert.deepEqual(chapter._meta.payload.body.paragraphs,['同一句。'])
 assert(!JSON.stringify(chapter.content).includes('同一句'))
 assert.equal(chapter.structuredContent,undefined)
 assert.equal(ui('/v2/reader_page',{})._meta.payload.body.books.length,1)
 assert.equal(ui('/v2/reader_page',{})._meta.payload.body.readOnly,true)
 for(const path of ['/book/second','/book/first/chapter/2','/reading/api/books','https://invalid/','/book/../books'])assert(ui(path).isError)
 assert(ui('/v2/reader_position',{book_id:'first',offset:1}).isError)
 assert(ui('/v2/list_books',{}).isError)
 assert.equal(call('read_book_position',{book_title:'同名'},false),undefined)
 assert.equal(call('list_books'),undefined)
 assert.equal(rpc(api,'mcp',msg('tools/call',{name:'open_books'}),true,true).error.code,-32602)
})
test('existing reading: no cross-channel movement, exact recent quote and idempotence',t=>{
 const {api,call}=room(t)
 const before=c=>api.snapshot(c).data.books.find(b=>b.id==='first')
 const m=before('mcp'),reader=before('chatgpt').offset
 assert(!JSON.stringify(call('see_current_reading')).includes('同一句'))
 const state=call('see_current_reading').structuredContent
 assert.equal(state.bookId,'first')
 assert.equal(state.chapterTitle,'章1')
 assert.equal(state.sharedReadingMinutes,2)
 assert.equal(state.userLastReadAt,null)
 const stats=call('see_library_overview').structuredContent
 assert.equal(stats.totalBookCount,1)
 assert.equal(stats.sharedReadingMinutes,2)
 assert.equal(stats.highlightCount,2)
 assert.equal(stats.sharedReplyCount,1)
 const note={book_id:'first',quote:'同一句',comment:'记下',request_id:'write-1'}
 assert(call('leave_margin_note',note).isError)
 const read=p=>call('read_book_position',{book_title:'同名',progress_pct:p}).structuredContent
 assert.equal(read(0).highlights[0].selection_id,'line')
 assert(call('leave_margin_note',note).isError)
 assert.equal(read(56).start,5)
 assert.equal(call('read_book_position',{book_title:'同名'}).structuredContent.text,'')
 assert.equal(call('search_read_text',{book_id:'first',query:'同一句'}).structuredContent.matches.length,2)
 assert.equal(call('leave_margin_note',{...note,quote:'。\n'}).isError,true)
 for(let i=0;i<2;i++)assert(call('leave_margin_note',note).structuredContent.ok)
 assert.equal(before('chatgpt').notes.filter(n=>n.messages[0]?.text==='记下').length,1)
 assert.equal(before('chatgpt').offset,reader)
 assert.deepEqual(before('mcp'),m)
 assert.equal(call('read_book_position',{book_title:'同名',progress_pct:101}),undefined)
})
test('selection-only replies: join parts once, reject gaps, conflicts and channel leaks',t=>{
 const {api,call}=room(t)
 const send=(i,text,final=false)=>call('reply_to_shared_line',{selection_id:'line',text,reply_id:'batch',part_index:i,final})
 assert(send(1,'乙').isError)
 assert(send(0,'甲').structuredContent.ok)
 assert(send(0,'甲').structuredContent.ok)
 assert(send(0,'错').isError)
 assert(send(1,'乙',true).structuredContent.ok)
 assert(send(1,'乙',true).structuredContent.ok)
 assert(send(2,'丙').isError)
 const one={selection_id:'line',text:'单条',request_id:'only'}
 for(let i=0;i<2;i++)assert(call('reply_to_shared_line',one).structuredContent.ok)
 assert.equal(call('reply_to_shared_line',{...one,book_id:'second'}),undefined)
 const thread=call('read_shared_line',{selection_id:'line'}).structuredContent
 assert.deepEqual(thread.messages.slice(-2).map(m=>m.text),['甲乙','单条'])
 assert(!JSON.stringify(api.snapshot('mcp')).includes('甲乙'))
})
test('exact original path and client, no authorization from offline access or the wrong audience',async t=>{
 const base='https://room.invalid',path='/books-mcp/mcp',issuer=base+'/books-mcp'
 const env={ROOM_PUBLIC_ORIGIN:base,ROOM_ISSUER:issuer,ROOM_CHATGPT_PATH:path,ROOM_SUBJECT:'owner',
  ROOM_INTROSPECTION:'https://auth.invalid/check',ROOM_INTROSPECTION_BASIC:'fixture'}
 assert.throws(()=>settings(env))
 assert.throws(()=>settings({ROOM_CHATGPT_PATH:path}))
 const config=settings({...env,ROOM_CHATGPT_CLIENT_ID:'existing'})
 const s=localServer(':memory:','synthetic-password',config)
 s.listen(0,'127.0.0.1');await once(s,'listening')
 t.after(()=>new Promise(resolve=>s.close(resolve)))
 const url='http://127.0.0.1:'+s.address().port,real=global.fetch
 const claims={active:true,iss:issuer,aud:base+path,client_id:'existing',sub:'owner',exp:Date.now()/1000+120,scope:'books:read books:write'}
 let patch={}
 t.mock.method(global,'fetch',async (u,o)=>{
  assert.equal(String(u),env.ROOM_INTROSPECTION)
  assert.equal(o.body.get('token'),'test')
  return Response.json({...claims,...patch})
 })
 const post=p=>real(url+p,{method:'POST',headers:{authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify(msg('tools/list'))})
 const discovery='/.well-known/oauth-protected-resource'+path
 const meta=await (await real(url+discovery)).json()
 assert.equal(meta.resource,base+path)
 assert.deepEqual(meta.authorization_servers,[issuer])
 assert.equal((await post('/chatgpt/mcp')).status,404)
 assert.equal((await post('/mcp')).status,401)
 for(patch of [{aud:[base+'/mcp',base+path]},{active:false},{iss:base},{aud:base+'/mcp'},{client_id:'other'},{sub:'other'},{exp:1},{scope:'offline_access'}]){
  const r=await post(path)
  assert.equal(r.status,401)
  assert(r.headers.get('www-authenticate').includes(base+discovery))
 }
 patch={scope:'books:read'}
 assert(!(await (await post(path)).json()).result.tools.some(t=>t.name==='reply_to_shared_line'))
 patch={}
 assert((await (await post(path)).json()).result.tools.some(t=>t.name==='reply_to_shared_line'))
 patch={aud:base+'/mcp'}
 assert.equal((await post('/mcp')).status,401)
 patch={aud:base+'/mcp',client_id:'mcp'}
 const tools=(await (await post('/mcp')).json()).result.tools
 assert(tools.some(t=>t.name==='list_books')&&!tools.some(t=>t.name==='open_books'))
})

test('private reader changes: no text in shelf, no trash, stale edits or cross-book writes',t=>{
 const {call,api}=room(t)
 const ui=(name,body={},write=true)=>call('books_ui_request',{method:'POST',path:'/v2/'+name,body},write)
 const shelf=ui('reader_page')._meta.payload.body.edition
 assert(!('text' in shelf.books[0]))
 const revision=shelf.etag
 const item={id:'first',lines:[]}
 const put=(changes,write=true)=>ui('reader_update',{body:{revision,changes}},write)
 assert(put([item],false).isError)
 assert(put([{...item,id:'second'}]).isError)
 assert(put([{...item,activity:{trash:true}}]).isError)
 assert(put([{...item,lines:[{id:'other',by:1,at:1,start:0,end:1,messages:[]}]}]).isError)
 assert.equal(api.snapshot('chatgpt').etag,revision)
 const {status,group,extraGroups=[],visits,finished,pos,offset}=shelf.books[0]
 const activity={status,group,extraGroups,visits,finished,progress:pos[0],offset,marks:[0],trash:false}
 assert(put([{...item,activity}])._meta.payload.body.etag)
 assert.equal(put([item])._meta.payload.body.conflict,true)
 assert.deepEqual(api.snapshot('chatgpt').data.books.find(b=>b.id==='first').marks,[0])
})

test('each host advertises the hash of its actual component and preserves original cards',()=>{
 for(const existing of [true,false]){
  const get=(method,params={})=>rpc(null,'chatgpt',msg(method,params),false,existing)
  const {tools}=get('tools/list').result
  const meta=tools.find(t=>t.name===(existing?'open_books':'open_library'))._meta
  const [{uri}]=get('resources/list').result.resources
  assert.equal(meta.ui.resourceUri,uri)
  assert.equal(meta['openai/outputTemplate'],uri)
  const [{text}]=get('resources/read',{uri}).result.contents
  const digest=require('node:crypto').createHash('sha256').update(text).digest('hex').slice(0,16)
  const base='ui://read-together/'+(existing?'linked':'library')+'-v2'
  assert.equal(uri,base+'-'+digest+'.html')
  assert.equal(get('resources/read',{uri:base+'.html'}).result.contents[0].text,text)
  assert.equal(get('resources/read',{uri:base+'-missing.html'}).error.code,-32602)
  assert.equal(text.includes('data-linked data-place'),existing)
  assert(!text.includes('src="sample.js"')&&!text.includes('src="import-ui.js"'))
 }
 assert.equal(rpc(null,'mcp',msg('resources/list',{})).result.resources.length,0)
})
