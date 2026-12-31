# Keyboard only, screen reader, two at once, no internet, a full disk, other sizes.
param($Old, $New, $Newer, $Screens, $Brand)
. "$PSScriptRoot\kit.ps1"
Write-Host '--- Screen reader'
Wipe; $p = Start-Process $New -PassThru; [void](Wait-For { Setup-Window } 15); $parts = Parts; $parts | Format-Table Name, Type, Focus | Out-String | Write-Host
Check 'the window has a name' ((Element).Current.Name -eq 'Revive setup') (Element).Current.Name
Check 'the words are read' ((Words) -like 'Installing Revive.*') (Words)
Check 'Cancel is a button with a name' ($parts | Where-Object { $_.Type -eq 'Button' -and $_.Name -eq 'Cancel' })
$bar = $parts | Where-Object Type -eq 'ProgressBar' | Select-Object -First 1
$seen = @(); if ($bar) { 1..60 | ForEach-Object { try { $seen += [int]$bar.E.GetCurrentPattern([Windows.Automation.RangeValuePattern]::Pattern).Current.Value } catch {}; Start-Sleep -Milliseconds 25 } }
$up = $true; for ($i = 1; $i -lt $seen.Count; $i++) { if ($seen[$i] -lt $seen[$i-1]) { $up = $false } }
Check 'progress can be read and only goes up' ($seen.Count -gt 3 -and $up -and ($seen | Measure-Object -Maximum).Maximum -gt 20) (($seen | Select-Object -Unique) -join ' ')
[void](Wait-For { $p.HasExited } 60); Stop-App

Write-Host '--- Keyboard only'
$p = Start-Process $Newer -PassThru; [void](See 'Updating' 15); $f = (Parts | Where-Object Focus).Type; Key 0x20; Key 0x0D
Check 'a stray Space or Enter does not cancel' ((Wait-For { $p.HasExited } 60) -and $p.ExitCode -eq 0 -and (Version) -eq '1.6.91') "focus on $f, exit $($p.ExitCode)"; Stop-App
$p = Start-Process $New -PassThru; [void](See 'Updating' 15); Key 0x1B
Check 'Escape cancels' ((Wait-For { $p.HasExited } 15) -and $p.ExitCode -ne 0 -and (Version) -eq '1.6.91') "exit $($p.ExitCode)"
Start-Process "$App\Uninstall REVIVE.exe"; [void](See 'Remove Revive?' 15); Key 0x09; Shot-Window 'keyboard-focus'; $f = (Parts | Where-Object Focus).Name
Check 'Tab reaches Remove' ($f -eq 'Remove') $f; Key 0x09; Check 'and comes back' ((Parts | Where-Object Focus).Name -eq 'Keep it'); Key 0x1B; Start-Sleep -Milliseconds 700; Check 'Escape keeps the app' ((Test-Path $Exe) -and !(Setup-Window))

Write-Host '--- Two at once'
$a = Start-Process $New -PassThru; [void](Wait-For { Setup-Window } 15); $b = Start-Process $New -PassThru
Check 'the second one steps aside' (Wait-For { $b.HasExited } 15) "exit $($b.ExitCode)"; [void](Wait-For { $a.HasExited } 60); Check 'the first one finishes' ((Version) -eq '1.6.90' -and $a.ExitCode -eq 0); Stop-App

Write-Host '--- No internet'
Wipe; New-NetFirewallRule -DisplayName AkTest -Direction Outbound -Program $New -Action Block | Out-Null
$p = Start-Process $New -PassThru; $net = 0; while (!$p.HasExited) { $net += @(Get-NetTCPConnection -OwningProcess $p.Id -ErrorAction SilentlyContinue).Count; Start-Sleep -Milliseconds 100 }
Check 'installs offline and never calls out' ((Version) -eq '1.6.90' -and $net -eq 0) "$net connections"; Remove-NetFirewallRule -DisplayName AkTest; Stop-App; Wipe

Write-Host '--- A full disk'
$vhd = Join-Path $env:TEMP 'small.vhdx'; "create vdisk file=`"$vhd`" maximum=1400 type=expandable`nselect vdisk file=`"$vhd`"`nattach vdisk`ncreate partition primary`nformat fs=ntfs quick label=SMALL`nassign letter=V" | Out-File "$env:TEMP\dp.txt" -Encoding ascii; diskpart /s "$env:TEMP\dp.txt" | Out-Null
$App = 'V:\Apps\revive-desktop'; $Exe = "$App\REVIVE.exe"; [void](Quiet $Old "/D=$App"); Stop-App; Check 'old version on the small disk' (Test-Path $Exe) (Version)
$before = Print $App; $free = (Get-PSDrive V).Free; $fill = [IO.File]::Create('V:\fill.bin'); $fill.SetLength($free - 200MB); $fill.Close()
$p = Start-Process $New -PassThru; Check 'it says how much room is needed' (See 'Not enough space' 20) (Words); Shot-Window 'full-disk'
Check 'the old version is untouched' ((Print $App) -eq $before)
Remove-Item V:\fill.bin; Check 'Try again works after making room' ((Press 'Try again') -and (Wait-For { $p.HasExited } 60) -and (Version) -eq '1.6.90') (Version); Stop-App
$before = Print $App; $p = Start-Process $Newer -PassThru; [void](Wait-For { Test-Path "$App.new" } 15)
try { $free = (Get-PSDrive V).Free; $fill = [IO.File]::Create('V:\fill.bin'); $fill.SetLength($free - 1MB); $fill.Close() } catch { Write-Host "filler: $_" }
$w = See 'Not enough space' 12; if ($w) { Check 'filling up halfway: says so' $true $w; Check 'and keeps the old version' ((Print $App) -eq $before -and !(Test-Path "$App.new")); [void](Press 'Close') } else { Check 'filling up halfway: too late to matter, one whole version' ((Version) -in '1.6.90','1.6.91') (Version) }
[void](Wait-For { $p.HasExited } 60); Remove-Item V:\fill.bin -ErrorAction SilentlyContinue; Stop-App; [void](Quiet "$App\Uninstall REVIVE.exe"); Start-Sleep 2
"select vdisk file=`"$vhd`"`ndetach vdisk" | Out-File "$env:TEMP\dp.txt" -Encoding ascii; diskpart /s "$env:TEMP\dp.txt" | Out-Null

Write-Host '--- Sizes and themes'
foreach ($s in 100, 125, 150, 200, 300) { foreach ($d in 'dark', 'light') { $env:AK_SCALE = $s; $env:AK_DARK = if ($d -eq 'dark') { '1' }; $r = Start-Process $Screens "`"$Brand`" `"$Shots\$d-$s-`"" -Wait -PassThru; Check "all screens at $s% $d" ($r.ExitCode -eq 0 -and (Test-Path "$Shots\$d-$s-installing.bmp")) } }
$env:AK_SCALE = 150; $env:AK_DARK = '1'; $env:AK_ES = '1'; Start-Process $Screens "`"$Brand`" `"$Shots\es-`"" -Wait; Remove-Item Env:AK_ES; $env:AK_DARK = $null; $env:AK_CONTRAST = '1'; Start-Process $Screens "`"$Brand`" `"$Shots\contrast-`"" -Wait
Get-ChildItem $Shots -Filter *.bmp | ForEach-Object { $i = [Drawing.Image]::FromFile($_.FullName); $i.Save(($_.FullName -replace 'bmp$','png'), [Drawing.Imaging.ImageFormat]::Png); $i.Dispose(); Remove-Item $_.FullName }
Done
