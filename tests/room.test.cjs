'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {openLibrary}=require('../server/library.cjs')
const activity={progress:30,group:'',status:0,visits:[],finished:[],marks:[4],trash:false,offset:4}
const create={title:'同名书',author:'测试',text:'同一句\n同一句'}
const line={id:'L',start:4,end:7,at:1,by:0,messages:[{by:0,text:'第二处',at:1}]}
const volumes=['A','B'].map(id=>({id,create,activity,lines:id==='A'?[line]:[]}))
test('reopen, same title, repeated quote, channel isolation, retries and stale writes',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'room-'))
 const file=path.join(dir,'books.sqlite')
 let api=openLibrary(file)
 t.after(()=>{api.close();fs.rmSync(dir,{recursive:true})})
 const initial=api.snapshot('mcp').etag
 const rev=api.patch(initial,{books:volumes})
 const reply={line:'L',text:'只在这里',event:'event',at:2}
 api.companion('chatgpt','A',{progress:70,reply})
 api.companion('chatgpt','A',{reply})
 api.companion('mcp','A',{progress:50})
 assert.throws(()=>api.companion('mcp','B',{progress:90,reply}),{status:404})
 api.close()
 api=openLibrary(file)
 const gpt=api.snapshot('chatgpt'),mcp=api.snapshot('mcp')
 const [b,a]=gpt.data.books
 assert.equal(a.id,'A')
 assert.equal(b.id,'B')
 assert.equal(a.title,b.title)
 assert.equal(a.notes[0].start,4)
 assert.deepEqual(a.marks,[4])
 assert.equal(a.offset,4)
 assert.deepEqual(a.pos,[30,70])
 assert.deepEqual(mcp.data.books[1].pos,[30,50])
 assert.equal(b.notes.length,0)
 assert.deepEqual(mcp.data.books[0].pos,[30,0])
 assert.equal(a.notes[0].messages.length,2)
 assert.deepEqual(mcp.data.books[1].notes,[line])
 assert.throws(()=>api.patch(initial,{books:volumes}),{status:412})
 api.patch(rev,{books:[{id:'A',lines:[{...line,messages:[...line.messages,{by:0,text:'继续',at:3}]}]}]})
 assert.equal(api.snapshot('chatgpt').data.books[1].notes[0].messages.length,3)
 assert.equal(api.snapshot('mcp').data.books[1].notes[0].messages.length,2)
})
test('whole action rolls back on invalid changes; browser cannot impersonate AI or overwrite notes',t=>{
 const api=openLibrary(':memory:')
 t.after(api.close)
 const rev=api.patch(api.snapshot('mcp').etag,{books:volumes})
 const before=api.snapshot('mcp')
 for(const bad of [{...line,by:1},{...line,end:20},{...line,messages:[]},{...line,start:0},{...line,messages:[{text:'x',at:1,by:1}]}]){
  assert.throws(()=>api.patch(rev,{books:[{id:'C',create,activity,lines:[]},{id:'A',lines:[bad]}]}))
  assert.deepEqual(api.snapshot('mcp'),before)
 }
 assert.throws(()=>api.patch(rev,{books:[{id:'B',lines:[line]}]}),{status:409})
 assert.throws(()=>api.patch(rev,{books:volumes}),{status:409})
 assert.throws(()=>api.snapshot('other'))
})
