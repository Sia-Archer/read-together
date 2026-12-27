'use strict'
// Windows PowerShell 5.1 / .NET Framework. Never interpolate paths into commands or
// pass ROOM_* settings to PowerShell. Create with a private DACL, never repair an
// existing directory (it may belong to another application).
const fs=require('node:fs')
const path=require('node:path')
const {spawnSync}=require('node:child_process')
const check=String.raw`
using namespace System.Security.AccessControl
using namespace System.Security.Principal
$ErrorActionPreference='Stop'
try {
 $sid=[WindowsIdentity]::GetCurrent().User
 foreach($item in (ConvertFrom-Json -InputObject $env:RT_CHECKS)){
  $p=$item.path
  if($item.directory){
   if($item.create -and ![IO.Directory]::Exists($p)){
    $acl=[DirectorySecurity]::new()
    $acl.SetOwner($sid)
    $acl.SetAccessRuleProtection($true,$false)
    $acl.AddAccessRule([FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
    [void][IO.Directory]::CreateDirectory($p,$acl)
   }
   $acl=[IO.Directory]::GetAccessControl($p)
  }else{
   if($item.create -and ![IO.File]::Exists($p)){
    $acl=[FileSecurity]::new()
    $acl.SetOwner($sid)
    $acl.SetAccessRuleProtection($true,$false)
    $acl.AddAccessRule([FileSystemAccessRule]::new($sid,'FullControl','Allow'))
    [IO.FileStream]::new($p,'CreateNew',[FileSystemRights]::FullControl,'None',4096,'None',$acl).Dispose()
   }
   $acl=[IO.File]::GetAccessControl($p)
  }
  if([IO.File]::GetAttributes($p) -band [IO.FileAttributes]::ReparsePoint){exit 1}
  if(!$sid.Equals($acl.GetOwner([SecurityIdentifier]))){exit 1}
  $rules=$acl.GetAccessRules($true,$true,[SecurityIdentifier])
  if($rules.Count -ne 1){exit 1}
  $rule=$rules[0]
  if(!$sid.Equals($rule.IdentityReference) -or $rule.AccessControlType -ne 'Allow' -or
     $rule.FileSystemRights -ne 'FullControl' -or $rule.PropagationFlags -ne 'None'){exit 1}
  if($item.directory -and [int]$rule.InheritanceFlags -ne 3){exit 1}
 }
 'OK'
}catch{exit 1}
`
function protect(...items){
 const checks=items.map(([name,kind,create=false])=>({path:path.resolve(name),directory:kind==='dir',create}))
 const error='无法确认 Windows 私有权限。请使用当前账户自己的本地 NTFS 目录，检查 Windows PowerShell 和访问权限。'
 for(const item of checks){
  let parent=item.path
  if(!/^[a-z]:\\/i.test(parent))throw Error(error)
  while(!fs.existsSync(parent)&&path.dirname(parent)!==parent)parent=path.dirname(parent)
  if(path.relative(fs.realpathSync.native(parent),parent)!=='')throw Error(error)
 }
 const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 const result=spawnSync(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',check],{
  windowsHide:true,encoding:'utf8',env:{RT_CHECKS:JSON.stringify(checks),SystemRoot:process.env.SystemRoot}
 })
 if(result.status!==0||result.stdout.trim()!=='OK')throw Error(error)
 for(const item of checks){
  const stat=fs.lstatSync(item.path)
  const valid=item.directory?stat.isDirectory():stat.isFile()&&stat.nlink===1
  if(!valid||path.relative(fs.realpathSync.native(item.path),item.path)!=='')throw Error(error)
 }
}
module.exports={protect}
