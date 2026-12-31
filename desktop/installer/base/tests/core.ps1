param($Old, $New, $Newer)
. "$PSScriptRoot\kit.ps1"
function Temp-Left { Get-ChildItem $env:TEMP -Directory -Filter 'ns*.tmp' -ErrorAction SilentlyContinue | ForEach-Object Name }
$killed = @(Temp-Left); $newV = '1.6.90'; $newerV = '1.6.91'
Part 'A clean install'
Wipe
$t = [Diagnostics.Stopwatch]::StartNew(); $p = Start-Process $New -PassThru
$h = Wait-For { Setup-Window } 15; $ms = $t.ElapsedMilliseconds
Check 'our own unpacker can read the package' (Wait-For { Test-Path "$App.new" } 10) 'if not, the app has a new kind of file: see README, Kinds of files'
Check 'our window shows' ($null -ne $h) "after $ms ms"
Check 'no Windows installer window beside it' ([N]::FindWindow('#32770', 'REVIVE Setup') -eq [IntPtr]::Zero)
1..8 | ForEach-Object { Shot-Window "install-$_"; Start-Sleep -Milliseconds 120 }
Check 'the app opens by itself' (Wait-For { App-Running } 60) "after $($t.ElapsedMilliseconds) ms"
Check 'setup closes by itself' (Wait-For { $p.HasExited } 30) "exit code $($p.ExitCode)"
Shot 'installed'
Check 'the right version' ((Version) -eq $newV) (Version)
$k = Uninstall-Key
Check 'listed once in Installed apps' (@($k).Count -eq 1 -and $k.DisplayVersion -eq $newV) $k.DisplayVersion
Check 'Start menu shortcut' (Test-Path "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\REVIVE.lnk")
Check 'desktop shortcut' (Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'REVIVE.lnk'))
Check 'nothing left beside it' (!(Test-Path "$App.new") -and !(Test-Path "$App.old"))
Check 'copy kept for small updates' (Test-Path "$env:LOCALAPPDATA\revive-desktop-updater\installer.exe")
Stop-App

Part 'Updating over the version people have now'
Wipe; [void](Quiet $Old); Stop-App; $oldV = Version; Fill-Data; $before = Print $Data
$p = Start-Process $New -PassThru; Check 'it says Updating' (See 'Updating Revive' 15) (Words); Shot-Window 'updating'
[void](Wait-For { $p.HasExited } 60); Stop-App
Check 'updated' ((Version) -eq $newV) "$oldV to $(Version)"
$lost = Compare-Object ($before -split "`n") ((Print $Data) -split "`n") | Where-Object SideIndicator -eq '<='
Check 'settings and saves byte for byte the same' (!$lost) "$(@($before -split "`n").Count) files"
Check 'still listed once' (@(Uninstall-Key).Count -eq 1)
Check 'no old files stay behind' (!(Test-Path "$App.old") -and !(Test-Path "$App.new"))
$clean = Print $App

Part 'Installing the same version again (repair)'
Remove-Item "$App\resources.pak"; $p = Start-Process $New -PassThru; [void](Wait-For { $p.HasExited } 60); Stop-App
Check 'a missing file is back' ((Print $App) -eq $clean)

Part 'A silent update, the way the updater runs it, while the app is open'
Fill-Data; $before = Print "$Data\saves"
Start-Process $Exe; [void](Wait-For { (Get-Process REVIVE -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0) } 20)
$p = Start-Process $Newer '--updated /S --force-run' -PassThru; Start-Sleep 1; $seen = $false
Get-Process REVIVE -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | ForEach-Object { [void]$_.CloseMainWindow() }
while (!$p.HasExited) { if (Setup-Window) { $seen = $true }; Start-Sleep -Milliseconds 20 }
Check 'no window at all' (!$seen)
Check 'updated in silence' ((Version) -eq $newerV -and $p.ExitCode -eq 0) "$(Version), exit $($p.ExitCode)"
Check 'the app is open again' (Wait-For { App-Running } 15)
Check 'saves the same' ((Print "$Data\saves") -eq $before)

Part 'The app is left open'
Start-Process $Exe; [void](Wait-For { (Get-Process REVIVE -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0) } 20)
$p = Start-Process $New -PassThru
Check 'it asks first' (See 'Revive is open' 15) (Words); Shot-Window 'ask-close'
Check 'Not now changes nothing' ((Press 'Not now') -and (Wait-For { $p.HasExited } 10) -and (App-Running) -and (Version) -eq $newerV) "exit $($p.ExitCode)"
$p = Start-Process $New -PassThru; [void](See 'Revive is open' 15); [void](Press 'Close and update'); [void](Wait-For { $p.HasExited } 60)
Check 'Close and update works' ((Version) -eq $newV -and (Wait-For { App-Running } 15)) (Version)
Stop-App

Part 'Cancel halfway'
$before = Print $App
$p = Start-Process $Newer -PassThru; [void](Press 'Cancel'); $t = [Diagnostics.Stopwatch]::StartNew()
Check 'it stops' (Wait-For { $p.HasExited } 15) "in $($t.ElapsedMilliseconds) ms, exit $($p.ExitCode)"
Check 'the version they had is untouched' ((Print $App) -eq $before)
Check 'nothing left behind' (!(Test-Path "$App.new") -and !(Test-Path "$App.old"))
Start-Process $Exe; Check 'and it still opens' (Wait-For { (Get-Process REVIVE -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0) } 20); Stop-App
Wipe; $p = Start-Process $New -PassThru; [void](Press 'Cancel'); [void](Wait-For { $p.HasExited } 15)
Check 'cancel on a new PC leaves nothing' (!(Test-Path $App) -and !(Uninstall-Key) -and !(Test-Path "$App.new"))

Part 'Switched off halfway'
Check 'nothing left in Temp so far' (Wait-For { !(Temp-Left | Where-Object { $_ -notin $killed }) } 10) (@(Temp-Left | Where-Object { $_ -notin $killed }) -join ' ')
[void](Quiet $Old); Stop-App; $before = Print $App
$p = Start-Process $New -PassThru; [void](Wait-For { Test-Path "$App.new\REVIVE.exe" } 15); Stop-Process $p -Force; Start-Sleep 1
$killed = @(Temp-Left)   # a setup that is switched off can't tidy up; every other one must
Check 'the old version is whole' ((Print $App) -eq $before)
$p = Start-Process $New -PassThru; [void](Wait-For { $p.HasExited } 60); Stop-App
Check 'the next try works' ((Version) -eq $newV -and !(Test-Path "$App.new")) (Version)

Part 'A damaged download'
$b = [IO.File]::ReadAllBytes($Newer); $at = [int]($b.Length * 0.6); 0..40 | ForEach-Object { $b[$at + $_] = $b[$at + $_] -bxor 90 }; $broken = Join-Path $env:TEMP 'broken.exe'; [IO.File]::WriteAllBytes($broken, $b); $b = $null
$before = Print $App; $code = Quiet $broken
Check 'a damaged file changes nothing' ((Print $App) -eq $before -and $code -ne 0) "exit $code"
Remove-Item $broken

Part 'Stopped at every possible moment of the swap'
$box = Join-Path $env:TEMP 'swap test'; New-Item -ItemType Directory -Force $box | Out-Null; $said = & (Join-Path (Split-Path $Uia) 'swap.exe') $box; Check 'one whole version every time' ($LASTEXITCODE -eq 0) ($said | Select-Object -Last 1); Remove-Item $box -Recurse -Force

Part 'Something holds the app folder'
if ((Version) -ne $newV) { [void](Quiet $New); Stop-App }
$hold = Start-Process cmd '/k' -WorkingDirectory $App -PassThru -WindowStyle Hidden; $t = [Diagnostics.Stopwatch]::StartNew(); $code = Quiet $Newer; $ms = $t.ElapsedMilliseconds
Check 'updates anyway' ((Version) -eq $newerV -and $code -eq 0) "$(Version), exit $code"; Check 'without a long wait' ($ms -lt 9000) "$ms ms"; Stop-Process $hold -Force; Stop-App
$lock = [IO.File]::Open("$App\resources.pak", 'Open', 'Read', 'Read'); $before = 1; $code = Quiet $New; $lock.Close()
Check 'a locked file: still one whole version' ((Version) -in $newV, $newerV -and (Test-Path "$App\resources.pak") -and (Test-Path "$App\resources\app.asar")) "$(Version), exit $code"
[void](Quiet $New); Stop-App

Part 'No scripts, which antivirus programs distrust'
Register-CimIndicationEvent -Query 'SELECT * FROM Win32_ProcessStartTrace' -SourceIdentifier started
function Started { Start-Sleep 2; @(Get-Event -SourceIdentifier started -ErrorAction SilentlyContinue | ForEach-Object { $_.SourceEventArgs.NewEvent.ProcessName }); Remove-Event -SourceIdentifier started -ErrorAction SilentlyContinue }
$scripts = '^(powershell|pwsh|cmd|wscript|cscript|mshta|taskkill|tasklist)\.exe$'
[void](Quiet $Old); $theirs = @(Started) -match $scripts; Check 'the watcher sees the ordinary installer start some' ($theirs.Count -gt 0) ($theirs -join ' ')
[void](Quiet $New); Start-Process "$App\Uninstall REVIVE.exe" '/S'; [void](Wait-For { !(Test-Path $Exe) } 20); $all = @(Started); $ours = $all -match $scripts; Check 'ours starts none' ($all.Count -gt 0 -and $ours.Count -eq 0) ($ours -join ' ')
Unregister-Event started; Start-Sleep 1

Part 'Remove'
if (!(Test-Path $Exe)) { [void](Quiet $New); Stop-App }
Fill-Data; $before = Print $Data; $k = Uninstall-Key; $cmd = $k.UninstallString -split '" '; 
Start-Process ($cmd[0].Trim('"')) $cmd[1]
Check 'it asks in our window' (See 'Remove Revive?' 15) (Words); Shot-Window 'remove'
Check 'Keep it is where Enter lands' ((Parts | Where-Object Focus).Name -eq 'Keep it') ((Parts | Where-Object Focus).Name)
Key 0x0D; Start-Sleep 1; Check 'Enter keeps it' ((Test-Path $Exe) -and !(Setup-Window))
if (!(Test-Path $Exe)) { [void](Quiet $New); Stop-App }
Start-Process ($cmd[0].Trim('"')) $cmd[1]; [void](See 'Remove Revive?' 15); Key 0x09; $f = (Parts | Where-Object Focus).Name
$other = Start-Process notepad -PassThru; [void](Wait-For { $other.Refresh(); $other.MainWindowHandle -ne 0 } 10); [void][N]::SetForegroundWindow($other.MainWindowHandle); Start-Sleep -Milliseconds 300; [void][N]::SetForegroundWindow((Setup-Window)); Start-Sleep -Milliseconds 300
Check 'coming back from another window keeps the button' ($f -eq 'Remove' -and (Parts | Where-Object Focus).Name -eq $f) (Parts | Where-Object Focus).Name; Stop-Process $other -Force -ErrorAction SilentlyContinue
Key 0x0D
Check 'it says so' (See 'Revive is removed' 20) (Words); Shot-Window 'removed'; Check 'and closes by itself' (Wait-For { !(Setup-Window) } 8)
Start-Sleep 1
Check 'app, shortcuts and listing are gone' (!(Test-Path $App) -and !(Uninstall-Key) -and !(Test-Path "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\REVIVE.lnk") -and !(Test-Path "$env:LOCALAPPDATA\revive-desktop-updater"))
Check 'games and saves stay' ((Print $Data) -eq $before)
Check 'nothing keeps running' (!(App-Running))
[void](Quiet $New); Stop-App; $q = (Uninstall-Key).QuietUninstallString -split '" '; Start-Process ($q[0].Trim('"')) $q[1]; Check 'the quiet way works too' (Wait-For { !(Test-Path $Exe) } 20)
Check 'no setup files left in Temp' (Wait-For { !(Temp-Left | Where-Object { $_ -notin $killed }) } 10) (@(Temp-Left | Where-Object { $_ -notin $killed }) -join ' ')
Done
