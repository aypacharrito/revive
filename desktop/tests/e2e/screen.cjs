'use strict';
/** Eyes and hands for the real Windows screen: pictures of it, key presses, and which programs are open. */
const fs=require('node:fs');const path=require('node:path');const {execFileSync}=require('node:child_process');const {shots}=require('./kit.cjs');
const shell=script=>execFileSync('powershell',['-NoProfile','-Command',script],{encoding:'utf8'}).trim();
const running=name=>Number(shell(`@(Get-Process ${name} -ErrorAction SilentlyContinue).Count`));
/** A picture of the whole screen, and how many different colors a grid over it has. */
const look=name=>{const seen=JSON.parse(shell(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing;$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$i=New-Object Drawing.Bitmap $b.Width,$b.Height;$g=[Drawing.Graphics]::FromImage($i);$g.CopyFromScreen(0,0,0,0,$i.Size);$i.Save('${path.join(shots,name+'.png')}');$t=New-Object Drawing.Bitmap $i,640,([int](640*$b.Height/$b.Width));$t.Save('${path.join(shots,name+'.jpg')}',[Drawing.Imaging.ImageFormat]::Jpeg);$s=@();for($y=5;$y -lt $b.Height;$y+=16){for($x=5;$x -lt $b.Width;$x+=16){$s+=$i.GetPixel($x,$y).ToArgb()}};ConvertTo-Json -Compress $s`));
  // A small copy goes in the log when asked, so a failure can be looked at without a download.
  if(process.env.REVIVE_PRINT&&!name.endsWith('-open'))console.log(`PICTURE ${name} ${fs.readFileSync(path.join(shots,name+'.jpg')).toString('base64')}`);
  return seen;};
const colors=seen=>new Set(seen).size,changed=(a,b)=>a.filter((value,at)=>value!==b[at]).length/a.length;
/** Games read the key's place on the keyboard, so the scan code has to be real. */
const press=(code,scan,extra=0)=>shell(`Add-Type -Name K -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte k,byte s,uint f,System.UIntPtr e);';[W.K]::keybd_event(${code},${scan},${extra},[UIntPtr]::Zero);Start-Sleep -Milliseconds 150;[W.K]::keybd_event(${code},${scan},${extra|2},[UIntPtr]::Zero)`);
const front=()=>shell(`Add-Type -Name F -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h,out uint p);';$p=0;[void][W.F]::GetWindowThreadProcessId([W.F]::GetForegroundWindow(),[ref]$p);(Get-Process -Id $p).ProcessName`);
const windows=()=>shell('Get-Process | Where-Object {$_.MainWindowTitle} | ForEach-Object {$_.ProcessName+": "+$_.MainWindowTitle}');
const stop=name=>shell(`Get-Process ${name} -ErrorAction SilentlyContinue | Stop-Process -Force;exit 0`);
module.exports={shell,running,look,colors,changed,press,front,windows,stop};
