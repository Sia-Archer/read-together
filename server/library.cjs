'use strict'
const {DatabaseSync}=require('node:sqlite')
const {randomUUID}=require('node:crypto')
const {isDeepStrictEqual:equal}=require('node:util')

function check(valid,status=400){
 if(!valid)throw Object.assign(Error('invalid library operation'),{status})
}
function fields(value,keys){
 check(value && Object.getPrototypeOf(value)===Object.prototype && Object.keys(value).every(k=>keys.includes(k)))
}
const string=(s,max)=>typeof s==='string' && s.length<=max
const id=s=>string(s,80) && /^[a-zA-Z0-9_-]+$/.test(s)
const time=n=>Number.isSafeInteger(n)&&n>=0&&n<8640000000000000
const percent=n=>Number.isInteger(n)&&n>=0&&n<=100
const pair=(values,valid)=>Array.isArray(values)&&values.length===2&&values.every(valid)
const channel=c=>check(c==='mcp'||c==='chatgpt')
const encode=JSON.stringify

// One database belongs to one room. Channel comes from the adapter, never the request body.
function openLibrary(file){
 const sql=new DatabaseSync(file,{enableForeignKeyConstraints:true})
 sql.exec(`
 CREATE TABLE IF NOT EXISTS room(singleton INTEGER PRIMARY KEY CHECK(singleton=1), revision TEXT NOT NULL, prefs TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS volumes(id TEXT PRIMARY KEY, title TEXT, author TEXT, body TEXT, activity TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, volume TEXT NOT NULL REFERENCES volumes(id), annotation TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS editions(volume TEXT PRIMARY KEY REFERENCES volumes(id), details TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS history(line TEXT PRIMARY KEY REFERENCES lines(id), scope TEXT, messages TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS companions(volume TEXT REFERENCES volumes(id), channel TEXT, progress INTEGER, PRIMARY KEY(volume,channel));
 CREATE TABLE IF NOT EXISTS cursors(volume TEXT REFERENCES volumes(id), channel TEXT, position INTEGER, spans TEXT, PRIMARY KEY(volume,channel));
 CREATE TABLE IF NOT EXISTS recent_page(channel TEXT PRIMARY KEY, volume TEXT REFERENCES volumes(id), lo INTEGER, hi INTEGER);
 CREATE TABLE IF NOT EXISTS reply_series(channel TEXT, batch TEXT, line TEXT REFERENCES lines(id), first_event TEXT, next_part INTEGER, sealed INTEGER, PRIMARY KEY(channel,batch));
 CREATE TABLE IF NOT EXISTS receipts(channel TEXT,event TEXT,inputs TEXT,line TEXT REFERENCES lines(id),PRIMARY KEY(channel,event));
 CREATE TABLE IF NOT EXISTS deliveries(event TEXT PRIMARY KEY,line TEXT REFERENCES lines(id),state TEXT,target TEXT);
 CREATE TABLE IF NOT EXISTS replies(line TEXT REFERENCES lines(id), channel TEXT, event TEXT, body TEXT, stamp INTEGER, PRIMARY KEY(channel,event));
 CREATE INDEX IF NOT EXISTS replies_by_line ON replies(line,channel);
 `)
 const q=s=>sql.prepare(s)
 q('INSERT OR IGNORE INTO room VALUES(1,?,?)').run(randomUUID(),encode({names:['',''],faces:['',''],groups:[]}))
 function transaction(write,fn){
  sql.exec(write?'BEGIN IMMEDIATE':'BEGIN')
  try{
   const result=fn()
   sql.exec('COMMIT')
   return result
  }catch(e){sql.exec('ROLLBACK');throw e}
 }
 const meta=()=>q('SELECT * FROM room').get()
 const tag=r=>'"'+r.revision+'"'
 function visibleNote(row,c){
  const note=JSON.parse(row.annotation)
  note.messages=note.messages.filter(m=>!m.channel||m.channel===c).map(({channel,...rest})=>rest)
  if(row.messages){
   for(const {channel,...m} of JSON.parse(row.messages)){
    if(!channel||channel===c)note.messages.push({...m,archived:true})
   }
  }
  return note
 }
 const replyMessage=row=>({by:1,text:row.body,at:row.stamp})
 // Read the edit revision and one discussion together. AI replies can change
 // without a new edit revision, including later parts of the same reply.
 function replies(c,input){
  channel(c)
  fields(input,['book_id','selection_id'])
  const {book_id:book,selection_id:line}=input
  check(id(book)&&id(line))
  return transaction(false,()=>{
   const row=q(`SELECT l.annotation,h.messages,v.activity,room.revision FROM lines l
    JOIN room ON room.singleton=1
    JOIN volumes v ON v.id=l.volume LEFT JOIN history h ON h.line=l.id
    WHERE l.volume=? AND l.id=? AND (h.scope IS NULL OR h.scope=?)`).get(book,line,c)
   check(row&&!JSON.parse(row.activity).trash,404)
   const messages=visibleNote(row,c).messages.filter(m=>m.by)
   for(const r of q('SELECT body,stamp FROM replies WHERE line=? AND channel=? ORDER BY rowid').all(line,c)){
    messages.push(replyMessage(r))
   }
   return {etag:tag(row),messages:messages.sort((a,b)=>a.at-b.at)}
  })
 }
 function snapshot(c){
  channel(c)
  return transaction(false,()=>{
   const state=meta()
   const books=q(`SELECT id,title,author,body AS text,activity,coalesce(progress,0) AS ai FROM volumes
    LEFT JOIN companions ON volume=id AND channel=? ORDER BY volumes.rowid DESC`).all(c).map(({activity,ai,...b})=>{
     const {progress,...rest}=JSON.parse(activity)
     return {...b,...rest,pos:[progress,ai],minutes:0,notes:[]}
    })
   const volumes=new Map(books.map(b=>[b.id,b])), lines=new Map()
   for(const cur of q('SELECT * FROM cursors WHERE channel=?').all(c)){
    Object.assign(volumes.get(cur.volume),{aiOffset:cur.position,aiVisits:JSON.parse(cur.spans)})
   }
   for(const row of q('SELECT * FROM editions').all()){
    const {cover,minutes,chapters}=JSON.parse(row.details)
    Object.assign(volumes.get(row.volume),{cover,minutes,chapters})
   }
   for(const row of q(`SELECT lines.*,history.messages FROM lines LEFT JOIN history ON line=id
      WHERE scope IS NULL OR scope=? ORDER BY lines.rowid DESC`).all(c)){
    const note=visibleNote(row,c)
    lines.set(note.id,note)
    volumes.get(row.volume).notes.push(note)
   }
   for(const row of q('SELECT * FROM replies WHERE channel=? ORDER BY rowid').all(c)){
    lines.get(row.line)?.messages.push(replyMessage(row))
   }
   for(const n of lines.values())n.messages.sort((a,b)=>a.at-b.at)
   return {etag:tag(state),data:{...JSON.parse(state.prefs),books}}
  })
 }
 function preferences(p,change){
  fields(change,['names','faces','groups'])
  if('names' in change)check(pair(change.names,n=>string(n,20)))
  if('faces' in change)check(pair(change.faces,f=>string(f,512000)&&(!f||/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(f))))
  if('groups' in change){
   const g=change.groups
   check(Array.isArray(g)&&g.every(x=>string(x,200)&&x.trim())&&new Set(g).size===g.length&&p.groups.every(x=>g.includes(x)))
  }
  return {...p,...change}
 }
 function activity(a,p,size){
  fields(a,['progress','group','status','visits','finished','marks','trash','offset','extraGroups'])
  if(a.extraGroups)check(Array.isArray(a.extraGroups)&&a.extraGroups.every(x=>p.groups.includes(x)))
  check(percent(a.progress)&&[0,1,2].includes(a.status)&&(a.group===''||p.groups.includes(a.group)))
  check(typeof a.trash==='boolean' && Array.isArray(a.finished)&&a.finished.every(time))
  check(Array.isArray(a.visits)&&a.visits.every(v=>pair(v,time)&&v[1]>=v[0]))
  const position=n=>Number.isSafeInteger(n)&&n>=0&&n<size
  check(position(a.offset)&&Array.isArray(a.marks)&&a.marks.every(position))
 }
 function changeLine(book,n,c){
  fields(n,['id','start','end','at','by','messages'])
  check(id(n.id)&&time(n.at)&&Number.isInteger(n.start)&&Number.isInteger(n.end))
  check(n.start>=0&&n.end>n.start&&n.end<=book.body.length&&book.body.slice(n.start,n.end).trim())
  check(Array.isArray(n.messages))
  for(const m of n.messages){
   fields(m,['by','at','text','local'])
   check(!Object.hasOwn(m,'local')||m.local===true)
   check(m.by===0&&time(m.at)&&string(m.text,100000)&&m.text.trim())
  }
  const prev=q('SELECT * FROM lines WHERE id=?').get(n.id)
  if(!prev){
   check(n.by===0&&!n.messages.some(m=>m.local))
   return q('INSERT INTO lines VALUES(?,?,?)').run(n.id,book.id,encode(n))
  }
  const scope=q('SELECT scope FROM history WHERE line=?').get(n.id)?.scope
  check(!scope||scope===c,404)
  const old=JSON.parse(prev.annotation)
  const visible=old.messages.filter(m=>!m.channel||m.channel===c).map(({channel,...rest})=>rest)
  check(prev.volume===book.id&&equal({...n,messages:n.messages.slice(0,visible.length)},{...old,messages:visible}),409)
  for(const m of n.messages.slice(visible.length))old.messages.push(m.local?{...m,channel:c}:m)
  q('UPDATE lines SET annotation=? WHERE id=?').run(encode(old),n.id)
 }
 function patch(expected,changes,c="mcp"){
  channel(c)
  fields(changes,['prefs','books'])
  check(Array.isArray(changes.books))
  return transaction(true,()=>{
   const state=meta()
   check(expected===tag(state),412)
   const prefs=preferences(JSON.parse(state.prefs),changes.prefs||{})
   for(const entry of changes.books){
    fields(entry,['id','create','activity','lines'])
    check(id(entry.id))
    let b=q('SELECT * FROM volumes WHERE id=?').get(entry.id)
    if(entry.create){
     check(!b,409)
     const {title,author,text}=entry.create
     fields(entry.create,['title','author','text','cover','chapters'])
     check(string(title,1024)&&title.trim()&&string(author,1024)&&string(text,52428800)&&text.trim())
     b={id:entry.id,body:text}
     activity(entry.activity,prefs,text.length)
     q('INSERT INTO volumes VALUES(?,?,?,?,?)').run(b.id,title,author,text,encode(entry.activity))
     const {chapters,cover=''}=entry.create
     if(chapters||cover){
      check(string(cover,4000000)&&(!cover||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(cover)))
      if(chapters){
       const paras=text.split('\n')
       let i=0
       check(Array.isArray(chapters)&&chapters.length>0)
       chapters.forEach((ch,idx)=>{
        fields(ch,['title','idx','baseSeq','chars','paraCount'])
        check(ch.idx===idx&&ch.baseSeq===i&&string(ch.title,1024)&&Number.isInteger(ch.paraCount)&&ch.paraCount>0)
        i+=ch.paraCount
        check(i<=paras.length&&ch.chars===paras.slice(ch.baseSeq,i).join('').length)
       })
       check(i===paras.length)
      }
      q('INSERT INTO editions VALUES(?,?)').run(b.id,encode({cover,chapters,minutes:0}))
     }
    }else{
     check(b,404)
     if(entry.activity){
      activity(entry.activity,prefs,b.body.length)
      q('UPDATE volumes SET activity=? WHERE id=?').run(encode(entry.activity),b.id)
     }
    }
    check(Array.isArray(entry.lines))
    for(const note of entry.lines)changeLine(b,note,c)
   }
   const revision=randomUUID()
   q('UPDATE room SET revision=?,prefs=?').run(revision,encode(prefs))
   return tag({revision})
  })
 }
 // Internal API only: the browser cannot post progress or messages as an AI.
 function companion(c,book,change,expectedOffset){
  channel(c)
  check(id(book))
  fields(change,['progress','reply','offset','span','page'])
  return transaction(true,()=>{
   const volume=q('SELECT body,activity FROM volumes WHERE id=?').get(book)
   check(volume&&!JSON.parse(volume.activity).trash,404)
   if(expectedOffset!==undefined){
    const current=q('SELECT position FROM cursors WHERE volume=? AND channel=?').get(book,c)
    check((current?.position??0)===expectedOffset,409)
   }
   if('progress' in change){
    check(percent(change.progress))
    q('INSERT OR REPLACE INTO companions VALUES(?,?,?)').run(book,c,change.progress)
   }
   if('offset' in change){
    check(Number.isSafeInteger(change.offset)&&change.offset>=0&&change.offset<volume.body.length)
    const past=q('SELECT spans FROM cursors WHERE volume=? AND channel=?').get(book,c)
    const spans=JSON.parse(past?.spans||'[]')
    if(change.span){
     const [from,to]=change.span
     check(time(from)&&time(to)&&to>=from&&to<=Date.now()&&to-from<=120000)
     if(from>=(spans.at(-1)?.[1]||0))spans.push(change.span)
    }
    q('INSERT OR REPLACE INTO cursors VALUES(?,?,?,?)').run(book,c,change.offset,encode(spans))
   }
   if(change.page){
    const [lo,hi]=change.page
    check(Number.isSafeInteger(lo)&&Number.isSafeInteger(hi)&&lo>=0&&lo<hi&&hi<=volume.body.length)
    q('INSERT OR REPLACE INTO recent_page VALUES(?,?,?,?)').run(c,book,lo,hi)
   }
   if(change.reply){
    const {line,event,text,at}=change.reply
    check(id(event)&&id(line)&&string(text,100000)&&text.trim()&&time(at))
    check(q(`SELECT 1 FROM lines LEFT JOIN history ON line=id
      WHERE volume=? AND id=? AND (scope IS NULL OR scope=?)`).get(book,line,c),404)
    const prev=q('SELECT * FROM replies WHERE channel=? AND event=?').get(c,event)
    if(prev)check(prev.line===line&&prev.body===text,409)
    else q('INSERT INTO replies VALUES(?,?,?,?,?)').run(line,c,event,text,at)
   }
  })
 }
 // Every gesture has a stable event key. A retried write cannot land on another passage.
 function lastPage(c){
  channel(c)
  return q('SELECT * FROM recent_page WHERE channel=?').get(c)
 }
 function annotate(c,book,{event,line,start,end,quote,text='',by,part}){
  channel(c)
  check(id(event)&&id(book)&&(by===0||by===1)&&string(text,100000))
  const scope=c+':'+by, inputs=encode([book,line,start,end,quote,text,...(part?[part]:[])])
  return transaction(true,()=>{
   const prev=q('SELECT * FROM receipts WHERE channel=? AND event=?').get(scope,event)
   if(prev){check(prev.inputs===inputs,409);return prev.line}
   const v=q('SELECT * FROM volumes WHERE id=?').get(book)
   check(v&&!JSON.parse(v.activity).trash,404)
   const at=Date.now()
   if(line!=null){
    check(id(line)&&text.trim())
    const row=q('SELECT annotation FROM lines LEFT JOIN history ON line=id WHERE id=? AND volume=? AND (scope IS NULL OR scope=?)').get(line,book,c)
    check(row,404)
    const n=JSON.parse(row.annotation)
    if(by){
     if(part){
      const {batch,index,final}=part
      check(id(batch)&&Number.isSafeInteger(index)&&index>=0&&typeof final==='boolean')
      const chain=q('SELECT * FROM reply_series WHERE channel=? AND batch=?').get(c,batch)
      if(chain){
       check(!chain.sealed&&chain.line===line&&chain.next_part===index,409)
       const result=q('UPDATE replies SET body=body||? WHERE channel=? AND event=? AND line=? AND length(body)+length(?)<=100000').run(text,c,chain.first_event,line,text)
       check(result.changes===1,409)
      }else{
       check(index===0,409)
       q('INSERT INTO replies VALUES(?,?,?,?,?)').run(line,c,event,text,at)
      }
      q('INSERT OR REPLACE INTO reply_series VALUES(?,?,?,?,?,?)').run(c,batch,line,chain?.first_event||event,index+1,Number(final))
     }else q('INSERT INTO replies VALUES(?,?,?,?,?)').run(line,c,event,text,at)
    }else{
     n.messages.push({by,text,at,local:true,channel:c})
     q('UPDATE lines SET annotation=? WHERE id=?').run(encode(n),line)
    }
   }else{
    check(Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end<=v.body.length&&end>start&&
     string(quote,100000)&&quote.trim()&&v.body.slice(start,end)===quote&&quote.isWellFormed())
    line=randomUUID()
    const messages=text.trim()?[{by,text,at}]:[]
    q('INSERT INTO lines VALUES(?,?,?)').run(line,book,encode({id:line,start,end,by,at,messages}))
    if(by)q('INSERT INTO history VALUES(?,?,?)').run(line,c,'[]')
   }
   q('INSERT INTO receipts VALUES(?,?,?,?)').run(scope,event,inputs,line)
   if(!by)q('UPDATE room SET revision=?').run(randomUUID())
   return line
  })
 }
 function delivery(event,line,target,state){
  check(id(event)&&id(line))
  return transaction(true,()=>{
   const row=q('SELECT * FROM deliveries WHERE event=?').get(event)
   if(row)check(row.line===line&&row.target===target,409)
   if(state){
    check(row?.state==='pending',409)
    q('UPDATE deliveries SET state=? WHERE event=?').run(state,event)
   }else if(row)return row.state
   else q('INSERT INTO deliveries VALUES(?,?,?,?)').run(event,line,'pending',target)
   return null
  })
 }
 function groupBooks({name,books,id:gid}){
  check(string(name,200)&&name.trim()===name&&name&&Array.isArray(books)&&books.every(id))
  return transaction(true,()=>{
   const prefs=JSON.parse(meta().prefs),groups=prefs.groups
   const idx=gid==null?groups.length:groups.findIndex((_,i)=>gid==='g'+i)
   check(idx>=0&&(!groups.includes(name)||groups[idx]===name))
   const old=groups[idx]
   groups[idx]=name
   const wanted=new Set(books)
   for(const v of q('SELECT id,activity FROM volumes').all()){
    const a=JSON.parse(v.activity)
    const names=[a.group,...(a.extraGroups||[])].filter(x=>x&&x!==old)
    if(wanted.delete(v.id))names.push(name)
    a.group=names.shift()||'';a.extraGroups=names
    q('UPDATE volumes SET activity=? WHERE id=?').run(encode(a),v.id)
   }
   check(!wanted.size)
   q('UPDATE room SET revision=?,prefs=?').run(randomUUID(),encode(prefs))
  })
 }
 const bookText=key=>q('SELECT body FROM volumes WHERE id=?').get(key)?.body
 return {bookText,snapshot,replies,patch,companion,lastPage,annotate,delivery,groupBooks,close:()=>sql.close()}
}
module.exports={openLibrary}
