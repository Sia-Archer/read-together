'use strict'
const {transport,share,settings,json,send,body}=require('./connect.cjs')
const {parse}=require('./import.cjs')
const {reading}=require('./reading.cjs')
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const {openLibrary}=require('./library.cjs')
const {sectionBook}=require('./sections.js')
const files=new Map(['index.html','ink.css','room.js','reading.js','transfer.js','journal.js'].map(name=>{
 let content=fs.readFileSync(path.join(__dirname,'../site',name),'utf8')
 if(name==='index.html')content=content
  .replace('data-place="demo"','data-place="hosted"')
  .replace('<script src="sample.js"></script>','')
  .replace('<script>boot()</script>','<script src="import-ui.js"></script><script>boot()</script>')
 const type=name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'
 return [name==='index.html'?'/':'/'+name,{content,type}]
}))

files.set('/import-ui.js',{content:['sections.js','import-ui.js'].map(name=>fs.readFileSync(path.join(__dirname,name),'utf8')).join('\n;\n'),type:'text/javascript'})

// Private local preview. No proxy mode, public bind or implicit production data paths.
function localServer(file,password,config={}){
 if(typeof password!=='string'||password.length<16)throw Error('Set a local password of at least 16 characters')
 const auth='Basic '+Buffer.from('reader:'+password).toString('base64')
 const library=openLibrary(file)
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('X-Content-Type-Options','nosniff')
  const end=status=>res.writeHead(status).end()
  try{
   const host='127.0.0.1:'+req.socket.localPort
   if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host)return end(403)
   if(req.method==='GET'&&config.discovery?.has(req.url))return send(res,config.discovery.get(req.url))
   if(req.url===(config.chatPath||'/chatgpt/mcp')||req.url==='/mcp'){
    return await transport(library,req,res,req.url==='/mcp'?'mcp':'chatgpt',config)
   }
   if(['/chatgpt/mcp','/books-mcp/mcp'].includes(req.url))return end(404)
   if(req.headers.authorization!==auth){
    res.setHeader('WWW-Authenticate','Basic realm="Local Library", charset="UTF-8"')
    return end(401)
   }
   if(req.url.startsWith('/reading/api/'))return await reading(library,req,res,config)
   if(req.url.startsWith('/extract?')&&req.method==='POST'){
    if(req.headers.origin!=='http://'+host)return end(403)
    const file=new URL(req.url,'http://localhost').searchParams.get('filename')
    return send(res,await parse(await body(req,50*1024*1024),file||''))
   }
   if(req.url==='/share'&&req.method==='POST'){
    if(req.headers.origin!=='http://'+host)return end(403)
    return send(res,await share(library,config.bridge,await json(req)))
   }
   if(req.url==='/replies'&&req.method==='POST'){
    if(req.headers.origin!=='http://'+host)return end(403)
    const {etag,messages}=library.replies('mcp',await json(req,1024))
    // This is the room write token, not a cache validator for the replies.
    res.setHeader('X-Room-Revision',etag)
    return send(res,{messages})
   }
   if(req.method==='GET'&&req.url.startsWith('/passage?')){
    const args=new URL(req.url,'http://localhost').searchParams
    const start=Number(args.get('start')),end=Number(args.get('end'))
    if(!args.has('start')||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start)return res.writeHead(400).end()
    const text=library.bookText(args.get('id'))
    if(text==null)return res.writeHead(404).end()
    if(end>text.length)return res.writeHead(400).end()
    return send(res,{text:text.slice(start,end)})
   }
   const asset=files.get(req.url)
   if(asset&&req.method==='GET'){
    res.setHeader('Content-Type',asset.type+'; charset=utf-8')
    return res.end(asset.content)
   }
   if(req.url!=='/room')return end(404)
   // A proxy may rewrite or drop the HTTP validator when compressing the body.
   // Keep the original write token separate, including after a successful PATCH.
   res.setHeader('Cache-Control','private, no-store, no-transform')
   const version=tag=>{
    res.setHeader('ETag',tag)
    res.setHeader('X-Room-Revision',tag)
   }
   if(req.method==='GET'){
    const {data,etag}=library.snapshot('mcp')
    if(req.headers['x-reader-mode']==='chapters')data.books.forEach(sectionBook)
    res.setHeader('Content-Type','application/json; charset=utf-8')
    version(etag)
    return res.end(JSON.stringify(data))
   }
   if(req.method!=='PATCH')return end(405)
   if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return end(403)
   const chunks=[]
   let size=0
   for await(const chunk of req){
    size+=chunk.length
    if(size>180*1024*1024)return end(413)
    chunks.push(chunk)
   }
   let data
   try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{return end(400)}
   version(library.patch(req.headers['if-match'],data))
   end(204)
  }catch(e){if(!res.headersSent)end(e.status||500);else res.destroy()}
 })
 server.on('close',library.close)
 return server
}
if(require.main===module){
 const dir=process.env.ROOM_DATA_DIR||path.join(__dirname,'../.private')
 fs.mkdirSync(dir,{recursive:true,mode:0o700})
 const server=localServer(path.join(dir,'room.sqlite'),process.env.ROOM_PASSWORD,settings(process.env))
 const port=Number(process.env.ROOM_PORT||41863)
 server.listen(port,'127.0.0.1',()=>process.send?.({port:server.address().port}))
 const stop=()=>server.close(()=>process.exit(0))
 process.once('SIGTERM',stop)
 // Terminating a Windows launcher can close IPC without delivering SIGTERM.
 if(process.platform==='win32'&&process.send)process.once('disconnect',stop)
}
module.exports={localServer}
