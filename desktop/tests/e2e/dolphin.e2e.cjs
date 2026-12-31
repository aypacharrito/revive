'use strict';
/** Plays a real GameCube disc in the finished Windows app, with real key presses and pictures of the real screen.
 *  The disc is the 240p Test Suite (GPL, free to share). REVIVE_DISC is its file. */
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {execFileSync}=require('node:child_process');
const {launch,choose,profile,until,wait,shots}=require('./kit.cjs');
const shell=script=>execFileSync('powershell',['-NoProfile','-Command',script],{encoding:'utf8'}).trim();
const running=()=>Number(shell('@(Get-Process Dolphin -ErrorAction SilentlyContinue).Count'));
/** A picture of the whole screen, and how many different colors a grid over it has. */
const look=name=>{const seen=JSON.parse(shell(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing;$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$i=New-Object Drawing.Bitmap $b.Width,$b.Height;$g=[Drawing.Graphics]::FromImage($i);$g.CopyFromScreen(0,0,0,0,$i.Size);$i.Save('${path.join(shots,name+'.png')}');$t=New-Object Drawing.Bitmap $i,640,([int](640*$b.Height/$b.Width));$t.Save('${path.join(shots,name+'.jpg')}',[Drawing.Imaging.ImageFormat]::Jpeg);$s=@();for($y=5;$y -lt $b.Height;$y+=16){for($x=5;$x -lt $b.Width;$x+=16){$s+=$i.GetPixel($x,$y).ToArgb()}};ConvertTo-Json -Compress $s`));
  // A small copy goes in the log when asked, so a failure can be looked at without a download.
  if(process.env.REVIVE_PRINT&&name!=='dolphin-1-open')console.log(`PICTURE ${name} ${fs.readFileSync(path.join(shots,name+'.jpg')).toString('base64')}`);
  return seen;};
const colors=seen=>new Set(seen).size,changed=(a,b)=>a.filter((value,at)=>value!==b[at]).length/a.length;
/** Games read the key's place on the keyboard, so the scan code has to be real. */
const press=(code,scan,extra=0)=>shell(`Add-Type -Name K -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte k,byte s,uint f,System.UIntPtr e);';[W.K]::keybd_event(${code},${scan},${extra},[UIntPtr]::Zero);Start-Sleep -Milliseconds 150;[W.K]::keybd_event(${code},${scan},${extra|2},[UIntPtr]::Zero)`);
const front=()=>shell(`Add-Type -Name F -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h,out uint p);';$p=0;[void][W.F]::GetWindowThreadProcessId([W.F]::GetForegroundWindow(),[ref]$p);(Get-Process -Id $p).ProcessName`);
const windows=()=>shell('Get-Process | Where-Object {$_.MainWindowTitle} | ForEach-Object {$_.ProcessName+": "+$_.MainWindowTitle}');
test('a GameCube game opens from the library, plays, and Esc comes back',{skip:process.platform!=='win32'&&'Dolphin comes with the Windows app',timeout:240000},async()=>{
  assert.ok(process.env.REVIVE_DISC&&fs.existsSync(process.env.REVIVE_DISC),'the test disc is missing');
  const home=profile(),{app,library}=await launch(home);
  try{
    await choose(app,process.env.REVIVE_DISC);await library.locator('[data-action=import-exe]').first().click();await library.waitForSelector('.game-hero');
    assert.match(await library.textContent('.game-hero'),/GameCube/);assert.doesNotMatch(await library.textContent('#content'),/dolphin|emulator/i);
    await library.locator('[data-action=play]').first().click();
    await until(()=>running()===1,'the game to start',30000);
    let seen;await until(()=>{seen=look('dolphin-1-open');return colors(seen)>8&&windows().includes('Dolphin');},'a picture from the game',90000).catch(error=>{throw Error(`${error.message}\n${windows()}`);});
    await wait(6000);const menu=look('dolphin-2-menu');console.log(windows());console.log(`In front: ${front()}`);assert.equal(front(),'Dolphin','the game is not in front');
    // G is Down on the D-pad, X is the A button. Both are tried before either is judged, so one run tells everything.
    press(0x47,0x22);await wait(1500);const down=look('dolphin-3-down');
    press(0x58,0x2d);await wait(2500);const inside=look('dolphin-4-inside');
    console.log(`Changed by Down ${changed(menu,down)}, by A ${changed(down,inside)}`);
    press(0x1b,0x01);await until(()=>running()===0,'the game to close with Esc',30000);await wait(1000);look('dolphin-5-back');
    await library.waitForSelector('[data-action=play]:not([disabled])');
    const [game]=JSON.parse(fs.readFileSync(path.join(home,'games.json'),'utf8')).games||JSON.parse(fs.readFileSync(path.join(home,'games.json'),'utf8'));
    assert.ok(changed(menu,down)>0,'Down on the D-pad did nothing');assert.ok(changed(down,inside)>0.02,'the A button did nothing');
    assert.ok(game.lastPlayedAt);assert.ok(fs.existsSync(game.saveDir));
  }finally{shell('Get-Process Dolphin -ErrorAction SilentlyContinue | Stop-Process -Force;exit 0');await app.close().catch(()=>{});}
});
