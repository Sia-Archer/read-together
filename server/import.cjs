'use strict'
const {randomUUID,createHash}=require('node:crypto')
const {execFile}=require('node:child_process')
const {join,basename,extname}=require('node:path')
const {fail}=require('./connect.cjs')
function extract(bin,kind){
 return new Promise((resolve,reject)=>{
  const proc=execFile(process.env.ROOM_PYTHON||'python3',['-I',join(__dirname,'extract.py'),kind],
    {timeout:30000,maxBuffer:180*1024*1024,env:{PATH:process.env.PATH,LANG:'en_US.UTF-8'}},(err,result)=>{
     if(err)return reject(Object.assign(Error('extract'),{status:err.code===3||err.code==='ENOENT'?503:422}))
     try{resolve(JSON.parse(result))}catch{reject(Object.assign(Error(),{status:422}))}
    })
  proc.stdin.on('error',()=>{});proc.stdin.end(bin)
 })
}
async function parse(bin,filename){
 const ext=extname(filename),kind=ext.toLowerCase().slice(1)
 const fallback=basename(filename,ext).slice(0,200)
 if(['txt','md','markdown'].includes(kind)){
  let text
  for(const enc of [bin[0]===255?'utf-16le':bin[0]===254?'utf-16be':'utf-8','gb18030','big5']){
   try{text=new TextDecoder(enc,{fatal:true}).decode(bin);break}catch{}
  }
  if(!text?.trim()||text.includes('\0'))fail(422)
  return {title:fallback,author:'',text:text.replace(/\r\n?/g,'\n')}
 }
 if(!['epub','pdf','docx'].includes(kind))fail(415)
 const doc=await extract(bin,kind)
 if(!doc.chapters.length)fail(422)
 let seq=0
 const chapters=doc.chapters.map(([title,body],idx)=>{
  const lines=body.split('\n'),baseSeq=seq
  seq+=lines.length
  return {title,idx,baseSeq,paraCount:lines.length,chars:lines.join('').length}
 })
 return {title:doc.title||fallback,author:doc.author||'',text:doc.chapters.map(x=>x[1]).join('\n'),cover:doc.cover||'',chapters}
}
function saveImport(lib,book,params){
 const {etag,data:{groups}}=lib.snapshot('mcp')
 const gid=params.get('group')||''
 const group=gid?groups.find((_,i)=>'g'+i===gid):''
 if(gid&&!group)fail()
 if(group&&!groups.includes(group))fail(400)
 const id=randomUUID()
 const title=params.get('title')?.trim(),author=params.get('author')||book.author
 lib.patch(etag,{books:[{id,create:{...book,title,author},lines:[],
  activity:{progress:0,group,status:1,visits:[],finished:[],marks:[],trash:false,offset:0}}]})
 return {bookId:id,title,author}
}
function importNotes(lib,b,etag,{text,confirmation}){
 if(typeof text!=='string'||!text.trim())fail()
 const result={total:0,matched:0,duplicates:0,skipped:[],saved:false}
 const additions=new Map(),at=Date.now()
 for(const block of text.replace(/\*\*|\r/g,'').split(/^\s*(?:◆|[-•])\s*/m).slice(1)){
  const lines=block.trim().split('\n').map(x=>x.trim()).filter(x=>x&&!x.includes('来自微信读书'))
  const idx=lines.findIndex(x=>/^原文[:：]/.test(x))
  const quote=idx<0?lines[0]:lines[idx].slice(3).trim()
  if(!quote)continue
  const comment=idx>0?lines.slice(0,idx).filter(x=>!x.includes('发表想法')).join('\n'):''
  result.total++
  const start=b.text.indexOf(quote),end=start+quote.length
  if(start<0||b.text.indexOf(quote,start+1)>=0){result.skipped.push(quote);continue}
  result.matched++
  const key=start+':'+end
  const prev=additions.get(key)||b.notes.find(n=>!n.by&&n.start===start&&n.end===end)
  if(prev&&(!comment||prev.messages.some(m=>!m.by&&m.text===comment))){result.duplicates++;continue}
  const line=prev?{...prev,messages:prev.messages.filter(m=>!m.by&&!m.archived)}:{id:randomUUID(),at,by:0,start,end,messages:[]}
  if(comment)line.messages.push({by:0,at,text:comment})
  additions.set(key,line)
 }
 result.additions=additions.size
 result.confirmation=createHash('sha256').update(JSON.stringify([etag,b.id,text])).digest('hex')
 if(confirmation!=null){
  if(confirmation!==result.confirmation)fail(409)
  if(additions.size)lib.patch(etag,{books:[{id:b.id,lines:[...additions.values()]}]})
  result.saved=true
 }
 return result
}
module.exports={parse,saveImport,importNotes}
