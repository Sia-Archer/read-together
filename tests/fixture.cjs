'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{join}=path
// Test hooks run in registration order. On Windows, close all databases and
// stop the child servers before removing their files at the end of this suite.
const pending=[]
require('node:test').after(()=>{
 for(const root of pending)fs.rmSync(root,{recursive:true,force:true,maxRetries:5})
})
function setup(t){
 const root=fs.mkdtempSync(join(os.tmpdir(),'rt-update-'))
 if(process.platform==='win32')pending.push(root)
 else t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const src=join(root,'data'),dest=join(root,'new','.private'),file=join(dest,'room.sqlite')
 function put(rel,data){
  const f=join(src,rel)
  fs.mkdirSync(path.dirname(f),{recursive:true})
  fs.writeFileSync(f,JSON.stringify(data))
 }
 const createdAt='2026-12-01T00:00:00Z'
 for(const id of ['first','second']){
  const base='books/'+id+'/'
  const chapters=[0,1].map(idx=>({idx,baseSeq:idx,title:'章'+idx,paraCount:1,chars:4}))
  put(base+'manifest.json',{bookId:id,title:'同名',author:'合成',chapterCount:2,paraCount:2,totalChars:8,chapters})
  for(const part of chapters)put(base+'chapters/'+part.idx+'.json',{...part,paragraphs:['同一句。']})
 }
 put('library.json',{groups:[{name:'小说',books:['first']}],books:{first:{status:'reading'},second:{removed:true}}})
 put('state.json',{books:{first:{totalReadMs:120000,readers:{human:{lastPos:{seqTop:1}},ai_codex:{lastPos:{seqTop:0}},ai_chatgpt:{lastPos:{seqTop:1}}}}}})
 put('bookmarks/first.json',[{seq:1}])
 const a={id:'line',seq:1,startOff:0,endOff:3,quote:'同一句',createdBy:'human',createdAt,channel:'codex'}
 put('annotations/first.json',[{...a,comments:[{author:'human',text:'笔记',createdAt},
  ...['codex','chatgpt'].map(source=>({source,author:'ai',text:source,createdAt,kind:'reply'}))]},
  {...a,id:'ai',createdBy:'ai',channel:'chatgpt',comments:[{author:'ai',text:'主动批注',createdAt}]}])
 return {src,dest,file,root,put}
}
module.exports={setup}
