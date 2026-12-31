# Today's installer beside ours, taking turns on the same computer. Time from the double-click until the app runs.
param($Old, $New, $Rounds = 6)
. "$PSScriptRoot\kit.ps1"
function Time($file, $update) { Stop-App; if (!$update) { Wipe }; $t = [Diagnostics.Stopwatch]::StartNew(); $p = Start-Process $file -PassThru; $win = $null
    while (!(App-Running) -and $t.Elapsed.TotalSeconds -lt 90) { if (!$win) { $p.Refresh(); if ((Setup-Window) -or $p.MainWindowHandle -ne 0) { $win = $t.ElapsedMilliseconds } }; Start-Sleep -Milliseconds 5 }
    $all = $t.ElapsedMilliseconds; [void](Wait-For { $p.HasExited } 40); Stop-App; [pscustomobject]@{ Window = $win; All = $all } }
$r = @{ oldNew = @(); oursNew = @(); oldUp = @(); oursUp = @() }
for ($i = 0; $i -lt $Rounds; $i++) { $r.oldNew += Time $Old $false; $r.oldUp += Time $Old $true; $r.oursNew += Time $New $false; $r.oursUp += Time $New $true }
function Mid($a, $k) { $s = @($a | ForEach-Object { $_.$k } | Sort-Object); $s[[int][Math]::Floor($s.Count / 2)] }
foreach ($k in 'oldNew', 'oursNew', 'oldUp', 'oursUp') { Write-Host ("{0,-8} app runs: middle {1} ms, worst {2} ms | window: middle {3} ms | all: {4}" -f $k, (Mid $r[$k] All), ($r[$k].All | Measure-Object -Maximum).Maximum, (Mid $r[$k] Window), (($r[$k].All) -join ' ')) }
Write-Host ("Size: {0:N0} and {1:N0} bytes. Cores: {2}" -f (Get-Item $Old).Length, (Get-Item $New).Length, $env:NUMBER_OF_PROCESSORS)
Check 'ours is faster on a new PC' ((Mid $r.oursNew All) -lt (Mid $r.oldNew All)); Check 'ours is faster as an update' ((Mid $r.oursUp All) -lt (Mid $r.oldUp All))
Done
