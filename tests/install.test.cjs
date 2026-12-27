'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {join}=require('node:path')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const net=require('node:net'),fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const {setup}=require('./fixture.cjs')
async function offline(t){
 const f=setup(t)
 const root=join(fs.realpathSync(f.root),'installed')
 const probe=net.createServer().listen(0,'127.0.0.1');await once(probe,'listening')
 const port=probe.address().port
 await new Promise(resolve=>probe.close(resolve))
 const password=randomUUID()
 const headers={Authorization:'Basic '+Buffer.from('reader:'+password).toString('base64')}
 let child
 const stop=async()=>{
  if(child&&child.exitCode==null&&!child.signalCode){
   const done=once(child,'exit');child.kill();await done
  }
 }
 t.after(stop)
 const launch=mode=>Array.isArray(mode)?[join(__dirname,'../start.cjs'),...mode,root]:mode==='open'?[join(__dirname,'../start.cjs'),root]:[join(__dirname,'../upgrade.cjs'),mode,root]
 const start=async (mode,env={})=>{
  child=spawn(process.execPath,launch(mode),{
   env:{ROOM_PASSWORD:password,ROOM_PORT:String(port),...env},stdio:['ignore','pipe','pipe']})
  let log=''
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{child.kill();reject(Error('timeout'))},15000)
   child.once('exit',()=>{clearTimeout(timer);reject(Error(log))})
   child.stderr.on('data',s=>log+=s)
   child.stdout.on('data',s=>{log+=s;if(log.includes('本机书房：')){clearTimeout(timer);resolve()}})
  })
  assert(!fs.existsSync(join(root,'old.js')))
  const r=await fetch('http://127.0.0.1:'+port+'/room',{headers})
  assert.equal(r.status,200)
  return r.json()
 }
 const put=async change=>{
  const origin='http://127.0.0.1:'+port,url=origin+'/room'
  const tag=(await fetch(url,{headers})).headers.get('etag')
  const result=await fetch(url,{method:'PATCH',headers:{...headers,origin,'Content-Type':'application/json','If-Match':tag},body:JSON.stringify(change)})
  assert.equal(result.status,204)
 }
 return {root,src:f.src,start,stop,put,port}
}
test('installed MCP remembers the next passage across restarts without moving the reader',async t=>{
 const {start,stop,put,port}=await offline(t)
 const env={ROOM_MCP_TOKEN:randomUUID()}
 const call=async (name,args)=>{
  const response=await fetch('http://127.0.0.1:'+port+'/mcp',{
   method:'POST',headers:{authorization:'Bearer '+env.ROOM_MCP_TOKEN,'content-type':'application/json',accept:'application/json, text/event-stream'},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:{book_id:'one',...args}}})
  })
  assert.equal(response.status,200)
  const {result}=await response.json()
  return result.structuredContent
 }
 await start('open',env)
 await put({books:[{id:'one',create:{title:'顺读',author:'测试',text:'甲乙丙丁戊己'},
  activity:{progress:0,offset:0,group:'',status:0,visits:[],marks:[],trash:false,finished:[]},lines:[]}]})
 assert.equal((await call('read_book',{limit:2})).text,'甲乙')
 await stop()
 const {books:[book]}=await start('open',env)
 assert.equal(book.aiOffset,2)
 assert.equal(book.offset,0)
 assert.equal((await call('search_book',{query:'己'})).matches[0].start,5)
 assert.equal((await call('read_book',{offset:0,limit:1})).text,'甲')
 assert.equal((await call('read_book',{limit:2})).text,'丙丁')
})
test('CLI fresh private install then offline 2.x update',async t=>{
 const {root,start,stop}=await offline(t)
 const fresh=await start('--install',{ROOM_READER_NAME:'  小鱼 ',ROOM_COMPANION_NAME:'白鹭'})
 assert.deepEqual(fresh.books,[])
 assert.deepEqual(fresh.names,['小鱼','白鹭'])
 await stop()
 const old=fs.realpathSync(join(root,'.private'))
 const updated=await start('--upgrade-stopped',{ROOM_READER_NAME:'勿覆盖'})
 assert.deepEqual(updated.names,fresh.names)
 assert.deepEqual(updated.books,[])
 assert.notEqual(fs.realpathSync(join(root,'.private')),old)
 assert(fs.existsSync(join(old,'room.sqlite')))
 await stop()
})
test('CLI offline 1.0 into 2.0 and repeated update preserve records and remove old runtime',async t=>{
 const {root,src,start,stop}=await offline(t)
 fs.mkdirSync(root)
 fs.writeFileSync(join(root,'package.json'),'{"name":"read-together","version":"1.0.1"}')
 fs.writeFileSync(join(root,'old.js'),'throw Error("never run")')
 fs.renameSync(src,join(root,'data'))
 const first=await start('--upgrade-stopped')
 assert.equal(first.books.length,2)
 await stop()
 assert.deepEqual(await start('--upgrade-stopped'),first)
 await stop()
})

test('fresh kit → add book, bookmark and note → same launch reopens without replacing data',async t=>{
 const {root,start,stop,put}=await offline(t)
 const initial=await start('open',{ROOM_READER_NAME:'禾苗',ROOM_COMPANION_NAME:'小树'})
 assert.deepEqual(initial.names,['禾苗','小树'])
 assert.deepEqual(initial.books,[])
 await put({prefs:{names:['青禾','小树']},books:[]})
 const data=fs.realpathSync(join(root,'.private'))
 await put({books:[{id:'A',create:{title:'书房',author:'读者',text:'同一句\\n同一句'},
  activity:{progress:50,offset:4,marks:[4],status:0,group:'',visits:[],finished:[],trash:false},
  lines:[{id:'L',start:4,end:7,at:1,by:0,messages:[{by:0,text:'第二处',at:1}]}]}]})
 await stop()
 const {books:[book],names}=await start('open',{ROOM_READER_NAME:'不重置'})
 assert.deepEqual(names,['青禾','小树'])
 assert.equal(fs.realpathSync(join(root,'.private')),data)
 assert.equal(book.title,'书房')
 assert.equal(book.offset,4)
 assert.deepEqual(book.marks,[4])
 assert.equal(book.notes[0].messages[0].text,'第二处')
 await stop()
 fs.renameSync(join(data,'room.sqlite'),join(data,'saved.sqlite'))
 await assert.rejects(start('open'),/未创建空库/)
 assert(!fs.existsSync(join(data,'room.sqlite')))
})
test('quick launch refuses an unrelated or legacy directory',async t=>{
 const {root,start}=await offline(t)
 fs.mkdirSync(root)
 fs.writeFileSync(join(root,'package.json'),'{"name":"read-together","version":"1.0.1"}')
 await assert.rejects(start('open'),/不会覆盖/)
 assert.deepEqual(fs.readdirSync(root),['package.json'])
})

test('first names: prompt separately, trim, skip and validate without echoing names',async t=>{
 const {initialNames}=require('../start.cjs')
 const prompts=[],answers=[' 太长'.repeat(10),' 海棠 ','']
 t.mock.method(console,'error',()=>{})
 const names=await initialNames({},true,async label=>{prompts.push(label);return answers.shift()})
 assert.deepEqual(names,['海棠',''])
 assert.equal(prompts[0],prompts[1])
 assert.match(prompts[0],/怎么称呼你/)
 assert.match(prompts[2],/共读者/)
 assert.deepEqual(await initialNames({},false),['',''])
 await assert.rejects(initialNames({ROOM_COMPANION_NAME:'a\nb'},false),/单行/)
})

test('quick migrate copies 1.0; local upgrade retains old tree, names and license; same kit is idempotent',async t=>{
 const {root,src,start,stop}=await offline(t)
 const before=fs.readFileSync(join(src,'library.json'))
 const update=['--update']
 await assert.rejects(start(update),/未找到/)
 assert(!fs.existsSync(root))
 const first=await start(['--from',fs.realpathSync(src)])
 assert.equal(first.books.length,2)
 await stop()
 const old=fs.realpathSync(join(root,'.private'))
 const pkg=join(root,'package.json')
 const currentKit=JSON.parse(fs.readFileSync(pkg,'utf8'))
 assert(currentKit.kitRevision>=19)
 fs.writeFileSync(pkg,JSON.stringify({...currentKit,kitRevision:18}))
 fs.writeFileSync(join(root,'site/room.js'),'old')
 assert.deepEqual(await start(update),first)
 assert.deepEqual(JSON.parse(fs.readFileSync(pkg,'utf8')),currentKit)
 const current=fs.realpathSync(join(root,'.private'))
 assert.notEqual(current,old)
 const prior=join(current,'../previous')
 assert.equal(fs.realpathSync(join(prior,'.private')),old)
 const readme=fs.readFileSync(join(root,'README.md'),'utf8')
 const previews=Array.from(readme.matchAll(/\[!\[[^\]]*\]\(https:\/\/sia-archer\.github\.io\/read-together\/preview\/(\w+)\.jpg\)\]\((docs\/images\/\w+\.png)\)/g))
 assert.deepEqual(previews.map(m=>m[1]),['reading','screens','journal'])
 const images=previews.map(m=>m[2])
 assert.deepEqual(images,previews.map(m=>'docs/images/'+m[1]+'.png'))
 const english=fs.readFileSync(join(root,'README.en.md'),'utf8')
 assert(readme.includes('[English](README.en.md)') && english.includes('[简体中文](README.md)'))
 const commands=s=>Array.from(s.matchAll(/```sh\r?\n([^\r\n]+)\r?\n```/g),m=>m[1])
 assert.equal(commands(readme).length,2)
 assert.deepEqual(commands(english),commands(readme))
 for(const [_,name,file] of previews)assert(english.includes('/preview/'+name+'.jpg)]('+file+')'))
 assert(readme.includes('](CHANGELOG.md)')&&english.includes('](CHANGELOG.md)'))
 for(const f of ['README.md','README.en.md','CHANGELOG.md','LICENSE','docs/chat.md','docs/quick-start.md',...images])
  assert.deepEqual(fs.readFileSync(join(root,f)),fs.readFileSync(join(__dirname,'..',f)))
 await stop()
 assert.deepEqual(await start(update),first);await stop()
 assert.equal(fs.realpathSync(join(root,'.private')),current)
 assert.deepEqual(fs.readFileSync(join(src,'library.json')),before)
 fs.writeFileSync(pkg,JSON.stringify({name:'read-together',version:'2.0.0-dev',kitRevision:99}))
 fs.writeFileSync(join(root,'site/room.js'),'newer')
 await assert.rejects(start(update),/旧包/)
 assert.equal(fs.realpathSync(join(root,'.private')),current)
})

test('one-click update replaces 1.x in place, preserves old data and isolates Git metadata',async t=>{
 const {root,src,start,stop}=await offline(t)
 fs.mkdirSync(root)
 fs.writeFileSync(join(root,'package.json'),'{"name":"read-together","version":"1.0.0"}')
 fs.writeFileSync(join(root,'server.js'),'throw Error("do not execute legacy scripts")')
 fs.mkdirSync(join(root,'.git'))
 fs.writeFileSync(join(root,'.git/HEAD'),'ref: refs/heads/main')
 fs.renameSync(src,join(root,'data'))
 const original=fs.readFileSync(join(root,'data/library.json'))
 const listener=net.createServer().listen(0,'127.0.0.1')
 await once(listener,'listening')
 const env={READING_PORT:String(listener.address().port)}
 try{
  await assert.rejects(start(['--update'],env),/占用/)
  assert(fs.existsSync(join(root,'server.js')))
 }finally{await new Promise(done=>listener.close(done))}
 const first=await start(['--update'],env)
 assert.equal(first.books.length,2)
 const data=fs.realpathSync(join(root,'.private'))
 const prior=join(data,'../previous')
 assert.deepEqual(fs.readFileSync(join(prior,'data/library.json')),original)
 assert(fs.existsSync(join(prior,'.git/HEAD')))
 for(const name of ['.git','server.js','docs/1.0.md','data'])assert(!fs.existsSync(join(root,name)))
 assert(fs.existsSync(join(root,'server/local.cjs')))
 await stop()
 assert.deepEqual(await start('open'),first);await stop()
 assert.deepEqual(await start(['--update']),first)
 assert.equal(fs.realpathSync(join(root,'.private')),data)
})
