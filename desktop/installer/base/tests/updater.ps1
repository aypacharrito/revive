# The app's own updater, from the version people have now, fed from this computer instead of GitHub.
param($Old, $Newer, $NewerFolder, $New)
. "$PSScriptRoot\kit.ps1"
function Round($name, $from, $want) {
    Write-Host "--- $name"; Wipe; [void](Quiet $from); Stop-App; Fill-Data; $before = Print "$Data\saves"
    "provider: generic`nurl: http://127.0.0.1:8799`nupdaterCacheDirName: revive-desktop-updater" | Set-Content "$App\resources\app-update.yml" -Encoding ascii
    $v = Version; Start-Process $Exe; $t = [Diagnostics.Stopwatch]::StartNew()
    $got = Wait-For { Test-Path "$env:LOCALAPPDATA\revive-desktop-updater\pending\update-info.json" } 90
    Check 'the update downloads by itself' $got "after $([int]$t.Elapsed.TotalSeconds) s"; Start-Sleep 2; $script:seen = $false
    Get-Process REVIVE | Where-Object MainWindowHandle -ne 0 | ForEach-Object { [void]$_.CloseMainWindow() }
    $ok = Wait-For { if (Setup-Window) { $script:seen = $true }; (Version) -eq $want } 60
    Check 'and goes in when the app closes' $ok "$v to $(Version)"; Check 'without a window' (!$script:seen); Start-Sleep 3
    Check 'saves the same' ((Print "$Data\saves") -eq $before); Check 'nothing left beside it' (!(Test-Path "$App.old") -and !(Test-Path "$App.new"))
    Stop-App; Start-Process $Exe; Check 'the new version opens' (Wait-For { (Get-Process REVIVE -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0) } 20); Stop-App
}
$server = Start-Process node "`"$PSScriptRoot\serve.cjs`" `"$NewerFolder`" 8799 `"$(Split-Path $New)`"" -PassThru -RedirectStandardOutput "$env:TEMP\served.txt" -WindowStyle Hidden; Start-Sleep 1
Round 'From the version people have now to ours' $Old '1.6.91'
Round 'From ours to the next one' $New '1.6.91'
Stop-Process $server; Write-Host (Get-Content "$env:TEMP\served.txt" -Raw)
Done
