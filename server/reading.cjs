'use strict'
// Native clients use paragraph numbers and UTF-16 ranges. No secondary book store.
function requireThat(ok,status=400){if(!ok)throw Object.assign(Error('reading request'),{status})}
function indexOfText(book){
 const paragraphs=book.text.split('\n'), offsets=[]
 let length=0
 for(const p of paragraphs){offsets.push(length);length+=p.length+1}
 const chapters=book.chapters||[{idx:0,title:book.title,baseSeq:0,paraCount:paragraphs.length,chars:length-paragraphs.length}]
 const seq=at=>offsets.findLastIndex(v=>v<=at)
 const part=i=>chapters.findLast(c=>c.baseSeq<=i)
 const point=at=>({chapter:part(seq(at)).idx,seqTop:seq(at)})
 return {chapters,paragraphs,offsets,seq,part,point}
}
function summary(b){
 const {chapters,point}=indexOfText(b)
 return {bookId:b.id,title:b.title,author:b.author,hasCover:!!b.cover,chapterCount:chapters.length,
  totalChars:chapters.reduce((n,c)=>n+c.chars,0),status:['reading','unread','finished'][b.status],
  removed:b.trash,progressPct:b.pos[0],lastPos:point(b.offset),readingSpans:b.visits,completed:b.finished,
  totalReadMs:b.minutes*60000+b.visits.reduce((n,[from,to])=>n+to-from,0),
  readers:{human:{progressPct:b.pos[0]},ai:{progressPct:b.pos[1]}}}
}
const {share,json,body}=require('./connect.cjs')
const {saveImport,parse,importNotes}=require('./import.cjs')
const lastSeen=new WeakMap()
async function reading(library,req,res,config){
 const url=new URL(req.url,'http://localhost')
 const route=url.pathname.slice('/reading/api/'.length).split('/')
 const [name,key,sub,idx]=route
 const send=value=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value))}
 let input={}
 if(req.method!=='GET'){
  requireThat(!req.headers.origin&&req.headers['x-guichao-message-display']==='progressive',403)
  if(req.method==='POST'){
   if(name==='import'&&(route.length===1||sub===undefined&&key==='metadata')){
    requireThat(req.headers['content-type']==='application/octet-stream')
    const draft=await parse(await body(req,50*1024*1024),url.searchParams.get('filename')||'')
    return send(key?{title:draft.title,author:draft.author}:saveImport(library,draft,url.searchParams))
   }
   input=await json(req,name==='note-import'?2*1024*1024:131072)
   requireThat(input&&typeof input==='object')
   if(name==='library'&&key==='group'&&route.length===2){
    library.groupBooks(input);return send({ok:true})
   }
  }else requireThat(req.method==='DELETE',405)
 }
 const {etag,data:{books,groups}}=library.snapshot('mcp')
 if(req.method==='GET'&&route.length===1){
  if(name==='books')return send({books:books.map(summary)})
  if(name==='library')return send({groups:groups.map((group,i)=>({id:'g'+i,name:group,books:books.filter(b=>b.group===group||b.extraGroups?.includes(group)).map(b=>b.id)}))})
 }
 const id=name==="library"&&key==="book"?sub:key||input.bookId
 const b=books.find(item=>item.id===id)
 requireThat(b,404)
 const {chapters,paragraphs,offsets,seq,part}=indexOfText(b)
 function annotation(n){
   const i=seq(n.start),j=seq(n.end-1),c=part(i)
   return {id:n.id,seq:i,endSeq:j,startOff:n.start-offsets[i],endOff:n.end-offsets[j],
    quote:b.text.slice(n.start,n.end),chapter:c.idx,chapterTitle:c.title,
    createdBy:n.by?'ai':'human',createdAt:new Date(n.at).toISOString(),
    comments:n.messages.map((m,k)=>({id:n.id+'-'+k,author:m.by?'ai':'human',kind:k===0&&m.by===n.by&&!m.local?'note':'reply',text:m.text,createdAt:new Date(m.at).toISOString()}))}
 }
 if(req.method==='GET'){
  if(name==='margin-chat'&&route.length===3){
   const n=b.notes.find(n=>n.id===sub)
   requireThat(n,404)
   res.setHeader('Content-Type','application/x-ndjson')
   return res.end(JSON.stringify({annotation:annotation(n)})+'\n')
  }
  if(name==='book'&&route.length===2)return send({...summary(b),manifest:{title:b.title,author:b.author,chapters}})
  if(name==='book'&&route.length===4&&sub==='chapter'&&/^\d+$/.test(idx)){
   const c=chapters[Number(idx)]
   requireThat(c,404)
   return send({...c,paragraphs:paragraphs.slice(c.baseSeq,c.baseSeq+c.paraCount)})
  }
  requireThat(route.length===2,404)
  if(name==='cover'&&b.cover){
   const [mime,content]=b.cover.split(',')
   res.setHeader('Content-Type',mime.slice(5,-7));return res.end(Buffer.from(content,'base64'))
  }
  if(name==='annotations')return send({annotations:b.notes.map(annotation)})
  if(name==='bookmarks')return send({bookmarks:b.marks.map(at=>{
   const i=seq(at),c=part(i)
   return {id:'p'+at,seq:i,chapter:c.idx,chapterTitle:c.title,excerpt:paragraphs[i].slice(0,60)}
  })})
  requireThat(false,404)
 }
 if(req.method==='POST'&&route.length===1){
  if(name==='note-import')return send(importNotes(library,b,etag,input))
  if(name==='margin-chat'){
   let start,end,quote
   const {annotationId:line,clientId:event,comment:text}=input
   if(!line){
    const {chapter,paraIdx,startOff,endOff,endParaIdx=paraIdx}=input
    const ch=chapters[chapter]
    requireThat(ch&&[chapter,paraIdx,startOff,endOff,endParaIdx].every(Number.isSafeInteger)&&
     paraIdx>=0&&paraIdx<=endParaIdx&&endParaIdx<ch.paraCount)
    const first=ch.baseSeq+paraIdx,last=ch.baseSeq+endParaIdx
    requireThat(startOff>=0&&startOff<paragraphs[first].length&&endOff>0&&endOff<=paragraphs[last].length)
    start=offsets[first]+startOff;end=offsets[last]+endOff
    quote=b.text.slice(start,end)
   }
   const selection_id=library.annotate('mcp',id,{line,event,text,by:0,start,end,quote})
   const delivery=line||input.action==='share'
    ?await share(library,config.bridge,{book_id:id,selection_id,event_id:event},Boolean(line))
    :{state:'saved'}
   const saved=library.snapshot('mcp').data.books.find(x=>x.id===id).notes.find(x=>x.id===selection_id)
   return send({annotation:annotation(saved),delivery})
  }
 }
 const {group,status,marks,visits,finished,offset,trash}=b
 const activity={group,extraGroups:b.extraGroups||[],status,marks,visits,finished,offset,trash,progress:b.pos[0]}
 if(name==='library'&&key==='book'&&route.length===3&&req.method==='POST'){
  if(input.status!==undefined){
   activity.status=['reading','unread','finished'].indexOf(input.status)
   requireThat(activity.status!==-1)
   if(status!==2&&activity.status===2)finished.push(Date.now())
  }
  if(input.removed!==undefined)activity.trash=input.removed
 }else if(name==='bookmarks'&&req.method==='POST'&&route.length===1){
  const i=input.seq
  requireThat(Number.isInteger(i)&&i>=0&&i<offsets.length)
  if(!marks.some(at=>seq(at)===i))marks.push(offsets[i])
 }else if(name==='bookmarks'&&req.method==='DELETE'&&route.length===3){
  const at=marks.findIndex(k=>'p'+k===sub)
  requireThat(at!==-1,404)
  marks.splice(at,1)
 }else if(name==='beat'&&req.method==='POST'&&route.length===1){
  if(!lastSeen.has(library))lastSeen.set(library,new Map())
  const seen=lastSeen.get(library),now=Date.now(),last=seen.get(id)
  if(input.event==='open'){seen.set(id,now);return send({ok:true})}
  if(last&&now>last&&now-last<=30000){
   if(visits.at(-1)?.[1]===last)visits.at(-1)[1]=now
   else visits.push([last,now])
  }
  if(input.event==='close'){
   seen.delete(id)
   if(last)library.patch(etag,{books:[{id,activity,lines:[]}]})
   return send({ok:true})
  }
  const {seqStart:i,seqEnd:j}=input
  requireThat(['page','beat'].includes(input.event)&&Number.isInteger(i)&&Number.isInteger(j)&&i>=0&&i<=j&&j<offsets.length&&input.chapter===part(i).idx)
  seen.set(id,now)
  if(!last&&seq(offset)===i&&status!==1)return send({ok:true})
  activity.offset=offsets[i]
  activity.progress=Math.round(100*(i+1)/offsets.length)
  if(status===1)activity.status=0
 }else requireThat(false,404)
 library.patch(etag,{books:[{id,activity,lines:[]}]})
 send({ok:true})
}
module.exports={reading,indexOfText,summary}
