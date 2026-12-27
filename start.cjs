'use strict'
// Run from the unpacked kit. A second launch never migrates or replaces a library.
const fs=require('node:fs')
const path=require('node:path')
const {homedir}=require('node:os')
const {Writable}=require('node:stream')
const {createInterface}=require('node:readline/promises')

async function ask(prompt,secret=false){
 const silent=new Writable({write(_s,_enc,done){done()}})
 const input=createInterface({input:process.stdin,output:secret?silent:process.stderr,terminal:true,historySize:0})
 process.stderr.write(prompt)
 try{return await input.question('')}
 finally{input.close();if(secret)process.stderr.write('\n')}
}
async function initialNames(env=process.env,tty=process.stdin.isTTY,question=ask){
 const names=[]
 for(const [key,label] of [['ROOM_READER_NAME','怎么称呼你？（读者）'],['ROOM_COMPANION_NAME','和你一起读书的伙伴叫什么？（共读者）']]){
  const interactive=tty&&env[key]==null
  for(;;){
   const value=interactive?await question(label+'  可用昵称，回车跳过：'):env[key]||''
   const name=value.trim()
   if(name.length<=20&&!/[\p{Cc}\u2028\u2029]/u.test(name)){names.push(name);break}
   if(!interactive)throw Error(key+' 请填写不超过 20 个字符的单行昵称。')
   console.error('请用不超过 20 个字符的单行昵称。')
  }
 }
 return names
}
const connection=['ROOM_PASSWORD','ROOM_MODEL_URL','ROOM_MODEL_NAME','ROOM_MODEL_KEY','ROOM_BRIDGE_URL','ROOM_BRIDGE_TARGET','ROOM_BRIDGE_TOKEN']
const yes=value=>/^(y|yes|是)$/i.test(value.trim())
async function configure(env,tty,question){
 if(!env.ROOM_PASSWORD&&!tty)throw Error('非交互启动请设置 ROOM_PASSWORD。')
 const pass=env.ROOM_PASSWORD||await question('书房登录密码（至少 16 个字符，输入不显示）：',true)
 if(pass.length<16)throw Error('密码至少需要 16 个字符。')
 if(tty&&!connection.slice(1).some(k=>env[k])){
  const answer=(await question('网页共读：1 直连模型，2 转发到已有聊天，回车只读书或用 ChatGPT 卡片。\n主动分享和回复才发送昵称、书名、所在段落、批注与对话，可能产生费用。请选择：')).trim()
  if(answer==='1'){
   env.ROOM_MODEL_URL=(await question('1/3 模型服务的 API 地址（填写到 /v1 或 /chat/completions，不是聊天网页）：')).trim()
   env.ROOM_MODEL_NAME=(await question('2/3 模型 ID（复制服务商列出的模型名）：')).trim()
   env.ROOM_MODEL_KEY=(await question('3/3 API Key（不含 Bearer，输入不显示，本机无鉴权可留空）：',true)).trim()
   if(!env.ROOM_MODEL_URL)throw Error('模型地址不能为空。')
  }else if(answer==='2'||yes(answer)){
   env.ROOM_BRIDGE_URL=(await question('1/3 聊天端接收书摘的完整 Webhook 地址（如 http://127.0.0.1:9000/books，远程用 HTTPS）：')).trim()
   env.ROOM_BRIDGE_TARGET=(await question('2/3 希望收到消息的会话 ID（从聊天端复制，不是昵称）：')).trim()
   env.ROOM_BRIDGE_TOKEN=(await question('3/3 聊天端为书房设置的专用令牌（不含 Bearer，不是模型密钥，输入不显示）：',true)).trim()
   if(!env.ROOM_BRIDGE_URL)throw Error('聊天接收地址不能为空。')
  }else if(answer&&!/^(0|n|no|否)$/i.test(answer))throw Error('请输入 1、2 或直接回车。')
 }
 const {bridge}=require('./server/connect.cjs').settings({...env,ROOM_PASSWORD:pass})
 console.log(bridge?(bridge.model?'已选择直连模型：'+bridge.model:'已配置网页消息桥')+'（未试发）。':'未开启网页聊天，回复只保存在书中。')
 return pass
}
async function main(){
 if(Number(process.versions.node.split('.')[0])<24)throw Error('请使用 Node.js 24 或更高版本。')
 const args=process.argv.slice(2)
 const mode=args[0]?.startsWith('--')?args.shift():'--open'
 if(!['--open','--update','--configure','--from'].includes(mode)||args.length>(mode==='--from'?2:1))throw Error('用法：node start.cjs [--update | --configure | --from 旧数据目录] [安装目录]')
 const env=process.env,tty=process.stdin.isTTY
 if(env.ROOM_DATA_DIR||env.READING_DATA_DIR&&mode!=='--update')throw Error('检测到指定书库路径，请使用对应的服务启动命令。')
 let source=mode==='--from'?args.shift():null
 let dest=path.resolve(args[0]||path.join(homedir(),'Read-Together'))
 if(mode==='--update'&&!args.length&&!fs.existsSync(dest)&&tty){
  const value=(await ask('未找到默认书房。请输入原程序文件夹的完整路径（不是 data 文件夹），回车取消：')).trim()
  if(!path.isAbsolute(value))throw Error('未选择原书房，未做更改。')
  dest=path.resolve(value)
 }
 const windows=process.platform==='win32'
 const {cli,inside}=require('./upgrade.cjs')
 let dir=path.join(fs.realpathSync(path.dirname(dest)),path.basename(dest))
 if(windows&&fs.lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())dir=fs.realpathSync.native(dir)
 const installed=fs.existsSync(dir)
 if(source){
  if(installed||!path.isAbsolute(source))throw Error('请指定 1.0 数据绝对路径及尚不存在的 2.0 安装目录。')
  if(windows&&!fs.lstatSync(source).isDirectory())throw Error('请指定真实的旧书库目录。')
  source=fs.realpathSync(source)
  if(inside(source,dir))throw Error('请将新书房放在旧库之外。')
 }else if(mode==='--from'||(!installed&&mode!=='--open'))throw Error('未找到要更新的书房。新装请用「启动书房」。')
 console.log('Read Together · Sia-Archer  |  使用协议：LICENSE  ·  说明：README.md\n安装目录：'+dir+'\n登录名：reader')
 const privateDir=path.join(homedir(),'.read-together','profiles')
 const file=path.join(privateDir,require('node:crypto').createHash('sha256').update(windows?dir.toLowerCase():dir).digest('hex')+'.json')
 const protect=windows&&require('./windows.cjs').protect
 const manual=connection.some(k=>env[k]!=null)
 const saved=fs.lstatSync(file,{throwIfNoEntry:false})
 const reuse=tty&&!manual&&installed&&saved&&mode!=='--configure'
 if(windows&&saved&&tty&&!manual)protect([privateDir,'dir'],[file,'file'])
 if(reuse){
  if(!windows&&(!saved.isFile()||saved.uid!==process.getuid()||(saved.mode&0o077)))throw Error('本机设置权限异常，请使用「重新设置」。')
  const value=JSON.parse(fs.readFileSync(file,'utf8'))
  for(const k of connection)if(typeof value[k]==='string')env[k]=value[k]
 }
 const pass=await configure(env,tty&&!reuse,ask)
 const remember=tty&&!manual&&!reuse&&yes(await ask('仅限私人电脑：记住密码与连接，下次直接启动？凭据以明文保存在当前账户的私有文件中。[y/N] '))
 function ready(url){
  try{
   if(remember){
    if(windows)protect([privateDir,'dir',true])
    else fs.mkdirSync(privateDir,{recursive:true,mode:0o700})
    const tmp=file+'.'+process.pid
    fs.writeFileSync(tmp,JSON.stringify(Object.fromEntries(connection.map(k=>[k,k==='ROOM_PASSWORD'?pass:env[k]]))),{flag:'wx',mode:0o600})
    if(windows)protect([tmp,'file'])
    fs.renameSync(tmp,file)
   }else if(!reuse&&tty&&!manual&&saved)fs.unlinkSync(file)
  }catch{console.error('未能修改已保存的设置，请检查 '+privateDir)}
  console.log('按 Ctrl+C 停止书房。改密码或换模型：停止后打开「重新设置」。')
  if(tty&&(windows||process.platform==='darwin')&&env.ROOM_NO_OPEN!=='1'){
   const opener=windows?path.join(env.SystemRoot,'explorer.exe'):'/usr/bin/open'
   const browser=require('node:child_process').spawn(opener,[url],{
    stdio:'ignore',windowsHide:true,env:windows?{SystemRoot:env.SystemRoot}:env
   })
   browser.on('error',()=>{});browser.unref()
  }
 }
 await cli([source?'--migrate-copy':mode==='--update'?'--update-local':'--open',dir],pass,{source,ready})
}
module.exports={configure,initialNames}
if(require.main===module){
 process.umask(0o077)
 main().catch(e=>{console.error('启动停止：'+(e.code==='EADDRINUSE'?'端口已占用，请先停止正在运行的书房。':e.code||e.message));process.exitCode=1})
}
