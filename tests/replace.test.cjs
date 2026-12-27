'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),{join}=require('node:path'),http=require('node:http')
const {setup}=require('./fixture.cjs')
const {replace,runtime}=require('../upgrade.cjs')
const {randomUUID}=require('node:crypto')
const {once}=require('node:events')

async function fixture(t){
 const {root:tree,src}=setup(t)
 const root=join(fs.realpathSync(tree),'old')
 fs.mkdirSync(root)
 fs.writeFileSync(join(root,'package.json'),JSON.stringify({name:'read-together',version:'1.0.0'}))
 fs.writeFileSync(join(root,'old.js'),'throw Error("legacy code must not load")')
 const old=http.createServer((_,r)=>r.end('v1'))
 old.listen(0,'127.0.0.1');await once(old,'listening')
 const port=old.address().port
 t.after(()=>{if(old.listening)old.close()})
 const previous={
  async stop(){await new Promise((ok,fail)=>old.close(e=>e?fail(e):ok()))},
  async restart(){old.listen(port,'127.0.0.1');await once(old,'listening')}
 }
 return {root,source:src,port,password:randomUUID(),previous}
}
test('replace entire runtime on the same port and accept native requests',async t=>{
 const opt=await fixture(t),messages=[]
 const handle=await replace({...opt,log:s=>messages.push(s)})
 try{
  assert.deepEqual(messages,['识别数据','备份完成','正在升级','升级完成'])
  assert(!fs.existsSync(join(opt.root,'old.js')))
  assert(fs.existsSync(join(handle.prior,'old.js')))
  for(const rel of runtime)assert.deepEqual(fs.readFileSync(join(opt.root,rel)),fs.readFileSync(join(__dirname,'..',rel)))
  const headers={authorization:'Basic '+Buffer.from('reader:'+opt.password).toString('base64'),
    'x-guichao-message-display':'progressive','content-type':'application/json'}
  async function call(route,method='GET',data){
   const res=await fetch('http://127.0.0.1:'+opt.port+'/reading/api/'+route,
     {method,headers,body:data?JSON.stringify(data):undefined})
   assert.equal(res.status,200,route)
   return res.json()
  }
  assert.equal((await call('book/first')).lastPos.chapter,1)
  assert.equal((await call('book/first/chapter/1')).paragraphs[0],'同一句。')
  assert.deepEqual((await call('annotations/first')).annotations[0].comments.map(c=>c.text),['笔记','codex'])
  await call('bookmarks/first/p5','DELETE')
  await call('bookmarks','POST',{bookId:'first',seq:0})
  assert.equal((await call('bookmarks/first')).bookmarks[0].seq,0)
  await call('beat','POST',{bookId:'first',event:'page',chapter:0,seqStart:0,seqEnd:0})
  assert.equal((await call('book/first')).lastPos.seqTop,0)
 }finally{await handle.stop()}
})
test('startup failure restores previous code and restarts prior service',async t=>{
 const opt=await fixture(t)
 const prev=opt.previous
 const controller={async stop(){await prev.stop();await prev.restart()},async restart(){await prev.stop();await prev.restart()}}
 await assert.rejects(replace({...opt,previous:controller,log:()=>{}}),/启动失败/)
 assert(fs.existsSync(join(opt.root,'old.js')))
 assert.equal(await (await fetch('http://127.0.0.1:'+opt.port)).text(),'v1')
 assert(fs.existsSync(join(opt.source,'bookmarks/first.json')))
})

test('standard nested data folder is backed up and not part of the new program',async t=>{
 const opt=await fixture(t)
 fs.renameSync(opt.source,join(opt.root,'data'))
 delete opt.source
 const handle=await replace({...opt,log:()=>{}})
 try{
  assert(!fs.existsSync(join(opt.root,'data')))
  assert(fs.existsSync(join(handle.prior,'data/library.json')))
  const backup=fs.readdirSync(handle.dir).find(s=>s.startsWith('backup-'))
  assert.deepEqual(fs.readFileSync(join(handle.dir,backup,'library.json')),fs.readFileSync(join(handle.prior,'data/library.json')))
  assert.equal(fs.realpathSync(join(opt.root,'.private')),handle.dir)
 }finally{await handle.stop()}
})
