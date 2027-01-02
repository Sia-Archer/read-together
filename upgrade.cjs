'use strict'
// No flags: data only. Explicit offline install / upgrade modes never stop unrelated processes.
// replace(): local program replacement with a caller-supplied service controller.
const fs=require('node:fs')
const path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {isDeepStrictEqual:equal}=require('node:util')
const {openLibrary}=require('./server/library.cjs')
const {join,dirname,resolve,sep,basename}=path
const {fork}=require('node:child_process')
const {once}=require('node:events')
const pkg=__dirname
const windows=process.platform==='win32'
const protect=windows&&require('./windows.cjs').protect
function inside(parent,child){
 const rel=path.relative(parent,child)
 return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)
}
function checkData(root,data){
 if(!windows)return
 requireValid(path.relative(dirname(dirname(data)),dirname(root))===''&&
  /^\.rt2-[\w-]+$/.test(basename(dirname(data)))&&basename(data)==='data','数据目录异常')
 const files=['room.sqlite','room.sqlite-journal','room.sqlite-wal','room.sqlite-shm']
  .map(name=>join(data,name)).filter((file,i)=>i===0||fs.lstatSync(file,{throwIfNoEntry:false}))
 protect([root,'dir'],[dirname(data),'dir'],[data,'dir'],...files.map(file=>[file,'file']))
}
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
function requireValid(ok,reason='旧书库格式异常'){
 if(!ok)throw Error(reason)
}
const array=value=>{requireValid(Array.isArray(value));return value}
const object=value=>{requireValid(value&&Object.getPrototypeOf(value)===Object.prototype);return value}
const key=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(s)
function directory(dir){
 requireValid(fs.lstatSync(dir).isDirectory(),'无法识别书库目录')
 return fs.realpathSync(dir)
}
function locate(){
 // Read only the known data path. Do not source an env file or import its secrets.
 if(process.env.READING_DATA_DIR)return directory(path.resolve(process.env.READING_DATA_DIR))
 const pkg=join(process.cwd(),'package.json')
 if(fs.existsSync(pkg)&&read(pkg).name==='read-together'&&/^1\./.test(read(pkg).version))
 {
  const config='/etc/books/core.env'
  if(fs.realpathSync(process.cwd())==='/opt/books'&&fs.existsSync(config)){
   const values=fs.readFileSync(config,'utf8').split(/\r?\n/).filter(s=>/^\s*READING_DATA_DIR\s*=/.test(s))
   requireValid(values.length===1,'无法识别书房数据路径')
   const dir=values[0].slice(values[0].indexOf('=')+1).trim().replace(/^(['"])(.*)\1$/,'$2')
   requireValid(path.isAbsolute(dir),'需要绝对路径')
   return directory(dir)
  }
  return directory(path.resolve('data'))
 }
 throw Error('找不到 1.0 数据，请检查 READING_DATA_DIR')
}
function files(dir,prefix=''){
 const entries=[]
 for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  const rel=prefix+item.name
  if(item.isDirectory())entries.push(...files(join(dir,item.name),rel+'/'))
  else{
   requireValid(item.isFile(),'旧库含链接或特殊文件')
   entries.push(rel)
  }
 }
 return entries.sort()
}
function backupData(src,backup){
 const names=files(src)
 requireValid(names.some(f=>/^books\/[\w-]+\/manifest\.json$/.test(f)),'未识别到 1.0 图书，未执行升级')
 const dataFile=/^(?:state\.json|library\.json|(?:bookmarks|annotations)\/[\w-]+\.json|books\/[\w-]+\/(?:manifest\.json|chapters\/\d+\.json|cover\.(?:jpe?g|png|webp)))$/i
 requireValid(names.every(f=>dataFile.test(f)),'旧库包含未识别文件，未执行升级')
 for(const f of names){
  const out=join(backup,f)
  fs.mkdirSync(path.dirname(out),{mode:0o700,recursive:true})
  // Copy bytes only on Windows so backup files inherit the new private ACL.
  if(windows)fs.writeFileSync(out,fs.readFileSync(join(src,f)),{flag:'wx'})
  else fs.copyFileSync(join(src,f),out,fs.constants.COPYFILE_EXCL)
  fs.chmodSync(out,0o600)
 }
 return ()=>{
  requireValid(equal(names,files(src))&&equal(names,files(backup))&&names.every(f=>
   fs.readFileSync(join(src,f)).equals(fs.readFileSync(join(backup,f)))),'备份不一致或升级期间数据变化')
 }
}
const channels=new Map([['codex','mcp'],['chatgpt','chatgpt'],['home','mcp'],['call','mcp']])
function convert(src,db){
 const pending=new Set(files(src))
 function input(name,fallback){
  if(!pending.delete(name)){
   requireValid(fallback!==undefined,'缺少图书或章节文件')
   return fallback
  }
  return read(join(src,name))
 }
 const library=object(input('library.json',{})),groups=array(library.groups??[])
 const activities=object(input('state.json',{books:{}}).books)
 const entries=object(library.books??{})
 const ids=fs.readdirSync(join(src,'books'))
 requireValid([...Object.keys(activities),...Object.keys(entries),...groups.flatMap(g=>array(g.books))].every(k=>ids.includes(k)),'有记录找不到对应书籍')
 const room=openLibrary(db)
 try{
  room.patch(room.snapshot('mcp').etag,{prefs:{groups:groups.map(g=>g.name)},books:[]})
 }finally{room.close()}
 const counts={mcp:0,chatgpt:0}
 const sql=new DatabaseSync(db)
 try{
  sql.exec('BEGIN')
  for(const id of ids){
   requireValid(key(id))
   const base='books/'+id+'/',manifest=object(input(base+'manifest.json'))
   const {title,author,chapters,chapterCount,paraCount,coverExt}=manifest
   requireValid(manifest.bookId===id&&typeof title==='string'&&title.trim()&&typeof author==='string'&&
    array(chapters).length===chapterCount&&chapterCount>0)
   const offsets=[],paras=[]
   let cursor=0
   for(const [i,part] of chapters.entries()){
    const ch=input(base+'chapters/'+i+'.json')
    requireValid(part.idx===i&&part.baseSeq===paras.length&&ch.idx===i&&ch.baseSeq===part.baseSeq&&
     array(ch.paragraphs).length===part.paraCount&&part.paraCount>0,'章节顺序或段落数不符')
    for(const text of ch.paragraphs){
     requireValid(typeof text==='string'&&text.length>0)
     offsets.push(cursor);paras.push(text);cursor+=text.length+1
    }
   }
   requireValid(paras.length===paraCount&&cursor-paraCount===manifest.totalChars,'正文长度不符')
   const body=paras.join('\n')
   function offset(seq){
    requireValid(Number.isInteger(seq)&&seq>=0&&seq<paraCount,'阅读位置超出正文')
    return offsets[seq]
   }
   const row=object(Object.hasOwn(activities,id)?activities[id]:{})
   const meta=object(Object.hasOwn(entries,id)?entries[id]:{})
   requireValid(!row.readers?.ai?.lastPos,'存在未标明渠道的共读进度，不能自动归类')
   const pos=row.readers?.human?.lastPos??row.lastPos
   function progress(at){
    if(!at)return 0
    offset(at.seqTop)
    return Math.round(100*(at.seqTop+1)/paraCount)
   }
   const percent=progress(pos)
   const status=meta.status?['reading','unread','finished'].indexOf(meta.status):percent===100?2:pos?0:1
   const labels=groups.filter(g=>g.books.includes(id))

   requireValid(status>=0&&[true,false,undefined].includes(meta.removed))
   const marks=array(input('bookmarks/'+id+'.json',[])).map(m=>offset(m.seq))
   const activity={progress:percent,offset:pos?offset(pos.seqTop):0,group:labels[0]?.name||'',status,
    marks,extraGroups:labels.slice(1).map(g=>g.name),visits:row.readingSpans||[],finished:row.completed||[],trash:meta.removed===true}
   requireValid(Array.isArray(activity.visits)&&activity.visits.every(p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isSafeInteger(x)&&x>=0)&&p[1]>=p[0])&&Array.isArray(activity.finished)&&activity.finished.every(x=>Number.isSafeInteger(x)&&x>=0),'阅读时间格式异常')
   sql.prepare('INSERT INTO volumes VALUES(?,?,?,?,?)').run(id,title,author,body,JSON.stringify(activity))
   let cover=''
   if(coverExt){
    const mime={'.jpg':'jpeg','.jpeg':'jpeg','.png':'png','.webp':'webp'}[String(coverExt).toLowerCase()]
    const file=base+'cover'+coverExt
    requireValid(typeof mime==='string'&&pending.delete(file),'封面缺失或格式未支持')
    cover='data:image/'+mime+';base64,'+fs.readFileSync(join(src,file)).toString('base64')
   }
   const ms=row.totalReadMs??0
   requireValid(Number.isSafeInteger(ms)&&ms>=0)
   const details={cover,minutes:Math.max(0,ms-activity.visits.reduce((n,[a,b])=>n+b-a,0))/60000,chapters,readers:row.readers,importedAt:manifest.importedAt}
   sql.prepare('INSERT INTO editions VALUES(?,?)').run(id,JSON.stringify(details))
   for(const [role,c] of [['ai_codex','mcp'],['ai_chatgpt','chatgpt']]){
    const at=row.readers?.[role]?.lastPos
    if(at)sql.prepare('INSERT INTO cursors VALUES(?,?,?,?)').run(id,c,offset(at.seqTop),'[]')
    if(at)sql.prepare('INSERT INTO companions VALUES(?,?,?)').run(id,c,progress(at))
   }
   function stamp(t){
    const n=Date.parse(t)
    requireValid(Number.isFinite(n)&&n>=0,'批注时间异常')
    return n
   }
   for(const a of array(input('annotations/'+id+'.json',[]))){
    const last=a.endSeq??a.seq
    const start=offset(a.seq)+a.startOff,end=offset(last)+a.endOff
    requireValid(key(a.id)&&Number.isInteger(a.startOff)&&a.startOff>=0&&Number.isInteger(a.endOff)&&
     a.startOff<paras[a.seq].length&&a.endOff>0&&a.endOff<=paras[last].length&&start<end&&body.slice(start,end)===a.quote,'划线和原文不匹配')
    const by=['human','ai'].indexOf(a.createdBy)
    const owner=channels.get(a.channel||a.sharedTarget||a.source)
    requireValid(by>=0&&(!by||owner),'无法判断批注所属渠道')
    for(const c of Object.keys(counts))if(!by||owner===c)counts[c]++
    const note={id:a.id,start,end,by,at:stamp(a.createdAt),messages:[]}
    const messages=[]
    const intro=a.note||a.comment
    if(intro){requireValid(typeof intro==='string');messages.push({by,text:intro,at:note.at})}
    for(const [index,m] of array(a.comments??[]).entries()){
     const actor=['human','ai'].indexOf(m.author)
     const root=!intro&&!index&&actor===by&&m.kind!=='reply'
     const channel=root?null:m.source||m.channel?channels.get(m.source||m.channel):owner
     requireValid(actor>=0&&typeof m.text==='string'&&(root||channel)&&(!by||!channel||owner===channel),'无法判断回复所属渠道')
     messages.push({by:actor,text:m.text,at:stamp(m.createdAt),channel})
    }
    sql.prepare('INSERT INTO lines VALUES(?,?,?)').run(a.id,id,JSON.stringify(note))
    sql.prepare('INSERT INTO history VALUES(?,?,?)').run(a.id,by?owner:null,JSON.stringify(messages))
   }
  }
  requireValid(!pending.size,'存在未识别的数据文件，已停止以免漏迁')
  sql.exec('COMMIT')
  requireValid(sql.prepare('PRAGMA integrity_check').get().integrity_check==='ok'&&
   !sql.prepare('PRAGMA foreign_key_check').get(),'书库校验失败')
 }finally{sql.close()}
 const check=openLibrary(db)
 try{
  for(const c of ['mcp','chatgpt']){
   const snap=check.snapshot(c)
   requireValid(snap.data.books.length===ids.length&&
    snap.data.books.reduce((sum,b)=>sum+b.notes.length,0)===counts[c],'重开书库校验失败')
  }
 }finally{check.close()}
}
function upgrade(source,dest,log=console.log){
 const src=directory(source)
 const target=join(dest,'room.sqlite')
 requireValid(!fs.existsSync(target),'已有 2.0 书库，不覆盖')
 requireValid(!inside(src,dest),'新旧书库目录不能重叠')
 if(windows)protect([dest,'dir',true])
 else fs.mkdirSync(dest,{recursive:true,mode:0o700})
 const out=directory(dest)
 requireValid(!inside(src,out)&&(windows||(fs.statSync(out).mode&0o077)===0),'需独立的私有数据目录')
 const lock=join(out,'.upgrade-lock')
 fs.mkdirSync(lock,{mode:0o700})
 try{
  requireValid(!fs.existsSync(target),'已有 2.0 书库，不覆盖')
  log('识别数据')
  const backup=fs.mkdtempSync(join(out,'backup-'))
  const verify=backupData(src,backup)
  verify()
  log('备份完成')
  const staged=join(lock,'room.sqlite')
  log('正在升级')
  convert(backup,staged)
  verify()
  fs.chmodSync(staged,0o600)
  fs.linkSync(staged,target)
  log('书库升级完成')
 }finally{fs.rmSync(lock,{recursive:true,force:true})}
}
const revision=24
const runtime=['LICENSE','README.md','README.en.md','CHANGELOG.md','docs/quick-start.md','docs/chat.md','server/extract.py','server/import.cjs','server/import-ui.js','server/sections.js','server/connect.cjs','server/widget.html','server/mcp.cjs','server/linked.cjs','server/library.cjs','server/local.cjs','server/reading.cjs',
 'docs/images/reading.png','docs/images/screens.png','docs/images/journal.png',
 'site/index.html','site/ink.css','site/journal.js','site/reading.js','site/room.js','site/transfer.js']
function stage(folder,port){
 for(const rel of runtime){
  const src=join(pkg,rel),out=join(folder,rel)
  requireValid(fs.lstatSync(src).isFile()&&fs.realpathSync(src)===src,'升级包不完整')
  fs.mkdirSync(dirname(out),{recursive:true,mode:0o700})
  fs.copyFileSync(src,out,fs.constants.COPYFILE_EXCL)
  requireValid(fs.readFileSync(src).equals(fs.readFileSync(out)),'程序复制失败')
 }
 fs.writeFileSync(join(folder,'package.json'),JSON.stringify({
  name:'read-together',version:'2.0.0-dev',kitRevision:revision,port,private:true,scripts:{start:'node server/local.cjs'}
 }),{flag:'wx',mode:0o600})
}
// Only supervise this install's own process. Never search for or kill processes by name.
async function startLocal(root,dir,port,password,configuration={}){
 const env={PATH:process.env.PATH||'/usr/bin:/bin'}
 for(const [k,v] of Object.entries(configuration))if(/^ROOM_(PYTHON|GPT_TOKEN|MCP_TOKEN|MODEL_URL|MODEL_NAME|MODEL_KEY|BRIDGE_URL|BRIDGE_TARGET|BRIDGE_TOKEN|PUBLIC_ORIGIN|CHATGPT_PATH|CHATGPT_CLIENT_ID|ISSUER|INTROSPECTION|INTROSPECTION_BASIC|SUBJECT)$/.test(k))env[k]=v
 const child=fork(join(root,'server/local.cjs'),[],{cwd:root,execArgv:[],
  env:{...env,ROOM_DATA_DIR:dir,ROOM_PASSWORD:password,ROOM_PORT:String(port)},
  stdio:['ignore','ignore','ignore','ipc']})
 const closed=once(child,'exit').catch(()=>{})
 async function stop(){
  if(child.exitCode!==null||child.signalCode)return
  if(windows&&child.connected)child.disconnect()
  else child.kill('SIGTERM')
  const hard=setTimeout(()=>child.kill('SIGKILL'),4000)
  try{await closed}finally{clearTimeout(hard)}
 }
 let timer
 try{
  const ready=await Promise.race([once(child,'message').then(([m])=>m),
    closed.then(()=>null),new Promise(r=>timer=setTimeout(()=>r(null),10000))])
  requireValid(ready?.port===port,'新版启动失败')
  return {child,stop}
 }catch(e){await stop();throw e}finally{clearTimeout(timer)}
}
async function verify(port,password,expected){
 const headers={authorization:'Basic '+Buffer.from('reader:'+password).toString('base64')}
 async function get(path){
  const r=await fetch('http://127.0.0.1:'+port+path,{headers,redirect:'error',signal:AbortSignal.timeout(8000)})
  requireValid(r.status===200,'启动自检失败')
  return r
 }
 requireValid((await (await get('/')).text()).includes('data-place="hosted"'),'不是正式书库页面')
 const room=await (await get('/room')).json()
 const ids=(await (await get('/reading/api/books')).json()).books.map(b=>b.bookId)
 requireValid(expected.length===ids.length&&room.books.length===ids.length&&
  room.books.every((b,i)=>b.id===ids[i]&&b.id===expected[i].id&&b.text===expected[i].text&&
    b.notes.length===expected[i].notes.length&&b.marks.length===expected[i].marks.length),'升级后书目核对失败')
}
// root: the old installation, never an arbitrary parent. Old services must all
// be quiesced by the owner of their lifecycle before taking the final snapshot.
function copyRoom(file,dest){
 const src=new DatabaseSync(file,{readOnly:true})
 try{
  requireValid(src.prepare('SELECT revision FROM room WHERE singleton=1').get()?.revision,'无法识别 2.0 书库')
  src.prepare('VACUUM INTO ?').run(join(dest,'room.sqlite'))
 }finally{src.close()}
 const db=new DatabaseSync(join(dest,'room.sqlite'),{readOnly:true})
 try{
  requireValid(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok'&&!db.prepare('PRAGMA foreign_key_check').get(),'备份失败')
 }finally{db.close()}
}
async function replace({root,source,port,password,previous,log=console.log,fresh=false,configuration={},initialNames}){
 requireValid(Number.isInteger(port)&&port>0&&port<65536&&password?.length>=16,'缺少本机服务配置')
 requireValid(previous&&typeof previous.stop==='function'&&typeof previous.restart==='function','没有可恢复的服务管理器')
 requireValid(typeof root==='string'&&path.isAbsolute(root)&&dirname(resolve(root))!==resolve(root),'需要独立的程序目录绝对路径')
 root=resolve(root)
 requireValid(fs.realpathSync(dirname(root))===dirname(root)&&!inside(root,pkg)&&!inside(pkg,root),'程序目录需独立')
 let major
 if(fresh)requireValid(!fs.existsSync(root),'已有程序，不能覆盖')
 else{
  requireValid(fs.lstatSync(root).isDirectory()&&fs.realpathSync(root)===root,'需真实程序目录')
  const info=read(join(root,'package.json'))
  requireValid(info.name==='read-together'&&/^[12]\./.test(info.version),'不是可升级的书房')
  major=Number(info.version[0])
  if(major===2){
   requireValid(fs.lstatSync(join(root,'.private')).isSymbolicLink(),'仅支持由 2.0 安装器创建的书库')
   source=fs.realpathSync(join(root,'.private'))
   checkData(root,source)
   requireValid(!source.startsWith(root+sep)&&fs.lstatSync(join(source,'room.sqlite')).isFile(),'数据目录异常')
  }else source=source||join(root,'data')
 }
 const parent=dirname(root),lock=join(parent,'.'+basename(root)+'.upgrading')
 let workspace
 if(windows){
  workspace=join(parent,'.rt2-'+require('node:crypto').randomUUID())
  protect([workspace,'dir',true])
  // The lock carries recovery paths. Move a private directory into place.
  // A Windows directory rename fails if another updater already holds it.
  const pending=join(workspace,'lock')
  fs.mkdirSync(pending)
  fs.renameSync(pending,lock)
 }else fs.mkdirSync(lock,{mode:0o700})
 let prior,staged,stopped=false,parked=false,swapped=false,service,finished=false
 try{
  if(!windows)workspace=fs.mkdtempSync(join(parent,'.rt2-'))
  prior=join(workspace,'previous')
  staged=join(workspace,'new')
  fs.mkdirSync(staged,{mode:0o700})
  stage(staged,port)
  await previous.stop()
  stopped=true
  const dest=join(workspace,'data')
  if((fresh&&!source)||major===2){
   fs.mkdirSync(dest,{mode:0o700})
   if(major===2){
    log('识别数据')
    copyRoom(join(source,'room.sqlite'),dest)
    log('备份完成')
   }
   log(fresh?'正在安装':'正在升级')
  }else upgrade(source,dest,msg=>{if(msg!=='书库升级完成')log(msg)})
  const db=openLibrary(join(dest,'room.sqlite'))
  let expected
  try{
   const {etag,data}=db.snapshot('mcp')
   if(fresh&&!source&&initialNames?.some(Boolean))db.patch(etag,{prefs:{names:initialNames},books:[]})
   expected=data.books
  }finally{db.close()}
  const folder=join(root,'.private')
  // Keep data and backups separate from the new program. Old files are moved
  // as a unit to private recovery storage, not overlaid on the new release.
  fs.writeFileSync(join(lock,'recovery.json'),JSON.stringify({root,prior,staged,dest}),{mode:0o600})
  if(!fresh){fs.renameSync(root,prior);parked=true}
  fs.renameSync(staged,root);swapped=true
  fs.symlinkSync(dest,folder,windows?'junction':'dir')
  if(windows){
   requireValid(fs.realpathSync(folder)===dest,'书库目录联接异常')
   checkData(root,dest)
  }
  service=await startLocal(root,dest,port,password,configuration)
  await verify(port,password,expected)
  log(fresh?'安装完成':'升级完成')
  finished=true
  return {...service,dir:dest,prior}
 }catch(error){
  try{
   if(service)await service.stop()
   if(swapped)fs.renameSync(root,staged)
   if(parked)fs.renameSync(prior,root)
   if(stopped)await previous.restart()
   finished=true
  }catch(recovery){throw new AggregateError([error,recovery],'升级中止；保留恢复记录：'+lock)}
  throw error
 }finally{
  if(finished)fs.rmSync(lock,{recursive:true,force:true})
 }
}
async function cli(argv=process.argv.slice(2),password=process.env.ROOM_PASSWORD,quick={}){
 // Hold a per-installation lease across the complete quick-launch lifetime, including port changes.
 if(!quick.ready)return run(argv,password,quick)
 const root=argv[1],lock=join(dirname(root),'.'+basename(root)+'.launch.sqlite')
 const stat=fs.lstatSync(lock,{throwIfNoEntry:false})
 if(windows)protect([lock,'file',true])
 else requireValid(!stat||stat.isFile()&&stat.uid===process.getuid()&&stat.nlink===1,'启动锁异常')
 const lease=new DatabaseSync(lock)
 try{
  try{lease.exec('BEGIN EXCLUSIVE')}catch{throw Error('书房还在运行，请先到原窗口按 Ctrl+C 停止。')}
  requireValid(!fs.existsSync(join(dirname(root),'.'+basename(root)+'.upgrading')),'上次升级未完成，请先检查恢复记录。')
  await run(argv,password,quick)
 }finally{lease.close()}
}
async function run(argv,password,quick){
 const [mode,target,...rest]=argv
 if(!mode)return upgrade(locate(),process.env.ROOM_DATA_DIR||join(__dirname,'.private'))
 const local=mode==='--update-local'&&quick.ready
 const migrate=mode==='--migrate-copy'&&quick.source
 const open=mode==='--open'||local
 const fresh=mode==='--install'||!!migrate||(mode==='--open'&&!!target&&!fs.existsSync(target))
 requireValid((open||fresh||mode==='--upgrade-stopped')&&target&&!rest.length,'请选择安装目录，或先停止全部旧服务后再升级')
 const root=resolve(target)
 const manifest=join(root,'package.json')
 const info=quick.ready&&!fresh&&fs.lstatSync(manifest,{throwIfNoEntry:false})?.isFile()?read(manifest):null
 const legacy=local&&info?.name==='read-together'&&/^1\./.test(info.version)
 const oldPort=legacy?Number(process.env.READING_PORT||18004):info?.port
 const port=Number(process.env.ROOM_PORT||oldPort||41863)
 if(legacy){
  requireValid(root!=='/opt/books'&&!fs.existsSync(join(root,'.private'))&&
   fs.lstatSync(join(root,'server.js'),{throwIfNoEntry:false})?.isFile(),'需要独立本机书房；托管服务请用原服务管理器升级。')
  requireValid(Number.isInteger(oldPort)&&oldPort>0&&oldPort<65536,'旧书房端口无效。')
  const oldData=process.env.READING_DATA_DIR||join(root,'data')
  requireValid(path.isAbsolute(oldData)&&fs.lstatSync(oldData,{throwIfNoEntry:false})?.isDirectory(),'找不到原书库，未做更改。')
  console.log('原位更新：保留原书库备份，用新版服务替换原程序。')
 }else if(quick.ready&&process.env.READING_DATA_DIR)throw Error('外部旧数据目录只用于原位更新 1.0。')
 const previous={
  async stop(){
   // Offline operation: caller has already stopped all writers. Never infer ownership from a PID.
   for(const candidate of new Set([port,oldPort].filter(Boolean))){
    const probe=require('node:net').createServer()
    probe.listen(candidate,'127.0.0.1')
    await once(probe,'listening')
    await new Promise(resolve=>probe.close(resolve))
   }
  },
  async restart(){} // restore the original stopped state, never execute legacy scripts
 }
 const options={root,port,password,fresh,previous,configuration:process.env}
 if(migrate)options.source=quick.source
 if(fresh&&!migrate){
  if(process.stdin.isTTY)console.log('两个人的昵称会显示在书房和分享的对话里，以后可在网页「共读记录」修改。')
  options.initialNames=await require('./start.cjs').initialNames()
 }
 if(process.env.READING_DATA_DIR)options.source=resolve(process.env.READING_DATA_DIR)
 let handle
 if(open&&!fresh&&!legacy){
  requireValid(Number.isInteger(port)&&port>0&&port<65536&&password?.length>=16,'请检查端口和密码')
  requireValid(fs.realpathSync(root)===root&&fs.lstatSync(join(root,'.private'),{throwIfNoEntry:false})?.isSymbolicLink(),
   '目录不是由安装器创建的独立书房，不会覆盖。')
  const data=fs.realpathSync(join(root,'.private'))
  requireValid(dirname(dirname(data))===dirname(root)&&/^\.rt2-[\w-]+$/.test(basename(dirname(data)))&&basename(data)==='data'&&
   fs.lstatSync(join(data,'room.sqlite'),{throwIfNoEntry:false})?.isFile(),'没有找到原书库，已停止，未创建空库。')
  checkData(root,data)
  const db=new DatabaseSync(join(data,'room.sqlite'),{readOnly:true})
  try{requireValid(db.prepare('SELECT revision FROM room WHERE singleton=1').get()?.revision,'无法识别原书库')}
  finally{db.close()}
  const same=runtime.every(f=>fs.lstatSync(join(root,f),{throwIfNoEntry:false})?.isFile()&&
   fs.readFileSync(join(root,f)).equals(fs.readFileSync(join(pkg,f))))
  if(!same){
   requireValid(local,'安装版本不同，请先停止书房，在新版包中打开「一键更新」。')
   requireValid(info?.version==='2.0.0-dev'&&(info.kitRevision??0)<revision,'不能用旧包覆盖同版或新版书房。')
   handle=await replace(options)
  }else{
   if(local)console.log('已经是此版本，无需重复更新。')
   await previous.stop()
   handle=await startLocal(pkg,data,port,password,process.env)
  }
 }else handle=await replace(options)
 if(!fresh&&handle.prior)console.log('本机恢复备份：'+handle.prior)
 const url='http://127.0.0.1:'+port
 quick.ready?.(url)
 console.log('本机书房：'+url)
 const stop=()=>handle.stop().catch(()=>{process.exitCode=1})
 process.once('SIGTERM',stop);process.once('SIGINT',stop)
 const [code]=await once(handle.child,'exit')
 if(code)process.exitCode=code
}
if(require.main===module){
 process.umask(0o077)
 cli().catch(e=>{console.error('操作已停止：'+(e.code||e.message));process.exitCode=1})
}
module.exports={upgrade,replace,startLocal,runtime,cli,inside}
